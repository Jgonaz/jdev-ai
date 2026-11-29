import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, normalize, posix, resolve, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { JobInfo, JobState, JobStatus, JobsResponse } from '../shared/jobs.ts';
import { describeCron, nextRun, parseCron } from './cron.ts';

// Tareas programadas de los proyectos (Inicio › «Tareas programadas», GET /api/jobs).
// Solo lee: el crontab de la persona (`crontab -l`), sus timers de `systemd --user`,
// el journal de cron y, si el proyecto lo declara en `.agent/jobs.yaml`, el comando de
// estado (código del proyecto, con la misma confianza que su comando de arranque) y la
// carpeta de registros. Nada de esto se modifica.

// ------------------------------------------------------------------ Ejecución

export type ExecResult = { ok: boolean; stdout: string; stderr: string };
export type Exec = (file: string, args: string[], opts: { cwd?: string; timeoutMs: number; maxBuffer?: number }) => Promise<ExecResult>;

/** Ejecuta un comando sin shell, sin entrada estándar y con tiempo límite. Nunca lanza. */
export const runCommand: Exec = (file, args, opts) =>
  new Promise((ok) => {
    try {
      const hijo = execFile(
        file,
        args,
        { cwd: opts.cwd, timeout: opts.timeoutMs, maxBuffer: opts.maxBuffer ?? 1024 * 1024, killSignal: 'SIGKILL', encoding: 'utf8', windowsHide: true },
        (err, stdout, stderr) => ok({ ok: !err, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') }),
      );
      hijo.stdin?.end();
    } catch {
      ok({ ok: false, stdout: '', stderr: '' });
    }
  });

/** Tiempo límite de los comandos del sistema (crontab, journalctl, systemctl). */
const SYSTEM_TIMEOUT_MS = 5000;
/** Tiempo límite del comando de estado de un proyecto. */
export const STATUS_TIMEOUT_MS = 5000;
/** Ventana del journal de cron en la que se busca el último lanzamiento. */
const JOURNAL_DAYS = 7;
export const JOBS_TTL_MS = 60_000;

// ------------------------------------------------------------------ Proyectos

export type JobsProject = { id: string; name: string; path: string; harness: boolean; visible: boolean };

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Proyecto al que pertenece un comando: el de ruta más larga que aparece en él como
 * ruta completa (`<ruta>/…`, `<ruta>` o `<ruta> …`). Participan también los ocultos, para
 * que su tarea no se atribuya al harness; y una ruta de `<harness>/projects/` que no
 * sea de un proyecto conocido tampoco es del harness.
 */
export function ownerOf(texto: string, proyectos: readonly JobsProject[]): JobsProject | null {
  let mejor: JobsProject | null = null;
  for (const p of proyectos) {
    const ruta = p.path.replace(/[\\/]+$/, '');
    const final = p.harness ? `(?=$|[\\s"';)&|]|/(?!projects(?:[/\\s"';)&|]|$)))` : `(?=$|[\\s/"';)&|])`;
    if (!new RegExp(`(?:^|[\\s"'=:(;&|])${escapar(ruta)}${final}`).test(texto)) continue;
    if (!mejor || ruta.length > mejor.path.length) mejor = p;
  }
  return mejor;
}

/** Nombre del script de un comando: el primer argumento que contiene la ruta del proyecto o, si no, el primero. */
export function scriptName(comando: string, rutaProyecto: string): string {
  const palabras = comando.split(/\s+/).map((w) => w.replace(/^["']|["']$/g, '')).filter((w) => w !== '');
  const propio = palabras.find((w) => w.includes(rutaProyecto));
  return basename(propio ?? palabras[0] ?? comando);
}

// --------------------------------------------------------------- .agent/jobs.yaml

export type JobDeclaration = { match: string; name?: string; status?: string; log?: string };

/** Ruta del archivo de declaración de un proyecto. */
export const jobsFile = (raiz: string): string => join(raiz, '.agent', 'jobs.yaml');

/** Ruta relativa que no sale de la raíz del proyecto. */
function insideProject(valor: string): boolean {
  if (valor.trim() === '' || isAbsolute(valor)) return false;
  const n = normalize(valor);
  return n !== '..' && !n.startsWith(`..${sep}`);
}

/**
 * Valida el contenido de `.agent/jobs.yaml`. Devuelve las declaraciones o el motivo
 * por el que todo el archivo se ignora (un campo no válido invalida el archivo entero).
 */
export function parseJobsFile(texto: string): { ok: true; jobs: JobDeclaration[] } | { ok: false; reason: string } {
  let doc: unknown;
  try {
    doc = parseYaml(texto);
  } catch (e) {
    return { ok: false, reason: `YAML no válido (${e instanceof Error ? e.message.split('\n')[0] : String(e)})` };
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc) || !Array.isArray((doc as { jobs?: unknown }).jobs)) {
    return { ok: false, reason: 'se esperaba «jobs:» con una lista' };
  }
  const jobs: JobDeclaration[] = [];
  for (const [i, e] of ((doc as { jobs: unknown[] }).jobs).entries()) {
    const n = `jobs[${i}]`;
    if (typeof e !== 'object' || e === null || Array.isArray(e)) return { ok: false, reason: `${n}: se esperaba un objeto` };
    const campos = e as Record<string, unknown>;
    if (typeof campos.match !== 'string' || campos.match.trim() === '') return { ok: false, reason: `${n}: falta «match» (texto)` };
    const entrada: JobDeclaration = { match: campos.match.trim() };
    for (const clave of ['name', 'status', 'log'] as const) {
      const v = campos[clave];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'string' || v.trim() === '') return { ok: false, reason: `${n}: «${clave}» debe ser un texto` };
      if ((clave === 'status' || clave === 'log') && !insideProject(v.trim())) {
        return { ok: false, reason: `${n}: «${clave}» debe ser una ruta relativa dentro del proyecto` };
      }
      entrada[clave] = v.trim();
    }
    jobs.push(entrada);
  }
  return { ok: true, jobs };
}

// ------------------------------------------------------------- Comando de estado

const SIMBOLOS: [string, JobState][] = [
  ['✔', 'ok'],
  ['✖', 'failed'],
  ['⏳', 'running'],
  ['⚠', 'pending'],
];

export const UNAVAILABLE: JobStatus = { state: 'unavailable', text: 'estado no disponible' };

/**
 * Estado a partir de la salida del comando de estado: su primera línea no vacía sin el
 * prefijo `<nombre>:` (nombre del proyecto, su id o el de la tarea) y el primer símbolo que aparezca.
 */
export function parseStatusOutput(salida: string, nombres: readonly string[]): JobStatus {
  const linea = salida.split('\n').map((l) => l.trim()).find((l) => l !== '');
  if (!linea) return UNAVAILABLE;
  let texto = linea;
  const prefijo = /^([^:]{1,60}):\s+/.exec(linea);
  if (prefijo && nombres.some((n) => n.toLowerCase() === prefijo[1]!.trim().toLowerCase())) texto = linea.slice(prefijo[0].length);
  let primero = -1;
  let estado: JobState = 'neutral';
  for (const [simbolo, e] of SIMBOLOS) {
    const i = texto.indexOf(simbolo);
    if (i >= 0 && (primero < 0 || i < primero)) {
      primero = i;
      estado = e;
    }
  }
  return { state: estado, text: texto };
}

async function runStatus(exec: Exec, raiz: string, relativa: string, nombres: readonly string[]): Promise<JobStatus> {
  const r = await exec(resolve(raiz, relativa), [], { cwd: raiz, timeoutMs: STATUS_TIMEOUT_MS });
  return r.ok ? parseStatusOutput(r.stdout, nombres) : UNAVAILABLE;
}

// ---------------------------------------------------------------------- Registros

const LOG_FILE = /\.(log|txt|out|err)$/i;

/** Archivo de registro más reciente de una carpeta del proyecto (los `.log`, `.txt`, `.out` y `.err`; no los bloqueos ni marcas). */
export function latestLog(raiz: string, carpeta: string): { file: string; mtime: number } | null {
  const dir = resolve(raiz, carpeta);
  let mejor: { file: string; mtime: number } | null = null;
  try {
    for (const nombre of readdirSync(dir)) {
      if (nombre.startsWith('.') || !LOG_FILE.test(nombre)) continue;
      try {
        const st = statSync(join(dir, nombre));
        if (st.isFile() && (!mejor || st.mtimeMs > mejor.mtime)) mejor = { file: posix.join(...normalize(carpeta).split(sep), nombre), mtime: Math.round(st.mtimeMs) };
      } catch {
        // Un archivo que desaparece entre la lista y la lectura no cuenta.
      }
    }
  } catch {
    return null;
  }
  return mejor;
}

// ------------------------------------------------------------------------ Cron

export type CronLine = { schedule: string; command: string };

/** Líneas con tarea del crontab: se saltan comentarios, vacías y asignaciones de variables de entorno. */
export function parseCrontab(texto: string): CronLine[] {
  const lineas: CronLine[] = [];
  for (const cruda of texto.split('\n')) {
    const l = cruda.trim();
    if (l === '' || l.startsWith('#') || /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(l)) continue;
    const m = l.startsWith('@') ? /^(@\S+)\s+(.+)$/.exec(l) : /^((?:\S+\s+){4}\S+)\s+(.+)$/.exec(l);
    if (!m || parseCron(m[1]!) === null) continue;
    lineas.push({ schedule: m[1]!.split(/\s+/).join(' '), command: m[2]!.trim() });
  }
  return lineas;
}

export type CronJournal = {
  /** Instantes (ms) de las líneas «Running @reboot jobs»: el último es el último arranque de cron. */
  reboots: number[];
  /** Tareas lanzadas por hora: instante (ms) y comando tal como lo registra cron. */
  runs: { at: number; command: string }[];
};

const LINEA_JOURNAL = /^(\d+)(?:\.\d+)?\s+\S+\s+\S+?\[\d+\]:\s+(.*)$/;

/** Interpreta la salida de `journalctl -u cron -o short-unix`. */
export function parseCronJournal(texto: string): CronJournal {
  const j: CronJournal = { reboots: [], runs: [] };
  for (const linea of texto.split('\n')) {
    const m = LINEA_JOURNAL.exec(linea);
    if (!m) continue;
    const at = Number(m[1]) * 1000;
    if (/^\(CRON\) INFO \(Running @reboot jobs\)\s*$/.test(m[2]!)) {
      j.reboots.push(at);
      continue;
    }
    const c = /^\(\S+\) CMD \((.*)\)\s*$/.exec(m[2]!);
    if (c) j.runs.push({ at, command: c[1]! });
  }
  return j;
}

const normaliza = (c: string) => c.split(/\s+/).filter((p) => p !== '').join(' ');

/** Último lanzamiento de una línea del crontab: el último arranque de cron para `@reboot`; si no, la última línea CMD con ese comando. */
export function lastCronLaunch(j: CronJournal, linea: CronLine): number | null {
  if (linea.schedule.toLowerCase() === '@reboot') return j.reboots.length > 0 ? Math.max(...j.reboots) : null;
  const cmd = normaliza(linea.command);
  let ultimo: number | null = null;
  for (const r of j.runs) if (normaliza(r.command) === cmd && (ultimo === null || r.at > ultimo)) ultimo = r.at;
  return ultimo;
}

/** Si el journal no se puede leer (sin permisos o sin servicio), journalctl solo da un aviso y ninguna línea. */
export function journalReadable(r: ExecResult): boolean {
  if (!r.ok) return false;
  if (r.stdout.split('\n').some((l) => LINEA_JOURNAL.test(l))) return true;
  return !/insufficient permissions|not seeing messages|No journal files/i.test(r.stderr);
}

// ---------------------------------------------------------------------- systemd

const UNIDADES: [RegExp, string][] = [
  [/\b(\d+(?:\.\d+)?)us\b/g, '$1 µs'],
  [/\b(\d+(?:\.\d+)?)ms\b/g, '$1 ms'],
  [/\b(\d+(?:\.\d+)?)min\b/g, '$1 min'],
  [/\b(\d+(?:\.\d+)?)s\b/g, '$1 s'],
  [/\b(\d+(?:\.\d+)?)h\b/g, '$1 h'],
  [/\b(\d+(?:\.\d+)?)d\b/g, '$1 d'],
  [/\b(\d+(?:\.\d+)?)w\b/g, '$1 sem'],
  [/\b(\d+(?:\.\d+)?)month\b/g, '$1 mes'],
  [/\b(\d+(?:\.\d+)?)y\b/g, '$1 a'],
];

function spanText(t: string): string {
  return UNIDADES.reduce((s, [re, r]) => s.replace(re, r), t.trim());
}

const MONOTONICOS: Record<string, (t: string) => string> = {
  OnBootUSec: (t) => `${t} tras arrancar el equipo`,
  OnStartupUSec: (t) => `${t} tras arrancar systemd`,
  OnActiveUSec: (t) => `${t} tras activarse el timer`,
  OnUnitActiveUSec: (t) => `cada ${t}`,
  OnUnitInactiveUSec: (t) => `${t} tras terminar la ejecución anterior`,
};

/** `OnCalendar` de systemd en castellano para los casos habituales; el resto, literal. */
export function describeCalendar(expr: string): string {
  const e = expr.trim();
  const palabras: Record<string, string> = { minutely: 'cada minuto', hourly: 'cada hora en punto', daily: 'cada día a las 00:00', weekly: 'cada lunes a las 00:00', monthly: 'el día 1 de cada mes a las 00:00', yearly: 'el día 1 de enero a las 00:00' };
  if (palabras[e]) return palabras[e];
  const m = /^\*-\*-\* (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(e);
  if (m) return `cada día a las ${m[1]!.padStart(2, '0')}:${m[2]}${m[3] && m[3] !== '00' ? `:${m[3]}` : ''}`;
  return `calendario de systemd «${e}»`;
}

/** Líneas `Clave=valor` de `systemctl show`; una clave repetida acumula sus valores. */
export function parseShow(texto: string): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const l of texto.split('\n')) {
    const i = l.indexOf('=');
    if (i <= 0) continue;
    const k = l.slice(0, i);
    mapa.set(k, [...(mapa.get(k) ?? []), l.slice(i + 1).trim()]);
  }
  return mapa;
}

/** Fecha de `systemctl show` («Sun 2026-11-29 11:12:41 CET», hora local); null si está vacía o no se entiende. */
export function parseSystemdTime(valor: string | undefined): number | null {
  const m = /(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(valor ?? '');
  if (!m) return null;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Comando de un servicio: los `argv[]` de sus `ExecStart` (o su `path` si no hay argv). */
export function execStartCommand(valores: readonly string[] | undefined): string {
  return (valores ?? [])
    .map((v) => (/argv\[\]=(.*?) ; ignore_errors=/.exec(v) ?? /argv\[\]=(.*?) }/.exec(v))?.[1] ?? /path=(.*?) ;/.exec(v)?.[1] ?? '')
    .filter((c) => c !== '')
    .join(' && ');
}

function systemdSchedule(show: Map<string, string[]>): string {
  const partes: string[] = [];
  for (const v of show.get('TimersCalendar') ?? []) {
    const m = /OnCalendar=(.*?) ;/.exec(v);
    if (m) partes.push(describeCalendar(m[1]!));
  }
  for (const v of show.get('TimersMonotonic') ?? []) {
    const m = /\{ (\w+)=(.*?) ;/.exec(v);
    const f = m ? MONOTONICOS[m[1]!] : undefined;
    if (m && f) partes.push(f(spanText(m[2]!)));
  }
  return partes.length > 0 ? partes.join('; ') : 'timer de systemd';
}

/** Estado que da el propio servicio de un timer, sin que el proyecto declare nada. */
function serviceStatus(show: Map<string, string[]>, lanzado: boolean): JobStatus | null {
  const activo = show.get('ActiveState')?.[0];
  if (activo === 'active' || activo === 'activating') return { state: 'running', text: '⏳ en curso' };
  if (!lanzado) return null;
  const resultado = show.get('Result')?.[0];
  if (resultado === 'success') return { state: 'ok', text: '✔ última ejecución correcta' };
  if (resultado) return { state: 'failed', text: `✖ la última ejecución falló (${resultado})` };
  return null;
}

// ------------------------------------------------------------------------- Todo

type Dependencias = {
  exec: Exec;
  now: () => number;
  warn: (mensaje: string) => void;
};

const mismoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

export type Candidata = {
  id: string;
  source: 'cron' | 'systemd';
  command: string;
  project: JobsProject;
  schedule: string;
  reboot: boolean;
  next: number | null;
  last: number | null;
  /** Se sabe si hubo lanzamientos (si no, `ranToday` queda null). */
  lastKnown: boolean;
  status: JobStatus | null;
};

async function cronCandidates(d: Dependencias, proyectos: readonly JobsProject[]): Promise<Candidata[]> {
  const crontab = await d.exec('crontab', ['-l'], { timeoutMs: SYSTEM_TIMEOUT_MS });
  if (!crontab.ok) return [];
  const propias = parseCrontab(crontab.stdout)
    .map((linea, i) => ({ linea, i, project: ownerOf(linea.command, proyectos) }))
    .filter((c): c is { linea: CronLine; i: number; project: JobsProject } => c.project !== null && c.project.visible);
  if (propias.length === 0) return [];
  const j = await d.exec('journalctl', ['-u', 'cron', '-o', 'short-unix', '--no-pager', '--since', `${JOURNAL_DAYS} days ago`], {
    timeoutMs: SYSTEM_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  });
  const legible = journalReadable(j);
  const journal = legible ? parseCronJournal(j.stdout) : null;
  const lineas = propias.map(({ linea, i, project }): Candidata => {
    const s = parseCron(linea.schedule)!;
    const proxima = nextRun(s, new Date(d.now()));
    return {
      id: `cron-${i}`,
      source: 'cron' as const,
      command: linea.command,
      project,
      schedule: describeCron(linea.schedule),
      reboot: s.reboot,
      next: proxima ? proxima.getTime() : null,
      last: journal ? lastCronLaunch(journal, linea) : null,
      lastKnown: journal !== null,
      status: null,
    };
  });
  return groupCronLines(lineas);
}

/** «a», «a y b», «a, b y c». */
function joinSpanish(partes: readonly string[]): string {
  return partes.length <= 1 ? (partes[0] ?? '') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

/**
 * Une en una sola tarea las líneas del crontab que lanzan el mismo comando en el
 * mismo proyecto (p. ej. `@reboot` y `0 7 * * *` del mismo script): para la persona
 * es una tarea con varios disparadores. Programación unida (la de arranque primero),
 * la próxima ejecución más cercana y el último lanzamiento más reciente.
 */
export function groupCronLines(lineas: readonly Candidata[]): Candidata[] {
  const grupos = new Map<string, Candidata[]>();
  for (const c of lineas) {
    const clave = `${c.project.id}\0${c.command.trim().replace(/\s+/g, ' ')}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), c]);
  }
  return [...grupos.values()].map((g) => {
    if (g.length === 1) return g[0]!;
    const orden = [...g].sort((a, b) => Number(b.reboot) - Number(a.reboot));
    const proximas = g.map((c) => c.next).filter((n): n is number => n !== null);
    const ultimos = g.map((c) => c.last).filter((n): n is number => n !== null);
    return {
      ...g[0]!,
      schedule: joinSpanish([...new Set(orden.map((c) => c.schedule))]),
      reboot: g.some((c) => c.reboot),
      next: proximas.length > 0 ? Math.min(...proximas) : null,
      last: ultimos.length > 0 ? Math.max(...ultimos) : null,
      lastKnown: g.some((c) => c.lastKnown),
    };
  });
}

async function systemdCandidates(d: Dependencias, proyectos: readonly JobsProject[]): Promise<Candidata[]> {
  const lista = await d.exec('systemctl', ['--user', 'list-timers', '--all', '--output=json', '--no-pager'], { timeoutMs: SYSTEM_TIMEOUT_MS });
  if (!lista.ok) return [];
  let timers: { unit?: unknown; activates?: unknown; next?: unknown; last?: unknown }[];
  try {
    const crudo: unknown = JSON.parse(lista.stdout);
    timers = Array.isArray(crudo) ? (crudo as typeof timers) : [];
  } catch {
    return [];
  }
  const salida = await Promise.all(
    timers.map(async (t): Promise<Candidata | null> => {
      if (typeof t.unit !== 'string' || typeof t.activates !== 'string') return null;
      const servicio = await d.exec('systemctl', ['--user', 'show', t.activates, '-p', 'Result,ActiveState,ExecStart,WorkingDirectory'], { timeoutMs: SYSTEM_TIMEOUT_MS });
      if (!servicio.ok) return null;
      const sv = parseShow(servicio.stdout);
      const comando = execStartCommand(sv.get('ExecStart'));
      const project = ownerOf(`${comando} ${sv.get('WorkingDirectory')?.[0] ?? ''}`, proyectos);
      if (!project || !project.visible || comando === '') return null;
      const timer = await d.exec('systemctl', ['--user', 'show', t.unit, '-p', 'LastTriggerUSec,NextElapseUSecRealtime,TimersCalendar,TimersMonotonic'], { timeoutMs: SYSTEM_TIMEOUT_MS });
      const tm = timer.ok ? parseShow(timer.stdout) : new Map<string, string[]>();
      // La lista en JSON trae los mismos instantes en µs, por si `show` no los da.
      const usec = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v / 1000) : null);
      const last = parseSystemdTime(tm.get('LastTriggerUSec')?.[0]) ?? usec(t.last);
      return {
        id: `timer-${t.unit}`,
        source: 'systemd',
        command: comando,
        project,
        schedule: systemdSchedule(tm),
        reboot: false,
        next: parseSystemdTime(tm.get('NextElapseUSecRealtime')?.[0]) ?? usec(t.next),
        last,
        lastKnown: true,
        status: serviceStatus(sv, last !== null),
      };
    }),
  );
  return salida.filter((c): c is Candidata => c !== null);
}

/** Lee `.agent/jobs.yaml` de un proyecto; null si no existe o no es válido (con aviso). */
function readDeclarations(raiz: string, warn: (m: string) => void): JobDeclaration[] | null {
  let texto: string;
  try {
    texto = readFileSync(jobsFile(raiz), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') warn(`${jobsFile(raiz)}: no se pudo leer; se ignora`);
    return null;
  }
  const r = parseJobsFile(texto);
  if (!r.ok) {
    warn(`${jobsFile(raiz)}: ${r.reason}; se ignora`);
    return null;
  }
  return r.jobs;
}

/** Calcula las tareas programadas de los proyectos visibles. Nunca lanza: cada fuente que falla aporta cero tareas. */
export async function collectJobs(d: Dependencias, proyectos: readonly JobsProject[]): Promise<JobInfo[]> {
  const [cron, timers] = await Promise.all([cronCandidates(d, proyectos).catch(() => []), systemdCandidates(d, proyectos).catch(() => [])]);
  const candidatas = [...cron, ...timers];
  const declaraciones = new Map<string, JobDeclaration[] | null>();
  const estados = new Map<string, Promise<JobStatus>>();
  const ahora = d.now();

  const jobs = await Promise.all(
    candidatas.map(async (c): Promise<JobInfo> => {
      const raiz = c.project.path;
      if (!declaraciones.has(raiz)) declaraciones.set(raiz, readDeclarations(raiz, d.warn));
      const decl = declaraciones.get(raiz)?.find((e) => c.command.includes(e.match));
      const nombre = decl?.name ?? scriptName(c.command, raiz);
      let status = c.status;
      if (decl?.status) {
        // Una misma declaración se ejecuta una vez aunque case con varias líneas del crontab.
        const clave = `${raiz}\0${decl.status}`;
        if (!estados.has(clave)) estados.set(clave, runStatus(d.exec, raiz, decl.status, [c.project.name, c.project.id, nombre]).catch(() => UNAVAILABLE));
        status = await estados.get(clave)!;
      }
      return {
        id: c.id,
        project: c.project.id,
        source: c.source,
        name: nombre,
        command: c.command,
        schedule: c.schedule,
        next: c.next,
        reboot: c.reboot,
        last: c.last,
        ranToday: c.last !== null ? mismoDia(c.last, ahora) : c.lastKnown ? false : null,
        status,
        log: decl?.log ? latestLog(raiz, decl.log) : null,
      };
    }),
  );
  // Por próxima ejecución; las de @reboot (y las sin próxima fecha) al final.
  return jobs.sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity) || a.project.localeCompare(b.project) || a.name.localeCompare(b.name));
}

// ------------------------------------------------------------------------ Servicio

export type JobsServiceOptions = {
  /** Proyectos del harness con su visibilidad actual (ajustes incluidos). */
  projects: () => Promise<JobsProject[]>;
  exec?: Exec;
  now?: () => number;
  /** Aviso de un `.agent/jobs.yaml` no válido; por defecto, el registro del servidor. */
  warn?: (mensaje: string) => void;
  ttlMs?: number;
};

/**
 * Respuesta de GET /api/jobs con caché: se reutiliza `ttlMs` (60 s) y se recalcula antes
 * si cambia el `mtime` de algún `.agent/jobs.yaml` o la lista de proyectos visibles.
 */
export class JobsService {
  private readonly exec: Exec;
  private readonly now: () => number;
  private readonly warnFn: (mensaje: string) => void;
  private readonly ttlMs: number;
  private cache: { at: number; firma: string; valor: Promise<JobsResponse> } | null = null;
  // Cada archivo inválido se avisa una vez por versión, no en cada recálculo.
  private readonly avisados = new Set<string>();

  private readonly opts: JobsServiceOptions;

  constructor(opts: JobsServiceOptions) {
    this.opts = opts;
    this.exec = opts.exec ?? runCommand;
    this.now = opts.now ?? Date.now;
    this.warnFn = opts.warn ?? ((m) => console.warn(`Tareas programadas: ${m}`));
    this.ttlMs = opts.ttlMs ?? JOBS_TTL_MS;
  }

  private signature(visibles: readonly JobsProject[]): string {
    return visibles
      .map((p) => {
        let mtime = 0;
        try {
          mtime = statSync(jobsFile(p.path)).mtimeMs;
        } catch {
          // Sin archivo: firma 0.
        }
        return `${p.id}:${p.path}:${mtime}`;
      })
      .join('|');
  }

  async get(): Promise<JobsResponse> {
    const proyectos = await this.opts.projects();
    const firma = this.signature(proyectos.filter((p) => p.visible));
    const ahora = this.now();
    if (this.cache && this.cache.firma === firma && ahora - this.cache.at < this.ttlMs) return this.cache.valor;
    const valor = collectJobs(
      {
        exec: this.exec,
        now: this.now,
        warn: (m) => {
          const clave = `${firma}\0${m}`;
          if (this.avisados.has(clave)) return;
          this.avisados.add(clave);
          this.warnFn(m);
        },
      },
      proyectos,
    ).then((jobs) => ({ jobs, updatedAt: ahora }));
    const entrada = { at: ahora, firma, valor };
    this.cache = entrada;
    // Un fallo no se queda en la caché.
    valor.catch(() => {
      if (this.cache === entrada) this.cache = null;
    });
    return valor;
  }
}
