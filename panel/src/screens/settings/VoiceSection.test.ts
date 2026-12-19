// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceSection } from './VoiceSection.tsx';

const mocks = vi.hoisted(() => ({
  prefs: { engine: 'piper' as 'piper' | 'edge', voice: 'es_ES-davefx-medium', edgeVoice: '', speed: 1, volume: 1 },
  available: [] as { voiceURI: string; name: string; lang: string; localService: boolean }[],
  edgeVoices: vi.fn(() => mocks.available),
  reset: vi.fn(), stop: vi.fn(), resume: vi.fn(), has: vi.fn(() => false), isActive: vi.fn(() => false),
  add: vi.fn(), subscribe: vi.fn(() => () => {}), snapshot: vi.fn(() => 0),
  status: vi.fn(async () => ({ installed: true, voices: [{ id: 'es_ES-davefx-medium', label: 'DaveFX · español de España', license: 'CC0', installed: true }] })),
  install: vi.fn(),
}));

vi.mock('../../api.ts', () => ({ voiceApi: { status: mocks.status, install: mocks.install } }));
vi.mock('../../lib/voice.ts', () => ({
  preferences: () => ({ ...mocks.prefs }),
  edgeVoices: mocks.edgeVoices,
  queue: {
    reset: mocks.reset, stop: mocks.stop, resume: mocks.resume, has: mocks.has, isActive: mocks.isActive,
    add: mocks.add, subscribe: mocks.subscribe, snapshot: mocks.snapshot, blocked: false,
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;
let synthesis: EventTarget;

function changeSelect(label: string, value: string) {
  const select = [...container.querySelectorAll('select')].find(el => el.labels?.[0]?.textContent === label);
  if (!select) throw new Error(`No se encuentra el selector «${label}».`);
  select.value = value;
  act(() => { select.dispatchEvent(new Event('change', { bubbles: true })); });
}

async function mount() {
  await act(async () => {
    root.render(createElement(VoiceSection));
    await Promise.resolve();
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  mocks.prefs = { engine: 'piper', voice: 'es_ES-davefx-medium', edgeVoice: '', speed: 1, volume: 1 };
  mocks.edgeVoices.mockClear();
  mocks.available = [
    { voiceURI: 'edge-elvira', name: 'Microsoft Elvira Online (Natural) - Spanish (Spain)', lang: 'es-ES', localService: false },
    { voiceURI: 'edge-alvaro', name: 'Microsoft Álvaro Online (Natural) - Spanish (Spain)', lang: 'es-ES', localService: false },
  ];
  mocks.reset.mockClear();
  mocks.stop.mockClear();
  mocks.add.mockClear();
  mocks.install.mockClear();
  mocks.status.mockClear();
  synthesis = new EventTarget();
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synthesis });
  vi.stubGlobal('localStorage', window.localStorage);
  localStorage.clear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  Reflect.deleteProperty(window, 'speechSynthesis');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Ajustes de lectura en voz alta', () => {
  it('mantiene Piper como motor inicial y no consulta ni guarda voces Edge', async () => {
    await mount();
    expect(container.textContent).toContain('Piper · local y privado');
    expect(container.textContent).toContain('Probar voz');
    expect(container.textContent).not.toContain('Elvira');
    expect(localStorage.getItem('jdev-piper')).toBeNull();
  });

  it('muestra el aviso antes del selector de Edge y deja la voz sin elegir', async () => {
    await mount();
    expect(mocks.edgeVoices).not.toHaveBeenCalled();
    changeSelect('Motor de voz', 'edge');

    expect(mocks.reset).toHaveBeenCalledOnce();
    expect(container.textContent).toContain('El contenido leído se envía a Microsoft');
    const notice = container.querySelector('[role="note"]')!;
    const voiceLabel = [...container.querySelectorAll('label')].find(el => el.textContent === 'Voz · España')!;
    expect(notice.compareDocumentPosition(voiceLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(voiceLabel).not.toBeNull();
    expect(mocks.edgeVoices).toHaveBeenCalled();
    const voice = [...container.querySelectorAll('select')].find(el => el.labels?.[0]?.textContent === 'Voz · España')!;
    expect(voice.value).toBe('');
    expect(voice.options[0]?.textContent).toBe('Elige una voz');
    expect(voice.querySelector('option[value="edge-elvira"]')?.textContent).toContain('Elvira Online (Natural)');
    expect(JSON.parse(localStorage.getItem('jdev-piper')!).edgeVoice).toBe('');
  });

  it('actualiza el listado cuando Edge notifica voiceschanged', async () => {
    await mount();
    changeSelect('Motor de voz', 'edge');
    mocks.available = [{ voiceURI: 'edge-ximena', name: 'Microsoft Ximena Online (Natural) - Spanish (Spain)', lang: 'es-ES', localService: false }];
    act(() => { synthesis.dispatchEvent(new Event('voiceschanged')); });
    expect(container.querySelector('option[value="edge-ximena"]')).not.toBeNull();
    expect(container.querySelector('option[value="edge-elvira"]')).toBeNull();
  });

  it('ofrece las tres voces en el escritorio sin SpeechSynthesis y conserva la selección', async () => {
    mocks.available = [];
    Reflect.deleteProperty(window, 'speechSynthesis');
    await mount();
    changeSelect('Motor de voz', 'edge');
    expect(container.textContent).toContain('sin abrir Edge');
    expect(container.querySelectorAll('option[value^="server:"]')).toHaveLength(3);
    expect(mocks.add).not.toHaveBeenCalled();
    changeSelect('Voz · España', 'server:es-ES-ElviraNeural');
    expect(JSON.parse(localStorage.getItem('jdev-piper')!).edgeVoice).toBe('server:es-ES-ElviraNeural');
    act(() => container.querySelector('button')!.click());
    expect(mocks.add).toHaveBeenCalledOnce();
  });

  it('cancela la prueba al cambiar de voz y guarda el identificador de Edge elegido', async () => {
    await mount();
    changeSelect('Motor de voz', 'edge');
    changeSelect('Voz · España', 'edge-alvaro');
    expect(mocks.stop).toHaveBeenCalledWith('preview');
    expect(JSON.parse(localStorage.getItem('jdev-piper')!).edgeVoice).toBe('edge-alvaro');
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it('restablece la cola si se elige «Elige una voz»', async () => {
    await mount();
    changeSelect('Motor de voz', 'edge');
    changeSelect('Voz · España', '');
    expect(mocks.reset).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem('jdev-piper')!).edgeVoice).toBe('');
  });

  it('guarda la voz de Piper seleccionada antes de iniciar la prueba', async () => {
    mocks.prefs = { engine: 'piper', voice: '', edgeVoice: '', speed: 1, volume: 1 };
    await mount();
    const button = [...container.querySelectorAll('button')].find(el => el.textContent === 'Probar voz')!;
    act(() => button.click());
    expect(JSON.parse(localStorage.getItem('jdev-piper')!).voice).toBe('es_ES-davefx-medium');
    expect(mocks.add).toHaveBeenCalledOnce();
  });
});
