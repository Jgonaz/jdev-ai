import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activeCodexRollout, speechChunks, turnsFromLines, voiceTurns } from './voice-turns.ts';
import { SessionService, type SessionInfo } from './sessions.ts';
import { startServer } from './main.ts';
import { edgeAudio } from './edge-speech.ts';
import { synthesize } from './piper.ts';

vi.mock('./edge-speech.ts', () => ({
  edgeAudio: vi.fn(async () => Buffer.from('mp3')),
  EdgeSpeechError: Error,
}));

vi.mock('./piper.ts', () => ({
  PIPER_VOICES: [{id:'demo'}], PiperError: Error,
  piperStatus: async () => ({ installed: true, voices: [{ id: 'demo', installed: true }] }),
  synthesize: vi.fn(async () => Buffer.from('RIFF')),
  installPiper: vi.fn(),
}));

const id = '11111111-1111-4111-8111-111111111111';
const line = (row: unknown) => JSON.stringify(row) + '\n';
const final = line({ type: 'event_msg', payload: { type: 'task_complete', turn_id: 'a', last_agent_message: 'Listo' } });

describe('respuestas para Piper', () => {
  it('limpia comandos, código, enlaces y rutas sin perder la prosa', () => {
    const input = '**Hecho**. [Guía](https://example.com)\n\n`oculto`\n\n~~~sh\nsecreto\n~~~\n\ngit status\n\n/home/user/proyectos/a.ts';
    expect(speechChunks(input)).toEqual(['Hecho. Guía']);
    expect(speechChunks('`código`')).toEqual([]);
    const chunks = speechChunks('Una frase. '.repeat(130));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(s => s.length <= 420)).toBe(true);
  });

  it('solo acepta Stop principal de Claude, con identidad de turno estable', () => {
    const stop = { session_id: id, hook_event_name: 'Stop', last_assistant_message: 'Sí' };
    const input = line({ ...stop, agent_id: 'sub' }) + line({ ...stop, session_id: 'otra' }) + line(stop);
    const turns = turnsFromLines(input, id, false);
    expect(turns.map(t => t.text)).toEqual(['Sí']);
    const more = turnsFromLines(input + line(stop), id, false);
    expect(more[0]).toEqual(turns[0]);
    expect(more[1]?.id).not.toEqual(turns[0]?.id);
  });

  it('un turno de Codex sin mensaje no sustituye la última respuesta', () => {
    const empty = line({ type: 'event_msg', payload: { type: 'task_complete', last_agent_message: null } });
    expect(turnsFromLines(final + empty, id, true)).toEqual(turnsFromLines(final, id, true));
  });

  it('el hook de Codex vincula la terminal sin copiar la respuesta ni los subagentes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jdev-voz-hook-'));
    try {
      writeFileSync(join(dir, 'tmux'), '#!/bin/sh\necho jdev-foo-1\n', { mode: 0o700 });
      const run = (event: object) => execFileSync(process.execPath, [join(import.meta.dirname, 'codex-voice-hook.ts')], {
        input: JSON.stringify({ session_id: id, ...event }),
        env: { ...process.env, PATH: dir + ':' + process.env.PATH, TMUX_PANE: '%11', JDEV_SURFACE: 'panel', XDG_STATE_HOME: dir },
      });
      run({ hook_event_name: 'SessionStart' });
      const file = join(dir, 'jdev-ai', 'codex-voice', 'jdev-foo-1.json');
      expect(JSON.parse(readFileSync(file, 'utf8')).start).toBe(true);
      run({ hook_event_name: 'Stop', transcript_path: '/demo', last_assistant_message: 'privado' });
      run({ hook_event_name: 'Stop', transcript_path: '/otro', agent_id: 'sub' });
      const data = readFileSync(file, 'utf8');
      expect(JSON.parse(data)).toMatchObject({ id, path: '/demo', start: false });
      expect(data).not.toContain('privado');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it.runIf(process.platform === 'linux')('recupera un turno de Codex sin hook y rechaza vínculos ambiguos', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jdev-voz-fd-'));
    const files = [];
    const other = '22222222-2222-4222-8222-222222222222';
    const meta = (id: string, thread_source = 'user') => line({ type: 'session_meta', payload: { id, source: 'cli', thread_source } });
    try {
      const path = join(root, 'rollout-2026-12-19T11-59-57-' + id + '_' + other + '.jsonl');
      const sub = join(root, 'rollout-' + other + '.jsonl');
      const readOnly = join(root, 'rollout-' + id + '.jsonl');
      writeFileSync(path, meta(id) + final);
      writeFileSync(sub, meta(other, 'subagent') + final);
      writeFileSync(readOnly, meta(id) + final);
      files.push(await open(readOnly, 'r'));
      files.push(await open(sub, 'a'));
      expect(await activeCodexRollout(process.pid, root)).toBeUndefined();
      files.push(await open(path, 'a'));
      expect(await activeCodexRollout(process.pid, root)).toEqual({ path, id });
      files.push(await open(readOnly, 'a'));
      await expect(activeCodexRollout(process.pid, root)).rejects.toThrow('Varias conversaciones');
    } finally {
      for (const file of files) await file.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('vincula Codex por sesión y creación, descarta subagentes y rutas externas', async () => {
    const state = mkdtempSync(join(tmpdir(), 'jdev-voz-'));
    const codex = join(state, 'sessions');
    const dirs = { state, activity: state, codex };
    const name = 'jdev-foo-1';
    const sessions = { list: () => [{ name, created: 12, agent: 'codex' }] } as unknown as SessionService;
    try {
      mkdirSync(codex);
      mkdirSync(join(state, 'codex-voice'));
      const path = join(codex, 'rollout-' + id + '.jsonl');
      const bind = (path: string) => writeFileSync(join(state, 'codex-voice', name + '.json'), JSON.stringify({ path, id, at: 15 }));
      bind(path);
      const meta = { type: 'session_meta', payload: { id, source: 'cli', thread_source: 'user' } };
      writeFileSync(path, line(meta) + line({ type: 'response_item', payload: { type: 'message' } }) + final);
      expect((await voiceTurns(sessions, dirs, name, 12)).map(t => t.text)).toEqual(['Listo']);
      const resumed = join(codex, 'rollout-2026-12-19T11-59-57-' + id + '_' + id + '.jsonl');
      writeFileSync(resumed, line(meta) + final);
      bind(resumed);
      expect(await voiceTurns(sessions, dirs, name, 12)).toHaveLength(1);
      bind(path);
      await expect(voiceTurns(sessions, dirs, name, 11)).rejects.toThrow();
      await expect(voiceTurns(sessions, dirs, 'jdev-foo-2', 12)).rejects.toThrow();
      meta.payload.thread_source = 'subagent';
      writeFileSync(path, line(meta) + final);
      await expect(voiceTurns(sessions, dirs, name, 12)).rejects.toThrow();
      bind(join(state, 'rollout-' + id + '.jsonl'));
      await expect(voiceTurns(sessions, dirs, name, 12)).rejects.toThrow();
    } finally { rmSync(state, { recursive: true, force: true }); }
  });

  it('protege la API, limita la prueba a la frase fija y entrega WAV sin caché', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jdev-voz-api-'));
    const token = 'b'.repeat(64);
    const server = await startServer({ harnessRoot: root, distDir: root, port: 0, token, stateDir: join(root, 'sessions'), configDir: root });
    try {
      const url = 'http://127.0.0.1:' + server.port + '/api/voice';
      const audio = { action: 'audio', voice: 'demo', part: 0 };
      const post = (body: object, origin?: string) => fetch(url, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body),
      });
      expect((await fetch(url)).status).toBe(401);
      expect((await post(audio, 'https://otro.example')).status).toBe(403);
      expect((await post({ ...audio, path: '/tmp/x' })).status).toBe(400);
      expect((await post({ ...audio, voice: '../x' })).status).toBe(400);
      const online = { action: 'edge-audio', voice: 'es-ES-ElviraNeural', part: 0 };
      expect((await post({ ...online, voice: 'demo' })).status).toBe(400);
      expect((await post({ ...online, text: 'texto libre' })).status).toBe(400);
      expect((await post(online, 'https://otro.example')).status).toBe(403);
      expect(edgeAudio).not.toHaveBeenCalled();
      const sample = await post(online);
      expect(sample.headers.get('content-type')).toBe('audio/mpeg');
      expect(sample.headers.get('cache-control')).toBe('no-store');
      expect(await sample.text()).toBe('mp3');
      expect(edgeAudio).toHaveBeenCalledWith('Esta es la voz que leerá las respuestas de tus terminales.', online.voice, expect.anything());
      const session = { name: 'jdev-foo-1', created: 12 };
      const textRequest = { action: 'text', session, part: 0, turn: 'otro' };
      expect((await post({ action: 'text', part: 0 })).status).toBe(400);
      expect((await post({ ...textRequest, path: '/tmp/x' })).status).toBe(400);
      const list = vi.spyOn(SessionService.prototype, 'list').mockReturnValue([{ ...session, agent: 'claude' } as SessionInfo]);
      const context = vi.spyOn(SessionService.prototype, 'followContext').mockReturnValue({
        sessionId: id, transcriptPath: '', cwd: '', targets: { subagents: new Map(), shells: new Map() },
      });
      try {
        mkdirSync(join(root, 'activity'), { recursive: true });
        writeFileSync(join(root, 'activity', id + '.jsonl'), line({
          hook_event_name: 'Stop', session_id: id, jdev_at: 'ahora', last_assistant_message: '**Listo**. `privado`',
        }));
        const [turn] = await (await post({ action: 'turns', session })).json() as string[];
        expect((await post(textRequest)).status).toBe(404);
        expect((await post({ ...textRequest, turn, session: { ...session, created: 13 } })).status).toBe(409);
        const fragment = await post({ ...textRequest, turn });
        expect(fragment.headers.get('cache-control')).toBe('no-store');
        expect(await fragment.json()).toEqual({ text: 'Listo.', count: 1 });
        expect((await post({ ...online, session, turn })).status).toBe(200);
        expect(edgeAudio).toHaveBeenLastCalledWith('Listo.', online.voice, expect.anything());
      } finally { list.mockRestore(); context.mockRestore(); }
      expect(synthesize).not.toHaveBeenCalled();
      const res = await post(audio);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('content-type')).toBe('audio/wav');
      expect(await res.text()).toBe('RIFF');
    } finally { await server.close(); rmSync(root, { recursive: true, force: true }); }
  });
});
