// Lectura incremental de la conversación principal de Codex. Solo se exponen
// mensajes públicos y llamadas/resultados de herramientas; reasoning y otros
// eventos internos del rollout se ignoran.

import type { FileHandle } from 'node:fs/promises';
import { lstat } from 'node:fs/promises';
import { leerLineas, FollowError } from './follow.ts';
import { openRegularFile } from './safefile.ts';
import type { AgentEvent, ConversationResponse } from '../shared/follow.ts';

const MAX_OUTPUT = 4000;
const MAX_MESSAGE = 128 * 1024;
const MAX_TARGET = 200;
const MAX_READERS = 32;
const lecturas = new Map<string, { ino: number; size: number }>();

type Obj = Record<string, unknown>;
export type CodexLink = { id: string; path: string };

function objeto(v: unknown): Obj | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Obj : null;
}

function texto(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function fecha(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const n = Date.parse(v);
  return Number.isFinite(n) ? n : null;
}

function recorta(v: string, max: number): string {
  const t = v.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function textoContenido(contenido: unknown, tipos: ReadonlySet<string>): string {
  if (typeof contenido === 'string') return contenido;
  if (!Array.isArray(contenido)) return '';
  return contenido.flatMap((bloque) => {
    const b = objeto(bloque);
    return b && typeof b.text === 'string' && tipos.has(String(b.type)) ? [b.text] : [];
  }).join('\n');
}

const TEXTO_AGENTE = new Set(['output_text']);
const CANALES_PUBLICOS = new Set(['final', 'commentary']);
const FASES_PUBLICAS = new Set(['final_answer', 'commentary', 'partial_answer']);

function argumentos(raw: unknown): Obj | null {
  if (typeof raw !== 'string') return objeto(raw);
  try { return objeto(JSON.parse(raw)); } catch { return null; }
}

function detalleHerramienta(nombre: string, entrada: Obj | null): string {
  const args = entrada ?? {};
  let detail = '';
  if (nombre === 'exec' || nombre === 'shell') {
    const command = texto(args.cmd) ?? texto(args.command) ?? texto(args.command_line);
    if (command) detail = command;
  } else {
    detail = texto(args.file_path) ?? texto(args.path) ?? texto(args.url) ?? texto(args.query) ?? '';
  }
  return recorta(detail, MAX_TARGET);
}

/** Eventos públicos de líneas completas de un rollout Codex. */
export function parseCodexConversationLines(input: string): AgentEvent[] {
  const events: AgentEvent[] = [];
  for (const line of input.split('\n')) {
    if (!line) continue;
    let raw: unknown;
    try { raw = JSON.parse(line); } catch { continue; }
    const row = objeto(raw);
    if (!row) continue;
    const payload = objeto(row.payload);
    if (!payload) continue;
    const at = fecha(row.timestamp);
    // Codex registra el texto escrito por la persona como evento dedicado. El
    // response_item de role=user también puede contener contexto compilado.
    if (row.type === 'event_msg' && payload.type === 'user_message') {
      const content = recorta(texto(payload.message) ?? texto(payload.text) ?? '', MAX_MESSAGE);
      if (content) events.push({ type: 'user', text: content, at });
      continue;
    }
    if (row.type !== 'response_item') continue;
    const kind = payload.type;
    const role = payload.role;

    if (kind === 'message') {
      // Solo aceptamos fases/canales públicos explícitos cuando Codex los trae.
      // Los response_item de usuario pueden incluir instrucciones inyectadas.
      if (role === 'user' && Array.isArray(payload.content)) {
        // Codex 0.179 registra la procedencia de cada bloque en vez de emitir
        // user_message. Solo los marcados como entrada de la persona son Chat;
        // AGENTS.md y environment_context también llevan role=user.
        const metadata = objeto(payload.internal_chat_message_metadata_passthrough);
        const kinds = metadata?.content_item_kinds;
        const sources = metadata?.content_item_metadata;
        const content = payload.content.filter((block, i) => {
          const provenance = Array.isArray(sources) ? objeto(objeto(sources[i])?.provenance)?.type : undefined;
          const kind = Array.isArray(kinds) ? kinds[i] : undefined;
          return objeto(block)?.type === 'input_text' &&
            (kind === 'user.text' || provenance === 'user') &&
            (kind === undefined || kind === 'user.text') &&
            (provenance === undefined || provenance === 'user');
        });
        const text = recorta(textoContenido(content, new Set(['input_text'])), MAX_MESSAGE);
        if (text) events.push({ type: 'user', text, at });
        continue;
      }
      const phaseOk = payload.phase == null || FASES_PUBLICAS.has(String(payload.phase));
      const channelOk = payload.channel == null || CANALES_PUBLICOS.has(String(payload.channel));
      if (role === 'assistant' && phaseOk && channelOk) {
        const content = recorta(textoContenido(payload.content, TEXTO_AGENTE), MAX_MESSAGE);
        if (content) events.push({ type: 'message', text: content, at });
      }
      continue;
    }

    const callType = kind === 'function_call' || kind === 'custom_tool_call' || kind === 'local_shell_call';
    if (callType) {
      const id = texto(payload.call_id) ?? texto(payload.id);
      const name = kind === 'local_shell_call' ? 'exec' : texto(payload.name);
      if (!id || !name) continue;
      const rawInput = payload.arguments ?? payload.input ?? payload.command;
      const inputObject = argumentos(rawInput);
      const detail = detalleHerramienta(name, inputObject) || (typeof rawInput === 'string' ? recorta(rawInput, MAX_TARGET) : '');
      events.push({ type: 'tool', id, tool: name.slice(0, 60), verb: name === 'exec' ? 'Ejecuto' : name, target: detail, at });
      continue;
    }

    const outputType = kind === 'function_call_output' || kind === 'custom_tool_call_output' || kind === 'local_shell_call_output';
    if (outputType) {
      const id = texto(payload.call_id) ?? texto(payload.id);
      if (!id) continue;
      const output = texto(payload.output) ?? texto(payload.content) ?? '';
      const data = argumentos(output);
      const exit = payload.exit_code ?? data?.exit_code ?? objeto(data?.metadata)?.exit_code;
      const processCode = /^Process exited with code (-?\d+)/m.exec(output)?.[1];
      const failed = payload.is_error === true || data?.is_error === true ||
        (typeof exit === 'number' && exit !== 0) || (processCode !== undefined && Number(processCode) !== 0);
      const clean = recorta(output, MAX_OUTPUT);
      const summary = clean.split('\n').map((l) => l.trim()).find(Boolean) ?? (failed ? 'La herramienta ha fallado.' : 'Sin salida.');
      events.push({ type: 'result', id, error: failed, summary: recorta(summary, 200), lines: output.split('\n').filter((l) => l.trim()).length, ...(clean ? { output: clean } : {}), at });
    }
  }
  return events;
}

async function leer(fh: FileHandle, desde: number, longitud: number): Promise<Buffer> {
  const buffer = Buffer.alloc(longitud);
  let total = 0;
  while (total < longitud) {
    const { bytesRead } = await fh.read(buffer, total, longitud - total, desde + total);
    if (!bytesRead) break;
    total += bytesRead;
  }
  return buffer.subarray(0, total);
}

/** Conversación de Codex por bloques, con el mismo cursor que consume el Chat. */
export async function readCodexConversation(link: CodexLink, from: number): Promise<ConversationResponse> {
  const abierto = await openRegularFile(link.path);
  let sessionId = `codex:${link.id}:${link.path}`;
  if (!abierto) {
    const exists = await lstat(link.path).then(() => true, (e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return false;
      throw e;
    });
    if (exists) throw new FollowError(404, 'No hay datos que mostrar: la transcripción Codex no es un archivo regular accesible.');
    return { sessionId, from: 0, size: 0, reset: from > 0, more: false, events: [] };
  }
  try {
    if (typeof process.getuid === 'function' && abierto.stat.uid !== process.getuid()) {
      throw new FollowError(404, 'No hay datos que mostrar: la transcripción Codex no pertenece al usuario.');
    }
    const size = abierto.stat.size;
    sessionId += `:${abierto.stat.ino}`;
    const header = await leer(abierto.fh, 0, Math.min(size, 1024 * 1024));
    const newline = header.indexOf(0x0a);
    if (newline < 0) {
      if (size > header.length) throw new FollowError(404, 'No hay datos que mostrar: la cabecera de la transcripción Codex no es válida.');
      return { sessionId, from: 0, size, reset: from > 0, more: false, events: [] };
    }
    const primera = header.subarray(0, newline).toString('utf8');
    let meta: Obj | null = null;
    try { meta = objeto(JSON.parse(primera)); } catch { /* Validado abajo como cabecera inválida. */ }
    const payload = meta?.type === 'session_meta' ? objeto(meta.payload) : null;
    if (!payload || payload.id !== link.id || !['cli', 'exec'].includes(String(payload.source)) || payload.thread_source && payload.thread_source !== 'user') {
      throw new FollowError(404, 'No hay datos que mostrar: el rollout Codex no pertenece a esta conversación principal.');
    }
    const anterior = lecturas.get(`${link.id}:${link.path}`);
    const reset = from > size || (anterior !== undefined && (anterior.ino !== abierto.stat.ino || size < anterior.size));
    const key = `${link.id}:${link.path}`;
    lecturas.delete(key);
    lecturas.set(key, { ino: abierto.stat.ino, size });
    while (lecturas.size > MAX_READERS) lecturas.delete(lecturas.keys().next().value!);
    const start = reset ? 0 : from;
    if (start % 1 !== 0 || start < 0) throw new FollowError(400, 'El cursor de la conversación no es válido.');
    // Los rollouts se escriben solo al final. Si aparece una escritura parcial,
    // leerLineas deja el cursor antes de ella hasta que el newline llegue.
    const window = await leerLineas(abierto.fh, start, size);
    if (window.more) return {
      sessionId, from: window.next, size, reset, more: window.more,
      events: parseCodexConversationLines(window.texto),
    };
    return { sessionId, from: window.next, size, reset, more: false, events: parseCodexConversationLines(window.texto) };
  } finally {
    await abierto.fh.close().catch(() => {});
  }
}
