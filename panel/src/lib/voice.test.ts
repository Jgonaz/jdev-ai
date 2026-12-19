import { afterEach, expect, it, vi } from 'vitest';
import { edgeVoices, newTurns, preferences, VoiceQueue } from './voice.ts';
import { voiceApi } from '../api.ts';

vi.mock('../api.ts', () => ({ voiceApi: { text: vi.fn(), turns: vi.fn(), audio: vi.fn(async () => ({ blob: new Blob(['wav']), count: 1 })) } }));

class FakeAudio {
  play = vi.fn(async () => {});
  pause = vi.fn();
  onended?: () => void;
  constructor() { players.push(this); }
}
const players: FakeAudio[] = [];
function setup() {
  vi.stubGlobal('localStorage', { getItem: () => '{"voice":"demo"}' });
  vi.stubGlobal('Audio', FakeAudio);
  return new VoiceQueue();
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  players.length = 0;
});

it('omite el historial inicial y los turnos ya leídos', () => {
  expect(newTurns(undefined, ['a'])).toEqual([]);
  expect(newTurns(['a'], ['a'])).toEqual([]);
  expect(newTurns(['a'], ['a', 'b', 'c'])).toEqual(['b', 'c']);
  expect(newTurns([], ['a'])).toEqual(['a']);
});

it('pausa la cola, reanuda y al cerrar descarta solo la terminal afectada', async () => {
  const q = setup();
  const fail = vi.fn();
  q.add({ key: 'a', fail });
  await vi.waitFor(() => expect(players.length).toBe(1));
  q.pause();
  q.add({ key: 'a', fail });
  q.add({ key: 'b', fail });
  expect(voiceApi.audio).toHaveBeenCalledTimes(1);
  expect(players[0]!.pause).toHaveBeenCalled();
  q.resume();
  expect(players[0]!.play).toHaveBeenCalledTimes(2);
  q.stop('a');
  await vi.waitFor(() => expect(players.length).toBe(2));
  expect(q.isActive('b')).toBe(true);
  players[1]!.onended!();
  await vi.waitFor(() => expect(q.has('b')).toBe(false));
  expect(fail).not.toHaveBeenCalled();
});

it('permite desbloquear el audio con un gesto', async () => {
  const q = setup();
  vi.stubGlobal('Audio', class extends FakeAudio {
    constructor() {
      super();
      this.play.mockRejectedValueOnce(new DOMException('Gesto', 'NotAllowedError'));
    }
  });
  q.add({ key: 'a', fail: vi.fn() });
  await vi.waitFor(() => expect(q.blocked).toBe(true));
  q.resume();
  expect(players[0]!.play).toHaveBeenCalledTimes(2);
  expect(q.blocked).toBe(false);
  q.stop('a');
});

it('solo encola el turno nuevo y deja de consultar al cerrar la pestaña', async () => {
  vi.useFakeTimers();
  const q = setup();
  const session = { name: 'jdev-demo-1', created: 12 };
  const key = session.name + ':12';
  try {
    vi.mocked(voiceApi.turns).mockResolvedValueOnce(['anterior']).mockResolvedValue(['anterior', 'nuevo']);
    await q.read(session, true);
    expect(voiceApi.audio).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6000);
    expect(voiceApi.audio).toHaveBeenCalledTimes(1);
    expect(voiceApi.audio).toHaveBeenCalledWith(expect.objectContaining({ session, turn: 'nuevo' }), expect.anything());
    q.close(key);
    await vi.advanceTimersByTimeAsync(9000);
    expect(voiceApi.turns).toHaveBeenCalledTimes(3);
    expect(q.has(key)).toBe(false);
  } finally { q.close(key); vi.useRealTimers(); }
});

function setupEdge() {
  const q = setup();
  const voice = { name: 'Microsoft Elvira Online (Natural)', voiceURI: 'elvira', lang: 'es-ES', localService: false };
  const synth = {
    speak: vi.fn<(u: SpeechSynthesisUtterance) => void>(),
    pause: vi.fn(), resume: vi.fn(), cancel: vi.fn(),
    getVoices: vi.fn(() => [voice, { ...voice, localService: true }, { ...voice, lang: 'es-MX' }, { ...voice, name: 'Otro' }]),
  };
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ engine: 'edge', edgeVoice: 'elvira', speed: 1.2, volume: 0.6 }) });
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    text: string;
    constructor(text: string) { this.text = text; }
  });
  return { q, voice, synth };
}

it('mantiene Piper para los ajustes previos y solo lista voces online de Microsoft de España', () => {
  setup();
  expect(preferences()).toMatchObject({ engine: 'piper', voice: 'demo', edgeVoice: '' });
  expect(edgeVoices()).toEqual([]);
  const { voice } = setupEdge();
  expect(edgeVoices()).toEqual([voice]);
});

it('prueba la voz elegida sin solicitar texto de ninguna sesión y permite desbloquearla', () => {
  const { q, voice, synth } = setupEdge();
  q.add({ key: 'preview', fail: vi.fn() });
  const first = synth.speak.mock.calls[0]![0];
  expect(first).toMatchObject({ voice, lang: 'es-ES', rate: 1.2, volume: 0.6 });
  expect(voiceApi.text).not.toHaveBeenCalled();
  first.onerror!({ error: 'not-allowed' } as SpeechSynthesisErrorEvent);
  expect(q.blocked).toBe(true);
  q.resume();
  expect(synth.speak).toHaveBeenCalledTimes(2);
  q.stop('preview');
  expect(synth.cancel).toHaveBeenCalledOnce();
});

it('lee los fragmentos en orden, pausa y cancela las lecturas pendientes al cambiar de motor', async () => {
  const { q, synth } = setupEdge();
  const session = { name: 'jdev-x-1', created: 1 };
  vi.mocked(voiceApi.text).mockResolvedValueOnce({ text: 'Primero', count: 2 }).mockResolvedValueOnce({ text: 'Segundo', count: 2 });
  const job = { key: 'a', session, turn: 't', fail: vi.fn() };
  q.add(job);
  q.add(job);
  await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledOnce());
  q.pause();
  expect(synth.pause).toHaveBeenCalledOnce();
  q.resume();
  expect(synth.resume).toHaveBeenCalledOnce();
  synth.speak.mock.calls[0]![0].onend!({} as SpeechSynthesisEvent);
  await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(2));
  expect(synth.speak.mock.calls[1]![0].text).toBe('Segundo');
  q.reset();
  await vi.waitFor(() => expect(q.has('a')).toBe(false));
  expect(synth.cancel).toHaveBeenCalledOnce();
  expect(voiceApi.audio).not.toHaveBeenCalled();
  expect(voiceApi.text).toHaveBeenCalledTimes(2);
});

it('rechaza una voz retirada sin recurrir a la voz predeterminada', async () => {
  const { q, synth } = setupEdge();
  synth.getVoices.mockReturnValue([]);
  const fail = vi.fn();
  q.add({ key: 'preview', fail });
  await vi.waitFor(() => expect(fail).toHaveBeenCalledWith(expect.stringContaining('no disponible')));
  expect(synth.speak).not.toHaveBeenCalled();
});

it('espera al catálogo de Edge al recargar y cancela la espera si se vuelve a Piper', async () => {
  const { q, synth, voice } = setupEdge();
  const events = new EventTarget();
  Object.assign(synth, {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
  const fail = vi.fn();
  synth.getVoices.mockReturnValue([]);
  q.add({ key: 'preview', fail });
  q.reset();
  await vi.waitFor(() => expect(q.has('preview')).toBe(false));
  expect(synth.speak).not.toHaveBeenCalled();
  q.add({ key: 'preview', fail });
  synth.getVoices.mockReturnValue([voice]);
  events.dispatchEvent(new Event('voiceschanged'));
  await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledOnce());
  expect(fail).not.toHaveBeenCalled();
  q.reset();
});

it('reproduce desde el servidor sin API de voz del navegador y mantiene la pausa y la parada', async () => {
  const q = setup();
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ engine: 'edge', edgeVoice: 'server:es-ES-XimenaNeural' }) });
  const session = { name: 'jdev-demo-1', created: 12 };
  const fail = vi.fn();
  q.add({ key: 'demo', session, turn: 't', fail });
  await vi.waitFor(() => expect(players.length).toBe(1));
  expect(voiceApi.audio).toHaveBeenCalledWith({ voice: 'es-ES-XimenaNeural', session, turn: 't', part: 0 }, expect.anything(), 'edge-audio');
  expect(voiceApi.text).not.toHaveBeenCalled();
  q.pause();
  expect(players[0]!.pause).toHaveBeenCalled();
  q.stop('demo');
  await vi.waitFor(() => expect(q.has('demo')).toBe(false));
  expect(fail).not.toHaveBeenCalled();
});
