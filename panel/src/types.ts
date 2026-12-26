// Tipos de la API del panel (reflejan las respuestas de panel/server).
export type { Settings, ProjectOverride } from '../shared/settings-schema.ts';
import type { ChatInfo } from '../shared/follow.ts';
export type { ChatInfo };

export type SessionState = 'waiting' | 'working' | 'idle' | 'ended' | 'alive';

/** Conversación marcada como hecha: cuándo (null si solo consta la marca antigua del título), quién y la nota. */
export type Done = { at: string | null; by: 'user' | 'agent'; note: string | null };

export type SessionInfo = {
  name: string;
  project: string;
  agent: string;
  /** Nombre del worktree ('' en el checkout principal). */
  worktree: string;
  branch: string | null;
  state: SessionState;
  /** true si el agente informa de turnos (Claude con hooks). */
  tracked: boolean;
  title: string;
  /** Hecha según su estado de conversación o la marca antigua `[Closed] ` del título; null si está abierta. */
  done: Done | null;
  /** Clave de su estado de conversación (PUT /api/conversations/:clave/state). */
  conversationKey: string;
  alive: boolean;
  updatedAt: number;
  created: number;
  /** Texto del aviso del agente mientras espera ('' si no espera o no se conoce). */
  notice: string;
  /** Modelo, esfuerzo, contexto y worktree según la statusline de Claude; null si no se conocen (otros agentes o sesión aún sin datos). */
  usage: SessionUsage | null;
  /** Subagentes, shells en segundo plano y artifacts; null si no hay ninguno. */
  activity: SessionActivity | null;
  /** Archivada en la barra lateral: sigue viva, pero se muestra aparte. */
  archived: boolean;
  /** Comando de arranque si es la terminal de arranque de su proyecto (botón ▶ / ■); null si no lo es. */
  run: string | null;
  /** Si la vista chat (la conversación del transcript) está disponible y, si no, por qué. */
  chat: ChatInfo;
};

export type ContextUsage = {
  /** Tokens de entrada de la última llamada (null si no se conocen). */
  used: number | null;
  size: number | null;
  /** 0 a 100; null hasta el primer mensaje. */
  percent: number | null;
};

export type SessionUsage = {
  model: string | null;
  /** low, medium, high, xhigh o max. */
  effort: string | null;
  context: ContextUsage | null;
  worktree: { name: string; branch: string | null } | null;
  /** Milisegundos desde la época de la última escritura de la statusline. */
  updatedAt: number;
};

export type SessionActivity = {
  subagents: { id: string; type: string; since: number | null }[];
  /**
   * `id` permite seguir su salida; falta si Claude no lo dio con un formato válido. `server` marca las de larga vida
   * (servidor, watch), que no mantienen la sesión en «Trabajando».
   */
  shells: { label: string; id?: string; server?: true }[];
  artifacts: { url: string; title: string | null }[];
};

export type RateLimit = {
  /** 0 a 100. */
  percent: number;
  /** Milisegundos desde la época a los que se reinicia la ventana. */
  resetsAt: number | null;
};

/** Límites de la cuenta (GET /api/account y evento `account`). */
export type AccountLimits = {
  fiveHour: RateLimit | null;
  sevenDay: RateLimit | null;
  /** Milisegundos desde la época del dato. */
  updatedAt: number;
};

export type Worktree = { name: string; path: string; branch: string | null };

export type ProjectInfo = {
  /** Carpeta del repositorio: el identificador estable del proyecto. */
  id: string;
  /** Nombre visible: el propio de Ajustes o, sin él, el de la carpeta. */
  name: string;
  path: string;
  harness: boolean;
  branch: string | null;
  worktrees: Worktree[];
  mono: string;
  color: string;
  visible: boolean;
  defaultMono: string;
  defaultColor: string;
  /** Comando de arranque efectivo (el propio de Ajustes o el de package.json); null si no hay. */
  runCommand: string | null;
  runSource: 'custom' | 'detected' | null;
  /** Lo detectado en package.json, aunque haya un comando propio. */
  runDetected: string | null;
};

/** `shell` es la «Terminal (sin agente)»: una shell normal en la carpeta del proyecto. */
export type AgentId = 'claude' | 'codex' | 'copilot' | 'opencode' | 'shell';
export type LocationId = 'main' | 'new-worktree' | 'existing-worktree';

export type SessionRequest = {
  project: string;
  agent: AgentId;
  location: LocationId;
  feature?: string;
  prompt?: string;
  /** Id de una conversación reciente de Claude o Codex que se retoma (sin prompt). */
  resume?: string;
};

/** Conversación reciente de Claude o Codex que se puede retomar (GET /api/recent). */
export type RecentSession = {
  id: string;
  agent: 'claude' | 'codex';
  project: string;
  /** Nombre del worktree ('' en el checkout principal). */
  worktree: string;
  title: string;
  /** Hecha según su estado de conversación o la marca antigua `[Closed] ` del título; null si está abierta. */
  done: Done | null;
  /** Milisegundos desde la época de la última modificación del transcript. */
  lastActivity: number;
  /** Actividad en los últimos minutos: puede seguir abierta en otra ventana. */
  possiblyOpen: boolean;
  sizeBytes: number;
  /** Archivada en la barra lateral: sale de su proyecto y se muestra en «Archivadas». */
  archived: boolean;
};

/** Lista de archivadas (PUT /api/archive): sesiones del panel por nombre y creación, y conversaciones por id. */
export type ArchiveList = { sessions: { name: string; created: number }[]; conversations: string[] };

/**
 * Estado visual de una sesión: lo que se pinta en luces, chips y textos. `shell` es
 * una terminal sin agente viva: en lugar de luz lleva un icono de terminal.
 */
export type VisualState = 'waiting' | 'working' | 'idle' | 'done' | 'alive' | 'ended' | 'shell';

// ------------------------------------------------------------------ Backlog

export type BacklogState = 'backlog' | 'todo' | 'in-progress' | 'done' | 'discarded';
export type BacklogWarning = 'legacy' | 'invalid-yaml' | 'status-mismatch' | 'id-mismatch';

/** Elemento de GET /api/projects/:id/backlog (campos de las tarjetas). */
export type BacklogItem = {
  /** Nombre del archivo sin `.md`. */
  id: string;
  file: string;
  /** Estado según la carpeta (manda sobre el campo `status`). */
  status: BacklogState;
  title: string;
  type: string | null;
  priority: string | null;
  created: string | null;
  updated: string | null;
  summary: string | null;
  /** Tiempo estimado de lectura del resumen, en segundos (0 sin resumen). */
  readSeconds: number;
  warnings: BacklogWarning[];
  etag: string;
};

/** Elemento completo de GET /api/projects/:id/backlog/:itemId. */
export type BacklogDetail = BacklogItem & {
  header: Record<string, unknown> | null;
  /** Markdown tras el título `#`. */
  body: string;
  source: string;
  /** Ruta relativa a la raíz del proyecto (docs/backlog/<estado>/<archivo>). */
  path: string;
};

export type BacklogList = { items: BacklogItem[]; pending: number; hasBacklog: boolean };

/** Cambio de un archivo de docs/backlog (o de docs/roadmap) en la vista previa del commit. */
export type CommitFile = { status: 'moved' | 'modified' | 'added' | 'deleted'; path: string; from?: string };

/** GET /api/projects/:id/{backlog,roadmap}/commit-preview. */
export type CommitPreview = {
  branch: string | null;
  detached: boolean;
  upstream: string | null;
  remote: string | null;
  files: CommitFile[];
  message: string;
  fingerprint: string;
};

export type CommitPhase = 'commit' | 'push' | 'done' | 'error';

export type Guide = { path: string; title: string; updated: number };

export type SkillAgent = 'claude' | 'codex' | 'copilot' | 'opencode';
/** Una copia de una skill: en qué agente u origen está y dónde (ruta para mostrar, nunca para pedir). */
export type SkillCopy = { agent: SkillAgent; label: string; path: string; hash: string };
/** Una skill (varias copias con el mismo nombre); la primera copia es la de por defecto. */
/** `own`: creada por nosotros (frontmatter `metadata.author` del proyecto, o subida a claude.ai por la cuenta); si no, de terceros. */
export type SkillSummary = { name: string; description: string | null; own: boolean; diverges: boolean; copies: SkillCopy[] };
export type SkillContent = {
  name: string;
  copy: number;
  agent: SkillAgent;
  label: string;
  path: string;
  frontmatter: Record<string, unknown>;
  body: string;
  files: string[];
};
export type McpTransport = 'stdio' | 'http' | 'sse' | 'connector';
/** Una copia de un MCP: en qué agente u origen está, dónde y su configuración ya normalizada y sin secretos (solo nombres de variables y cabeceras). */
export type McpCopy = {
  agent: SkillAgent;
  label: string;
  /** Archivo donde está definido (para mostrar); null en los conectores de claude.ai. */
  path: string | null;
  transport: McpTransport;
  command: string | null;
  args: string[];
  url: string | null;
  envNames: string[];
  headerNames: string[];
  extra: Record<string, string | number | boolean>;
  /** El archivo tenía líneas de este MCP que no se entendieron. */
  incomplete: boolean;
  /** Tiene archivo que abrir en VS Code. */
  openable: boolean;
};
/** Un MCP (varias copias con el mismo nombre); la primera copia es la de por defecto. */
export type McpSummary = { name: string; diverges: boolean; copies: McpCopy[] };
export type GuideContent = { path: string; title: string; source: string };

/** Datos de un lugar (checkout principal o worktree) para sus pestañas y su barra. */
export type PlaceInfo = {
  branch: string | null;
  /** Rama remota (solo en el checkout principal, y solo si la rama la tiene). */
  upstream: string | null;
  /** Commits por delante y por detrás: en `main`, de su rama remota (null sin ella); en un worktree, de la rama principal. */
  ahead: number | null;
  behind: number | null;
  dirty: boolean | null;
  /** Archivos cambiados; null si no se pudo calcular. */
  changes: number | null;
  /** Nombres de tmux de las sesiones del panel en este lugar. */
  sessions: string[];
};
export type WorktreeInfo = Omit<PlaceInfo, 'upstream'> & { name: string };
export type ChangesOverview = { base: string | null; main: PlaceInfo; worktrees: WorktreeInfo[] };

/** Estado de un archivo cambiado: añadido, modificado, borrado, renombrado, cambio de tipo o sin seguimiento. */
export type ChangeStatus = 'A' | 'M' | 'D' | 'R' | 'T' | 'U';
export type ChangedFile = {
  path: string;
  /** Ruta anterior de un renombrado. */
  oldPath: string | null;
  status: ChangeStatus;
  /** Líneas añadidas y quitadas; null en binarios y en archivos nuevos demasiado grandes para contarlas. */
  added: number | null;
  deleted: number | null;
  binary: boolean;
};
export type PlaceChanges = {
  /** Con qué se compara: la rama remota del checkout principal o la rama principal. */
  base: string | null;
  /** Commit de partida de la comparación. */
  mergeBase: string;
  /** Rama remota usada como base (solo en el checkout principal con rama remota). */
  upstream: string | null;
  files: ChangedFile[];
  /** La lista se cortó en el tope de archivos. */
  truncated: boolean;
  /** Archivos cambiados en total (más que `files.length` si se cortó). */
  total: number;
};
export type FileDiff = {
  path: string;
  oldPath: string | null;
  status: ChangeStatus;
  binary: boolean;
  tooLarge: boolean;
  /** Parche unificado; null en binarios y diffs demasiado grandes. */
  patch: string | null;
};

// ------------------------------------------------------------------ Roadmap
// Reflejan los tipos de panel/server/roadmap.ts (formato de rules/roadmap.md).

export type RoadmapState = 'todo' | 'in-progress' | 'done' | 'discarded';
export type RoadmapOwner = 'agente' | 'persona';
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

/** Fase del `README.md`; `goal` y `exit` son Markdown en bruto. */
export type RoadmapPhase = { number: number; name: string; goal: string | null; exit: string | null };

/** Tarea de GET /api/projects/:id/roadmap, con lo que el servidor calcula sobre el conjunto. */
export type RoadmapTask = {
  /** Nombre del archivo sin `.md`. */
  id: string;
  file: string;
  /** Estado según la carpeta (manda sobre el campo `status`). */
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
  /** Tiempo estimado de lectura del resumen, en segundos (0 sin resumen). */
  readSeconds: number;
  warnings: RoadmapWarning[];
  etag: string;
  /** En `todo` y con todas sus dependencias hechas. */
  ready: boolean;
  /** Dependencias no cumplidas; se calcula en todos los estados. */
  waitingFor: string[];
  isNext: boolean;
  unblocks: string[];
  /** Su resumen la declara pendiente de desglosar. */
  coarse: boolean;
};

/** Tarea completa de GET /api/projects/:id/roadmap/:taskId. */
export type RoadmapDetail = RoadmapTask & {
  header: Record<string, unknown> | null;
  /** Markdown tras el título `#`. */
  body: string;
  source: string;
  /** Ruta relativa a la raíz del proyecto (docs/roadmap/<estado>/<archivo>). */
  path: string;
};

export type RoadmapSummary = {
  /** Sin contar las descartadas. */
  total: number;
  done: number;
  inProgress: number;
  /** Tareas listas con `owner: persona`. */
  waitingForPerson: number;
};

export type RoadmapList = {
  hasRoadmap: boolean;
  /** Cambios sin commit en docs/roadmap. */
  pending: number;
  phases: RoadmapPhase[];
  /** Ordenadas por fase y orden. */
  tasks: RoadmapTask[];
  next: string | null;
  summary: RoadmapSummary;
};

/** Avance del roadmap de un proyecto en GET /api/overview. */
export type OverviewRoadmap = {
  total: number;
  done: number;
  waitingForPerson: number;
  next: { id: string; title: string; position: string | null } | null;
};

/** Los dos tableros de un proyecto: comparten las rutas de detalle, movimiento y commit. */
export type Board = 'backlog' | 'roadmap';

// ---------------------------------------------------------------- Historial

export type HistoryState = 'finalizada' | 'en curso' | 'bloqueada' | 'desconocido';

/** Entrada de GET /api/history (campos de la lista). */
export type HistoryEntry = {
  project: string;
  file: string;
  title: string;
  /** `YYYY-MM-DD HH:MM` o, si solo se conoce el día, `YYYY-MM-DD`. */
  date: string;
  /** La fecha no viene de un `Fecha:` válido (nombre del archivo o mtime). */
  approxDate: boolean;
  state: HistoryState;
  /** Primer pendiente sin marcar, o null. */
  firstPending: string | null;
  openPending: number;
  totalPending: number;
  etag: string;
  /** Es la última entrada de su proyecto (criterio de bin/session-status): sus pendientes son los vigentes. */
  latest: boolean;
};

export type PendingPoint = { index: number; text: string; done: boolean; doneDate: string | null };

/** Entrada completa de GET /api/history/:project/:file. */
export type HistoryDetail = HistoryEntry & {
  /** `.agent/history/<archivo>`. */
  path: string;
  rawState: string | null;
  /** Secciones `## ` sin «Pendiente de ti»; título '' para el texto previo a la primera. */
  sections: { title: string; body: string }[];
  hasPendingSection: boolean;
  pending: PendingPoint[];
  pendingNotes: string;
};

/** POST /api/history/pending/mark-old. */
export type MarkOldResult = {
  marked: number;
  entries: number;
  skipped: { project: string; file: string; reason: string }[];
};

// ------------------------------------------------------------------- Inicio

/** Proyecto de GET /api/overview. */
export type OverviewProject = {
  id: string;
  branch: string | null;
  backlog: { backlog: number; todo: number; inProgress: number };
  /** Null si el proyecto no tiene docs/roadmap. */
  roadmap?: OverviewRoadmap | null;
  worktrees: number;
  /** Milisegundos desde la época (0 si no se conoce). */
  lastActivity: number;
  lastEntry: { title: string; state: HistoryState; file: string } | null;
};

/** GET /api/overview: resumen de los proyectos visibles para Inicio. */
export type Overview = {
  projects: OverviewProject[];
  /** Pendientes vigentes: solo los de la última entrada de cada proyecto visible. */
  history: { openPending: number; entriesWithPending: number };
  recent: HistoryEntry[];
  gitName: string | null;
};
