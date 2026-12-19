import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createPiperService, PIPER_VERSION, PIPER_VOICES } from './piper.ts';

const VOICE = PIPER_VOICES[0]!.id;
const directorios: string[] = [];

async function directorioTemporal(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'jdev-piper-test-'));
  directorios.push(path);
  return join(path, 'piper');
}

afterEach(async () => {
  await Promise.all(directorios.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function audioWav(): Buffer {
  const audio = Buffer.alloc(44);
  audio.write('RIFF', 0, 'ascii');
  audio.writeUInt32LE(36, 4);
  audio.write('WAVE', 8, 'ascii');
  audio.write('fmt ', 12, 'ascii');
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(22050, 24);
  audio.writeUInt32LE(44100, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write('data', 36, 'ascii');
  audio.writeUInt32LE(0, 40);
  return audio;
}

function fakeRunner(dataDir: string, opciones: { fallaDescarga?: boolean; sinPip?: boolean; sinUv?: boolean } = {}) {
  const llamadas: Array<{ program: string; args: string[]; input?: string }> = [];
  const python = join(dataDir, 'venv', 'bin', 'python3');
  const runner = async (program: string, args: string[], command: { input?: string }) => {
    llamadas.push({ program, args, input: command.input });
    if (program === 'uv' && args[0] === '--version' && !opciones.sinUv) return { stdout: 'uv' };
    if (args[0] === '-I' && args[1] === '-m' && args[2] === 'venv') {
      if (opciones.sinPip && !args.includes('--without-pip')) throw new Error('No module named ensurepip');
      await mkdir(join(args.at(-1)!, 'bin'), { recursive: true });
      await writeFile(python, '#!/bin/sh\n', { mode: 0o700 });
      await chmod(python, 0o700);
      return { stdout: '' };
    }
    if (args[0] === '-I' && args[1] === '-c' && args[2]?.includes('importlib.metadata')) {
      return { stdout: `${PIPER_VERSION}\n` };
    }
    if (args.includes(`piper-tts==${PIPER_VERSION}`)) return { stdout: '' };
    if (args.includes('piper_tts.download_voices')) {
      const target = args[args.indexOf('--data-dir') + 1]!;
      const voice = args.at(-1)!;
      await mkdir(target, { recursive: true });
      await writeFile(join(target, `${voice}.onnx`), Buffer.alloc(1_000_001, 4));
      if (!opciones.fallaDescarga) {
        await writeFile(join(target, `${voice}.onnx.json`), JSON.stringify({ audio: { sample_rate: 22050 } }));
      }
      return { stdout: '' };
    }
    if (args[0] === '-I' && args[1] === '-c' && args[2]?.includes('PiperVoice.load')) {
      await writeFile(args[4]!, audioWav());
      return { stdout: '' };
    }
    throw new Error(`Llamada de Piper inesperada: ${args.slice(0, 3).join(' ')}`);
  };
  return { runner, llamadas };
}

describe('servicio local de Piper', () => {
  it('informa que está apagado sin crear archivos ni buscar voces', async () => {
    const dataDir = await directorioTemporal();
    const { runner, llamadas } = fakeRunner(dataDir);
    const servicio = createPiperService({ dataDir, runCommand: runner });

    const status = await servicio.piperStatus();

    expect(status.installed).toBe(false);
    expect(status.voices).toHaveLength(2);
    expect(status.voices.every((voice) => !voice.installed)).toBe(true);
    expect(llamadas).toEqual([]);
  });

  it('instala solo voces conocidas, valida el modelo descargado y limpia el staging', async () => {
    const dataDir = await directorioTemporal();
    const { runner, llamadas } = fakeRunner(dataDir);
    const servicio = createPiperService({ dataDir, runCommand: runner });

    await expect(servicio.installPiper('../otra-ruta')).rejects.toThrow('no está disponible');
    expect(llamadas).toEqual([]);
    await servicio.installPiper(VOICE);

    const status = await servicio.piperStatus();
    expect(status.installed).toBe(true);
    expect(status.voices.find((voice) => voice.id === VOICE)?.installed).toBe(true);
    expect(status.voices.find((voice) => voice.id !== VOICE)?.installed).toBe(false);
    expect(llamadas[0]?.args).toEqual(['-I', '-m', 'venv', join(dataDir, 'venv')]);
    expect(llamadas.some(({ args }) => args.includes(`piper-tts==${PIPER_VERSION}`) && args.includes('--isolated'))).toBe(true);
    expect(llamadas.some(({ args }) => args.includes('piper_tts.download_voices') && args.includes('-I'))).toBe(true);
    const files = await readdir(join(dataDir, 'voices'));
    expect(files.sort()).toEqual([`${VOICE}.onnx`, `${VOICE}.onnx.json`]);
  });

  it('recupera un entorno sin ensurepip mediante uv y limita la instalación al Python de Piper', async () => {
    const dataDir = await directorioTemporal();
    const { runner, llamadas } = fakeRunner(dataDir, { sinPip: true });
    const servicio = createPiperService({ dataDir, runCommand: runner });
    await servicio.installPiper(VOICE);
    const install = llamadas.find(c => c.program === 'uv' && c.args.includes('install'));
    expect(install?.args).toContain(join(dataDir, 'venv', 'bin', 'python3'));
    expect((await servicio.piperStatus()).voices[0]?.installed).toBe(true);
  });

  it('explica el requisito ausente si tampoco hay uv', async () => {
    const dataDir = await directorioTemporal();
    const { runner } = fakeRunner(dataDir, { sinPip: true, sinUv: true });
    const servicio = createPiperService({ dataDir, runCommand: runner });
    await expect(servicio.installPiper(VOICE)).rejects.toThrow('ensurepip');
  });

  it('elimina una descarga parcial y conserva el error general', async () => {
    const dataDir = await directorioTemporal();
    const { runner } = fakeRunner(dataDir, { fallaDescarga: true });
    const servicio = createPiperService({ dataDir, runCommand: runner });

    await expect(servicio.installPiper(VOICE)).rejects.toThrow('no se ha podido verificar');
    expect(await readdir(join(dataDir, 'voices'))).toEqual([]);
    expect((await readdir(dataDir)).filter((name) => name.startsWith('.descarga-'))).toEqual([]);
  });

  it('pasa el texto por stdin y devuelve WAV sin conservar temporales', async () => {
    const dataDir = await directorioTemporal();
    const { runner, llamadas } = fakeRunner(dataDir);
    const servicio = createPiperService({ dataDir, runCommand: runner });
    await servicio.installPiper(VOICE);

    const texto = 'Respuesta con información privada.';
    const audio = await servicio.synthesize(texto, VOICE, new AbortController().signal);

    expect(audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    const sintetizar = llamadas.find(({ args }) => args[2]?.includes('PiperVoice.load'));
    expect(sintetizar?.input).toBe(`${texto}\n`);
    expect(sintetizar?.args).not.toContain(texto);
    expect((await readdir(dataDir)).filter((name) => name.startsWith('lectura-'))).toEqual([]);
  });

  it('rechaza la síntesis cancelada antes de iniciar Piper', async () => {
    const dataDir = await directorioTemporal();
    const { runner, llamadas } = fakeRunner(dataDir);
    const servicio = createPiperService({ dataDir, runCommand: runner });
    const controller = new AbortController();
    controller.abort();

    await expect(servicio.synthesize('Hola', VOICE, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(llamadas).toEqual([]);
  });
});
