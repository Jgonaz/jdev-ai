// Adaptador opcional para las voces online de Edge. La prosa llega por stdin,
// la salida de diagnóstico se descarta y el MP3 se devuelve sin persistirlo.

import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { EDGE_VOICES } from '../shared/voice.ts';

const EDGE_TTS_VERSION = '7.4.2';
const MAX_TEXT_CHARS = 32_000;
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const SYNTHESIS_TIMEOUT_MS = 90_000;

type CommandOptions = {
  input: string;
  signal: AbortSignal;
  timeoutMs: number;
  maxOutputBytes: number;
};
type CommandRunner = (program: string, args: string[], options: CommandOptions) => Promise<Buffer>;

export type EdgeSpeechOptions = {
  /** Ejecutable resuelto de forma independiente, para probar sin llamar a uvx. */
  resolveUvx?: () => Promise<string>;
  /** Ejecutor sustituible para pruebas sin red. */
  runCommand?: CommandRunner;
};

export class EdgeSpeechError extends Error {
  constructor(message: string, name = 'EdgeSpeechError') {
    super(message);
    this.name = name;
  }
}

function isMp3(audio: Buffer): boolean {
  return audio.subarray(0, 3).toString('ascii') === 'ID3'
    || (audio.length >= 2 && audio[0] === 0xff && (audio[1]! & 0xe0) === 0xe0);
}

function abortError(): Error {
  return new EdgeSpeechError('La lectura se ha cancelado.', 'AbortError');
}

async function findUvx(): Promise<string> {
  const paths = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  paths.push(join(homedir(), '.local', 'bin'));
  for (const dir of paths) {
    const candidate = join(dir, 'uvx');
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Continúa con el resto del PATH y la ubicación habitual de uv.
    }
  }
  throw new EdgeSpeechError('No se encuentra uvx en el PATH del panel.');
}

function runCommand(program: string, args: string[], options: CommandOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (options.signal.aborted) {
      reject(abortError());
      return;
    }

    let child;
    try {
      child = spawn(program, args, {
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['pipe', 'pipe', 'ignore'],
        env: { ...process.env, PYTHONNOUSERSITE: '1' },
      });
    } catch {
      reject(new EdgeSpeechError('No se pudo iniciar el servicio de voz de Edge.'));
      return;
    }

    const audio: Buffer[] = [];
    let bytes = 0;
    let timedOut = false;
    let cancelled = false;
    let tooLarge = false;
    let settled = false;
    let forceKill: ReturnType<typeof setTimeout> | undefined;

    const finish = (error?: Error, result?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (forceKill) clearTimeout(forceKill);
      options.signal.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(result ?? Buffer.alloc(0));
    };

    const signalProcess = (signal: NodeJS.Signals) => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch {
        // El proceso o su grupo puede haber acabado entre comprobación y señal.
      }
    };
    const terminate = () => {
      signalProcess('SIGTERM');
      forceKill = setTimeout(() => signalProcess('SIGKILL'), 750);
      forceKill.unref?.();
    };
    const onAbort = () => {
      cancelled = true;
      terminate();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, options.timeoutMs);
    options.signal.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk: Buffer) => {
      if (tooLarge) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > options.maxOutputBytes) {
        tooLarge = true;
        audio.length = 0;
        terminate();
        return;
      }
      audio.push(buffer);
    });
    child.stdin?.on('error', () => {});
    child.on('error', () => finish(new EdgeSpeechError('No se pudo ejecutar uvx. Comprueba que está instalado.')));
    child.stdin?.end(options.input, 'utf8');
    child.on('close', (code: number | null) => {
      if (cancelled) return finish(abortError());
      if (timedOut) return finish(new EdgeSpeechError('La voz de Edge ha tardado demasiado. Vuelve a intentarlo.'));
      if (tooLarge) return finish(new EdgeSpeechError('El audio generado supera el tamaño permitido.'));
      if (code !== 0) return finish(new EdgeSpeechError('Microsoft Edge no pudo generar la voz. Comprueba la conexión e inténtalo de nuevo.'));
      finish(undefined, Buffer.concat(audio, bytes));
    });
  });
}

export function createEdgeSpeechService(options: EdgeSpeechOptions = {}) {
  const resolveUvx = options.resolveUvx ?? findUvx;
  const run = options.runCommand ?? runCommand;

  async function edgeAudio(text: string, voice: string, signal: AbortSignal): Promise<Buffer> {
    if (!EDGE_VOICES.some((candidate) => candidate.id === voice)) {
      throw new EdgeSpeechError('La voz online elegida no está disponible.');
    }
    if (signal.aborted) throw abortError();
    const spoken = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!spoken) throw new EdgeSpeechError('No hay texto para leer.');
    if (spoken.length > MAX_TEXT_CHARS) throw new EdgeSpeechError('El texto supera el límite de lectura.');

    const uvx = await resolveUvx();
    if (signal.aborted) throw abortError();
    const args = [
      '--no-config',
      `edge-tts==${EDGE_TTS_VERSION}`,
      '--voice', voice,
      '--file', '-',
      '--write-media', '-',
      '--no-progress',
    ];
    let audio: Buffer;
    try {
      audio = await run(uvx, args, {
        input: `${spoken}\n`,
        signal,
        timeoutMs: SYNTHESIS_TIMEOUT_MS,
        maxOutputBytes: MAX_AUDIO_BYTES,
      });
    } catch (error) {
      if (signal.aborted) throw abortError();
      if (error instanceof EdgeSpeechError) throw error;
      throw new EdgeSpeechError('Microsoft Edge no pudo generar la voz. Comprueba la conexión e inténtalo de nuevo.');
    }
    if (signal.aborted) throw abortError();
    if (audio.length > MAX_AUDIO_BYTES) throw new EdgeSpeechError('El audio generado supera el tamaño permitido.');
    if (audio.length < 128 || !isMp3(audio)) throw new EdgeSpeechError('Microsoft Edge devolvió un audio vacío o incompleto.');
    return audio;
  }

  return { edgeAudio };
}

export const edgeAudio = createEdgeSpeechService().edgeAudio;
