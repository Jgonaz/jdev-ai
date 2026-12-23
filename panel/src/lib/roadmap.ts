import type { RoadmapPhase, RoadmapState, RoadmapTask, RoadmapWarning } from '../types.ts';

// Lógica pura de la pantalla Roadmap: agrupación por fase, filtros, textos,
// transiciones y prompts. El orden, la siguiente tarea y a qué espera cada una
// los calcula el servidor (panel/server/roadmap.ts).

export const STATE_LABELS: Record<RoadmapState, string> = {
  todo: 'Por hacer',
  'in-progress': 'En curso',
  done: 'Hecha',
  discarded: 'Descartada',
};

// Las de roadmapTransitions: rules/roadmap.md más las vueltas atrás de la persona.
const TRANSITIONS: Record<RoadmapState, readonly RoadmapState[]> = {
  todo: ['in-progress', 'done', 'discarded'],
  'in-progress': ['done', 'todo', 'discarded'],
  done: ['todo', 'in-progress'],
  discarded: ['todo'],
};

/** Destinos a los que el servidor acepta mover una tarea desde `from`. */
export const allowedTargets = (from: RoadmapState): readonly RoadmapState[] => TRANSITIONS[from];

export const WARNING_TEXTS: Record<RoadmapWarning, string> = {
  'invalid-yaml': 'La cabecera YAML no es válida: corrígela para poder mover la tarea desde el panel.',
  'status-mismatch': 'El campo status de la cabecera no coincide con la carpeta. Manda la carpeta.',
  'id-mismatch': 'El campo id de la cabecera no coincide con el nombre del archivo.',
  'missing-phase': 'Falta la fase (phase) o no es un número entero.',
  'unknown-phase': 'Su fase no está en el README.md del roadmap.',
  'missing-order': 'Falta el orden (order) o no es un número entero.',
  'duplicate-order': 'Otra tarea de su fase usa el mismo orden.',
  'missing-owner': 'Falta quién la hace (owner: agente o persona).',
  'unknown-dependency': 'Depende de una tarea que no existe.',
  'dependency-cycle': 'Sus dependencias forman un ciclo.',
};

// ------------------------------------------------------------------ Filtros

export type RoadmapFilter = 'all' | 'pending' | 'waiting';

export const FILTERS: readonly { value: RoadmapFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'waiting', label: 'Te esperan' },
];

const isOpen = (t: Pick<RoadmapTask, 'status'>): boolean => t.status === 'todo' || t.status === 'in-progress';

/** Lista para empezar y solo la puede hacer la persona. */
export const waitsForPerson = (t: Pick<RoadmapTask, 'ready' | 'owner'>): boolean => t.ready && t.owner === 'persona';

export function filterTasks(tareas: readonly RoadmapTask[], filtro: RoadmapFilter): RoadmapTask[] {
  if (filtro === 'all') return [...tareas];
  return tareas.filter(filtro === 'pending' ? isOpen : waitsForPerson);
}

// ------------------------------------------------------------------- Fases

export type Progress = { done: number; total: number };

export type PhaseGroup = Progress & { phase: RoadmapPhase; tasks: RoadmapTask[] };

export type Plan = {
  phases: PhaseGroup[];
  /** Tareas sin una fase válida. */
  orphans: Progress & { tasks: RoadmapTask[] };
  discarded: RoadmapTask[];
};

/** Una fase que no está en el README cuenta como ninguna, aunque la tarea conserve su número. */
export const validPhase = (t: Pick<RoadmapTask, 'phase' | 'warnings'>): number | null => (t.warnings.includes('unknown-phase') ? null : t.phase);

const progress = (tareas: readonly RoadmapTask[]): Progress => ({
  done: tareas.filter((t) => t.status === 'done').length,
  total: tareas.length,
});

/**
 * Plan por fases, conservando el orden en que llegan las tareas. El avance de
 * cada fase es el de todas sus tareas (sin las descartadas), no el de las que
 * deja ver el filtro. Con un filtro se ocultan las fases que quedan vacías.
 */
export function buildPlan(fases: readonly RoadmapPhase[], tareas: readonly RoadmapTask[], filtro: RoadmapFilter = 'all'): Plan {
  const vivas = tareas.filter((t) => t.status !== 'discarded');
  const grupo = (suyas: RoadmapTask[]) => ({ ...progress(suyas), tasks: filterTasks(suyas, filtro) });
  const phases = fases
    .map((phase) => ({ phase, ...grupo(vivas.filter((t) => validPhase(t) === phase.number)) }))
    .filter((g) => filtro === 'all' || g.tasks.length > 0);
  const numeros = new Set(fases.map((f) => f.number));
  const orphans = grupo(vivas.filter((t) => {
    const n = validPhase(t);
    return n === null || !numeros.has(n);
  }));
  const discarded = filtro === 'all' ? tareas.filter((t) => t.status === 'discarded') : [];
  return { phases, orphans, discarded };
}

export const progressPercent = ({ done, total }: Progress): number => (total > 0 ? Math.round((done / total) * 100) : 0);

export const progressText = ({ done, total }: Progress): string => `${done} de ${total}`;

/** No queda nada por hacer ni en curso. */
export const isComplete = (tareas: readonly RoadmapTask[]): boolean => tareas.length > 0 && !tareas.some(isOpen);

/** La fase en la que está el roadmap: la primera que aún tiene tareas por hacer o en curso. */
export function currentPhase(fases: readonly RoadmapPhase[], tareas: readonly RoadmapTask[]): RoadmapPhase | null {
  const abiertas = new Set<number>();
  for (const t of tareas) {
    const n = validPhase(t);
    if (n !== null && (t.status === 'todo' || t.status === 'in-progress')) abiertas.add(n);
  }
  return fases.find((f) => abiertas.has(f.number)) ?? null;
}

// ------------------------------------------------------------------- Textos

/** Aspecto de la tarea: decide su icono y sus colores. */
export type TaskKind = 'done' | 'in-progress' | 'ready' | 'waiting' | 'discarded';

export function taskKind(t: Pick<RoadmapTask, 'status' | 'ready'>): TaskKind {
  if (t.status !== 'todo') return t.status;
  return t.ready ? 'ready' : 'waiting';
}

/** «a», «a y b», «a, b y c». */
const enumerate = (partes: readonly string[]): string =>
  partes.length < 2 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;

export const byId = (tareas: readonly RoadmapTask[]): Map<string, RoadmapTask> => {
  const mapa = new Map<string, RoadmapTask>();
  for (const t of tareas) if (!mapa.has(t.id)) mapa.set(t.id, t);
  return mapa;
};

/** Estado de una fila en texto: el icono y el color no lo dicen solos. */
export function rowStateText(t: RoadmapTask, tareas: ReadonlyMap<string, RoadmapTask>): string {
  if (t.status !== 'todo') return STATE_LABELS[t.status];
  if (t.ready) return t.owner === 'persona' ? 'Te espera' : 'Lista';
  // Sin dependencias pendientes pero sin estar lista: la cabecera no se puede leer.
  if (t.waitingFor.length === 0) return STATE_LABELS.todo;
  return `Espera a ${enumerate(t.waitingFor.map((id) => tareas.get(id)?.position ?? id))}`;
}

export const ownerLabel = (owner: RoadmapTask['owner']): string | null => (owner === 'persona' ? 'Tú' : owner === 'agente' ? 'Agente' : null);

/** «1 tarea te espera», «3 tareas te esperan»; '' si no hay. */
export const waitingLabel = (n: number): string => (n <= 0 ? '' : n === 1 ? '1 tarea te espera' : `${n} tareas te esperan`);

/** «1 cambio sin commit», «3 cambios sin commit»; '' si no hay. */
export const pendingLabel = (n: number): string => (n <= 0 ? '' : n === 1 ? '1 cambio sin commit' : `${n} cambios sin commit`);

// ------------------------------------------------------------------ Detalle

/** «Marcar como hecha» es la acción principal solo en una tarea suya y lista. */
export const canMarkDone = (t: Pick<RoadmapTask, 'status' | 'ready' | 'owner'>): boolean => t.status === 'todo' && waitsForPerson(t);

/**
 * El detalle con lo que depende del resto del roadmap tomado de la lista, que
 * cambia sin que cambie su archivo (p. ej. al hacerse una dependencia). Solo si
 * la lista es posterior al detalle y habla de la misma versión del archivo.
 */
export function withListData<D extends RoadmapTask>(detalle: D, enLista: RoadmapTask | undefined, listaPosterior: boolean): D {
  if (!listaPosterior || !enLista || enLista.etag !== detalle.etag) return detalle;
  const { ready, waitingFor, isNext, unblocks, coarse, warnings } = enLista;
  return { ...detalle, ready, waitingFor, isNext, unblocks, coarse, warnings };
}

// ------------------------------------------------------------------ Prompts
// Abren «Nueva sesión» con el proyecto; ninguno mueve una tarea.

/** Prompt de «Trabajar en esto». */
export const workPrompt = (t: { id: string; title: string }, path: string): string => `Aborda la tarea del roadmap ${t.id} (${path}): ${t.title}`;

export const CONTINUE_PROMPT = 'Continúa el roadmap';

export const CREATE_PROMPT =
  'Crea el roadmap de este proyecto: propón las fases y las tareas según la regla de roadmap del harness y espera mi confirmación antes de escribir nada.';
