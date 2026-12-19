// SessionStart puede preceder a la creación del fichero. Stop actualiza la
// referencia, sin copiar el texto de la respuesta ni interrumpir al agente.
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sessionStateDir } from './paths.ts';

async function record() {
  const pane = process.env.TMUX_PANE;
  if (!pane || !/^%\d+$/.test(pane) || process.env.JDEV_SURFACE !== 'panel') return;
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 1024 * 1024) return;
  }
  const { session_id: id, transcript_path: path, agent_id, hook_event_name } = JSON.parse(input);
  if (agent_id || !['SessionStart', 'Stop'].includes(hook_event_name) || typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id)) return;
  const name = execFileSync('tmux', ['display-message', '-p', '-t', pane, '#S'], { timeout: 1500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  if (!/^jdev-[a-z0-9_-]+-\d+$/.test(name)) return;
  const dir = join(sessionStateDir(), '..', 'codex-voice');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, name + '.json');
  const temp = file + '.' + process.pid;
  writeFileSync(temp, JSON.stringify({ id, path, start: hook_event_name === 'SessionStart', at: Date.now() }), { flag: 'wx', mode: 0o600 });
  renameSync(temp, file);
}

await record().catch(() => undefined);
