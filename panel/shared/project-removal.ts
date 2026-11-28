// Contrato de «Eliminar del disco…» entre el servidor y el cliente: qué
// impide borrar un proyecto. Cada bloqueo viaja tipado para que el cliente lo
// redacte en lenguaje natural.

export type Blocker =
  /** Archivos con cambios sin commit, incluidos los sin seguimiento (no los ignorados). */
  | { type: 'dirty'; count: number }
  /** Entradas en el stash. */
  | { type: 'stash'; count: number }
  /** Commits de una rama local (o de HEAD suelto) que no están en ningún remoto. */
  | { type: 'unpushed'; branch: string; count: number }
  /** El repositorio tiene commits y ningún remoto donde estén respaldados. */
  | { type: 'no-remote'; count: number }
  /** Carpetas dentro de `projects/<proyecto>.worktrees/`. */
  | { type: 'worktrees'; names: string[] }
  /** Sesiones del panel vivas en el proyecto (sin contar su terminal de arranque). */
  | { type: 'sessions'; count: number }
  /** Su comando de arranque está en marcha. */
  | { type: 'running' }
  /** Solo se pueden borrar proyectos archivados. */
  | { type: 'not-archived' }
  /** El harness no se puede borrar. */
  | { type: 'harness' }
  /** No se pudo comprobar el estado de Git: se bloquea en lugar de suponer que está limpio. */
  | { type: 'git-error'; message: string };

export type RemovalCheck = { ok: boolean; blockers: Blocker[] };
