import type { FileHandle } from 'node:fs/promises';
import { open, readFile, readdir, readlink, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { marked } from 'marked';
import type { Token } from 'marked';
import type { SessionService } from './sessions.ts';
import { codexPanePid, isPanelSessionName } from './tmux.ts';
import { openRegularFile } from './safefile.ts';

function prose(token: Token): string {
  switch (token.type) {
    case 'code': case 'codespan': case 'html': case 'image': case 'table': return ' ';
    case 'list': return token.items.map(prose).join(' ');
    case 'link': if (token.text === token.href) return ' ';
  }
  if ('tokens' in token && token.tokens) return token.tokens.map(prose).join('') + (['paragraph', 'heading', 'list_item'].includes(token.type) ? '\n' : '');
  return token.type === 'text' || token.type === 'escape' ? token.text : ' ';
}

export function speechChunks(text: string): string[] {
  const clean = marked.lexer(text).map(prose).join('\n')
    .replace(/^\s*(?:[$>]\s+|(?:rtk|git|pnpm|npm|npx|sudo|curl|python3?|node|bash|cd|ls)\s+).*$/gim, ' ')
    .replace(/https?:\/\/\S+|(?:^|\s)(?:[A-Za-z]:|~|\.\.?|[\w.-]+)?[\\/]\S{12,}/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(clean)) return [];
  const chunks: string[] = [];
  let rest = clean;
  while (rest.length > 420) {
    const part = rest.slice(0, 420);
    const sentence = Math.max(...['. ', '? ', '! '].map(end => part.lastIndexOf(end)));
    const at = sentence > 160 ? sentence + 1 : part.lastIndexOf(' ') > 0 ? part.lastIndexOf(' ') : 420;
    chunks.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export type Turn = { id: string; text: string };
export function turnsFromLines(input: string, id: string, codex: boolean, start = 0): Turn[] {
  const turns: Turn[] = [];
  let offset = start;
  for (const line of input.split('\n')) {
    offset += Buffer.byteLength(line) + 1;
    if (!line) continue;
    try {
      const row = JSON.parse(line);
      if (codex) {
        if (row.type !== 'event_msg' || row.payload?.type !== 'task_complete') continue;
      } else if (row.hook_event_name !== 'Stop' || row.session_id !== id || row.agent_id) continue;
      const text = codex ? row.payload.last_agent_message : row.last_assistant_message;
      // Un cierre sin mensaje no debe ocultar la última respuesta real.
      if (typeof text !== 'string' || !text.trim()) continue;
      const key = codex ? row.payload.turn_id : row.jdev_at;
      turns.push({ id: id + ':' + key + ':' + offset, text });
    } catch { /* Una línea incompleta no es un turno. */ }
  }
  return turns;
}

export type VoiceSources = { state: string; activity: string; codex: string };
const uuid = /^[\da-f-]{36}$/i;

const rollout = /^rollout-(?:.*-)?([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})(?:_[\da-f-]{36})?\.jsonl$/i;

async function mainThread(file: FileHandle, id: string) {
  const size = Math.min((await file.stat()).size, 1024 * 1024);
  const buffer = Buffer.alloc(Math.min(size, 32768));
  const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
  const end = buffer.indexOf(10);
  let header = buffer.subarray(0, end < 0 ? bytesRead : end);
  if (end < 0 && size > bytesRead) {
    const rest = await file.read(Buffer.alloc(size - bytesRead), 0, size - bytesRead, bytesRead);
    header = Buffer.concat([header, rest.buffer.subarray(0, rest.bytesRead)]);
  }
  const meta = JSON.parse(header.toString('utf8').split('\n', 1)[0]!);
  return meta.type === 'session_meta' && meta.payload.id === id && ['cli', 'exec'].includes(meta.payload.source)
    && (!meta.payload.thread_source || meta.payload.thread_source === 'user');
}

// Una sesión anterior al hook puede seguir viva en tmux. Solo cuentan los
// archivos abiertos para escritura por su proceso, nunca la fecha o el proyecto.
export async function activeCodexRollout(pid: number, root: string) {
  const proc = '/proc/' + pid;
  const paths = new Set<string>();
  for (const fd of await readdir(join(proc, 'fd'))) {
    const path = await readlink(join(proc, 'fd', fd)).catch(() => '');
    if (!path.startsWith(root + sep) || !rollout.test(basename(path))) continue;
    const info = await readFile(join(proc, 'fdinfo', fd), 'utf8').catch(() => '');
    const flags = /^flags:\s*([0-7]+)/m.exec(info)?.[1];
    if (flags && (parseInt(flags, 8) & 3) !== 0 && await realpath(path).catch(() => '') === path) paths.add(path);
  }
  let found: { path: string; id: string } | undefined;
  for (const path of paths) {
    const id = rollout.exec(basename(path))![1]!;
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || (process.getuid && stat.uid !== process.getuid()) || !await mainThread(file, id)) continue;
      if (found) throw new Error('Varias conversaciones principales abiertas en la misma terminal.');
      found = { id, path };
    } finally { await file.close(); }
  }
  return found;
}

/** Conversación principal de Codex asociada de forma segura a una sesión de tmux. */
export async function resolveCodexLink(sessions: SessionService, dirs: VoiceSources, name: string, created: number, alive: boolean) {
  const root = await realpath(dirs.codex);
  if (alive && process.platform === 'linux') {
    const pid = await codexPanePid(sessions.tmux, name, created).catch(() => null);
    if (pid) {
      const current = await activeCodexRollout(pid, root).catch(e => {
        if (['EACCES', 'EPERM', 'ENOENT'].includes(e.code)) return undefined;
        throw e;
      });
      if (current) return current;
    }
  }
  const link = JSON.parse(await readFile(join(dirs.state, 'codex-voice', name + '.json'), 'utf8'));
  const id = link.id;
  if (typeof id !== 'string' || !uuid.test(id) || !(link.at >= created)) throw new Error();
  if (!link.path && link.start) return null;
  if (typeof link.path !== 'string') throw new Error();
  const candidata = link.path;
  if (typeof candidata !== 'string' || !candidata.startsWith(root + sep) || rollout.exec(basename(candidata))?.[1] !== id) throw new Error();
  let pending = false;
  const path = await realpath(candidata).catch(async (e) => {
    if (e.code !== 'ENOENT' || !link.start) throw e;
    // SessionStart puede preceder brevemente a la creación del rollout. Se valida
    // su directorio real para no aceptar una ruta pendiente bajo un enlace externo.
    const parent = await realpath(dirname(candidata));
    if (parent !== root && !parent.startsWith(root + sep)) throw new Error();
    pending = true;
    return candidata;
  });
  if (!path.startsWith(root + sep) || rollout.exec(basename(path))?.[1] !== id) throw new Error();
  if (!pending) {
    const file = await openRegularFile(path);
    if (!file) throw new Error('La transcripción Codex no es un archivo regular.');
    try {
      if ((process.getuid && file.stat.uid !== process.getuid()) || (file.stat.size > 0 && !await mainThread(file.fh, id))) {
        throw new Error('La transcripción Codex no pertenece a esta conversación principal.');
      }
    } finally { await file.fh.close(); }
  }
  return { id, path };
}

// Los sondeos de una terminal inactiva solo necesitan identificadores. No
// retenemos la prosa ni volvemos a analizar el JSONL si no ha cambiado.
const indices = new Map<string, { stamp: string; turns: Turn[] }>();

export async function voiceTurns(sessions: SessionService, dirs: VoiceSources, name: string, created: number, idsOnly = false): Promise<Turn[]> {
  if (!isPanelSessionName(name)) throw new Error();
  const session = sessions.list().find(s => s.name === name && s.created === created);
  if (!session || !['claude', 'codex'].includes(session.agent)) throw new Error();
  const codex = session.agent === 'codex';
  let id: string;
  let path: string;
  if (codex) {
    const link = await resolveCodexLink(sessions, dirs, name, created, session.alive);
    if (!link) return [];
    ({ id, path } = link);
  } else {
    const ctx = sessions.followContext(name);
    if (!ctx || !uuid.test(ctx.sessionId)) throw new Error();
    id = ctx.sessionId;
    path = join(dirs.activity, id + '.jsonl');
  }
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(e => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
  if (!file) return [];
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error();
    const stamp = [created, id, path, stat.ino, stat.ctimeMs, stat.size].join(':');
    const cached = indices.get(name);
    if (idsOnly && cached?.stamp === stamp) return cached.turns;
    if (codex && !await mainThread(file, id)) throw new Error();
    const size = Math.min(stat.size, 2 * 1024 * 1024);
    const start = stat.size - size;
    const {buffer, bytesRead} = await file.read(Buffer.alloc(size), 0, size, start);
    const skip = start ? buffer.indexOf(10) + 1 : 0;
    const turns = turnsFromLines(buffer.toString('utf8', skip, bytesRead), id, codex, start + skip);
    if (indices.size >= 24) indices.delete(indices.keys().next().value!);
    indices.set(name, { stamp, turns: turns.map(({id}) => ({ id, text: '' })) });
    return turns;
  } finally { await file.close(); }
}
