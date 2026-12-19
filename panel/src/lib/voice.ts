import { edgeServerVoice } from '../../shared/voice.ts';
import { voiceApi } from '../api.ts';
import type { VoiceSession } from '../../shared/voice.ts';

export const defaults = { engine: 'piper' as 'piper' | 'edge', voice: '', edgeVoice: '', speed: 1, volume: 1 };

export function edgeVoices(): SpeechSynthesisVoice[] {
  return globalThis.speechSynthesis?.getVoices().filter(v =>
    !v.localService && v.lang.toLowerCase() === 'es-es' && v.name.startsWith('Microsoft ') && v.voiceURI
  ) ?? [];
}

// Al recargar el panel, Edge puede publicar el catálogo después de iniciar la lectura.
function selectedVoice(uri: string, signal: AbortSignal) {
  const synth = globalThis.speechSynthesis;
  const find = () => edgeVoices().find(v => v.voiceURI === uri);
  const current = find();
  if (current || !synth?.addEventListener || !uri) return current;
  return new Promise<SpeechSynthesisVoice | undefined>(resolve => {
    const finish = () => {
      clearTimeout(timeout);
      synth.removeEventListener('voiceschanged', finish);
      signal.removeEventListener('abort', finish);
      resolve(find());
    };
    const timeout = setTimeout(finish, 2500);
    synth.addEventListener('voiceschanged', finish);
    signal.addEventListener('abort', finish, { once: true });
  });
}

export function preferences(): typeof defaults {
  try {
    const p = JSON.parse(localStorage.getItem('jdev-piper') ?? '{}');
    return {
      engine: p.engine === 'edge' ? 'edge' : 'piper',
      edgeVoice: typeof p.edgeVoice === 'string' ? p.edgeVoice : '',
      voice: typeof p.voice === 'string' ? p.voice : '',
      speed: p.speed >= 0.5 && p.speed <= 2 ? Number(p.speed) : 1,
      volume: p.volume >= 0 && p.volume <= 1 ? Number(p.volume) : 1,
    };
  } catch { return defaults; }
}

type Job = { key: string; session?: VoiceSession; turn?: string; fail: (message: string) => void };

export class VoiceQueue {
  private pending: (Job & { engine: typeof defaults.engine })[] = [];
  private speech?: { synth: SpeechSynthesis; start: () => void; started: boolean };
  private generation = 0;

  reset() {
    this.generation++;
    for (const watcher of this.watching.values()) watcher.abort();
    this.watching.clear();
    this.pending = [];
    this.loading.clear();
    this.errors.clear();
    this.active?.controller.abort();
    this.changed();
  }

  private watching = new Map<string, AbortController>();
  private errors = new Map<string, string>();
  private loading = new Set<string>();

  automatic(key: string) { return this.watching.has(key); }
  error(key: string) { return this.errors.get(key) ?? ''; }
  fetching(key: string) { return this.loading.has(key); }
  private report(key: string, message: string) {
    if (message) this.errors.set(key, message);
    else this.errors.delete(key);
    this.changed();
  }

  close(key: string) {
    this.watching.get(key)?.abort();
    this.watching.delete(key);
    this.errors.delete(key);
    this.loading.delete(key);
    this.stop(key);
  }

  async read(session: VoiceSession, automatic: boolean) {
    const key = session.name + ':' + session.created;
    const prefs = preferences();
    const generation = this.generation;
    if (!(prefs.engine === 'edge' ? prefs.edgeVoice : prefs.voice)) {
      this.report(key, 'Elige una voz en Ajustes → Lectura en voz alta.');
      return;
    }
    const fail = (message: string) => this.report(key, message);
    const controller = new AbortController();
    if (automatic) this.watching.set(key, controller);
    else this.loading.add(key);
    this.report(key, '');
    let previous: string[] | undefined;
    let timer: ReturnType<typeof setTimeout>;
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    const poll = async () => {
      try {
        const ids = await voiceApi.turns(session);
        if (generation !== this.generation || controller.signal.aborted || (!automatic && !this.loading.has(key))) return;
        if (preferences().engine !== prefs.engine) { this.reset(); return; }
        if (automatic) {
          for (const turn of newTurns(previous, ids)) this.add({ key, session, turn, fail });
          previous = ids;
          timer = setTimeout(poll, 3000);
        } else {
          const turn = ids.at(-1);
          if (!turn) fail('Todavía no hay una respuesta final disponible.');
          else this.add({ key, session, turn, fail });
        }
      } catch (e) {
        if (generation !== this.generation || controller.signal.aborted || (!automatic && !this.loading.has(key))) return;
        if (automatic) this.watching.delete(key);
        fail((e as Error).message);
      } finally {
        if (!automatic && generation === this.generation) { this.loading.delete(key); this.changed(); }
      }
    };
    await poll();
  }
  private active?: { job: Job; controller: AbortController };
  private audio?: HTMLAudioElement;
  private listeners = new Set<() => void>();
  private version = 0;
  paused = false;
  blocked = false;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  snapshot = () => this.version;
  private changed() {
    this.version++;
    this.listeners.forEach(fn => fn());
  }
  isActive(key: string) { return this.active?.job.key === key; }
  has(key: string) { return this.isActive(key) || this.pending.some(job => job.key === key); }

  add(job: Job) {
    this.pending.push({ ...job, engine: preferences().engine });
    this.changed();
    void this.next();
  }

  stop(key: string) {
    this.pending = this.pending.filter(job => job.key !== key);
    if (this.isActive(key)) this.active?.controller.abort();
    this.changed();
  }

  pause() {
    this.paused = true;
    this.audio?.pause();
    if (this.speech?.started) this.speech.synth.pause();
    this.changed();
  }

  resume() {
    this.paused = this.blocked = false;
    this.changed();
    if (this.speech) {
      if (this.speech.started) this.speech.synth.resume();
      else this.speech.start();
      return;
    }
    const audio = this.audio;
    if (!audio) return;
    void audio.play().catch(e => {
      if (this.audio !== audio || this.paused) return;
      if (e.name !== 'NotAllowedError') {
        audio.onerror?.(new Event('error'));
        return;
      }
      this.paused = this.blocked = true;
      this.changed();
    });
  }

  private async speak(text: string, prefs: typeof defaults, signal: AbortSignal) {
    // Solo la voz elegida. Sin ella, el navegador podría usar su voz por defecto.
    const selection = selectedVoice(prefs.edgeVoice, signal);
    const voice = selection instanceof Promise ? await selection : selection;
    if (signal.aborted) return;
    if (!voice) throw new Error('Voz de Microsoft no disponible. Elige otra voz en Ajustes → Lectura en voz alta.');
    const synth = globalThis.speechSynthesis;
    await new Promise<void>((resolve, reject) => {
      const state = {
        synth,
        started: false,
        start: () => {
          const message = new SpeechSynthesisUtterance(text);
          message.voice = voice;
          message.lang = voice.lang;
          message.rate = prefs.speed;
          message.volume = prefs.volume;
          message.onend = () => finish();
          message.onerror = e => {
            if (signal.aborted || this.speech !== state) return;
            if (e.error === 'not-allowed') {
              state.started = false;
              this.paused = this.blocked = true;
              this.changed();
            } else finish('Edge no pudo leer el texto. Comprueba la conexión o elige otra voz.');
          };
          state.started = true;
          try {
            if (synth.paused) synth.resume();
            synth.speak(message);
          } catch { finish('No se pudo iniciar la voz de Microsoft.'); }
        },
      };
      const finish = (error?: string) => {
        signal.removeEventListener('abort', cancel);
        if (this.speech === state) this.speech = undefined;
        if (error) reject(new Error(error));
        else resolve();
      };
      const cancel = () => {
        finish();
        if (state.started) synth.cancel();
      };
      this.speech = state;
      signal.addEventListener('abort', cancel, { once: true });
      if (!this.paused) state.start();
    });
  }

  private async play(blob: Blob, signal: AbortSignal) {
    const url = URL.createObjectURL(blob);
    try {
      const audio = this.audio = new Audio(url);
      audio.playbackRate = preferences().speed;
      audio.volume = preferences().volume;
      await new Promise<void>((resolve, reject) => {
        const cancel = () => { audio.pause(); resolve(); };
        signal.addEventListener('abort', cancel, { once: true });
        audio.onended = () => { signal.removeEventListener('abort', cancel); resolve(); };
        audio.onerror = () => reject(new Error('No se pudo reproducir el audio.'));
        if (!this.paused) this.resume();
      });
    } finally {
      this.audio = undefined;
      URL.revokeObjectURL(url);
    }
  }

  private async next() {
    if (this.active) return;
    const job = this.pending.shift();
    if (!job) return;
    const controller = new AbortController();
    const { signal } = controller;
    this.active = { job, controller };
    this.changed();
    try {
      const prefs = preferences();
      if (prefs.engine !== job.engine) return;
      const serverVoice = prefs.engine === 'edge' ? edgeServerVoice(prefs.edgeVoice) : undefined;
      if (prefs.engine === 'edge' && !serverVoice) {
        if (!job.session || !job.turn) {
          await this.speak('Esta es la voz que leerá las respuestas de tus terminales.', prefs, signal);
          return;
        }
        for (let part = 0, total = 1; part < total && !signal.aborted; part++) {
          const result = await voiceApi.text(job.session, job.turn, part, signal);
          if (signal.aborted) return;
          total = result.count;
          await this.speak(result.text, prefs, signal);
        }
        return;
      }
      const voice = serverVoice?.id ?? prefs.voice;
      if (!voice) throw new Error('Elige e instala una voz en Ajustes → Lectura en voz alta.');
      for (let part = 0, total = 1; part < total && !signal.aborted; part++) {
        const request = { session: job.session, turn: job.turn, voice, part };
        const result = serverVoice
          ? await voiceApi.audio(request, signal, 'edge-audio')
          : await voiceApi.audio(request, signal);
        if (signal.aborted) break;
        total = result.count;
        await this.play(result.blob, signal);
      }
    } catch (e) {
      if (!signal.aborted) job.fail(e instanceof Error ? e.message : 'Error de reproducción.');
    } finally {
      this.active = undefined;
      this.paused = this.blocked = false;
      this.changed();
      void this.next();
    }
  }
}

export const queue = new VoiceQueue();

// Un cambio desde otra pestaña tampoco debe trasladar su cola a la nube.
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key === 'jdev-piper' || event.key === null) queue.reset();
});

// Al rotar el registro puede desaparecer el último identificador observado.
export function newTurns(previous: string[] | undefined, current: string[]) {
  if (!previous) return [];
  const last = previous.at(-1);
  if (!last) return current;
  const index = current.lastIndexOf(last);
  if (index >= 0) return current.slice(index + 1);
  return current.slice(-1);
}
