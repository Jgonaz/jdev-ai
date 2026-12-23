## Why

Los proyectos ya pueden tener un roadmap en `docs/roadmap/` (capacidad `project-roadmap`), pero el panel no lo muestra: para saber qué toca hay que abrir los archivos o preguntar al agente. El backlog sí tiene pantalla, y el roadmap necesita además ver de un vistazo el orden, la fase, la siguiente tarea y las que esperan a la persona.

## What Changes

- Nueva pantalla **Roadmap** en el menú Proyectos, con ruta `#/roadmap/<proyecto>[/<tarea>]`, que muestra las tareas de `docs/roadmap/` del checkout principal por fase, orden y estado, con la siguiente tarea destacada y las tareas de la persona diferenciadas.
- Detalle de una tarea con sus propiedades, su resumen, de qué depende y qué desbloquea.
- Las mismas acciones que en Backlog: mover una tarea de estado con `git mv` sin commit, «Trabajar en esto», «Confirmar cambios» con commit solo de `docs/roadmap/`, y además «Continuar el roadmap», que abre una sesión nueva con esa petición.
- El avance del roadmap aparece en las tarjetas de proyecto de Inicio.
- En el servidor, lo común a backlog y roadmap (lectura de carpetas de estado, movimiento, vigilancia de archivos y commit) se extrae a un módulo compartido, sin cambiar el comportamiento del backlog.
- El panel no crea, edita ni reordena tareas en esta versión.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `agent-panel`: el menú Proyectos pasa de cinco a seis pantallas y se añaden los requisitos de la pantalla Roadmap, su detalle, sus acciones y el avance en Inicio.

## Impact

- Servidor (`panel/server/`): módulo compartido nuevo extraído de `backlog.ts` y `backlog-commit.ts`, módulo `roadmap.ts`, endpoints `/api/projects/:id/roadmap…` en `main.ts`, evento WebSocket `roadmap` y recuentos en `overview.ts`.
- Cliente (`panel/src/`): pantalla y componentes del roadmap, tipos, API, rutas, menú Proyectos, tarjetas de Inicio y estilos.
- Documentación: `README.md`, `README.en.md` y una precisión en `rules/roadmap.md` (la persona puede dar por hecha una tarea suya desde `todo`).
- Sin dependencias nuevas. El sitio web (`site/`), que simula el panel, no se actualiza en este cambio.
- Diseño de referencia: https://claude.ai/artifact/LZAM1DWtDmWKUV1piixLxv (disposición B, plan por fases).
