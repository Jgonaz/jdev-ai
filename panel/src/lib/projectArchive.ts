import type { Blocker } from '../../shared/project-removal.ts';
import type { ProjectInfo } from '../types.ts';

// Lógica pura de archivar proyectos y eliminarlos del disco. Archivar es lo
// mismo que ocultar en Ajustes (`visible: false`), así que «archivado» es solo
// el nombre que recibe un proyecto no visible en la barra lateral.

/** El menú de la cabecera ofrece «Archivar proyecto» a los visibles, salvo el harness (el proyecto en el que vive el panel). */
export const canArchive = (p: Pick<ProjectInfo, 'harness' | 'visible'>): boolean => !p.harness && p.visible;

/** «Eliminar del disco…» solo en proyectos archivados y nunca en el harness. */
export const canDelete = (p: Pick<ProjectInfo, 'harness' | 'visible'>): boolean => !p.harness && !p.visible;

/**
 * Proyectos de «Proyectos archivados»: los no visibles, en el orden de la lista
 * de proyectos (el mismo con el que vuelven a su sitio al restaurarlos). El
 * harness oculto desde Ajustes también aparece, para poder restaurarlo.
 */
export const archivedProjects = (projects: readonly ProjectInfo[]): ProjectInfo[] => projects.filter((p) => !p.visible);

export const archivedProjectsHeading = (n: number): string => `Proyectos archivados (${n})`;

/** Parche de Ajustes que archiva o restaura un proyecto (el mismo `visible` de Ajustes › Proyectos). */
export const archivePatch = (id: string, archivar: boolean) => ({ projects: { [id]: { visible: !archivar } } });

export const removalTitle = (nombre: string): string => `No se puede eliminar ${nombre}`;

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

/** Los motivos de un bloqueo en lenguaje natural: una línea por cada cosa concreta (cada worktree va aparte). */
export function blockerLines(b: Blocker): string[] {
  switch (b.type) {
    case 'dirty':
      return [`${plural(b.count, 'archivo', 'archivos')} sin commit`];
    case 'stash':
      return [`${plural(b.count, 'entrada', 'entradas')} en el stash de Git`];
    case 'unpushed':
      return [
        b.branch === 'HEAD'
          ? `Hay ${plural(b.count, 'commit', 'commits')} sin subir fuera de cualquier rama`
          : `La rama ${b.branch} tiene ${plural(b.count, 'commit', 'commits')} sin subir`,
      ];
    case 'no-remote':
      return [`El repositorio no tiene remoto y tiene ${plural(b.count, 'commit', 'commits')} que no están respaldados en ningún sitio`];
    case 'worktrees':
      return b.names.map((n) => `Worktree ${n} abierto`);
    case 'sessions':
      return [b.count === 1 ? '1 sesión del panel sigue abierta en el proyecto' : `${b.count} sesiones del panel siguen abiertas en el proyecto`];
    case 'running':
      return ['Su comando de arranque está en marcha'];
    case 'not-archived':
      return ['El proyecto no está archivado'];
    case 'harness':
      return ['El harness no se puede eliminar: es el proyecto en el que vive el panel'];
    case 'git-error':
      return [`No se pudo comprobar el estado de Git${b.message ? `: ${b.message}` : ''}`];
  }
}

export const blockerTexts = (blockers: readonly Blocker[]): string[] => blockers.flatMap(blockerLines);

/** La confirmación vale solo si se ha escrito el nombre exacto del proyecto. */
export const confirmMatches = (escrito: string, nombre: string): boolean => escrito === nombre;

/** Aviso de borrado irreversible de `projects/<proyecto>/`. */
export const removalWarning = (nombre: string): string => `Se borrará del disco la carpeta projects/${nombre}/ con todo lo que contiene. No se puede deshacer.`;

/** Lo que Git no respalda ni cuenta como trabajo sin guardar, dicho sin enumerarlo. */
export const IGNORED_FILES_NOTE = 'Los archivos que Git ignora (como .env o los datos locales) no cuentan como trabajo sin guardar, pero también se perderán.';
