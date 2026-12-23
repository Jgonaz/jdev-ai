// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taskSource } from '../../server/roadmap-fixtures.ts';
import type { TaskOptions } from '../../server/roadmap-fixtures.ts';
import { parseTask, planTasks, toTaskListItem } from '../../server/roadmap.ts';
import type { RoadmapState } from '../types.ts';
import { RoadmapScreen } from './RoadmapScreen.tsx';

const { openDialog, projects } = vi.hoisted(() => ({
  openDialog: vi.fn(),
  projects: [{ id: 'demo', name: 'demo', path: '/demo', mono: 'DE', color: 'red', visible: true }],
}));
const sinBaja = () => () => {};
vi.mock('../state/SessionsContext.tsx', () => ({
  useSessions: () => ({ projects, loaded: true, onRoadmapChange: sinBaja, onRoadmapCommitPhase: sinBaja, onBacklogCommitPhase: sinBaja }),
}));
vi.mock('../state/WorkspaceContext.tsx', () => ({ useWorkspace: () => ({ openDialog, dialogOpen: false }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = (slug: string) => `RM-20261222-2110-${slug}`;
const tarea = (slug: string, status: RoadmapState, opts: TaskOptions = {}) =>
  parseTask(taskSource(ID(slug), status, { title: slug, ...opts }), { id: ID(slug), file: `${ID(slug)}.md`, status, etag: `e-${slug}` });
const fases = [
  { number: 1, name: 'Validar', goal: null, exit: null },
  { number: 2, name: 'Construir', goal: null, exit: null },
];
const roadmap = planTasks(
  [
    tarea('script', 'done', { order: 10 }),
    tarea('decidir', 'todo', { order: 20, owner: 'persona', dependsOn: [ID('script')] }),
    tarea('espec', 'todo', { phase: 2, order: 10, dependsOn: [ID('decidir')], summary: 'Gruesa, pendiente de desglosar.' }),
    tarea('vieja', 'discarded', { phase: 2, order: 20 }),
  ],
  fases,
);
const lista = { hasRoadmap: true, pending: 2, phases: fases, ...roadmap, tasks: roadmap.tasks.map(toTaskListItem) };
const detalle = (slug: string) => roadmap.tasks.find((t) => t.id === ID(slug))!;

let raiz: Root;
let contenedor: HTMLElement;
let llamadas: { metodo: string; url: string; cuerpo: unknown }[];
let respuestaLista: unknown;
let respuestaMover: { status: number; body: unknown };

beforeEach(() => {
  window.location.hash = '';
  openDialog.mockClear();
  llamadas = [];
  respuestaLista = lista;
  respuestaMover = { status: 200, body: {} };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? 'GET';
    llamadas.push({ metodo, url, cuerpo: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (metodo === 'POST') return json(respuestaMover.body, respuestaMover.status);
    if (url.endsWith('/roadmap')) return json(respuestaLista);
    return json({ item: roadmap.tasks.find((t) => url.endsWith(t.id)) });
  });
  contenedor = document.createElement('div');
  document.body.append(contenedor);
  raiz = createRoot(contenedor);
});
afterEach(() => {
  act(() => raiz.unmount());
  contenedor.remove();
  vi.unstubAllGlobals();
});

const espera = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 5));
  });
const monta = async (item: string | null = null) => {
  await act(async () => {
    raiz.render(createElement(RoadmapScreen, { project: 'demo', item: item && ID(item), onReplaceHash: () => {} }));
  });
  await espera();
};
const todos = <E extends Element = HTMLElement>(selector: string) => [...contenedor.querySelectorAll<E>(selector)];
const textos = (selector: string) => todos(selector).map((e) => e.textContent);
const boton = (texto: string) => todos<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === texto);
const pulsa = async (texto: string) => {
  await act(async () => boton(texto)!.click());
  await espera();
};

describe('pantalla Roadmap', () => {
  it('pinta el plan por fases con el resumen, los estados en texto y las descartadas aparte', async () => {
    await monta();
    expect(textos('h2.rm-phase__title')).toEqual(['Fase 1 · Validar', 'Fase 2 · Construir']);
    expect(textos('.rm-phase__head .rm-progress__text')).toEqual(['1 de 2 hechas', '0 de 1 hechas']);
    expect(textos('.rm-phase:not(.rm-discarded) .rm-row__title')).toEqual(['script', 'decidir', 'espec']);
    expect(textos('.rm-phase:not(.rm-discarded) .rm-row__state')).toEqual(['Hecha', 'Te espera', 'Espera a 1.20']);
    expect(textos('.rm-row--next .rm-tag')).toEqual(['Siguiente', 'Tú']);
    expect(textos('.rm-tag--coarse')).toEqual(['por desglosar']);
    expect(contenedor.querySelector('.rm-summary')!.textContent).toContain('1 de 3');
    expect(contenedor.querySelector('.rm-summary')!.textContent).toContain('Fase 1 de 2 · Validar');
    expect(contenedor.querySelector('.rm-summary')!.textContent).toContain('1 tarea te espera');
    expect(contenedor.querySelector('.phead')!.textContent).toContain('2 cambios sin commit');
    expect(contenedor.querySelector('.rm-discarded summary')!.textContent).toBe('Descartadas (1)');
    expect(contenedor.querySelector<HTMLDetailsElement>('.rm-discarded')!.open).toBe(false);
    expect(contenedor.querySelector('.rm-row')!.getAttribute('href')).toBe(`#/roadmap/demo/${ID('script')}`);
    await pulsa('Continuar el roadmap');
    expect(openDialog).toHaveBeenLastCalledWith({ project: 'demo', prompt: 'Continúa el roadmap' });
    expect(llamadas.filter((l) => l.metodo === 'POST')).toEqual([]);
  });

  it('el filtro deja las pendientes o las que te esperan, sin las fases vacías', async () => {
    await monta();
    await pulsa('Pendientes');
    expect(textos('.rm-row__title')).toEqual(['decidir', 'espec']);
    await pulsa('Te esperan');
    expect(textos('.rm-row__title')).toEqual(['decidir']);
    expect(textos('h2.rm-phase__title')).toEqual(['Fase 1 · Validar']);
    expect(boton('Te esperan')!.getAttribute('aria-checked')).toBe('true');
  });

  it('en una tarea tuya y lista, la acción principal la marca como hecha', async () => {
    await monta('decidir');
    const aside = contenedor.querySelector('.ddet')!;
    expect(textos('.ddet__chip')).toEqual(['Por hacer', 'Fase 1', 'orden 20', 'la haces tú']);
    expect(aside.textContent).toContain('Es la siguiente tarea del roadmap y te espera a ti');
    expect(textos('.rm-dep__title')).toEqual(['script', 'espec']);
    expect(todos('.ddet__actions button').map((b) => b.textContent?.trim())).toEqual(['Marcar como hecha', 'Trabajar en esto', 'Mover a…']);
    await pulsa('Trabajar en esto');
    expect(openDialog).toHaveBeenLastCalledWith({
      project: 'demo',
      prompt: `Aborda la tarea del roadmap ${ID('decidir')} (docs/roadmap/todo/${ID('decidir')}.md): decidir`,
    });
    expect(llamadas.filter((l) => l.metodo === 'POST')).toEqual([]);

    const hecha = { ...detalle('decidir'), status: 'done', ready: false, isNext: false, etag: 'e2', path: `docs/roadmap/done/${ID('decidir')}.md` };
    respuestaMover = { status: 200, body: { item: hecha } };
    respuestaLista = { ...lista, tasks: lista.tasks.map((t) => (t.id === hecha.id ? toTaskListItem(hecha as never) : t)) };
    await pulsa('Marcar como hecha');
    expect(llamadas.find((l) => l.metodo === 'POST')).toEqual({
      metodo: 'POST',
      url: `/api/projects/demo/roadmap/${ID('decidir')}/move`,
      cuerpo: { to: 'done', etag: 'e-decidir' },
    });
    expect(contenedor.querySelector('.ddet__notice--ok')!.textContent).toContain('Movida a Hecha');
    expect(todos('.ddet__actions button').map((b) => b.textContent?.trim())).toEqual(['Mover a…']);
    expect(document.activeElement?.className).toBe('ddet__title');
  });

  it('«Mover a…» ofrece las transiciones y un 409 muestra la versión actual', async () => {
    await monta('espec');
    expect(todos('.ddet__actions button').map((b) => b.textContent?.trim())).toEqual(['Trabajar en esto', 'Mover a…']);
    await pulsa('Mover a…');
    expect(textos('.menu__state')).toEqual(['En curso', 'Hecha', 'Descartada']);
    respuestaMover = { status: 409, body: { error: 'cambiado', item: { ...detalle('espec'), title: 'Otro título', etag: 'e3' } } };
    await act(async () => todos('[role="menuitem"]')[0]!.click());
    await espera();
    expect(contenedor.querySelector('.ddet__notice--warn')!.textContent).toContain('La tarea ha cambiado');
    expect(contenedor.querySelector('.ddet__title')!.textContent).toBe('Otro título');
  });

  it('sin roadmap explica qué es y ofrece crearlo con un agente, sin crear nada', async () => {
    respuestaLista = { hasRoadmap: false, pending: 0, phases: [], tasks: [], next: null, summary: { total: 0, done: 0, inProgress: 0, waitingForPerson: 0 } };
    await monta();
    expect(contenedor.querySelector('.pempty__title')!.textContent).toBe('Este proyecto no tiene roadmap');
    expect(contenedor.querySelector('.psidebar')!.textContent).toContain('sin roadmap');
    expect(boton('Continuar el roadmap')).toBeUndefined();
    await pulsa('Crear el roadmap con un agente');
    expect(openDialog).toHaveBeenLastCalledWith({
      project: 'demo',
      prompt: 'Crea el roadmap de este proyecto: propón las fases y las tareas según la regla de roadmap del harness y espera mi confirmación antes de escribir nada.',
    });
    expect(llamadas.filter((l) => l.metodo === 'POST')).toEqual([]);
  });
});
