// Propiedades de Git de un proyecto que muestra «Ver propiedades» (lo comparten servidor y cliente).

export type ProjectRemote = {
  /** Nombre del remoto (origin si existe; si no, el primero). */
  name: string;
  /** URL tal cual, sin credenciales. */
  url: string;
  /** Página web del repositorio si la URL es reconocible; null si no. */
  webUrl: string | null;
};

export type ProjectCommit = { hash: string; subject: string; author: string; /** Epoch en ms. */ date: number };

export type ProjectGitInfo = {
  remote: ProjectRemote | null;
  /** Cuántos remotos tiene en total. */
  remotes: number;
  /** null si el repositorio aún no tiene commits. */
  lastCommit: ProjectCommit | null;
  /** Archivos con cambios sin commit, incluidos los sin seguimiento. */
  dirty: number;
  stash: number;
  /** Ramas con commits que no están en ningún remoto. */
  unpushed: { branch: string; count: number }[];
  /** Commits sin respaldo cuando el repositorio no tiene remoto. */
  noRemoteCommits: number;
};

/** Quita usuario y contraseña de una URL http(s) (`https://token@host/…`); el resto se devuelve igual. */
export function stripCredentials(url: string): string {
  return url.replace(/^(https?:\/\/)[^/@]*@/i, '$1');
}

/**
 * Página web de un remoto de Git, si se reconoce: `https://host/dueño/repo(.git)`,
 * `ssh://git@host(:puerto)/dueño/repo(.git)` y `git@host:dueño/repo(.git)`. Otra
 * forma (rutas locales, `file://`, protocolos raros) devuelve null.
 */
export function remoteWebUrl(url: string): string | null {
  const limpia = stripCredentials(url.trim());
  const sinGit = (ruta: string) => ruta.replace(/\.git\/?$/, '').replace(/\/+$/, '');
  let host: string;
  let ruta: string;
  let m = /^https?:\/\/([^/\s]+)\/(.+)$/i.exec(limpia);
  if (m) {
    host = m[1]!;
    ruta = m[2]!;
  } else if ((m = /^ssh:\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/(.+)$/i.exec(limpia))) {
    host = m[1]!;
    ruta = m[2]!;
  } else if ((m = /^(?:[^@/\s]+@)?([^/:\s]+):(?!\/)(.+)$/.exec(limpia))) {
    // Forma scp de SSH; exige usuario o un host con punto para no confundirla con una ruta de Windows (C:\…).
    if (!limpia.includes('@') && !m[1]!.includes('.')) return null;
    host = m[1]!;
    ruta = m[2]!;
  } else return null;
  ruta = sinGit(ruta);
  if (!/^[\w.-]+(\/[\w.-]+)+$/.test(ruta)) return null;
  return `https://${host}/${ruta}`;
}
