import { execFile } from 'node:child_process';
import { lstat, readdir, rm, rmdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import type { Blocker, RemovalCheck } from '../shared/project-removal.ts';
import type { Settings } from './settings.ts';

export type { Blocker, RemovalCheck };

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 15000;

/** Error de comprobar o borrar con el estado HTTP que le corresponde (409 lleva los bloqueos). */
export class RemovalError extends Error {
  readonly status: number;
  readonly blockers: Blocker[];
  constructor(status: number, message: string, blockers: Blocker[] = []) {
    super(message);
    this.name = 'RemovalError';
    this.status = status;
    this.blockers = blockers;
  }
}

/** Lo que el módulo no puede saber por sí solo: el estado en vivo del panel y los ajustes. */
export type RemovalDeps = {
  harnessRoot: string;
  /** Ajustes de proyecto vigentes (se leen en cada comprobación). */
  overrides: () => Settings['projects'];
  /** Sesiones del panel vivas del proyecto, sin contar su terminal de arranque. */
  liveSessions: (id: string) => Promise<number>;
  /** Su comando de arranque está en marcha. */
  isRunning: (id: string) => Promise<boolean>;
};

/** Un nombre de carpeta simple: sin separadores, sin `..` y sin empezar por punto. */
export function isSimpleProjectId(id: string): boolean {
  return id !== '' && !id.startsWith('.') && !/[/\\\0]/.test(id) && !id.endsWith('.worktrees');
}

/**
 * Carpeta del proyecto a borrar, o RemovalError. Solo vale un directorio real
 * (no un enlace simbólico) hijo directo de `projects/` y con `.git`: `lstat`
 * no sigue enlaces, así que un enlace nunca nos lleva a borrar fuera.
 */
async function resolveProjectDir(harnessRoot: string, id: string): Promise<string> {
  if (!isSimpleProjectId(id)) throw new RemovalError(400, 'Identificador de proyecto no válido.');
  const dir = join(harnessRoot, 'projects', id);
  let info;
  try {
    info = await lstat(dir);
  } catch {
    throw new RemovalError(404, 'El proyecto no existe.');
  }
  if (info.isSymbolicLink() || !info.isDirectory()) throw new RemovalError(400, 'El proyecto no es una carpeta de repositorio.');
  try {
    await lstat(join(dir, '.git'));
  } catch {
    throw new RemovalError(400, 'La carpeta no es un repositorio de Git.');
  }
  return dir;
}

/** Git de solo lectura en `dir`, sin subir por encima de `ceiling` (lo comparte la consulta de propiedades). */
export async function git(dir: string, ceiling: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['--no-optional-locks', '-C', dir, ...args], {
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
    // Sin esto, un `.git` roto haría que Git subiera a un repositorio padre (el propio harness) y diera su estado.
    env: { ...process.env, GIT_CEILING_DIRECTORIES: ceiling },
  });
  return stdout;
}

const lines = (s: string): string[] => s.split('\n').filter((l) => l.trim() !== '');
const num = (s: string): number => Number.parseInt(s.trim(), 10) || 0;

/** Trabajo sin respaldo de un repositorio. `noRemoteCommits` solo cuenta si no hay ningún remoto (`remotes` = 0). */
export type WorkState = {
  dirty: number;
  stash: number;
  remotes: number;
  noRemoteCommits: number;
  unpushed: { branch: string; count: number }[];
};

/** Cambios sin commit, stash y commits sin respaldo en un remoto (por rama, y HEAD si está suelto). */
export async function workState(dir: string, ceiling: string): Promise<WorkState> {
  const run = (...args: string[]) => git(dir, ceiling, args);
  const [status, stash, remotes, heads, headSymbolic] = await Promise.all([
    run('status', '--porcelain', '--untracked-files=all'),
    run('stash', 'list'),
    run('remote'),
    run('for-each-ref', '--format=%(refname)', 'refs/heads'),
    run('symbolic-ref', '-q', 'HEAD').catch(() => ''),
  ]);
  const suelto = headSymbolic.trim() === '';
  const estado: WorkState = { dirty: lines(status).length, stash: lines(stash).length, remotes: lines(remotes).length, noRemoteCommits: 0, unpushed: [] };

  if (estado.remotes === 0) {
    // Ramas, etiquetas y, con HEAD suelto, HEAD; sin `--all`, que contaría también el stash.
    estado.noRemoteCommits = num(await run('rev-list', '--count', '--branches', '--tags', ...(suelto ? ['HEAD'] : []), '--'));
    return estado;
  }
  const ramas = lines(heads).map((r) => ({ ref: r, name: r.replace(/^refs\/heads\//, '') }));
  // Con HEAD suelto sus commits pueden no estar en ninguna rama: también se comprueban.
  if (suelto) ramas.push({ ref: 'HEAD', name: 'HEAD' });
  const cuentas = await Promise.all(ramas.map(async (r) => num(await run('rev-list', '--count', r.ref, '--not', '--remotes', '--'))));
  ramas.forEach((r, i) => {
    if (cuentas[i]! > 0) estado.unpushed.push({ branch: r.name, count: cuentas[i]! });
  });
  return estado;
}

/** Bloqueos propios de Git: cambios sin commit, stash y commits sin respaldo en un remoto. */
async function gitBlockers(dir: string, projectsRoot: string): Promise<Blocker[]> {
  const e = await workState(dir, projectsRoot);
  const out: Blocker[] = [];
  if (e.dirty > 0) out.push({ type: 'dirty', count: e.dirty });
  if (e.stash > 0) out.push({ type: 'stash', count: e.stash });
  if (e.noRemoteCommits > 0) out.push({ type: 'no-remote', count: e.noRemoteCommits });
  for (const u of e.unpushed) out.push({ type: 'unpushed', branch: u.branch, count: u.count });
  return out;
}

async function worktreeNames(projectsRoot: string, id: string): Promise<string[]> {
  try {
    const entradas = await readdir(join(projectsRoot, `${id}.worktrees`), { withFileTypes: true });
    return entradas.filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

/**
 * Qué impediría borrar el proyecto. `harness` y `not-archived` son
 * precondiciones y se devuelven solas, sin tocar Git. Con un fallo de Git se
 * bloquea con `git-error`: no se supone que el repositorio esté limpio.
 */
export async function checkRemoval(id: string, deps: RemovalDeps): Promise<RemovalCheck> {
  const respuesta = (blockers: Blocker[]): RemovalCheck => ({ ok: blockers.length === 0, blockers });
  if (id === basename(deps.harnessRoot)) return respuesta([{ type: 'harness' }]);
  const projectsRoot = join(deps.harnessRoot, 'projects');
  const dir = await resolveProjectDir(deps.harnessRoot, id);
  const ov = Object.hasOwn(deps.overrides(), id) ? deps.overrides()[id] : undefined;
  if (ov?.visible !== false) return respuesta([{ type: 'not-archived' }]);

  const bloqueos: Blocker[] = [];
  try {
    bloqueos.push(...(await gitBlockers(dir, projectsRoot)));
  } catch (e) {
    const detalle = e instanceof Error ? e.message.split('\n')[0]! : String(e);
    bloqueos.push({ type: 'git-error', message: detalle });
  }
  const worktrees = await worktreeNames(projectsRoot, id);
  if (worktrees.length > 0) bloqueos.push({ type: 'worktrees', names: worktrees });
  const sesiones = await deps.liveSessions(id);
  if (sesiones > 0) bloqueos.push({ type: 'sessions', count: sesiones });
  if (await deps.isRunning(id)) bloqueos.push({ type: 'running' });
  return respuesta(bloqueos);
}

/**
 * Borra `projects/<id>/` del disco tras repetir la comprobación completa, y la
 * carpeta `<id>.worktrees/` si queda vacía. `forgetSettings` quita sus ajustes
 * propios. Lanza RemovalError: 409 con los bloqueos, 404 si no existe, 400 si
 * no es un repositorio directo de `projects/`.
 */
export async function removeProject(id: string, deps: RemovalDeps & { forgetSettings: (id: string) => void }): Promise<void> {
  const comprobacion = await checkRemoval(id, deps);
  if (!comprobacion.ok) {
    throw new RemovalError(409, 'No se puede eliminar el proyecto: hay trabajo sin respaldar o en marcha.', comprobacion.blockers);
  }
  const dir = await resolveProjectDir(deps.harnessRoot, id);
  await rm(dir, { recursive: true });
  // Una carpeta de worktrees vacía no sirve de nada; con contenido (no debería: era un bloqueo) se respeta.
  try {
    await rmdir(join(deps.harnessRoot, 'projects', `${id}.worktrees`));
  } catch {
    // No existe o no está vacía.
  }
  deps.forgetSettings(id);
}
