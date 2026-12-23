import type { VoiceStatus, VoiceSession, VoicePart } from '../shared/voice.ts';
import type {
  AccountLimits,
  ArchiveList,
  BacklogDetail,
  BacklogList,
  BacklogState,
  Board,
  CommitPreview,
  Done,
  ChangesOverview,
  FileDiff,
  Guide,
  GuideContent,
  HistoryDetail,
  HistoryEntry,
  MarkOldResult,
  McpSummary,
  Overview,
  ProjectInfo,
  RecentSession,
  RoadmapDetail,
  RoadmapList,
  RoadmapState,
  SessionInfo,
  SessionRequest,
  Settings,
  PlaceChanges,
  SkillContent,
  SkillSummary,
} from './types.ts';
import type { Blocker, RemovalCheck } from '../shared/project-removal.ts';
import type { ProjectGitInfo } from '../shared/project-info.ts';
import type { ActivityAgent, ActivityRange, ActivityResponse } from '../shared/activity.ts';
import type { JobsResponse } from '../shared/jobs.ts';
import type { AnswerRequest, AnswerResponse, ChatSendResponse, PromptResponse } from '../shared/chat.ts';
import type { ConversationResponse, FollowKind, FollowResponse } from '../shared/follow.ts';
import type { SettingsPatch } from './lib/settingsPatch.ts';
import { parseImageHeaders } from './lib/imageZoom.ts';
import type { ImageMeta } from './lib/imageZoom.ts';
import { USER_PROJECT } from './lib/route.ts';
import type { PlaceRef } from './lib/route.ts';
import type { ScrollState } from './lib/scrollbar.ts';
import { noteServerTime } from './lib/serverClock.ts';

/** Orden de scroll por el historial de tmux (ver POST /api/sessions/:name/scroll). `line` es la posición, en líneas sobre el final. */
export type ScrollRequest = { action: 'top' | 'bottom' | 'page-up' | 'page-down' } | { action: 'line'; line: number };

export class ApiError extends Error {
  readonly status: number;
  /** Código de máquina del `error` (`code` del JSON del servidor), si lo trae: p. ej. `tui-busy`. */
  readonly code: string | null;
  /** Bloqueos de un 409 al eliminar un proyecto; null en cualquier otro error. */
  readonly blockers: Blocker[] | null;
  constructor(status: number, message: string, code: string | null = null, blockers: Blocker[] | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.blockers = blockers;
  }
}

// Mensaje (y código, si lo hay) de una respuesta no satisfactoria: el `error` del JSON del servidor.
async function errorMessage(res: Response): Promise<string> {
  return (await errorInfo(res)).message;
}

async function errorInfo(res: Response): Promise<{ message: string; code: string | null; blockers: Blocker[] | null }> {
  if (res.status === 401) return { message: 'Acceso no autorizado: abre de nuevo la URL con el token que imprime bin/panel.', code: null, blockers: null };
  try {
    const cuerpo = (await res.json()) as { error?: unknown; code?: unknown; blockers?: unknown };
    if (typeof cuerpo.error === 'string') {
      return {
        message: cuerpo.error,
        code: typeof cuerpo.code === 'string' ? cuerpo.code : null,
        blockers: Array.isArray(cuerpo.blockers) ? (cuerpo.blockers as Blocker[]) : null,
      };
    }
  } catch {
    // Cuerpo no JSON: se queda el mensaje genérico.
  }
  return { message: `Error ${res.status}`, code: null, blockers: null };
}

async function request<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  const antes = Date.now();
  try {
    res = await fetch(ruta, {
      ...init,
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    });
  } catch {
    throw new ApiError(0, 'No se pudo contactar con el panel.');
  }
  noteServerTime(res.headers.get('X-Server-Time'), antes, Date.now());
  if (!res.ok) {
    const { message, code, blockers } = await errorInfo(res);
    throw new ApiError(res.status, message, code, blockers);
  }
  return (await res.json()) as T;
}

export const api = {
  settings: () => request<Settings>('/api/settings'),
  saveSettings: (parche: SettingsPatch) =>
    request<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(parche) }),
  projects: () => request<{ projects: ProjectInfo[] }>('/api/projects').then((r) => r.projects),
  sessions: () => request<{ sessions: SessionInfo[]; tmuxSocket?: string; home?: string }>('/api/sessions'),
  previewSession: (entrada: SessionRequest, signal?: AbortSignal) =>
    request<{ command: string; args: string[] }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ ...entrada, dryRun: true }),
      signal,
    }),
  createSession: (entrada: SessionRequest) =>
    request<{ session: SessionInfo; command: string }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(entrada),
    }),
  /**
   * Arranca el comando de arranque del proyecto en una terminal sin agente, en el
   * checkout principal o en un worktree (`worktree`, '' para el principal), o
   * devuelve la que ya está viva.
   */
  startProject: (proyecto: string, worktree = '') =>
    request<{ session: SessionInfo; created: boolean }>(`${projectBase(proyecto)}/run`, {
      method: 'POST',
      ...(worktree ? { body: JSON.stringify({ worktree }) } : {}),
    }),
  /** Para el proyecto: Ctrl+C y termina su terminal de arranque. */
  stopProject: (proyecto: string) =>
    request<{ stopped: boolean; graceful: boolean }>(`${projectBase(proyecto)}/run`, { method: 'DELETE' }),
  /** Qué impediría eliminar del disco un proyecto archivado (ver server/project-removal.ts). */
  /** Propiedades de Git del proyecto (remoto, último commit y trabajo sin subir), solo leyendo. */
  projectInfo: (proyecto: string, signal?: AbortSignal) => request<ProjectGitInfo>(`${projectBase(proyecto)}/info`, { signal }),
  removalCheck: (proyecto: string, signal?: AbortSignal) => request<RemovalCheck>(`${projectBase(proyecto)}/removal-check`, { signal }),
  /** Elimina del disco un proyecto archivado; `confirm` es su nombre. Con bloqueos nuevos responde 409 y el ApiError trae `blockers`. */
  removeProject: (proyecto: string, confirm: string) =>
    request<{ removed: boolean }>(projectBase(proyecto), { method: 'DELETE', body: JSON.stringify({ confirm }) }),
  recent: () => request<{ recent: RecentSession[] }>('/api/recent').then((r) => r.recent),
  /** Archiva o desarchiva una sesión del panel (por su nombre de tmux) o una conversación fuera del panel (por su id). */
  setArchived: (kind: 'session' | 'conversation', id: string, archived: boolean) =>
    request<ArchiveList>('/api/archive', { method: 'PUT', body: JSON.stringify({ kind, id, archived }) }),
  /** Elimina definitivamente algo archivado: una conversación (su transcript) o una sesión (la termina y borra su transcript). */
  deleteArchived: (kind: 'session' | 'conversation', id: string) =>
    request<ArchiveList & { deleted: boolean }>('/api/archive', { method: 'DELETE', body: JSON.stringify({ kind, id, confirm: true }) }),
  /** Marca una conversación como hecha (con nota opcional) o la reabre. `clave` es la `conversationKey` de la sesión o el id de la conversación. */
  setConversationState: (clave: string, state: 'done' | 'open', note?: string) =>
    request<{ key: string; state: 'done' | 'open'; done: Done | null }>(`/api/conversations/${encodeURIComponent(clave)}/state`, {
      method: 'PUT',
      body: JSON.stringify(note ? { state, note } : { state }),
    }),
  account: () => request<{ account: AccountLimits | null }>('/api/account').then((r) => r.account),
  killSession: (nombre: string) =>
    request<{ deleted: boolean }>(`/api/sessions/${encodeURIComponent(nombre)}`, {
      method: 'DELETE',
      headers: { 'X-Jdev-Confirm': 'yes' },
    }),
  renameSession: (nombre: string, title: string) =>
    request<{ renamed: boolean; name: string; title: string }>(`/api/sessions/${encodeURIComponent(nombre)}/title`, {
      method: 'PUT',
      body: JSON.stringify({ title }),
    }),
  /** Lo nuevo de un subagente o una shell en segundo plano de una sesión, desde el byte `from` (null: la primera lectura). */
  follow: (sesion: string, kind: FollowKind, id: string, from: number | null, signal?: AbortSignal) =>
    request<FollowResponse>(
      `/api/sessions/${encodeURIComponent(sesion)}/follow/${kind}/${encodeURIComponent(id)}${from === null ? '' : `?from=${from}`}`,
      { signal },
    ),
  /** Lo nuevo de la conversación de una sesión de Claude desde el byte `from` (0: la primera lectura). */
  conversation: (sesion: string, from: number, signal?: AbortSignal) =>
    request<ConversationResponse>(`/api/sessions/${encodeURIComponent(sesion)}/conversation?from=${from}`, { signal }),
  /** Envía un mensaje (de una o varias líneas) a la sesión de Claude, como si se escribiera en su terminal. */
  sendInput: (sesion: string, text: string) =>
    request<ChatSendResponse>(`/api/sessions/${encodeURIComponent(sesion)}/input`, { method: 'POST', body: JSON.stringify({ text }) }),
  /** Qué hay abierto en la terminal de una sesión de Claude y el chat puede contestar: una pregunta, un permiso, otra ventana o nada. */
  prompt: (sesion: string, signal?: AbortSignal) =>
    request<PromptResponse>(`/api/sessions/${encodeURIComponent(sesion)}/prompt`, { signal }).then((r) => r.prompt ?? null),
  /** Contesta en la terminal una pregunta de Claude o un permiso. Falla con 409 `tui-mismatch` o `not-pending` (ver `AnswerConflict`). */
  answer: (sesion: string, cuerpo: AnswerRequest) =>
    request<AnswerResponse>(`/api/sessions/${encodeURIComponent(sesion)}/answer`, { method: 'POST', body: JSON.stringify(cuerpo) }),
  /** Sonidos de Windows disponibles para los avisos ([] fuera de WSL). */
  windowsSounds: () => request<{ windows: string[] }>('/api/sounds'),
  scrollState: (nombre: string, signal?: AbortSignal) =>
    request<ScrollState>(`/api/sessions/${encodeURIComponent(nombre)}/scroll`, { signal }),
  scrollSession: (nombre: string, orden: ScrollRequest) =>
    request<ScrollState>(`/api/sessions/${encodeURIComponent(nombre)}/scroll`, { method: 'POST', body: JSON.stringify(orden) }),
  backlog: (proyecto: string, signal?: AbortSignal) => request<BacklogList>(`${projectBase(proyecto)}/backlog`, { signal }),
  backlogItem: (proyecto: string, item: string, signal?: AbortSignal) =>
    request<{ item: BacklogDetail }>(`${projectBase(proyecto)}/backlog/${encodeURIComponent(item)}`, { signal }).then((r) => r.item),
  roadmap: (proyecto: string, signal?: AbortSignal) => request<RoadmapList>(`${projectBase(proyecto)}/roadmap`, { signal }),
  roadmapTask: (proyecto: string, tarea: string, signal?: AbortSignal) =>
    request<{ item: RoadmapDetail }>(`${projectBase(proyecto)}/roadmap/${encodeURIComponent(tarea)}`, { signal }).then((r) => r.item),
  commitPreview: (proyecto: string, tablero: Board, signal?: AbortSignal) =>
    request<CommitPreview>(`${projectBase(proyecto)}/${tablero}/commit-preview`, { signal }),
  guides: (proyecto: string, signal?: AbortSignal) =>
    request<{ guides: Guide[] }>(`${projectBase(proyecto)}/guides`, { signal }).then((r) => r.guides),
  guide: (proyecto: string, ruta: string, signal?: AbortSignal) =>
    request<GuideContent>(`${projectBase(proyecto)}/guides/content?${new URLSearchParams({ path: ruta }).toString()}`, { signal }),
  /** Skills del proyecto, o las de usuario con `USER_PROJECT`. */
  skills: (proyecto: string, signal?: AbortSignal) =>
    request<{ skills: SkillSummary[] }>(`${skillsBase(proyecto)}`, { signal }).then((r) => r.skills),
  /** Contenido de una skill por nombre y número de copia (nunca por ruta). */
  skill: (proyecto: string, nombre: string, copia: number, signal?: AbortSignal) =>
    request<SkillContent>(`${skillsBase(proyecto)}/content?${new URLSearchParams({ skill: nombre, copy: String(copia) }).toString()}`, { signal }),
  /** Abre la carpeta de una copia de la skill en VS Code (501 si `code` no existe). */
  openSkill: (proyecto: string, nombre: string, copia: number) =>
    request<{ opened: boolean }>(`${skillsBase(proyecto)}/open`, { method: 'POST', body: JSON.stringify({ skill: nombre, copy: copia }) }),
  /** MCPs del proyecto, o los de usuario con `USER_PROJECT`; ya normalizados y sin secretos. */
  mcps: (proyecto: string, signal?: AbortSignal) => request<{ mcps: McpSummary[] }>(mcpsBase(proyecto), { signal }).then((r) => r.mcps),
  /** Abre en VS Code el archivo donde está definida una copia del MCP (400 con los conectores de claude.ai, 501 si `code` no existe). */
  openMcp: (proyecto: string, nombre: string, copia: number) =>
    request<{ opened: boolean }>(`${mcpsBase(proyecto)}/open`, { method: 'POST', body: JSON.stringify({ mcp: nombre, copy: copia }) }),
  /** Lugares del proyecto (checkout principal y worktrees) con sus datos. */
  changes: (proyecto: string, signal?: AbortSignal) => request<ChangesOverview>(`${projectBase(proyecto)}/changes`, { signal }),
  placeChanges: (proyecto: string, lugar: PlaceRef, signal?: AbortSignal) =>
    request<PlaceChanges>(`${projectBase(proyecto)}/changes/${placePath(lugar)}`, { signal }),
  placeDiff: (proyecto: string, lugar: PlaceRef, ruta: string, signal?: AbortSignal) =>
    request<FileDiff>(`${projectBase(proyecto)}/changes/${placePath(lugar)}/diff?${new URLSearchParams({ path: ruta }).toString()}`, { signal }),
  /** Archivos cambiados por proyecto visible (barra lateral de Cambios); null si no se pudo calcular. */
  changesSummary: (signal?: AbortSignal) => request<{ projects: Record<string, number | null> }>('/api/changes', { signal }).then((r) => r.projects),
  overview: (signal?: AbortSignal) => request<Overview>('/api/overview', { signal }),
  /** Tareas programadas (crontab y timers de systemd --user) de los proyectos visibles. */
  jobs: (signal?: AbortSignal) => request<JobsResponse>('/api/jobs', { signal }),
  activity: (range: ActivityRange, agent: ActivityAgent, signal?: AbortSignal) =>
    request<ActivityResponse>(`/api/activity?${new URLSearchParams({ range, agent }).toString()}`, { signal }),
  history: (signal?: AbortSignal) => request<{ entries: HistoryEntry[] }>('/api/history', { signal }).then((r) => r.entries),
  historyEntry: (proyecto: string, archivo: string, signal?: AbortSignal) =>
    request<{ entry: HistoryDetail }>(historyBase(proyecto, archivo), { signal }).then((r) => r.entry),
};

const placePath = (l: PlaceRef) => (l.kind === 'main' ? 'main' : `wt/${encodeURIComponent(l.name)}`);
const historyBase = (proyecto: string, archivo: string) => `/api/history/${encodeURIComponent(proyecto)}/${encodeURIComponent(archivo)}`;

/** Resultado de marcar un pendiente: el 409 trae la versión actual de la entrada. */
export type PendingResult =
  | { ok: true; entry: HistoryDetail }
  | { ok: false; status: number; error: string; entry?: HistoryDetail };

/** POST /api/history/:project/:file/pending. No lanza: los rechazos y los fallos de red vuelven como resultado. */
export async function setHistoryPending(proyecto: string, archivo: string, index: number, done: boolean, etag: string): Promise<PendingResult> {
  let res: Response;
  try {
    res = await fetch(`${historyBase(proyecto, archivo)}/pending`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index, done, etag }),
    });
  } catch {
    return { ok: false, status: 0, error: 'No se pudo contactar con el panel.' };
  }
  if (res.status === 401) return { ok: false, status: 401, error: await errorMessage(res) };
  try {
    const cuerpo = (await res.json()) as { error?: unknown; entry?: HistoryDetail };
    if (res.ok && cuerpo.entry) return { ok: true, entry: cuerpo.entry };
    return {
      ok: false,
      status: res.status,
      error: typeof cuerpo.error === 'string' ? cuerpo.error : `Error ${res.status}`,
      ...(cuerpo.entry ? { entry: cuerpo.entry } : {}),
    };
  } catch {
    return { ok: false, status: res.status, error: res.ok ? 'Respuesta del panel ilegible.' : `Error ${res.status}` };
  }
}

/**
 * POST /api/history/pending/mark-old: marca como hechos los pendientes de las
 * entradas anteriores a la última de cada proyecto (o solo de `proyecto`).
 */
export const markOldPending = (proyecto: string | null) =>
  request<MarkOldResult>('/api/history/pending/mark-old', {
    method: 'POST',
    body: JSON.stringify(proyecto ? { project: proyecto } : {}),
  });

const projectBase = (proyecto: string) => `/api/projects/${encodeURIComponent(proyecto)}`;
const skillsBase = (proyecto: string) => (proyecto === USER_PROJECT ? '/api/user-skills' : `${projectBase(proyecto)}/skills`);
const mcpsBase = (proyecto: string) => (proyecto === USER_PROJECT ? '/api/user-mcps' : `${projectBase(proyecto)}/mcps`);

/** Resultado de mover un elemento o una tarea: el 409 trae su versión actual. */
export type MoveResult<D = BacklogDetail> =
  | { ok: true; item: D }
  | { ok: false; status: number; error: string; item?: D };

// POST …/:tablero/:id/move. No lanza: los rechazos (400, 409, 422, red) vuelven como resultado.
async function moveBoardItem<D>(proyecto: string, tablero: Board, item: string, to: string, etag: string): Promise<MoveResult<D>> {
  let res: Response;
  try {
    res = await fetch(`${projectBase(proyecto)}/${tablero}/${encodeURIComponent(item)}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, etag }),
    });
  } catch {
    return { ok: false, status: 0, error: 'No se pudo contactar con el panel.' };
  }
  if (res.ok) {
    try {
      return { ok: true, item: ((await res.json()) as { item: D }).item };
    } catch {
      return { ok: false, status: res.status, error: 'Respuesta del panel ilegible.' };
    }
  }
  if (res.status === 401) return { ok: false, status: 401, error: await errorMessage(res) };
  try {
    const cuerpo = (await res.json()) as { error?: unknown; item?: D };
    return {
      ok: false,
      status: res.status,
      error: typeof cuerpo.error === 'string' ? cuerpo.error : `Error ${res.status}`,
      ...(cuerpo.item ? { item: cuerpo.item } : {}),
    };
  } catch {
    return { ok: false, status: res.status, error: `Error ${res.status}` };
  }
}

export const moveBacklogItem = (proyecto: string, item: string, to: BacklogState, etag: string) =>
  moveBoardItem<BacklogDetail>(proyecto, 'backlog', item, to, etag);

export const moveRoadmapTask = (proyecto: string, tarea: string, to: RoadmapState, etag: string) =>
  moveBoardItem<RoadmapDetail>(proyecto, 'roadmap', tarea, to, etag);

/** Resultado del commit del backlog o del roadmap: 200 hecho, 207 commit sin push, otro estado rechazado (sin commit). */
export type CommitResponse =
  | { kind: 'ok'; commit: string; pushed: boolean; output: string }
  | { kind: 'push-failed'; commit: string; error: string; output: string }
  | { kind: 'failed'; status: number; error: string; output: string };

/** POST …/{backlog,roadmap}/commit. No lanza: los rechazos y los fallos de red vuelven como resultado. */
export async function commitBoard(
  proyecto: string,
  tablero: Board,
  cuerpo: { message: string; push: boolean; fingerprint: string },
): Promise<CommitResponse> {
  let res: Response;
  try {
    res = await fetch(`${projectBase(proyecto)}/${tablero}/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    return { kind: 'failed', status: 0, error: 'No se pudo contactar con el panel; revisa el estado del repositorio antes de reintentar.', output: '' };
  }
  if (res.status === 401) return { kind: 'failed', status: 401, error: await errorMessage(res), output: '' };
  let datos: { commit?: unknown; pushed?: unknown; output?: unknown; error?: unknown } = {};
  try {
    datos = (await res.json()) as typeof datos;
  } catch {
    // Cuerpo ilegible: se trata con el estado HTTP.
  }
  const output = typeof datos.output === 'string' ? datos.output : '';
  const error = typeof datos.error === 'string' ? datos.error : `Error ${res.status}`;
  const commit = typeof datos.commit === 'string' ? datos.commit : '';
  if (res.status === 200) return { kind: 'ok', commit, pushed: datos.pushed === true, output };
  if (res.status === 207) return { kind: 'push-failed', commit, error, output };
  return { kind: 'failed', status: res.status, error, output };
}

/** URL de un WebSocket del propio origen (ws o wss según la página). */
export function wsUrl(ruta: string): string {
  const base = new URL(ruta, window.location.href);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  return base.toString();
}

/** URL de una imagen servida por el panel. Una ruta relativa se resuelve en el directorio de la sesión. */
export function imageUrl(path: string, session?: string | null): string {
  const params = new URLSearchParams();
  if (session) params.set('session', session);
  params.set('path', path);
  return `/api/image?${params.toString()}`;
}

/**
 * Comprueba una imagen con HEAD y devuelve sus datos (tamaño y dimensiones). HEAD
 * no lleva cuerpo, así que ante un error se repite como GET para leer el motivo
 * (403, 404, 413, 415…) que el servidor explica en castellano.
 */
export async function probeImage(path: string, session: string | null, signal?: AbortSignal): Promise<ImageMeta> {
  const url = imageUrl(path, session);
  try {
    const head = await fetch(url, { method: 'HEAD', signal });
    if (head.ok) return parseImageHeaders(head.headers);
    const res = await fetch(url, { signal });
    throw new ApiError(res.status, await errorMessage(res));
  } catch (e) {
    if (e instanceof ApiError || signal?.aborted) throw e;
    throw new ApiError(0, 'No se pudo contactar con el panel.');
  }
}

export type UploadedImage = { path: string; name: string; size: number };

/** Sube una imagen a POST /api/uploads. Un fallo de red se trata como un rechazo más. */
export async function uploadImage(archivo: Blob, tipo: string): Promise<UploadedImage> {
  let res: Response;
  try {
    res = await fetch('/api/uploads', { method: 'POST', headers: { 'Content-Type': tipo }, body: archivo });
  } catch {
    throw new ApiError(0, 'No se pudo contactar con el panel para subir la imagen.');
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return (await res.json()) as UploadedImage;
}

export const voiceApi = {
  status: () => request<VoiceStatus>('/api/voice'),
  install: (voice: string) => request<VoiceStatus>('/api/voice', { method: 'POST', body: JSON.stringify({ action: 'install', voice }) }),
  turns: (session: VoiceSession) => request<string[]>('/api/voice', { method: 'POST', body: JSON.stringify({ action: 'turns', session }) }),
  text: (session: VoiceSession, turn: string, part: number, signal: AbortSignal) =>
    request<{ text: string; count: number }>('/api/voice', {
      method: 'POST', body: JSON.stringify({ action: 'text', session, turn, part }), signal,
    }),
  async audio(part: VoicePart, signal: AbortSignal, action: 'audio' | 'edge-audio' = 'audio') {
    const res = await fetch('/api/voice', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...part, action }), signal,
    });
    if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
    return { blob: await res.blob(), count: Number(res.headers.get('X-Voice-Parts')) };
  },
};
