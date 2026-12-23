import { execFile } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { parseDocument } from 'yaml';

// Lo común a los tableros de un proyecto (backlog y roadmap): archivos
// Markdown con cabecera YAML repartidos en carpetas de estado, con su lectura,
// su cambio de estado y su vigilancia. Solo se lee el checkout principal y la
// carpeta es la fuente de verdad del estado.

const execFileAsync = promisify(execFile);

const MAX_ITEM_BYTES = 1024 * 1024;
const WORDS_PER_MINUTE = 200;

export class BoardError<D = unknown> extends Error {
  readonly status: number;
  readonly item?: D;
  constructor(status: number, message: string, item?: D) {
    super(message);
    this.name = 'BoardError';
    this.status = status;
    this.item = item;
  }
}

export type BoardErrorClass<D> = new (status: number, message: string, item?: D) => BoardError<D>;

// ------------------------------------------------------------------- Análisis

type Split = {
  /** Texto de la cabecera (sin los `---`), o null si no hay o no se cierra. */
  header: string | null;
  /** Desplazamiento de la cabecera y del resto dentro del texto. */
  headerStart: number;
  headerEnd: number;
  rest: string;
  /** Empieza por `---` pero la cabecera no se cierra. */
  unclosed: boolean;
};

function splitFrontMatter(source: string): Split {
  const apertura = /^﻿?---[ \t]*\r?\n/.exec(source);
  if (!apertura) return { header: null, headerStart: 0, headerEnd: 0, rest: source, unclosed: false };
  const inicio = apertura[0].length;
  const cierre = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m;
  const resto = source.slice(inicio);
  // Una cabecera vacía (`---` seguido de `---`) también cuenta.
  const m = cierre.exec(resto);
  if (!m) return { header: null, headerStart: 0, headerEnd: 0, rest: source, unclosed: true };
  const fin = inicio + m.index;
  return { header: source.slice(inicio, fin), headerStart: inicio, headerEnd: fin, rest: source.slice(fin + m[0].length), unclosed: false };
}

// Analiza la cabecera en modo seguro: esquema core (fechas como texto), sin
// etiquetas propias y con el límite de alias por defecto de `yaml`. Devuelve
// null si el YAML no es válido o no es un mapa.
export function parseHeader(texto: string): Record<string, unknown> | null {
  let doc;
  try {
    doc = parseDocument(texto, { schema: 'core', customTags: [], uniqueKeys: true, prettyErrors: false });
  } catch {
    return null;
  }
  if (doc.errors.length > 0) return null;
  // Una etiqueta desconocida (p. ej. `!!js/function`) solo da un aviso en `yaml`: aquí invalida la cabecera.
  if (doc.warnings.length > 0) return null;
  let valor: unknown;
  try {
    valor = doc.toJS({ maxAliasCount: 50 });
  } catch {
    return null;
  }
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return null;
  return valor as Record<string, unknown>;
}

/** Valor escalar de la cabecera como texto recortado, o null si está vacío o no es un escalar. */
export const texto = (v: unknown): string | null =>
  typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : typeof v === 'number' || typeof v === 'boolean' ? String(v) : null;

export const esValla = (l: string) => /^\s{0,3}(```|~~~)/.test(l);

// Índice de la primera línea `# Título` fuera de bloques de código, o -1.
function indiceTitulo(lineas: string[]): number {
  let enCodigo = false;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i]!;
    if (esValla(l)) enCodigo = !enCodigo;
    else if (!enCodigo && /^#[ \t]+\S/.test(l)) return i;
  }
  return -1;
}

const limpiarTitulo = (l: string) => l.replace(/^#[ \t]+/, '').replace(/[ \t]+#+[ \t]*$/, '').trim();

export type BoardDocument = {
  /** Cabecera analizada; null si falta o no es válida. */
  header: Record<string, unknown> | null;
  /** Hay cabecera, o un `---` inicial sin cerrar, pero no se puede leer. */
  invalidHeader: boolean;
  /** Título `#` del documento, o null. */
  docTitle: string | null;
  /** Líneas tras el título `#` (todas las posteriores a la cabecera si no lo hay). */
  lines: string[];
  /** Markdown tras el título `#`. */
  body: string;
};

export function splitDocument(source: string): BoardDocument {
  const partes = splitFrontMatter(source);
  const header = partes.header === null ? null : parseHeader(partes.header);
  const invalidHeader = partes.header === null ? partes.unclosed : header === null;
  const lineas = partes.rest.split(/\r?\n/);
  const t = indiceTitulo(lineas);
  return {
    header,
    invalidHeader,
    docTitle: t >= 0 ? limpiarTitulo(lineas[t]!) : null,
    lines: t >= 0 ? lineas.slice(t + 1) : lineas,
    body: (t >= 0 ? lineas.slice(t + 1).join('\n') : partes.rest).replace(/^\s*\n/, ''),
  };
}

// Primer párrafo tras `## Resumen` (hasta una línea en blanco o un título).
export function extractSummary(body: string): string | null {
  const lineas = body.split(/\r?\n/);
  let enCodigo = false;
  let i = 0;
  for (; i < lineas.length; i++) {
    const l = lineas[i]!;
    if (esValla(l)) enCodigo = !enCodigo;
    else if (!enCodigo && /^##[ \t]+resumen[ \t]*#*[ \t]*$/i.test(l.trim())) break;
  }
  if (i >= lineas.length) return null;
  i++;
  while (i < lineas.length && lineas[i]!.trim() === '') i++;
  const parrafo: string[] = [];
  for (; i < lineas.length; i++) {
    const l = lineas[i]!;
    if (l.trim() === '' || /^#{1,6}[ \t]/.test(l) || esValla(l)) break;
    parrafo.push(l.trim());
  }
  return parrafo.length > 0 ? parrafo.join('\n') : null;
}

// A 200 palabras por minuto, redondeado a 10 s y con un mínimo de 10 s.
export function readSeconds(texto: string | null): number {
  if (!texto) return 0;
  const palabras = texto.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
  if (palabras === 0) return 0;
  return Math.max(10, Math.round(((palabras / WORDS_PER_MINUTE) * 60) / 10) * 10);
}

// ---------------------------------------------------------- Edición de cabecera

// Valor escalar de una línea `clave: valor` de primer nivel, con comillas
// opcionales y comentario final opcional. El grupo 3 es el valor.
const lineaClave = (clave: string) => new RegExp(`^(${clave}:[ \\t]*)(["']?)([^"'#\\r\\n]*?)\\2([ \\t]*(?:#.*)?)$`);

/**
 * Cambia solo las líneas `status:` y `updated:` de la cabecera, sin
 * reserializar el YAML: conserva comentarios, comillas, orden y saltos de
 * línea. Añade `updated` tras `status` si falta. Devuelve el texto nuevo o
 * lanza `error` (422) si la cabecera no admite la edición mínima.
 */
export function editStatus<D>(
  source: string,
  status: string,
  today: string,
  opts: { error: BoardErrorClass<D>; noHeader: string },
): string {
  const Fallo = opts.error;
  const partes = splitFrontMatter(source);
  if (partes.header === null) throw new Fallo(422, opts.noHeader);
  // Cada línea conserva su propio salto (\n o \r\n): el resto del texto queda idéntico.
  const lineas = partes.header.split(/(?<=\n)/);
  const eol = partes.header.includes('\r\n') ? '\r\n' : '\n';
  const reStatus = lineaClave('status');
  const reUpdated = lineaClave('updated');
  const sustituir = (i: number, re: RegExp, valor: string) => {
    const [, contenido, salto] = /^(.*?)(\r?\n)?$/s.exec(lineas[i]!)!;
    const m = re.exec(contenido!);
    if (!m) throw new Fallo(422, 'La cabecera tiene un formato que el panel no sabe editar sin reescribirla; cambia el estado a mano.');
    lineas[i] = `${m[1]}${m[2]}${valor}${m[2]}${m[4]}${salto ?? ''}`;
  };
  // Si la cabecera no acaba en salto de línea (p. ej. vacía), se añade uno antes de insertar.
  const asegurarSalto = (i: number) => {
    if (i >= 0 && i < lineas.length && !lineas[i]!.endsWith('\n')) lineas[i] += eol;
  };
  let iStatus = lineas.findIndex((l) => /^status:/.test(l));
  if (iStatus >= 0) {
    sustituir(iStatus, reStatus, status);
  } else {
    // Sin `status`: se añade al final de la cabecera.
    asegurarSalto(lineas.length - 1);
    lineas.push(`status: ${status}${eol}`);
    iStatus = lineas.length - 1;
  }
  if (lineas.findIndex((l) => /^updated:/.test(l)) >= 0) {
    sustituir(lineas.findIndex((l) => /^updated:/.test(l)), reUpdated, today);
  } else {
    asegurarSalto(iStatus);
    lineas.splice(iStatus + 1, 0, `updated: ${today}${eol}`);
  }

  const cabecera = lineas.join('');
  const nuevo = source.slice(0, partes.headerStart) + cabecera + source.slice(partes.headerEnd);
  // Comprobación final: la cabecera editada sigue siendo YAML válido con esos valores.
  const comprobada = parseHeader(cabecera);
  if (!comprobada || comprobada.status !== status || texto(comprobada.updated) !== today) {
    throw new Fallo(422, 'La cabecera tiene un formato que el panel no sabe editar sin reescribirla; cambia el estado a mano.');
  }
  return nuevo;
}

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ---------------------------------------------------------------------- Lectura

export type BoardItem<S extends string = string> = {
  /** Nombre del archivo sin `.md`. */
  id: string;
  file: string;
  /** Estado según la carpeta. */
  status: S;
  etag: string;
  source: string;
  /** Ruta relativa a la raíz del proyecto, con barras `/`. */
  path: string;
  warnings: readonly string[];
};

export type BoardContext<S extends string = string> = { id: string; file: string; status: S; etag: string };

/** Dónde vive un tablero y qué estados tiene: lo que basta para leer sus archivos. */
export type BoardFolder<S extends string = string> = {
  /** Carpeta del tablero relativa a la raíz del proyecto, con barras `/`. */
  dir: string;
  /** Patrón del identificador; sin puntos ni barras, para que no pueda formar una ruta. */
  idPattern: RegExp;
  states: readonly S[];
  /** Archivos sueltos de la carpeta del tablero que también cuentan como cambios. */
  extraFiles?: readonly string[];
};

export type BoardConfig<S extends string, D extends BoardItem<S>> = BoardFolder<S> & {
  transitions: Readonly<Record<S, readonly S[]>>;
  parse: (source: string, ctx: BoardContext<S>) => D;
  error: BoardErrorClass<D>;
  /** Motivo (422) por el que un elemento no se puede mover desde el panel, o null. */
  blocked: (item: D) => string | null;
  messages: {
    missingEtag: string;
    notFound: string;
    changed: string;
    alreadyIn: (to: string) => string;
    noHeader: string;
    movedUnreadable: string;
  };
};

export const isState = <S extends string>(states: readonly S[], v: unknown): v is S =>
  typeof v === 'string' && (states as readonly string[]).includes(v);

type Entrada<S extends string> = { state: S; file: string; abs: string; mtimeMs: number; size: number };

// Incluye la carpeta: un `git mv` externo conserva mtime y tamaño, y sin el
// estado un detalle obsoleto podría mover el elemento desde otra carpeta.
const etagDe = (s: { state: string; mtimeMs: number; size: number }) => `${s.state}:${s.mtimeMs}-${s.size}`;

// Archivos regulares con un identificador válido en cada carpeta de estado. Los
// enlaces simbólicos se ignoran: podrían apuntar fuera del proyecto.
async function scan<S extends string>(projectPath: string, board: BoardFolder<S>): Promise<{ exists: boolean; entries: Entrada<S>[] }> {
  const raiz = join(projectPath, board.dir);
  try {
    if (!(await lstat(raiz)).isDirectory()) return { exists: false, entries: [] };
  } catch {
    return { exists: false, entries: [] };
  }
  const entries: Entrada<S>[] = [];
  for (const state of board.states) {
    const dir = join(raiz, state);
    let nombres: string[];
    try {
      if (!(await lstat(dir)).isDirectory()) continue;
      nombres = await readdir(dir);
    } catch {
      continue;
    }
    for (const file of nombres.sort()) {
      if (!file.endsWith('.md') || !board.idPattern.test(file.slice(0, -3))) continue;
      const abs = join(dir, file);
      try {
        const s = await lstat(abs);
        if (s.isFile()) entries.push({ state, file, abs, mtimeMs: s.mtimeMs, size: s.size });
      } catch {
        // Desaparecido entre readdir y lstat.
      }
    }
  }
  return { exists: true, entries };
}

/** Contenido de un archivo suelto del tablero (p. ej. `README.md`); null si falta, es un enlace o es demasiado grande. */
export async function readBoardFile(projectPath: string, board: BoardFolder, file: string): Promise<string | null> {
  try {
    if (!(await lstat(join(projectPath, board.dir))).isDirectory()) return null;
    const ruta = join(projectPath, board.dir, file);
    const s = await lstat(ruta);
    if (!s.isFile() || s.size > MAX_ITEM_BYTES) return null;
    return await readFile(ruta, 'utf8');
  } catch {
    return null;
  }
}

/** Firma del contenido del tablero: cambia si se crea, mueve, borra o edita un elemento. */
export async function boardSignature(projectPath: string, board: BoardFolder): Promise<string> {
  const { exists, entries } = await scan(projectPath, board);
  const partes = entries.map((e) => `${e.state}/${e.file}:${etagDe(e)}`);
  for (const file of exists ? (board.extraFiles ?? []) : []) {
    try {
      const s = await lstat(join(projectPath, board.dir, file));
      partes.push(`${file}:${s.mtimeMs}-${s.size}`);
    } catch {
      // Sin ese archivo.
    }
  }
  return `${exists ? 1 : 0}|${partes.join('|')}`;
}

/** Carpeta del tablero y sus carpetas de estado, las que hay que vigilar. */
export const boardDirs = (projectPath: string, board: BoardFolder): string[] => [
  join(projectPath, board.dir),
  ...board.states.map((s) => join(projectPath, board.dir, s)),
];

/**
 * Último cambio conocido del tablero en milisegundos (0 si no existe): el mtime
 * más reciente entre sus elementos y sus carpetas de estado, que cambian al
 * mover o borrar un elemento aunque los archivos no se modifiquen.
 */
export async function boardLatestMtime(projectPath: string, board: BoardFolder): Promise<number> {
  const { exists, entries } = await scan(projectPath, board);
  if (!exists) return 0;
  let max = 0;
  for (const e of entries) max = Math.max(max, e.mtimeMs);
  for (const dir of boardDirs(projectPath, board)) {
    try {
      const st = await lstat(dir);
      if (st.isDirectory()) max = Math.max(max, st.mtimeMs);
    } catch {
      // Carpeta de estado inexistente.
    }
  }
  for (const file of board.extraFiles ?? []) {
    try {
      const st = await lstat(join(projectPath, board.dir, file));
      if (st.isFile()) max = Math.max(max, st.mtimeMs);
    } catch {
      // Sin ese archivo.
    }
  }
  return Math.floor(max);
}

// -------------------------------------------------------------------------- Git

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-C', cwd, ...args], { timeout: 10000, maxBuffer: 4 * 1024 * 1024 });
  return stdout;
}

/** Número de cambios sin commit en la carpeta (un renombrado cuenta como uno). 0 si no es un repositorio. */
export async function pendingIn(projectPath: string, dir: string): Promise<number> {
  try {
    const salida = await git(projectPath, ['status', '--porcelain', '--untracked-files=all', '--', dir]);
    return salida.split('\n').filter((l) => l.trim() !== '').length;
  } catch {
    return 0;
  }
}

async function isTracked(projectPath: string, rel: string): Promise<boolean> {
  try {
    await git(projectPath, ['ls-files', '--error-unmatch', '--', rel]);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------- Almacén

/** Cola en serie por clave (la ruta del proyecto). */
export class SerialQueue {
  private readonly locks = new Map<string, Promise<unknown>>();

  run<T>(clave: string, tarea: () => Promise<T>): Promise<T> {
    const previo = this.locks.get(clave) ?? Promise.resolve();
    const actual = previo.then(tarea, tarea);
    const cola = actual.catch(() => {});
    this.locks.set(clave, cola);
    void cola.then(() => {
      if (this.locks.get(clave) === cola) this.locks.delete(clave);
    });
    return actual;
  }
}

/**
 * Lector de un tablero con caché por archivo (mtime y tamaño) y serialización de
 * los movimientos por proyecto. Con la misma `queue`, dos tableros no ejecutan
 * a la vez operaciones de Git en un proyecto.
 */
export class BoardStore<S extends string, D extends BoardItem<S>> {
  private readonly config: BoardConfig<S, D>;
  private readonly queue: SerialQueue;
  private readonly cache = new Map<string, { etag: string; item: D }>();
  /** Para pruebas: número de archivos leídos del disco. */
  reads = 0;

  constructor(config: BoardConfig<S, D>, queue = new SerialQueue()) {
    this.config = config;
    this.queue = queue;
  }

  private async load(e: Entrada<S>): Promise<D | null> {
    const etag = etagDe(e);
    const enCache = this.cache.get(e.abs);
    if (enCache && enCache.etag === etag) return enCache.item;
    if (e.size > MAX_ITEM_BYTES) return null;
    let source: string;
    try {
      source = await readFile(e.abs, 'utf8');
    } catch {
      return null;
    }
    this.reads++;
    const item = this.config.parse(source, { id: e.file.slice(0, -3), file: e.file, status: e.state, etag });
    this.cache.set(e.abs, { etag, item });
    return item;
  }

  /** Todos los elementos, por estado y nombre; `exists` indica si está la carpeta del tablero. */
  async readAll(projectPath: string): Promise<{ exists: boolean; items: D[] }> {
    const { exists, entries } = await scan(projectPath, this.config);
    const vistos = new Set(entries.map((e) => e.abs));
    const prefijo = join(projectPath, this.config.dir) + '/';
    for (const k of this.cache.keys()) if (k.startsWith(prefijo) && !vistos.has(k)) this.cache.delete(k);
    const items: D[] = [];
    for (const e of entries) {
      const item = await this.load(e);
      if (item) items.push(item);
    }
    return { exists, items };
  }

  /** Elemento por identificador (el primero por orden de estados si hubiera duplicados). */
  async get(projectPath: string, id: string): Promise<D | null> {
    if (!this.config.idPattern.test(id)) return null;
    const file = `${id}.md`;
    for (const state of this.config.states) {
      const abs = join(projectPath, this.config.dir, state, file);
      try {
        const s = await lstat(abs);
        if (!s.isFile()) continue;
        const item = await this.load({ state, file, abs, mtimeMs: s.mtimeMs, size: s.size });
        if (item) return item;
      } catch {
        // No está en este estado.
      }
    }
    return null;
  }

  /** Ejecuta `tarea` en la cola en serie del proyecto, la misma de los movimientos (p. ej. el commit). */
  exclusive<T>(projectPath: string, tarea: () => Promise<T>): Promise<T> {
    return this.queue.run(projectPath, tarea);
  }

  /**
   * Mueve el elemento a `to`: valida la transición y el etag, edita `status` y
   * `updated` y mueve el archivo con `git mv` (y `git add` del destino) si está
   * en seguimiento o con rename si no. No hace commit. Lanza el error del tablero con el estado HTTP.
   */
  move(projectPath: string, id: string, to: unknown, etag: unknown, today = localDate()): Promise<D> {
    return this.queue.run(projectPath, async () => {
      const { states, transitions, messages, dir, error: Fallo } = this.config;
      if (!isState(states, to)) throw new Fallo(400, `Estado destino no válido: usa ${states.join(', ')}.`);
      if (typeof etag !== 'string' || etag === '') throw new Fallo(400, messages.missingEtag);
      const item = await this.get(projectPath, id);
      if (!item) throw new Fallo(404, messages.notFound);
      // El etag va antes que la transición: con un detalle obsoleto (p. ej. tras
      // un movimiento externo) se responde 409 con la versión actual, no 400.
      if (item.etag !== etag) throw new Fallo(409, messages.changed, item);
      const desde: S = item.status;
      if (desde === to) throw new Fallo(400, messages.alreadyIn(to));
      if (!transitions[desde].includes(to)) {
        throw new Fallo(400, `No se puede pasar de «${desde}» a «${to}»: permitidos ${transitions[desde].join(', ')}.`);
      }
      const motivo = this.config.blocked(item);
      if (motivo !== null) throw new Fallo(422, motivo);
      const nuevo = editStatus(item.source, to, today, { error: Fallo, noHeader: messages.noHeader });

      const origenRel = item.path;
      const destinoRel = `${dir}/${to}/${item.file}`;
      const origen = join(projectPath, origenRel);
      const carpeta = join(projectPath, dir, to);
      const destino = join(carpeta, item.file);
      if (await existe(destino)) throw new Fallo(409, `Ya existe ${destinoRel}: resuelve el duplicado a mano.`);
      await mkdir(carpeta, { recursive: true });

      // Primero el movimiento (si falla, no cambia nada) y luego la edición atómica en el destino.
      const enSeguimiento = await isTracked(projectPath, origenRel);
      const mover = async (de: string, a: string) => {
        if (enSeguimiento) await git(projectPath, ['mv', '--', de, a]);
        else await rename(join(projectPath, de), join(projectPath, a));
      };
      try {
        await mover(origenRel, destinoRel);
      } catch (e) {
        throw new Fallo(500, `No se pudo mover el archivo${e instanceof Error ? `: ${e.message.trim()}` : ''}.`);
      }
      try {
        await writeAtomic(destino, nuevo);
      } catch (e) {
        await mover(destinoRel, origenRel).catch(() => {});
        throw new Fallo(500, `No se pudo actualizar la cabecera${e instanceof Error ? `: ${e.message}` : ''}.`);
      }
      // Sin esto el índice tendría el renombrado con el contenido antiguo (`RM`).
      // Solo se añade lo que ya estaba en seguimiento.
      if (enSeguimiento) {
        try {
          await git(projectPath, ['add', '--', destinoRel]);
        } catch {
          // El movimiento ya está hecho; el índice queda como `RM`, que sigue siendo correcto.
        }
      }
      this.cache.delete(origen);
      const movido = await this.get(projectPath, id);
      if (!movido) throw new Fallo(500, messages.movedUnreadable);
      return movido;
    });
  }
}

async function existe(ruta: string): Promise<boolean> {
  try {
    await lstat(ruta);
    return true;
  } catch {
    return false;
  }
}

// Temporal en la misma carpeta y rename: nunca queda un archivo a medias.
export async function writeAtomic(ruta: string, contenido: string): Promise<void> {
  const dir = join(ruta, '..');
  const tmp = join(dir, `.${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}.tmp`);
  try {
    const modo = (await stat(ruta)).mode & 0o777;
    await writeFile(tmp, contenido, { encoding: 'utf8', mode: modo, flag: 'wx' });
    await rename(tmp, ruta);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
}

// --------------------------------------------------------------------- Vigilancia

export type WatchedProject = { id: string; path: string };

export type FolderWatcherOptions = {
  projects: () => Promise<WatchedProject[]>;
  onChange: (projectId: string) => void;
  /** Relectura de respaldo; por defecto 10 s. */
  fallbackMs?: number;
  debounceMs?: number;
  /** Firma de lo vigilado en un proyecto. */
  signature: (projectPath: string) => Promise<string>;
  /** Carpetas a vigilar con fs.watch. */
  dirs: (projectPath: string) => string[];
};

/**
 * Vigila unas carpetas de cada proyecto con fs.watch y una relectura de
 * respaldo. Solo avisa si cambia la firma.
 */
export class FolderWatcher {
  private readonly opts: FolderWatcherOptions;
  private readonly firmas = new Map<string, string>();
  private readonly rutas = new Map<string, string>();
  private readonly vigilantes = new Map<string, FSWatcher>();
  private readonly pendientes = new Map<string, NodeJS.Timeout>();
  private intervalo: NodeJS.Timeout | null = null;
  private parado = true;

  constructor(opts: FolderWatcherOptions) {
    this.opts = opts;
  }

  async start(): Promise<void> {
    this.parado = false;
    await this.sync(false);
    this.intervalo = setInterval(() => void this.sync(true), this.opts.fallbackMs ?? 10000);
    this.intervalo.unref();
  }

  stop(): void {
    this.parado = true;
    if (this.intervalo) clearInterval(this.intervalo);
    this.intervalo = null;
    for (const t of this.pendientes.values()) clearTimeout(t);
    this.pendientes.clear();
    for (const w of this.vigilantes.values()) w.close();
    this.vigilantes.clear();
  }

  /** Actualiza la firma de un proyecto sin avisar (tras un cambio que ya se ha anunciado). */
  mark(projectId: string): Promise<void> {
    return this.check(projectId, false);
  }

  /** Programa la comprobación de un proyecto (con debounce). */
  notify(projectId: string): void {
    if (this.parado || this.pendientes.has(projectId)) return;
    const t = setTimeout(() => {
      this.pendientes.delete(projectId);
      void this.check(projectId, true);
    }, this.opts.debounceMs ?? 150);
    t.unref();
    this.pendientes.set(projectId, t);
  }

  private async check(projectId: string, avisar: boolean): Promise<void> {
    const ruta = this.rutas.get(projectId);
    if (ruta === undefined || this.parado) return;
    let firma: string;
    try {
      firma = await this.opts.signature(ruta);
    } catch {
      return;
    }
    const anterior = this.firmas.get(projectId);
    this.firmas.set(projectId, firma);
    if (avisar && anterior !== undefined && anterior !== firma && !this.parado) this.opts.onChange(projectId);
    this.rearm(projectId, ruta);
  }

  // Mantiene un fs.watch por carpeta existente.
  private rearm(projectId: string, ruta: string): void {
    if (this.parado) return;
    for (const dir of this.opts.dirs(ruta)) {
      const clave = `${projectId}\0${dir}`;
      const previo = this.vigilantes.get(clave);
      if (previo) {
        // Si la carpeta se borró, el vigilante ya no sirve; se recrea cuando vuelva a existir.
        if (existsSync(dir)) continue;
        previo.close();
        this.vigilantes.delete(clave);
      }
      try {
        const w = watch(dir, { persistent: false }, () => this.notify(projectId));
        w.on('error', () => {
          w.close();
          this.vigilantes.delete(clave);
        });
        this.vigilantes.set(clave, w);
      } catch {
        // La carpeta no existe todavía: la relectura de respaldo volverá a intentarlo.
      }
    }
  }

  private async sync(avisar: boolean): Promise<void> {
    let proyectos: WatchedProject[];
    try {
      proyectos = await this.opts.projects();
    } catch {
      return;
    }
    if (this.parado) return;
    const ids = new Set(proyectos.map((p) => p.id));
    for (const [clave, w] of this.vigilantes) {
      if (!ids.has(clave.split('\0')[0]!)) {
        w.close();
        this.vigilantes.delete(clave);
      }
    }
    for (const id of [...this.rutas.keys()]) {
      if (!ids.has(id)) {
        this.rutas.delete(id);
        this.firmas.delete(id);
      }
    }
    for (const p of proyectos) {
      this.rutas.set(p.id, p.path);
      await this.check(p.id, avisar);
    }
  }
}
