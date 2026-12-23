import { describe, expect, it } from 'vitest';
import { roadmapTransitions } from '../../server/roadmap.ts';
import type { RoadmapPhase, RoadmapTask } from '../types.ts';
import {
  CONTINUE_PROMPT,
  CREATE_PROMPT,
  STATE_LABELS,
  allowedTargets,
  buildPlan,
  byId,
  canMarkDone,
  currentPhase,
  filterTasks,
  isComplete,
  ownerLabel,
  pendingLabel,
  progressPercent,
  progressText,
  rowStateText,
  taskKind,
  waitingLabel,
  withListData,
  workPrompt,
} from './roadmap.ts';

const tarea = (id: string, parche: Partial<RoadmapTask> = {}): RoadmapTask => ({
  id,
  file: `${id}.md`,
  status: 'todo',
  title: id,
  phase: 1,
  order: 10,
  position: '1.10',
  owner: 'agente',
  dependsOn: [],
  created: null,
  updated: null,
  summary: null,
  readSeconds: 0,
  warnings: [],
  etag: 'e1',
  ready: false,
  waitingFor: [],
  isNext: false,
  unblocks: [],
  coarse: false,
  ...parche,
});

const fases: RoadmapPhase[] = [
  { number: 1, name: 'Validar', goal: null, exit: null },
  { number: 2, name: 'Construir', goal: null, exit: null },
  { number: 3, name: 'Publicar', goal: null, exit: null },
];

const plan = [
  tarea('a', { status: 'done' }),
  tarea('b', { owner: 'persona', ready: true, isNext: true, position: '1.20', order: 20 }),
  tarea('c', { phase: 2, position: '2.10', status: 'in-progress' }),
  tarea('d', { phase: 2, position: '2.20', waitingFor: ['b', 'c'] }),
  tarea('e', { phase: 9, position: '9.10', warnings: ['unknown-phase'], ready: true }),
  tarea('f', { phase: null, position: null, warnings: ['missing-phase'], status: 'done' }),
  tarea('g', { status: 'discarded' }),
];

const ids = (t: readonly RoadmapTask[]) => t.map((x) => x.id);

describe('plan por fases', () => {
  it('agrupa por fase, deja al final las que no tienen una válida y aparta las descartadas', () => {
    const p = buildPlan(fases, plan);
    expect(p.phases.map((g) => [g.phase.number, ids(g.tasks), progressText(g)])).toEqual([
      [1, ['a', 'b'], '1 de 2'],
      [2, ['c', 'd'], '0 de 2'],
      [3, [], '0 de 0'],
    ]);
    // La de una fase que no está en el README conserva su número, pero va a «Sin fase».
    expect([ids(p.orphans.tasks), progressText(p.orphans)]).toEqual([['e', 'f'], '1 de 2']);
    expect(ids(p.discarded)).toEqual(['g']);
  });

  it('con un filtro oculta las fases vacías y las descartadas, sin cambiar el avance', () => {
    const pendientes = buildPlan(fases, plan, 'pending');
    expect(pendientes.phases.map((g) => [g.phase.number, ids(g.tasks), progressText(g)])).toEqual([
      [1, ['b'], '1 de 2'],
      [2, ['c', 'd'], '0 de 2'],
    ]);
    expect(ids(pendientes.orphans.tasks)).toEqual(['e']);
    expect(pendientes.discarded).toEqual([]);
    const esperan = buildPlan(fases, plan, 'waiting');
    expect(esperan.phases.map((g) => [g.phase.number, ids(g.tasks)])).toEqual([[1, ['b']]]);
    expect(esperan.orphans.tasks).toEqual([]);
  });

  it('«Te esperan» son las listas de la persona', () => {
    expect(ids(filterTasks([tarea('x', { owner: 'persona' }), tarea('y', { ready: true }), tarea('z', { ready: true, owner: 'persona' })], 'waiting'))).toEqual(['z']);
  });

  it('la fase actual es la primera que aún tiene tareas por hacer o en curso', () => {
    expect(currentPhase(fases, plan)?.name).toBe('Validar');
    // Una fase anterior con una tarea en curso manda sobre la fase de la siguiente tarea.
    expect(currentPhase(fases, [tarea('a', { phase: 1, status: 'in-progress' }), tarea('b', { phase: 2, isNext: true })])?.number).toBe(1);
    expect(currentPhase(fases, [tarea('a', { phase: 1, status: 'done' }), tarea('b', { phase: 2 })])?.number).toBe(2);
    expect(currentPhase(fases, [tarea('a', { status: 'done' })])).toBeNull();
    expect(currentPhase(fases, [tarea('e', { phase: 9, isNext: true, warnings: ['unknown-phase'] })])).toBeNull();
  });

  it('el roadmap está completo sin tareas por hacer ni en curso', () => {
    expect(isComplete([tarea('a', { status: 'done' }), tarea('g', { status: 'discarded' })])).toBe(true);
    expect(isComplete(plan)).toBe(false);
    expect(isComplete([])).toBe(false);
  });

  it('porcentaje de avance', () => {
    expect(progressPercent({ done: 3, total: 15 })).toBe(20);
    expect(progressPercent({ done: 0, total: 0 })).toBe(0);
  });
});

describe('textos', () => {
  const mapa = byId([tarea('b', { position: '2.10' }), tarea('c', { position: '2.40' }), tarea('h', { position: null })]);

  it('el estado de cada fila', () => {
    expect(rowStateText(tarea('x', { status: 'done' }), mapa)).toBe('Hecha');
    expect(rowStateText(tarea('x', { status: 'in-progress', waitingFor: ['b'] }), mapa)).toBe('En curso');
    expect(rowStateText(tarea('x', { status: 'discarded' }), mapa)).toBe('Descartada');
    expect(rowStateText(tarea('x', { ready: true, owner: 'persona' }), mapa)).toBe('Te espera');
    expect(rowStateText(tarea('x', { ready: true }), mapa)).toBe('Lista');
    expect(rowStateText(tarea('x', { waitingFor: ['b'] }), mapa)).toBe('Espera a 2.10');
    expect(rowStateText(tarea('x', { waitingFor: ['b', 'c'] }), mapa)).toBe('Espera a 2.10 y 2.40');
    // Una dependencia sin posición o que no existe se nombra por su identificador.
    expect(rowStateText(tarea('x', { waitingFor: ['b', 'h', 'RM-no'] }), mapa)).toBe('Espera a 2.10, h y RM-no');
    expect(rowStateText(tarea('x', { warnings: ['invalid-yaml'] }), mapa)).toBe('Por hacer');
  });

  it('el aspecto distingue las listas de las que esperan', () => {
    expect([tarea('x', { ready: true }), tarea('y'), tarea('z', { status: 'in-progress' })].map(taskKind)).toEqual(['ready', 'waiting', 'in-progress']);
  });

  it('responsable, tareas que esperan y cambios sin commit', () => {
    expect([ownerLabel('persona'), ownerLabel('agente'), ownerLabel(null)]).toEqual(['Tú', 'Agente', null]);
    expect([waitingLabel(0), waitingLabel(1), waitingLabel(3)]).toEqual(['', '1 tarea te espera', '3 tareas te esperan']);
    expect([pendingLabel(0), pendingLabel(1), pendingLabel(2)]).toEqual(['', '1 cambio sin commit', '2 cambios sin commit']);
  });

  it('los prompts de «Nueva sesión»', () => {
    expect(workPrompt({ id: 'RM-1', title: 'Título' }, 'docs/roadmap/todo/RM-1.md')).toBe('Aborda la tarea del roadmap RM-1 (docs/roadmap/todo/RM-1.md): Título');
    expect(CONTINUE_PROMPT).toBe('Continúa el roadmap');
    expect(CREATE_PROMPT).toBe(
      'Crea el roadmap de este proyecto: propón las fases y las tareas según la regla de roadmap del harness y espera mi confirmación antes de escribir nada.',
    );
  });
});

describe('detalle', () => {
  it('ofrece las mismas transiciones que el servidor', () => {
    for (const s of Object.keys(STATE_LABELS) as (keyof typeof STATE_LABELS)[]) expect(allowedTargets(s), s).toEqual(roadmapTransitions(s));
  });

  it('«Marcar como hecha» solo en una tarea suya, lista y por hacer', () => {
    expect(canMarkDone(tarea('x', { ready: true, owner: 'persona' }))).toBe(true);
    expect(canMarkDone(tarea('x', { ready: true }))).toBe(false);
    expect(canMarkDone(tarea('x', { owner: 'persona' }))).toBe(false);
    expect(canMarkDone(tarea('x', { owner: 'persona', status: 'in-progress' }))).toBe(false);
  });

  it('toma de una lista posterior lo calculado, solo si es la misma versión del archivo', () => {
    const detalle = tarea('x', { waitingFor: ['b'] });
    const lista = tarea('x', { ready: true, isNext: true, title: 'otro' });
    expect(withListData(detalle, lista, true)).toMatchObject({ ready: true, isNext: true, waitingFor: [], title: 'x' });
    expect(withListData(detalle, lista, false)).toBe(detalle);
    expect(withListData(detalle, { ...lista, etag: 'e2' }, true)).toBe(detalle);
    expect(withListData(detalle, undefined, true)).toBe(detalle);
  });
});
