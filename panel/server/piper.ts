// Piper se instala y conserva dentro del directorio de estado del usuario.
// Ninguna ruta, argumento de programa o nombre de modelo procede de la petición.

import { spawn } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import { chmod, lstat, mkdir, mkdtemp, open, readFile, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export const PIPER_VERSION = '1.9.2';
export const PIPER_VOICES = [
  {
    id: 'es_ES-davefx-medium',
    label: 'DaveFX · español de España',
    license: 'CC0',
  },
  {
    id: 'es_ES-sharvard-medium',
    label: 'Sharvard · español de España',
    license: 'CC BY 3.0',
  },
] as const;

const MAX_TEXT_CHARS = 32_000;
const MIN_MODEL_BYTES = 1_000_000;
const MAX_MODEL_BYTES = 512 * 1024 * 1024;
const MAX_WAV_BYTES = 64 * 1024 * 1024;
const INSTALL_TIMEOUT_MS = 5 * 60_000;
const SYNTHESIS_TIMEOUT_MS = 90_000;

export type PiperVoice = (typeof PIPER_VOICES)[number];
export type PiperStatus = {
  installed: boolean;
  voices: Array<{ id: string; label: string; license: string; installed: boolean }>;
};

type CommandResult = { stdout: string };
type CommandOptions = { timeoutMs: number; signal?: AbortSignal; input?: string };
type CommandRunner = (program: string, args: string[], options: CommandOptions) => Promise<CommandResult>;

export type PiperServiceOptions = {
  /** Directorio administrado por el panel. Se acepta para aislar las pruebas. */
  dataDir: string;
  /** Python del sistema, usado solo para crear el entorno virtual. */
  systemPython?: string;
  /** Ejecutor de procesos. La interfaz permite probar la lógica sin instalar Piper. */
  runCommand?: CommandRunner;
};

export class PiperError extends Error {
  constructor(message: string, name = 'PiperError') {
    super(message);
    this.name = name;
  }
}

function abortError(): Error {
  return new PiperError('La lectura se ha cancelado.', 'AbortError');
}

function runCommand(program: string, args: string[], options: CommandOptions): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(abortError());
      return;
    }

    const env = { ...process.env };
    delete env.PYTHONPATH;
    delete env.PYTHONHOME;
    delete env.VIRTUAL_ENV;
    env.PYTHONNOUSERSITE = '1';

    let child;
    try {
      child = spawn(program, args, {
        env,
        shell: false,
        windowsHide: true,
        stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'],
      });
    } catch {
      reject(new PiperError('No se pudo iniciar Piper. Comprueba su instalación.'));
      return;
    }

    let stdout = '';
    let timedOut = false;
    let cancelled = false;
    let settled = false;
    const finish = (error?: Error, result?: CommandResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(result ?? { stdout: '' });
    };
    const kill = () => {
      try {
        child.kill('SIGKILL');
      } catch {
        // El proceso puede haber terminado justo antes de cancelar.
      }
    };
    const onAbort = () => {
      cancelled = true;
      kill();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, options.timeoutMs);
    options.signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      // Solo se retiene la pequeña salida necesaria para consultar la versión.
      if (stdout.length < 4096) stdout += chunk.slice(0, 4096 - stdout.length);
    });
    child.on('error', () => finish(new PiperError('No se pudo iniciar Piper. Comprueba que Python está disponible.')));
    child.stdin?.on('error', () => {});
    if (options.input !== undefined) child.stdin?.end(options.input, 'utf8');
    child.on('close', (code: number | null) => {
      if (cancelled) return finish(abortError());
      if (timedOut) return finish(new PiperError('Piper ha tardado demasiado. Puedes volver a intentarlo.'));
      if (code !== 0) return finish(new PiperError('Piper no ha podido completar la operación. Puedes volver a intentarlo.'));
      finish(undefined, { stdout });
    });
  });
}

function isVoiceId(value: string): value is PiperVoice['id'] {
  return PIPER_VOICES.some((voice) => voice.id === value);
}

function voicePath(dataDir: string): string {
  return join(dataDir, 'voices');
}

function voiceModelPath(dataDir: string, voice: PiperVoice['id']): string {
  return join(voicePath(dataDir), `${voice}.onnx`);
}

function voiceConfigPath(dataDir: string, voice: PiperVoice['id']): string {
  return join(voicePath(dataDir), `${voice}.onnx.json`);
}

async function fileInfo(path: string): Promise<{ size: number; regular: boolean } | null> {
  try {
    const info = await lstat(path);
    return { size: info.size, regular: info.isFile() && !info.isSymbolicLink() };
  } catch {
    return null;
  }
}

async function validVoiceFiles(dataDir: string, voice: PiperVoice['id']): Promise<boolean> {
  const [model, config] = await Promise.all([
    fileInfo(voiceModelPath(dataDir, voice)),
    fileInfo(voiceConfigPath(dataDir, voice)),
  ]);
  if (!model?.regular || model.size < MIN_MODEL_BYTES || model.size > MAX_MODEL_BYTES || !config?.regular || config.size > 256 * 1024) return false;

  let handle;
  try {
    handle = await open(voiceConfigPath(dataDir, voice), fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW | fsConstants.O_NONBLOCK);
    const info = await handle.stat();
    if (!info.isFile() || info.size > 256 * 1024) return false;
    const configData: unknown = JSON.parse(await handle.readFile('utf8'));
    if (typeof configData !== 'object' || configData === null || Array.isArray(configData)) return false;
    const audio = (configData as Record<string, unknown>).audio;
    if (typeof audio !== 'object' || audio === null || Array.isArray(audio)) return false;
    return Number.isInteger((audio as Record<string, unknown>).sample_rate)
      && Number((audio as Record<string, unknown>).sample_rate) > 0;
  } catch {
    return false;
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function assertManagedDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new PiperError('El directorio de Piper no es seguro. Revisa la configuración del panel.');
  }
  await chmod(path, 0o700).catch(() => {});
}

async function executableFile(path: string): Promise<boolean> {
  try {
    const info = await stat(path);
    return info.isFile() && (info.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

async function isManagedDirectory(path: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    return info.isDirectory() && !info.isSymbolicLink();
  } catch {
    return false;
  }
}

export function createPiperService(options: PiperServiceOptions) {
  const { dataDir, systemPython = 'python3', runCommand: run = runCommand } = options;
  const venvDir = join(dataDir, 'venv');
  const python = join(venvDir, 'bin', 'python3');
  let installTail: Promise<void> = Promise.resolve();

  async function piperStatus(): Promise<PiperStatus> {
    const installed = await isManagedDirectory(dataDir)
      && await isManagedDirectory(venvDir)
      && await executableFile(python)
      && (await run(python, ['-I', '-c', 'import importlib.metadata; print(importlib.metadata.version("piper-tts"))'], { timeoutMs: 15_000 }).then((result) => result.stdout.trim() === PIPER_VERSION).catch(() => false));
    const voices = await Promise.all(PIPER_VOICES.map(async (voice) => ({
      id: voice.id,
      label: voice.label,
      license: voice.license,
      installed: installed && await validVoiceFiles(dataDir, voice.id),
    })));
    return { installed, voices };
  }

  async function installVoice(voice: PiperVoice['id']): Promise<void> {
    await assertManagedDirectory(dataDir);
    const status = await piperStatus();
    if (!status.installed) {
      await assertManagedDirectory(venvDir);
      // En Ubuntu/WSL puede estar disponible venv sin ensurepip. En ese caso
      // uv instala las ruedas directamente en el mismo entorno, sin sudo.
      const withPip = await run(systemPython, ['-I', '-m', 'venv', venvDir], { timeoutMs: 60_000 })
        .then(() => true, () => false);
      if (!withPip) {
        try {
          await run(systemPython, ['-I', '-m', 'venv', '--without-pip', venvDir], { timeoutMs: 60_000 });
          await run('uv', ['--version'], { timeoutMs: 5000 });
        } catch {
          throw new PiperError('No se pudo preparar el entorno de Piper. Comprueba que tienes Python 3 con venv y ensurepip o con uv disponible en el panel.');
        }
      }
      if (!await executableFile(python)) {
        throw new PiperError('Python no ha creado el entorno virtual. Comprueba que tienes Python 3 instalado.');
      }
      const args = withPip
        ? ['-I', '-m', 'pip', '--isolated', 'install', '--disable-pip-version-check', '--no-input', '--only-binary=:all:', '--index-url']
        : ['--no-config', 'pip', 'install', '--python', python, '--only-binary', ':all:', '--default-index'];
      try {
        await run(withPip ? python : 'uv', [
          ...args, 'https://pypi.org/simple', `piper-tts==${PIPER_VERSION}`,
        ], { timeoutMs: INSTALL_TIMEOUT_MS });
      } catch {
        throw new PiperError('No se pudo instalar Piper desde PyPI. Comprueba la conexión y la compatibilidad de tu versión de Python.');
      }
      const version = await run(python, ['-I', '-c', 'import importlib.metadata; print(importlib.metadata.version("piper-tts"))'], { timeoutMs: 15_000 });
      if (version.stdout.trim() !== PIPER_VERSION) {
        throw new PiperError('La versión instalada de Piper no coincide con la versión verificada.');
      }
    }

    if (await validVoiceFiles(dataDir, voice)) return;
    const voicesDir = voicePath(dataDir);
    await assertManagedDirectory(voicesDir);
    const stagingRoot = await mkdtemp(join(dataDir, `.descarga-${voice}-`));
    const stagingVoicesDir = voicePath(stagingRoot);
    try {
      await chmod(stagingRoot, 0o700).catch(() => {});
      await mkdir(stagingVoicesDir, { mode: 0o700 });
      try {
        await run(python, [
          '-I', '-m', 'piper_tts.download_voices', '--data-dir', stagingVoicesDir, voice,
        ], { timeoutMs: INSTALL_TIMEOUT_MS });
      } catch {
        throw new PiperError('No se pudo descargar la voz de Hugging Face. Comprueba la conexión y vuelve a intentarlo.');
      }
      if (!await validVoiceFiles(stagingRoot, voice)) {
        throw new PiperError('La descarga de la voz no se ha podido verificar. Puedes volver a intentarlo.');
      }
      await rename(voiceModelPath(stagingRoot, voice), voiceModelPath(dataDir, voice));
      await rename(voiceConfigPath(stagingRoot, voice), voiceConfigPath(dataDir, voice));
    } finally {
      await rm(stagingRoot, { recursive: true, force: true }).catch(() => {});
    }
  }

  function installPiper(voice: string): Promise<void> {
    if (!isVoiceId(voice)) return Promise.reject(new PiperError('La voz elegida no está disponible.'));
    const job = installTail.then(() => installVoice(voice));
    installTail = job.catch(() => {});
    return job;
  }

  async function synthesize(text: string, voice: string, signal: AbortSignal): Promise<Buffer> {
    if (!isVoiceId(voice)) throw new PiperError('La voz elegida no está disponible.');
    if (signal.aborted) throw abortError();
    const texto = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!texto) throw new PiperError('No hay texto para leer.');
    if (texto.length > MAX_TEXT_CHARS) throw new PiperError('El texto supera el límite de lectura.');
    const status = await piperStatus();
    if (!status.installed) throw new PiperError('Piper no está instalado. Instálalo desde Ajustes.');
    if (!await validVoiceFiles(dataDir, voice)) throw new PiperError('La voz no está instalada. Instálala desde Ajustes.');

    const tempDir = await mkdtemp(join(dataDir, 'lectura-'));
    try {
      await chmod(tempDir, 0o700).catch(() => {});
      const outputPath = join(tempDir, 'audio.wav');
      await run(python, [
        '-I', '-c', [
          'import sys, wave',
          'from piper_tts import PiperVoice',
          'voice = PiperVoice.load(sys.argv[1])',
          'with wave.open(sys.argv[2], "wb") as output:',
          '    voice.synthesize_wav(sys.stdin.read(), output)',
        ].join('\n'), voiceModelPath(dataDir, voice), outputPath,
      ], { timeoutMs: SYNTHESIS_TIMEOUT_MS, signal, input: `${texto}\n` });

      let outputInfo;
      try {
        outputInfo = await lstat(outputPath);
      } catch {
        throw new PiperError('Piper no ha generado un archivo de audio válido.');
      }
      if (!outputInfo.isFile() || outputInfo.isSymbolicLink() || outputInfo.size < 44 || outputInfo.size > MAX_WAV_BYTES) {
        throw new PiperError('Piper no ha generado un archivo de audio válido.');
      }
      const audio = await readFile(outputPath);
      if (audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') {
        throw new PiperError('Piper no ha generado un archivo WAV válido.');
      }
      return audio;
    } finally {
      await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  return { piperStatus, installPiper, synthesize };
}

function defaultPiperDir(): string {
  const configuredStateHome = process.env.XDG_STATE_HOME;
  const stateHome = configuredStateHome && isAbsolute(configuredStateHome)
    ? configuredStateHome
    : join(homedir(), '.local', 'state');
  return join(stateHome, 'jdev-ai', 'piper');
}

const piper = createPiperService({ dataDir: defaultPiperDir() });

export const piperStatus = piper.piperStatus;
export const installPiper = piper.installPiper;
export const synthesize = piper.synthesize;

