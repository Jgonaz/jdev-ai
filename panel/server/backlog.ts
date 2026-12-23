import {
  BoardError,
  BoardStore,
  FolderWatcher,
  boardDirs,
  boardLatestMtime,
  boardSignature,
  editStatus,
  extractSummary,
  isState,
  pendingIn,
  readSeconds,
  splitDocument,
  texto,
} from './state-board.ts';
import type { BoardConfig, BoardFolder, FolderWatcherOptions, SerialQueue } from './state-board.ts';

// Lectura y cambio de estado del backlog de un proyecto (formato de
// rules/backlog.md). La mecánica común con el roadmap está en state-board.ts.

export { extractSummary, localDate, parseHeader, readSeconds, writeAtomic } from './state-board.ts';
export type { WatchedProject } from './state-board.ts';

export const STATES = ['backlog', 'todo', 'in-progress', 'done', 'discarded'] as const;
export type BacklogState = (typeof STATES)[number];

// Patrón de rules/backlog.md (BL-YYYYMMDD-HHMM-slug, el sufijo de un nombre
// repetido cabe en el slug). Sin puntos ni barras: no puede formar una ruta.
export const ITEM_ID_RE = /^BL-[0-9]{8}-[0-9]{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type BacklogWarning = 'legacy' | 'invalid-yaml' | 'status-mismatch' | 'id-mismatch';

export type BacklogItem = {
  /** Nombre del archivo sin `.md`; no depende del campo `id` de la cabecera. */
  id: string;
  file: string;
  /** Estado según la carpeta. */
  status: BacklogState;
  title: string;
  type: string | null;
  priority: string | null;
  created: string | null;
  updated: string | null;
  summary: string | null;
  /** Tiempo estimado de lectura del resumen; 0 si no hay resumen. */
  readSeconds: number;
  warnings: BacklogWarning[];
  etag: string;
};

export type BacklogDetail = BacklogItem & {
  /** Cabecera YAML analizada; null en el formato antiguo o con YAML inválido. */
  header: Record<string, unknown> | null;
  /** Markdown tras el título `#`. */
  body: string;
  source: string;
  /** Ruta relativa a la raíz del proyecto, con barras `/`. */
  path: string;
};

export class BacklogError extends BoardError<BacklogDetail> {
  constructor(status: number, message: string, item?: BacklogDetail) {
    super(status, message, item);
    this.name = 'BacklogError';
  }
}

export const isBacklogState = (v: unknown): v is BacklogState => isState(STATES, v);

// ------------------------------------------------------------------- Análisis

// Metadatos de la lista del formato antiguo (`- Tipo: finding`), solo hasta el
// primer `## ` tras el título, para no tomar listas del detalle.
function legacyMetadata(lineas: string[]): Record<string, string> {
  const claves: Record<string, string> = { id: 'id', tipo: 'type', estado: 'status', prioridad: 'priority', creado: 'created', actualizado: 'updated' };
  const meta: Record<string, string> = {};
  for (const l of lineas) {
    if (/^##[ \t]/.test(l)) break;
    const m = /^[-*][ \t]+(?:\*\*)?([\p{L}]+)(?:\*\*)?[ \t]*:[ \t]*(?:\*\*[ \t]*)?(.*)$/u.exec(l.trim());
    if (!m) continue;
    const clave = claves[m[1]!.toLowerCase()];
    const valor = m[2]!.replace(/`/g, '').trim();
    if (clave && valor !== '' && !(clave in meta)) meta[clave] = valor;
  }
  return meta;
}

export type ParseContext = { id: string; file: string; status: BacklogState; etag: string };

export function parseItem(source: string, ctx: ParseContext): BacklogDetail {
  const { header, invalidHeader, docTitle, lines, body } = splitDocument(source);
  const warnings: BacklogWarning[] = [];
  if (header === null) {
    warnings.push('legacy');
    if (invalidHeader) warnings.push('invalid-yaml');
  }
  const meta: Record<string, string | null> = header
    ? {
        id: texto(header.id),
        title: texto(header.title),
        type: texto(header.type),
        status: texto(header.status),
        priority: texto(header.priority),
        created: texto(header.created),
        updated: texto(header.updated),
      }
    : legacyMetadata(lines);

  if (header) {
    if (meta.status !== null && meta.status !== ctx.status) warnings.push('status-mismatch');
    if (meta.id !== null && meta.id !== ctx.id) warnings.push('id-mismatch');
  }
  const summary = extractSummary(body);
  return {
    id: ctx.id,
    file: ctx.file,
    status: ctx.status,
    title: meta.title ?? docTitle ?? ctx.id,
    type: meta.type ?? null,
    priority: meta.priority ?? null,
    created: meta.created ?? null,
    updated: meta.updated ?? null,
    summary,
    readSeconds: readSeconds(summary),
    warnings,
    etag: ctx.etag,
    header,
    body,
    source,
    path: `docs/backlog/${ctx.status}/${ctx.file}`,
  };
}

export function toListItem(d: BacklogDetail): BacklogItem {
  const { header: _h, body: _b, source: _s, path: _p, ...item } = d;
  return item;
}

// ------------------------------------------------------------------ Transiciones

// rules/backlog.md, más las vueltas atrás para deshacer errores (siempre por
// acción explícita de la persona). done ↔ discarded no se permite.
const TRANSITIONS: Record<BacklogState, readonly BacklogState[]> = {
  backlog: ['todo', 'in-progress', 'done', 'discarded'],
  todo: ['in-progress', 'done', 'discarded', 'backlog'],
  'in-progress': ['done', 'discarded', 'todo', 'backlog'],
  done: ['backlog', 'todo', 'in-progress'],
  discarded: ['backlog', 'todo', 'in-progress'],
};

export const allowedTransitions = (from: BacklogState): readonly BacklogState[] => TRANSITIONS[from];

/**
 * Cambia solo las líneas `status:` y `updated:` de la cabecera (ver
 * `editStatus`). Lanza BacklogError(422) si no admite la edición mínima.
 */
export function editHeader(source: string, status: BacklogState, today: string): string {
  return editStatus(source, status, today, { error: BacklogError, noHeader: BACKLOG_BOARD.messages.noHeader });
}

// ---------------------------------------------------------------------- Tablero

const BACKLOG_FOLDER: BoardFolder<BacklogState> = { dir: 'docs/backlog', idPattern: ITEM_ID_RE, states: STATES };

const BACKLOG_BOARD: BoardConfig<BacklogState, BacklogDetail> = {
  ...BACKLOG_FOLDER,
  transitions: TRANSITIONS,
  parse: parseItem,
  error: BacklogError,
  blocked: (item) => {
    if (!item.warnings.includes('legacy')) return null;
    return item.warnings.includes('invalid-yaml')
      ? 'La cabecera YAML del elemento no es válida: corrígela antes de moverlo desde el panel.'
      : 'El elemento usa el formato antiguo, sin cabecera YAML: migra antes al formato actual de rules/backlog.md.';
  },
  messages: {
    missingEtag: 'Falta el etag del elemento.',
    notFound: 'El elemento no existe.',
    changed: 'El elemento ha cambiado en disco desde que se abrió.',
    alreadyIn: (to) => `El elemento ya está en «${to}».`,
    noHeader: 'El elemento no tiene cabecera YAML.',
    movedUnreadable: 'El elemento se movió, pero no se puede leer.',
  },
};

/** Firma del contenido del backlog: cambia si se crea, mueve, borra o edita un elemento. */
export function backlogSignature(projectPath: string): Promise<string> {
  return boardSignature(projectPath, BACKLOG_FOLDER);
}

/** Último cambio conocido de docs/backlog en milisegundos (0 sin backlog). */
export function backlogLatestMtime(projectPath: string): Promise<number> {
  return boardLatestMtime(projectPath, BACKLOG_FOLDER);
}

/** Número de cambios sin commit en docs/backlog (un renombrado cuenta como uno). 0 si no es un repositorio. */
export function pendingChanges(projectPath: string): Promise<number> {
  return pendingIn(projectPath, BACKLOG_FOLDER.dir);
}

/** Lector y movimientos del backlog (ver BoardStore). */
export class BacklogStore extends BoardStore<BacklogState, BacklogDetail> {
  constructor(queue?: SerialQueue) {
    super(BACKLOG_BOARD, queue);
  }

  async list(projectPath: string): Promise<{ hasBacklog: boolean; items: BacklogDetail[] }> {
    const { exists, items } = await this.readAll(projectPath);
    return { hasBacklog: exists, items };
  }
}

// --------------------------------------------------------------------- Vigilancia

export type BacklogWatcherOptions = Omit<FolderWatcherOptions, 'signature' | 'dirs'> &
  Partial<Pick<FolderWatcherOptions, 'signature' | 'dirs'>>;

/**
 * Vigila docs/backlog y sus carpetas de estado de cada proyecto. Con
 * `signature` y `dirs` vigila otra cosa (p. ej. el historial).
 */
export class BacklogWatcher extends FolderWatcher {
  constructor(opts: BacklogWatcherOptions) {
    super({ ...opts, signature: opts.signature ?? backlogSignature, dirs: opts.dirs ?? ((ruta) => boardDirs(ruta, BACKLOG_FOLDER)) });
  }
}
