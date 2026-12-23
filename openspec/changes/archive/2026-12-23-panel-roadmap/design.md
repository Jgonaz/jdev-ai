## Context

- Diseño en Claude Design, referencia de implementación y de QA: https://claude.ai/artifact/LZAM1DWtDmWKUV1piixLxv. De las tres disposiciones, la persona eligió la **B, plan por fases** (artboards `PlanPorFases`, `PlanDetalle` y `PlanVacio`). La A y la C quedan en el lienzo como descartadas.
- El formato del roadmap está en `rules/roadmap.md` y en la spec `project-roadmap`. El panel solo lee y mueve; quien escribe las tareas es el agente.
- El backlog del panel vive en `panel/server/backlog.ts` (713 líneas: análisis de la cabecera, lectura de carpetas, almacén con caché, movimiento con etag y vigilante de archivos) y `panel/server/backlog-commit.ts` (347). En el cliente, `BacklogScreen`, `Board`, `Detail`, `CommitDialog` y `lib/backlog.ts`. Los estados, el prefijo `BL-`, la ruta `docs/backlog` y el prefijo del mensaje de commit están escritos a mano en esos archivos.
- La persona decidió: OpenSpec, diseño previo y las mismas acciones que en Backlog, sin reordenar ni crear tareas.

## Goals / Non-Goals

**Goals:**

- Ver el roadmap de cada proyecto con su orden, sus fases, la siguiente tarea y las que esperan a la persona.
- Que la persona pueda dar por hecha una tarea suya y confirmar el cambio sin pasar por un agente.
- No duplicar la lógica delicada del backlog (rutas, etag, `git mv`, commit acotado a una carpeta).

**Non-Goals:**

- Crear, editar o reordenar tareas desde el panel.
- Leer el roadmap de los worktrees: como el backlog, se lee el del checkout principal.
- Validar el formato desde `bin/check` o migrar roadmaps.
- Actualizar la simulación del panel del sitio web.

## Decisions

### Extraer lo común del servidor en lugar de duplicarlo

Se crea un módulo compartido con lo que hoy es genérico dentro de `backlog.ts`: separación y análisis de la cabecera, título y resumen, edición de `status` y `updated`, lectura de las carpetas de estado, etag, almacén con caché y movimiento, y vigilante de archivos. Se parametriza con una configuración por tablero: carpeta, patrón del identificador, estados y transiciones. `backlog.ts` conserva sus exportaciones y su comportamiento, y pasa a usar ese módulo. `backlog-commit.ts` se parametriza igual con la carpeta, el prefijo del mensaje y los verbos por estado.

- Alternativa descartada: copiar `backlog.ts` a `roadmap.ts`. Duplicaría código que valida rutas y escribe en el repositorio del proyecto; un arreglo de seguridad habría que hacerlo dos veces.
- Riesgo: tocar código que funciona. Se hace en un primer paso que es solo refactor, con los tests actuales del backlog sin modificar y en verde antes de añadir nada del roadmap.

### El servidor calcula el orden y la siguiente tarea

`GET /api/projects/:id/roadmap` devuelve las fases (leídas de `docs/roadmap/README.md`), las tareas ordenadas por fase y orden, y para cada tarea si está lista, a qué tareas espera y si es la siguiente. La regla es la de `rules/roadmap.md`: la siguiente es la primera de `todo` por `phase` y `order` con todas sus dependencias en `done`. Una tarea en curso no cambia cuál es la siguiente; el panel muestra ambas cosas.

Se calcula en el servidor, en una función pura con tests, porque también lo usa Inicio y así el cliente no repite la regla.

### Tareas con datos incorrectos se muestran, no se ocultan

Como en el backlog, una tarea con la cabecera inválida, `status` distinto de su carpeta o `id` distinto del nombre aparece con un aviso. Avisos propios del roadmap: falta o no es válido `phase`, `order` u `owner`; la fase no está en el README; el orden se repite en la fase; una dependencia no existe o forma un ciclo. Una tarea sin fase válida se agrupa al final, en «Sin fase». Una dependencia inexistente cuenta como no cumplida.

### Transiciones

Las de `rules/roadmap.md`, más las vueltas atrás por acción explícita de la persona, como hace el backlog: `todo` → `in-progress`, `done`, `discarded`; `in-progress` → `done`, `todo`, `discarded`; `done` → `todo`, `in-progress`; `discarded` → `todo`. `todo` → `done` existe para que la persona dé por hecha una tarea suya; la regla lo permite al confirmar la persona, y se precisa en su texto.

En una tarea de la persona que esté lista, la acción principal del detalle es «Marcar como hecha». En el resto, «Trabajar en esto».

### Endpoints y eventos

Calcados de los del backlog: `GET /roadmap`, `GET /roadmap/:tarea`, `POST /roadmap/:tarea/move` con `{to, etag}`, `GET /roadmap/commit-preview` y `POST /roadmap/commit`. Identificador `RM-YYYYMMDD-HHMM-slug`. Evento WebSocket `roadmap` con el proyecto cuando cambian los archivos. El commit incluye solo `docs/roadmap/`, con prefijo `docs(roadmap): `.

### Cliente

Ruta `#/roadmap/<proyecto>[/<tarea>]` y sexta pantalla del menú Proyectos. La pantalla reutiliza el marco de proyecto (`ProjectSidebar`, `ProjectHeader`, `useProjectScreen`), el panel de detalle lateral redimensionable y el diálogo de commit, este último parametrizado. La vista es un componente nuevo, el plan por fases: una sección por fase con su avance y, dentro, una fila por tarea en orden, con el icono de estado, la posición, el título, las marcas («Siguiente», «por desglosar»), el responsable y el estado o la tarea a la que espera. No hay columnas por estado. Un filtro segmentado deja ver todas, las pendientes o las que esperan a la persona. El detalle del roadmap comparte con el del backlog la vista de Markdown, la cabecera YAML y el menú «Mover a…».

«Continuar el roadmap» abre Nueva sesión con el proyecto y el prompt «Continúa el roadmap». «Trabajar en esto» lo abre con el identificador y la ruta de la tarea. Ninguno mueve la tarea: lo hace el agente al empezar.

### Inicio

`overview.ts` añade a cada proyecto con roadmap el número de tareas hechas y totales (sin las descartadas), las que esperan a la persona y la siguiente. La tarjeta lo muestra con un acceso a la pantalla Roadmap. La fecha del roadmap cuenta como actividad del proyecto, igual que la del backlog.

## Risks / Trade-offs

- **Regresión en el backlog por el refactor** → paso previo solo de refactor, con los tests del backlog intactos.
- **El panel no ve una tarea que un agente tiene en curso en un worktree**, porque lee el checkout principal → se documenta; es el mismo límite que el backlog.
- **`main.ts` crece** (ya tiene más de 2.400 líneas) → los endpoints del roadmap reutilizan el despachador de recursos por proyecto existente y no se añade lógica ahí.
- **La persona marca como hecha una tarea sin `## Resultado`** → el panel solo mueve; el aviso de cambios sin commit lo deja a la vista y el agente puede completar el resultado después.

### Estado vacío con acceso a un agente

Un proyecto sin roadmap muestra qué es un roadmap y «Crear el roadmap con un agente», que abre Nueva sesión con ese proyecto y un prompt que pide proponer el roadmap. El panel no crea archivos: la regla exige que el agente proponga y la persona confirme.

### «Por desglosar» no es un campo

Las tareas gruesas llevan en su texto «pendiente de desglosar», por convención de `rules/roadmap.md`. La marca del diseño se deduce de esa frase en el resumen; no se añade un campo a la cabecera.
