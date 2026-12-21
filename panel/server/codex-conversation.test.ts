import { appendFileSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseCodexConversationLines, readCodexConversation } from './codex-conversation.ts';

const id = '11111111-1111-4111-8111-111111111111';
const row = (type: string, payload: unknown) => JSON.stringify({ type, payload }) + '\n';
const meta = row('session_meta', { id, source: 'cli', thread_source: 'user' });
const user = (message: string) => row('event_msg', { type: 'user_message', message });
const message = (extra: object = {}) => row('response_item', {
  type: 'message', role: 'assistant', phase: 'final_answer', content: [{ type: 'output_text', text: 'respuesta pública' }], ...extra,
});
let dir: string;
let path: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'jdev-codex-read-')); path = join(dir, 'rollout-' + id + '.jsonl'); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('lectura Codex', () => {
  it('lee la procedencia por bloque de Codex 0.179 sin mostrar AGENTS ni contexto del entorno', () => {
    const item = {
      type: 'message', role: 'user', content: [
        { type: 'input_text', text: 'instrucciones internas' },
        { type: 'input_text', text: 'primera línea\nsegunda línea' },
        { type: 'input_text', text: 'entorno interno' },
      ],
      internal_chat_message_metadata_passthrough: {
        content_item_kinds: ['agents_md.instructions', 'user.text', 'environments.environment_context'],
        content_item_metadata: [
          { provenance: { type: 'agents_md' } }, { provenance: { type: 'user' } }, { provenance: { type: 'harness' } },
        ],
      },
    };
    expect(parseCodexConversationLines(row('response_item', item) + row('event_msg', { type: 'item_completed', item })))
      .toEqual([{ type: 'user', text: 'primera línea\nsegunda línea', at: null }]);
  });

  it('usa una representación pública y excluye contexto y razonamiento incluso con una fase pública', () => {
    const input = user('hola') + row('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'instrucciones inyectadas' }] }) +
      message() + row('event_msg', { type: 'agent_message', message: 'respuesta pública' }) +
      message({ channel: 'analysis' }) + message({ channel: 'summary' }) + message({ phase: 'reasoning' }) +
      message({ role: 'developer' }) + row('response_item', { type: 'reasoning', text: 'privado' });
    expect(parseCodexConversationLines(input)).toEqual([
      { type: 'user', text: 'hola', at: null }, { type: 'message', text: 'respuesta pública', at: null },
    ]);
    expect(parseCodexConversationLines(message({ phase: null }))).toHaveLength(1);
  });

  it('lee líneas parciales cuando se completan y correlaciona herramientas entre bloques', async () => {
    const call = row('response_item', { type: 'function_call', call_id: 'a', name: 'exec_command', arguments: '{"cmd":"false"}' });
    writeFileSync(path, meta + user('hola') + call + '{"type":');
    const first = await readCodexConversation({ id, path }, 0);
    expect(first.events.map(e => e.type)).toEqual(['user', 'tool']);
    appendFileSync(path, '"unknown"}\n' + row('response_item', { type: 'function_call_output', call_id: 'a', output: '{"exit_code":1,"output":"falló"}' }));
    const second = await readCodexConversation({ id, path }, first.from);
    expect(second.events).toEqual([expect.objectContaining({ type: 'result', id: 'a', error: true })]);
    expect((await readCodexConversation({ id, path }, second.from)).events).toEqual([]);
  });

  it('reinicia al sustituir o truncar el archivo, sin mezclar conversaciones', async () => {
    writeFileSync(path, meta + user('antes'));
    const first = await readCodexConversation({ id, path }, 0);
    const replacement = join(dir, 'replacement');
    writeFileSync(replacement, meta + user('después con más texto'));
    renameSync(replacement, path);
    const second = await readCodexConversation({ id, path }, first.from);
    expect(second.reset).toBe(true);
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(second.events).toEqual([{ type: 'user', text: 'después con más texto', at: null }]);
    writeFileSync(path, meta + user('x'));
    expect((await readCodexConversation({ id, path }, second.from)).reset).toBe(true);
  });

  it('tolera archivo pendiente y cabecera parcial sin servir eventos', async () => {
    expect((await readCodexConversation({ id, path }, 0)).events).toEqual([]);
    writeFileSync(path, meta.slice(0, -1));
    expect((await readCodexConversation({ id, path }, 0)).events).toEqual([]);
    appendFileSync(path, '\n' + message());
    expect((await readCodexConversation({ id, path }, 0)).events).toHaveLength(1);
  });

  it('rechaza cabecera inválida, otro hilo, subagentes y enlaces simbólicos', async () => {
    for (const header of ['{}\n', row('session_meta', { id: 'otro', source: 'cli' }), row('session_meta', { id, source: 'cli', thread_source: 'subagent' })]) {
      writeFileSync(path, header + message());
      await expect(readCodexConversation({ id, path }, 0)).rejects.toThrow();
    }
    const link = join(dir, 'link');
    symlinkSync(path, link);
    await expect(readCodexConversation({ id, path: link }, 0)).rejects.toThrow();
  });
});
