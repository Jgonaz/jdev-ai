import { remoteWebUrl, stripCredentials } from '../shared/project-info.ts';
import type { ProjectCommit, ProjectGitInfo, ProjectRemote } from '../shared/project-info.ts';
import { git, workState } from './project-removal.ts';

export type { ProjectGitInfo };

// Separador de campos del último commit: un carácter de control que no aparece en mensajes ni nombres.
const SEP = '\x1f';

async function remote(dir: string, ceiling: string): Promise<{ remote: ProjectRemote | null; remotes: number }> {
  const nombres = (await git(dir, ceiling, ['remote'])).split('\n').map((l) => l.trim()).filter((l) => l !== '');
  if (nombres.length === 0) return { remote: null, remotes: 0 };
  const name = nombres.includes('origin') ? 'origin' : nombres[0]!;
  const url = stripCredentials((await git(dir, ceiling, ['remote', 'get-url', name]).catch(() => '')).trim());
  return { remote: { name, url, webUrl: url ? remoteWebUrl(url) : null }, remotes: nombres.length };
}

async function lastCommit(dir: string, ceiling: string): Promise<ProjectCommit | null> {
  // Sin commits, `git log` falla: es un repositorio recién creado, no un error.
  const salida = await git(dir, ceiling, ['log', '-1', `--format=%h${SEP}%s${SEP}%an${SEP}%ct`]).catch(() => '');
  const [hash, subject, author, ct] = salida.trim().split(SEP);
  if (!hash) return null;
  return { hash, subject: subject ?? '', author: author ?? '', date: (Number.parseInt(ct ?? '', 10) || 0) * 1000 };
}

/**
 * Propiedades de Git de un proyecto, solo leyendo. `ceiling` impide que un `.git`
 * roto haga a Git subir a un repositorio padre. Lanza si `dir` no es un repositorio.
 */
export async function projectGitInfo(dir: string, ceiling: string): Promise<ProjectGitInfo> {
  const [r, commit, estado] = await Promise.all([remote(dir, ceiling), lastCommit(dir, ceiling), workState(dir, ceiling)]);
  return {
    remote: r.remote,
    remotes: r.remotes,
    lastCommit: commit,
    dirty: estado.dirty,
    stash: estado.stash,
    unpushed: estado.unpushed,
    noRemoteCommits: estado.noRemoteCommits,
  };
}
