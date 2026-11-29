import { PROJECT_NAME_MAX, codePointLength, isValidProjectName } from '../../shared/settings-schema.ts';
import type { ProjectCommit, ProjectGitInfo } from '../../shared/project-info.ts';
import type { ProjectInfo } from '../types.ts';

// Lógica pura del nombre visible de un proyecto y de su diálogo de propiedades.

export type NameCheck = { ok: true; name: string | null } | { ok: false; error: string };

/**
 * Lo escrito como nombre visible: vacío o igual a la carpeta vuelve al nombre de
 * la carpeta (`name: null`); si no, se guarda recortado si es válido.
 */
export function checkProjectName(escrito: string, id: string): NameCheck {
  const limpio = escrito.trim();
  if (limpio === '' || limpio === id) return { ok: true, name: null };
  if (codePointLength(limpio) > PROJECT_NAME_MAX) return { ok: false, error: `Como mucho ${PROJECT_NAME_MAX} caracteres.` };
  if (!isValidProjectName(limpio)) return { ok: false, error: 'Una sola línea, sin tabuladores ni caracteres de control.' };
  return { ok: true, name: limpio };
}

/** Parche de Ajustes que guarda (o quita, con null) el nombre visible del proyecto. */
export const namePatch = (id: string, name: string | null) => ({ projects: { [id]: { name } } });

/** El proyecto tiene un nombre visible propio distinto del de su carpeta. */
export const hasCustomName = (p: Pick<ProjectInfo, 'id' | 'name'>): boolean => p.name !== p.id;

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

/** Comando de arranque con su origen, o la ausencia de uno. */
export function runLabel(p: Pick<ProjectInfo, 'runCommand' | 'runSource'>): string {
  if (!p.runCommand) return 'Ninguno';
  return `${p.runCommand} (${p.runSource === 'custom' ? 'propio' : 'detectado en package.json'})`;
}

/** Fecha y hora del último commit en formato local corto. */
export const commitDate = (c: ProjectCommit, locale = 'es-ES'): string =>
  new Date(c.date).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

/** Cambios sin commit y en el stash, en una línea («Sin cambios» si no hay). */
export function changesLine(i: Pick<ProjectGitInfo, 'dirty' | 'stash'>): string {
  const partes: string[] = [];
  if (i.dirty > 0) partes.push(`${plural(i.dirty, 'archivo', 'archivos')} sin commit`);
  if (i.stash > 0) partes.push(`${plural(i.stash, 'entrada', 'entradas')} en el stash`);
  return partes.length > 0 ? partes.join(' · ') : 'Sin cambios';
}

/** Commits sin respaldo en un remoto, una línea por rama (o por el repositorio si no tiene remoto). */
export function unpushedLines(i: Pick<ProjectGitInfo, 'remotes' | 'unpushed' | 'noRemoteCommits'>): string[] {
  if (i.remotes === 0) return i.noRemoteCommits > 0 ? [`${plural(i.noRemoteCommits, 'commit', 'commits')} sin remoto donde subirlos`] : ['Nada que subir'];
  if (i.unpushed.length === 0) return ['Todo subido'];
  return i.unpushed.map((u) => (u.branch === 'HEAD' ? `${plural(u.count, 'commit', 'commits')} fuera de cualquier rama` : `${u.branch}: ${plural(u.count, 'commit', 'commits')}`));
}
