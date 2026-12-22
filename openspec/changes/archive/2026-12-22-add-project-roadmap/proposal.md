## Why

El backlog conserva trabajo que aparece por el camino, sin orden entre sus elementos. No hay dónde guardar un plan ordenado y versionado que el agente pueda seguir entre sesiones: al arrancar un proyecto desde cero o una feature de muchas sesiones, la secuencia de trabajo solo queda en la conversación y en el historial local, que Git ignora y que no comparte nadie más.

## What Changes

- Nueva convención de **roadmap por proyecto** en `docs/roadmap/`: un único roadmap dividido en fases, con un archivo Markdown por tarea dentro de las carpetas de estado `todo/`, `in-progress/`, `done/` y `discarded/`, y un `README.md` con el objetivo y las fases.
- Cada tarea lleva una cabecera YAML con su fase, su orden dentro de la fase, quién la hace (`agente` o `persona`) y sus dependencias, además de un resumen, un alcance y unos criterios de hecho.
- El agente crea o modifica el plan solo tras confirmación explícita, deduce la siguiente tarea por fase, orden y dependencias, no hace ni salta en silencio las tareas de la persona y ejecuta una tarea por petición.
- Nueva regla `rules/roadmap.md` y referencias desde `AGENTS.md`, `rules/README.md`, `rules/history.md` (puesta al día), `rules/backlog.md` (límites) y los README.
- Primer uso: el roadmap de ComoTeVeLaIA, en su propio repositorio.

## Capabilities

### New Capabilities

- `project-roadmap`: plan de trabajo ordenado y versionado de cada proyecto, con fases, tareas por estado y las reglas con las que el agente lo crea, lo sigue y lo mantiene.

### Modified Capabilities

Ninguna. La pantalla del panel que muestre el roadmap será otro cambio sobre `agent-panel`.

## Impact

- Harness: `rules/roadmap.md` (nuevo), `rules/README.md`, `rules/history.md`, `rules/backlog.md`, `AGENTS.md`, `README.md`, `README.en.md` y la spec `openspec/specs/project-roadmap/spec.md`.
- Proyectos: ninguno cambia por sí solo. La estructura se crea cuando la persona pide un roadmap; el de ComoTeVeLaIA se crea como parte de este cambio, en su repositorio.
- Sin dependencias nuevas ni cambios en `bin/`, `panel/` o `site/`. La pantalla Roadmap del panel queda registrada en el backlog del harness.
