## Context

El backlog (`rules/backlog.md`, spec `project-backlog`) guarda un archivo Markdown por elemento en carpetas de estado y el panel lo muestra como tablero. Sus elementos no tienen orden entre sí: en el panel se ordenan por prioridad y fecha. El orden de trabajo de un proyecto vive hoy en la «Continuación recomendada» del historial, que es local y solo apunta un paso.

La persona decidió antes de este diseño: un único roadmap por proyecto dividido en fases, un archivo por tarea como en el backlog, que «continúa el roadmap» haga una sola tarea, y que la pantalla del panel sea un cambio posterior.

## Goals / Non-Goals

**Goals:**

- Un plan ordenado y versionado en el repositorio del proyecto, legible sin herramientas.
- Que la siguiente tarea se deduzca sin ambigüedad de los archivos.
- Distinguir lo que hace el agente de lo que solo puede hacer la persona.
- Un formato que el panel pueda leer después con el mismo analizador de cabeceras del backlog.

**Non-Goals:**

- La pantalla Roadmap del panel y cualquier script que lea el roadmap.
- Validar el formato desde `bin/check`.
- Varios roadmaps por proyecto, estimaciones, fechas de entrega o asignación a personas concretas.
- Sustituir al backlog, a OpenSpec o al historial.

## Decisions

### Carpetas de estado sin columna «por revisar»

`todo/`, `in-progress/`, `done/` y `discarded/`. El backlog necesita `backlog/` porque en él entra trabajo sin revisar; en el roadmap todo lo que se escribe ya lo ha confirmado la persona, así que esa columna no tendría contenido. La carpeta es la fuente de verdad del estado, igual que en el backlog.

### El orden va en la cabecera, no en el nombre

Cada tarea lleva `phase` (número de fase) y `order` (entero con huecos de 10). El identificador `RM-YYYYMMDD-HHMM-slug` sigue el patrón del backlog y no codifica la posición.

- Alternativa descartada: prefijo numérico en el nombre (`RM-010-…`). Reordenar obligaría a renombrar archivos y rompería las referencias desde commits, specs e historial.
- Alternativa descartada: un índice único con la lista ordenada. Habría dos fuentes (el índice y las carpetas) que pueden contradecirse.

Los huecos de 10 permiten insertar una tarea tocando un solo archivo.

### Las fases se definen en `docs/roadmap/README.md`

El README lleva el objetivo del roadmap y un apartado por fase con el formato `### Fase N · Nombre`, su objetivo y su criterio de salida. Las tareas solo guardan el número. Así el nombre de la fase no se repite en cada archivo y el panel podrá leer las fases con una expresión sencilla.

### `owner` distingue al agente de la persona

Valores `agente` y `persona`. Una compra, una decisión de producto o una prueba manual son tareas reales del plan y bloquean a otras; si no figuran, el agente las asume o las salta. Con `owner: persona` el agente se detiene y lo dice.

- Alternativa descartada: una lista «pendiente de ti» aparte. Perdería el orden y las dependencias con el resto del plan.

### `depends_on` además del orden

El orden da la secuencia por defecto; `depends_on` expresa lo que de verdad bloquea. Permite que una tarea posterior sin dependencias pendientes se proponga cuando la siguiente en orden es de la persona, y que dos tareas puedan avanzar en paralelo en sesiones distintas.

### Una tarea por petición

«Continúa el roadmap» ejecuta una tarea, la cierra, informa y nombra la siguiente. Encadenar varias exige que la persona lo pida con un tramo concreto. El roadmap no concede autorizaciones: commits, OpenSpec, worktrees, diseño y QA siguen las reglas de siempre.

### Detalle progresivo

Las fases próximas se desglosan; las lejanas llevan tareas gruesas que se desglosan con la persona al llegar. Un plan detallado a meses vista queda obsoleto antes de usarse.

### Cabecera plana

Escalares y listas de textos, sin mapas anidados, como en el backlog. El panel podrá reutilizar `parseHeader` de `panel/server/backlog.ts`.

## Risks / Trade-offs

- **Dos tableros que se confunden** (backlog y roadmap) → la regla fija el límite: lo planificado y ordenado va al roadmap; lo que aparece por el camino, al backlog; un elemento del backlog entra en el roadmap solo por decisión de la persona y se enlaza en `refs`.
- **El plan envejece** → detalle progresivo, y el agente propone ajustes cuando la realidad se desvía en lugar de seguir un plan obsoleto.
- **Dos sesiones cogen la misma tarea** cuando una trabaja en un worktree, porque el cambio de estado viaja con su rama → antes de coger una tarea se comprueba que ningún worktree abierto la tiene en `in-progress`.
- **`status` y carpeta discrepan** → manda la carpeta y el agente corrige la cabecera, como en el backlog.
- **Sin validación automática del formato** → el agente es el único que escribe; la pantalla del panel validará al leer.
