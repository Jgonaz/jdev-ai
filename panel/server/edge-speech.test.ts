import { describe, expect, it, vi } from 'vitest';
import { createEdgeSpeechService } from './edge-speech.ts';
import type { EdgeSpeechOptions } from './edge-speech.ts';
import { EDGE_VOICES } from '../shared/voice.ts';

const VOICE = EDGE_VOICES[0]!;
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(125)]);

type Runner = NonNullable<EdgeSpeechOptions['runCommand']>;
type Invocation = { program: string; args: string[]; options: Parameters<Runner>[2] };

function service(implementation: Runner = async () => mp3) {
  const resolveUvx = vi.fn(async () => '/home/test/.local/bin/uvx');
  const calls: Invocation[] = [];
  const runCommand: Runner = async (program, args, options) => {
    calls.push({ program, args, options });
    return implementation(program, args, options);
  };
  return {
    ...createEdgeSpeechService({ resolveUvx, runCommand }),
    resolveUvx,
    calls,
  };
}

describe('síntesis Edge', () => {
  it('usa la versión fijada, una voz permitida, stdin y MP3 por stdout', async () => {
    const app = service();
    const abort = new AbortController().signal;

    const audio = await app.edgeAudio('  Hola\n   mundo.  ', VOICE.id, abort);

    expect(audio).toEqual(mp3);
    expect(app.resolveUvx).toHaveBeenCalledOnce();
    expect(app.calls).toHaveLength(1);
    expect(app.calls[0]).toMatchObject({ program: '/home/test/.local/bin/uvx', args: [
      '--no-config',
      'edge-tts==7.4.2',
      '--voice',
      VOICE.id,
      '--file',
      '-',
      '--write-media',
      '-',
      '--no-progress',
    ] });
    expect(app.calls[0]?.options).toMatchObject({ input: 'Hola mundo.\n', signal: abort, timeoutMs: 90_000, maxOutputBytes: 24 * 1024 * 1024 });
  });

  it('rechaza voces que no estén en el catálogo sin buscar uvx ni iniciar el proceso', async () => {
    const app = service();

    await expect(app.edgeAudio('Texto privado', '../es-ES-ElviraNeural', new AbortController().signal))
      .rejects.toThrow('no está disponible');

    expect(app.resolveUvx).not.toHaveBeenCalled();
    expect(app.calls).toHaveLength(0);
  });

  it('rechaza texto vacío, cancelado o demasiado largo', async () => {
    const app = service();
    const active = new AbortController();
    active.abort();

    await expect(app.edgeAudio('  \n ', VOICE.id, new AbortController().signal)).rejects.toThrow('No hay texto');
    await expect(app.edgeAudio('a'.repeat(32_001), VOICE.id, new AbortController().signal)).rejects.toThrow('límite');
    await expect(app.edgeAudio('Texto', VOICE.id, active.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(app.resolveUvx).not.toHaveBeenCalled();
  });

  it('devuelve errores genéricos del servicio y limita el audio devuelto', async () => {
    const fallo = service(async () => { throw new Error('detalle de la conexión y texto privado'); });
    await expect(fallo.edgeAudio('Texto', VOICE.id, new AbortController().signal))
      .rejects.toThrow('Microsoft Edge no pudo generar la voz');

    const audioGrande = service(async () => Buffer.alloc(24 * 1024 * 1024 + 1));
    await expect(audioGrande.edgeAudio('Texto', VOICE.id, new AbortController().signal))
      .rejects.toThrow('supera el tamaño permitido');

    const corto = service(async () => Buffer.from('audio'));
    await expect(corto.edgeAudio('Texto', VOICE.id, new AbortController().signal))
      .rejects.toThrow('vacío o incompleto');

    const invalido = service(async () => Buffer.alloc(128));
    await expect(invalido.edgeAudio('Texto', VOICE.id, new AbortController().signal))
      .rejects.toThrow('vacío o incompleto');
    expect(fallo.calls).toHaveLength(1);
  });

  it('preserva la cancelación del proceso y no la convierte en error de conexión', async () => {
    const runner: Runner = async (_program, _args, options) => new Promise<Buffer>((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('proceso cancelado')), { once: true });
    });
    const app = service(runner);
    const controller = new AbortController();
    const pending = app.edgeAudio('Texto', VOICE.id, controller.signal);
    await vi.waitFor(() => expect(app.calls).toHaveLength(1));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
