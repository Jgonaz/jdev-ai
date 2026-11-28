## Why

La barra lateral lista todos los repositorios de `projects/`, y los que ya no se usan se van acumulando. Hoy se pueden ocultar con la casilla de Ajustes › Proyectos, pero cuesta encontrarla y desde la barra lateral no se ven ni se recuperan. Para quitar un proyecto del todo hay que borrar su carpeta a mano, sin comprobar antes si queda trabajo sin guardar (cambios sin commit, commits sin subir, worktrees o sesiones abiertas).

## What Changes

- **Archivar un proyecto** desde el menú contextual de su cabecera en la barra lateral. Archivar es lo mismo que la ocultación actual (`visible: false` en los ajustes del proyecto): no toca el disco y se deshace en cualquier momento. La casilla de Ajustes sigue funcionando y refleja lo mismo.
- **Sección «Proyectos archivados (N)»** plegable al final de la barra lateral (debajo de «Archivadas»), plegada por defecto y oculta si está vacía. El menú contextual de cada proyecto archivado ofrece «Restaurar» y «Eliminar del disco…».
- **Eliminar del disco** solo para proyectos archivados y nunca para el harness. Antes de borrar, el servidor comprueba qué se perdería y **bloquea** el borrado mientras haya algo de esto:
  - cambios sin commit (incluidos los archivos sin seguimiento) o entradas en el stash;
  - commits que no están en ningún remoto (en cualquier rama local, o el repositorio sin remoto con commits);
  - worktrees en `projects/<proyecto>.worktrees/`;
  - sesiones del panel vivas en el proyecto o su comando de arranque en marcha.

  El diálogo enumera los motivos concretos. Si no hay ninguno, pide escribir el nombre del proyecto para confirmar. El servidor repite la comprobación al recibir la orden y borra la carpeta `projects/<proyecto>/`; después quita sus ajustes propios (monograma, color, comando de arranque y archivado).
- Las conversaciones de Claude del proyecto (transcripts en `~/.claude/projects/`) **no** se borran: siguen siendo historial del agente y se gestionan como hasta ahora.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `agent-panel`: la barra lateral permite archivar y restaurar proyectos y eliminar del disco los archivados, con comprobaciones previas.

## Impact

- **Servidor del panel:** nuevo módulo `server/project-removal.ts` con la comprobación (git status, stash, commits sin remoto, worktrees, sesiones y arranque) y el borrado seguro; rutas `GET /api/projects/:id/removal-check` y `DELETE /api/projects/:id`. Archivar y restaurar reutilizan la actualización de ajustes existente.
- **Cliente:** menú contextual en la cabecera de cada proyecto, sección «Proyectos archivados» y diálogo de eliminación con la lista de bloqueos o la confirmación por nombre.
- Sin dependencias nuevas.
- **Riesgos:**
  - Borrar es irreversible. Por eso solo se pueden borrar proyectos archivados, se bloquea mientras haya trabajo sin respaldo, se confirma escribiendo el nombre y el servidor vuelve a comprobarlo todo en el momento de borrar.
  - Los archivos que Git ignora (`.env`, datos locales, `node_modules`) no cuentan como trabajo sin guardar y se perderían. El diálogo lo avisa de forma genérica.
  - La carpeta debe ser un hijo directo de `projects/` y un repositorio real: no se aceptan rutas con `..`, enlaces simbólicos ni el harness.
