import type { CommitConfig } from './backlog-commit.ts';
import {
  BoardError,
  BoardStore,
  FolderWatcher,
  boardDirs,
  boardLatestMtime,
  boardSignature,
  esValla,
  extractSummary,
  isState,
  pendingIn,
  readBoardFile,
  readSeconds,
  splitDocument,
  texto,
} from './state-board.ts';
import type { BoardConfig, BoardFolder, FolderWatcherOptions, SerialQueue } from './state-board.ts';

// Roadmap de un proyecto (formato de rules/roadmap.md): tareas por fase y
// orden, cuál es la siguiente y a qué espera cada una. La mecánica común con el
// backlog está en state-board.ts.

export const ROADMAP_STATES = ['todo', 'in-progress', 'done', 'discarded'] as const;
export type RoadmapState = (typeof ROADMAP_STATES)[number];

// RM-YYYYMMDD-HHMM-slug. Sin puntos ni barras: no puede formar una ruta.
export const TASK_ID_RE = /^RM-[0-9]{8}-[0-9]{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const ROADMAP_OWNERS = ['agente', 'persona'] as const;
export type RoadmapOwner = (typeof ROADMAP_OWNERS)[number];

export type RoadmapWarning =
  | 'invalid-yaml'
  | 'status-mismatch'
  | 'id-mismatch'
  | 'missing-phase'
  | 'unknown-phase'
  | 'missing-order'
  | 'duplicate-order'
  | 'missing-owner'
  | 'unknown-dependency'
  | 'dependency-cycle';

/** Tarea tal y como está en su archivo, sin lo que depende del resto del roadmap. */
export type RoadmapParsedTask = {
  /** Nombre del archivo sin `.md`; no depende del campo `id` de la cabecera. */
  id: string;
  file: string;
  /** Estado según la carpeta. */
  status: RoadmapState;
  title: string;
  phase: number | null;
  order: number | null;
  /** `fase.orden` (p. ej. `1.30`), o null si falta alguno. */
  position: string | null;
  owner: RoadmapOwner | null;
  dependsOn: string[];
  created: string | null;
  updated: string | null;
  summary: string | null;
  /** Tiempo estimado de lectura del resumen; 0 si no hay resumen. */
  readSeconds: number;
  warnings: RoadmapWarning[];
  etag: string;
  /** Cabecera YAML analizada; null si falta o no es válida. */
  header: Record<string, unknown> | null;
  /** Markdown tras el título `#`. */
  body: string;
  source: string;
  /** Ruta relativa a la raíz del proyecto, con barras `/`. */
  path: string;
};

/** Lo que se calcula a partir de todas las tareas. */
export type RoadmapComputed = {
  /** En `todo` y con todas sus dependencias en `done`. */
  ready: boolean;
  /** Dependencias no cumplidas (una inexistente nunca se cumple). */
  waitingFor: string[];
  isNext: boolean;
  /** Tareas que dependen de esta. */
  unblocks: string[];
  /** Su resumen la declara pendiente de desglosar. */
  coarse: boolean;
};

export type RoadmapDetail = RoadmapParsedTask & RoadmapComputed;
export type RoadmapTask = Omit<RoadmapDetail, 'header' | 'body' | 'source' | 'path'>;

export type RoadmapPhase = {
  number: number;
  name: string;
  goal: string | null;
  /** Criterio de salida. */
  exit: string | null;
};

export type RoadmapSummary = {
  /** Sin contar las descartadas. */
  total: number;
  done: number;
  inProgress: number;
  /** Tareas listas con `owner: persona`. */
  waitingForPerson: number;
};

export type RoadmapPlan = {
  hasRoadmap: boolean;
  phases: RoadmapPhase[];
  /** Ordenadas por fase y orden. */
  tasks: RoadmapDetail[];
  /** Identificador de la siguiente tarea, o null. */
  next: string | null;
  summary: RoadmapSummary;
};

/** Respuesta de GET /api/projects/:id/roadmap. */
export type RoadmapResponse = Omit<RoadmapPlan, 'tasks'> & {
  tasks: RoadmapTask[];
  /** Cambios sin commit en docs/roadmap. */
  pending: number;
};

export class RoadmapError extends BoardError<RoadmapParsedTask> {
  constructor(status: number, message: string, item?: RoadmapParsedTask) {
    super(status, message, item);
    this.name = 'RoadmapError';
  }
}

// ------------------------------------------------------------------- Análisis

const entero = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);

// Ninguna dependencia escrita se descarta: la tarea parecería lista sin estarlo.
function dependencias(v: unknown): string[] {
  if (v === undefined || v === null || v === '') return [];
  const lista = Array.isArray(v) ? v : [v];
  return [...new Set(lista.map((d) => texto(d) ?? '(valor no válido)'))];
}

export type TaskContext = { id: string; file: string; status: RoadmapState; etag: string };

export function parseTask(source: string, ctx: TaskContext): RoadmapParsedTask {
  const { header, docTitle, body } = splitDocument(source);
  const warnings: RoadmapWarning[] = [];
  const phase = entero(header?.phase);
  const order = entero(header?.order);
  const responsable = texto(header?.owner);
  const owner = isState(ROADMAP_OWNERS, responsable) ? responsable : null;
  if (!header) {
    // Sin formato antiguo: una tarea sin cabecera legible es una cabecera inválida.
    warnings.push('invalid-yaml');
  } else {
    const status = texto(header.status);
    const id = texto(header.id);
    if (status !== null && status !== ctx.status) warnings.push('status-mismatch');
    if (id !== null && id !== ctx.id) warnings.push('id-mismatch');
    if (phase === null) warnings.push('missing-phase');
    if (order === null) warnings.push('missing-order');
    if (owner === null) warnings.push('missing-owner');
  }
  const summary = extractSummary(body);
  return {
    id: ctx.id,
    file: ctx.file,
    status: ctx.status,
    title: texto(header?.title) ?? docTitle ?? ctx.id,
    phase,
    order,
    position: phase !== null && order !== null ? `${phase}.${order}` : null,
    owner,
    dependsOn: dependencias(header?.depends_on),
    created: texto(header?.created),
    updated: texto(header?.updated),
    summary,
    readSeconds: readSeconds(summary),
    warnings,
    etag: ctx.etag,
    header,
    body,
    source,
    path: `docs/roadmap/${ctx.status}/${ctx.file}`,
  };
}

export function toTaskListItem(d: RoadmapDetail): RoadmapTask {
  const { header: _h, body: _b, source: _s, path: _p, ...tarea } = d;
  return tarea;
}

const SALIDA_RE = /^\*\*Criterio de salida:?\*\*:?[ \t]*/i;
const esTituloDeSeccion = (l: string) => /^#{1,3}[ \t]/.test(l);

// Líneas desde `i` hasta una en blanco, un título, un bloque de código o el criterio de salida.
function parrafoDesde(lineas: string[], i: number): string[] {
  const parrafo = [lineas[i]!.trim()];
  for (let j = i + 1; j < lineas.length; j++) {
    const l = lineas[j]!.trim();
    if (l === '' || /^#{1,6}[ \t]/.test(l) || esValla(l) || SALIDA_RE.test(l)) break;
    parrafo.push(l);
  }
  return parrafo;
}

/** Fases del `README.md`: `### Fase N · Nombre`, su objetivo y su criterio de salida. */
export function parsePhases(readme: string): RoadmapPhase[] {
  const lineas = readme.split(/\r?\n/);
  const fases = new Map<number, RoadmapPhase>();
  let fase: RoadmapPhase | null = null;
  let enCodigo = false;
  // El objetivo es el bloque que sigue al título: tras cualquier otro ya no se toma.
  let admiteObjetivo = false;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i]!;
    if (esValla(l)) {
      enCodigo = !enCodigo;
      admiteObjetivo = false;
      continue;
    }
    if (enCodigo || l.trim() === '') continue;
    if (esTituloDeSeccion(l)) {
      const m = /^###[ \t]+Fase[ \t]+([0-9]+)[ \t]*·[ \t]*(.*)$/.exec(l);
      const nombre = m?.[2]!.replace(/[ \t]+#+[ \t]*$/, '').trim();
      const numero = m ? Number(m[1]) : null;
      // Un número repetido no sustituye a la primera fase que lo usa.
      fase = numero !== null && nombre && !fases.has(numero) ? { number: numero, name: nombre, goal: null, exit: null } : null;
      if (fase) fases.set(fase.number, fase);
      admiteObjetivo = fase !== null;
      continue;
    }
    if (!fase) continue;
    const parrafo = parrafoDesde(lineas, i);
    if (SALIDA_RE.test(parrafo[0]!)) {
      fase.exit ??= parrafo.join('\n').replace(SALIDA_RE, '').trim() || null;
    } else if (admiteObjetivo && !/^#/.test(parrafo[0]!)) {
      fase.goal = parrafo.join('\n');
    }
    admiteObjetivo = false;
    i += parrafo.length - 1;
  }
  return [...fases.values()].sort((a, b) => a.number - b.number);
}

// ------------------------------------------------------------ Orden y siguiente

// Lo que no tiene fase u orden va al final.
const porNumero = (a: number | null, b: number | null): number => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b);

const comparar = (a: RoadmapParsedTask, b: RoadmapParsedTask): number =>
  porNumero(a.phase, b.phase) ||
  porNumero(a.order, b.order) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : ROADMAP_STATES.indexOf(a.status) - ROADMAP_STATES.indexOf(b.status));

const pendienteDeDesglosar = (resumen: string | null): boolean =>
  resumen !== null && resumen.replace(/\s+/g, ' ').toLowerCase().includes('pendiente de desglosar');

/**
 * Ordena las tareas por fase y orden y calcula lo que depende del conjunto:
 * cuáles están listas, a qué esperan, la siguiente, qué desbloquean, los avisos
 * entre tareas y el resumen. No modifica las tareas recibidas.
 */
export function planTasks(
  tareas: readonly RoadmapParsedTask[],
  fases: readonly RoadmapPhase[],
): Pick<RoadmapPlan, 'tasks' | 'next' | 'summary'> {
  const ordenadas = [...tareas].sort(comparar);
  const deps = new Map<string, string[]>();
  const hechas = new Map<string, boolean>();
  const dependientes = new Map<string, Set<string>>();
  const posiciones = new Map<string, number>();
  for (const t of ordenadas) {
    deps.set(t.id, [...(deps.get(t.id) ?? []), ...t.dependsOn]);
    // Con el mismo identificador en dos carpetas, solo cuenta como hecha si lo están las dos.
    hechas.set(t.id, (hechas.get(t.id) ?? true) && t.status === 'done');
    for (const d of t.dependsOn) dependientes.set(d, (dependientes.get(d) ?? new Set()).add(t.id));
    if (t.phase !== null && t.order !== null) posiciones.set(t.position!, (posiciones.get(t.position!) ?? 0) + 1);
  }
  // ¿Se llega desde la tarea a sí misma siguiendo sus dependencias? Con `vistas` los ciclos no se repiten.
  const enCiclo = (id: string): boolean => {
    const vistas = new Set<string>();
    const pila = [...(deps.get(id) ?? [])];
    while (pila.length > 0) {
      const d = pila.pop()!;
      if (d === id) return true;
      if (vistas.has(d)) continue;
      vistas.add(d);
      for (const siguiente of deps.get(d) ?? []) pila.push(siguiente);
    }
    return false;
  };
  const numeros = new Set(fases.map((f) => f.number));

  let next: string | null = null;
  const summary: RoadmapSummary = { total: 0, done: 0, inProgress: 0, waitingForPerson: 0 };
  const tasks = ordenadas.map((t): RoadmapDetail => {
    const waitingFor = t.dependsOn.filter((d) => hechas.get(d) !== true);
    // Con la cabecera ilegible no se sabe de qué depende: no se da por lista.
    const ready = t.status === 'todo' && !t.warnings.includes('invalid-yaml') && waitingFor.length === 0;
    const isNext = ready && next === null;
    if (isNext) next = t.id;

    const warnings = [...t.warnings];
    if (t.phase !== null && !numeros.has(t.phase)) warnings.push('unknown-phase');
    if (t.position !== null && posiciones.get(t.position)! > 1) warnings.push('duplicate-order');
    if (t.dependsOn.some((d) => !hechas.has(d))) warnings.push('unknown-dependency');
    if (enCiclo(t.id)) warnings.push('dependency-cycle');

    if (t.status !== 'discarded') summary.total++;
    if (t.status === 'done') summary.done++;
    if (t.status === 'in-progress') summary.inProgress++;
    if (ready && t.owner === 'persona') summary.waitingForPerson++;

    return {
      ...t,
      warnings,
      ready,
      waitingFor,
      isNext,
      unblocks: [...(dependientes.get(t.id) ?? [])],
      coarse: pendienteDeDesglosar(t.summary),
    };
  });
  return { tasks, next, summary };
}

// ------------------------------------------------------------------ Transiciones

// rules/roadmap.md, más las vueltas atrás por acción explícita de la persona.
const TRANSITIONS: Record<RoadmapState, readonly RoadmapState[]> = {
  todo: ['in-progress', 'done', 'discarded'],
  'in-progress': ['done', 'todo', 'discarded'],
  done: ['todo', 'in-progress'],
  discarded: ['todo'],
};

export const roadmapTransitions = (from: RoadmapState): readonly RoadmapState[] => TRANSITIONS[from];

// ---------------------------------------------------------------------- Tablero

const README = 'README.md';

const ROADMAP_FOLDER: BoardFolder<RoadmapState> = {
  dir: 'docs/roadmap',
  idPattern: TASK_ID_RE,
  states: ROADMAP_STATES,
  extraFiles: [README],
};

const ROADMAP_BOARD: BoardConfig<RoadmapState, RoadmapParsedTask> = {
  ...ROADMAP_FOLDER,
  transitions: TRANSITIONS,
  parse: parseTask,
  error: RoadmapError,
  blocked: (tarea) =>
    tarea.warnings.includes('invalid-yaml') ? 'La cabecera YAML de la tarea no es válida: corrígela antes de moverla desde el panel.' : null,
  messages: {
    missingEtag: 'Falta el etag de la tarea.',
    notFound: 'La tarea no existe.',
    changed: 'La tarea ha cambiado en disco desde que se abrió.',
    alreadyIn: (to) => `La tarea ya está en «${to}».`,
    noHeader: 'La tarea no tiene cabecera YAML.',
    movedUnreadable: 'La tarea se movió, pero no se puede leer.',
  },
};

/** «Confirmar cambios» del roadmap: solo docs/roadmap/ (ver backlog-commit.ts). */
export const ROADMAP_COMMIT: CommitConfig = {
  dir: ROADMAP_FOLDER.dir,
  prefix: 'docs(roadmap): ',
  name: 'roadmap',
  idPattern: TASK_ID_RE,
  verbs: {
    todo: (x) => `pasa ${x} a por hacer`,
    'in-progress': (x) => `pasa ${x} a en curso`,
    done: (x, varias) => `marca ${x} como ${varias ? 'hechas' : 'hecha'}`,
    discarded: (x) => `descarta ${x}`,
  },
  order: ROADMAP_STATES,
  noun: { one: 'tarea', many: 'tareas' },
  error: RoadmapError,
};

/** Último cambio conocido de docs/roadmap en milisegundos (0 sin roadmap). */
export function roadmapLatestMtime(projectPath: string): Promise<number> {
  return boardLatestMtime(projectPath, ROADMAP_FOLDER);
}

/** Número de cambios sin commit en docs/roadmap. 0 si no es un repositorio. */
export function roadmapPendingChanges(projectPath: string): Promise<number> {
  return pendingIn(projectPath, ROADMAP_FOLDER.dir);
}

/** Lector y movimientos del roadmap; las tareas que devuelve llevan lo calculado sobre el conjunto. */
export class RoadmapStore extends BoardStore<RoadmapState, RoadmapParsedTask> {
  constructor(queue?: SerialQueue) {
    super(ROADMAP_BOARD, queue);
  }

  async plan(projectPath: string): Promise<RoadmapPlan> {
    const { exists, items } = await this.readAll(projectPath);
    const phases = exists ? parsePhases((await readBoardFile(projectPath, ROADMAP_FOLDER, README)) ?? '') : [];
    return { hasRoadmap: exists, phases, ...planTasks(items, phases) };
  }

  /** Tarea por identificador (la primera por orden de estados si hubiera duplicados). */
  async detail(projectPath: string, id: string): Promise<RoadmapDetail | null> {
    if (!TASK_ID_RE.test(id)) return null;
    const { tasks } = await this.plan(projectPath);
    const copias = tasks.filter((t) => t.id === id);
    copias.sort((a, b) => ROADMAP_STATES.indexOf(a.status) - ROADMAP_STATES.indexOf(b.status));
    return copias[0] ?? null;
  }

  /** Como BoardStore.move; la tarea devuelta (también la del conflicto) lleva lo calculado. */
  async move(projectPath: string, id: string, to: unknown, etag: unknown, today?: string): Promise<RoadmapDetail> {
    try {
      await super.move(projectPath, id, to, etag, today);
    } catch (e) {
      if (!(e instanceof RoadmapError) || !e.item) throw e;
      throw new RoadmapError(e.status, e.message, (await this.detail(projectPath, id)) ?? e.item);
    }
    const movida = await this.detail(projectPath, id);
    if (!movida) throw new RoadmapError(500, 'La tarea se movió, pero no se puede leer.');
    return movida;
  }
}

/** Vigila docs/roadmap (con su README.md) y sus carpetas de estado de cada proyecto. */
export class RoadmapWatcher extends FolderWatcher {
  constructor(opts: Omit<FolderWatcherOptions, 'signature' | 'dirs'>) {
    super({
      ...opts,
      signature: (ruta) => boardSignature(ruta, ROADMAP_FOLDER),
      dirs: (ruta) => boardDirs(ruta, ROADMAP_FOLDER),
    });
  }
}
