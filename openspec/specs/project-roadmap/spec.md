# project-roadmap Specification

## Purpose
Esta capacidad permite guardar el plan de trabajo ordenado de cada proyecto como documentación versionada, dividido en fases y con una tarea por archivo, para que los agentes puedan seguirlo entre sesiones respetando el orden, las dependencias y las tareas que solo puede hacer la persona.
## Requirements
### Requirement: El proyecto organiza el roadmap por estado y por fases

Cada proyecto que utilice esta capacidad SHALL guardar un único roadmap bajo `docs/roadmap/`, con un `README.md` que describa el objetivo y las fases en orden, y SHALL organizar las tareas en las carpetas `todo/`, `in-progress/`, `done/` y `discarded/`. Cada tarea SHALL existir en un único archivo Markdown y el campo `status` de su cabecera SHALL coincidir con la carpeta que la contiene, que es la fuente de verdad del estado. Cada fase SHALL figurar en el `README.md` con el formato `### Fase N · Nombre`, su objetivo y su criterio de salida.

#### Scenario: Primer roadmap del proyecto

- **WHEN** la persona confirma el primer roadmap de un proyecto
- **THEN** se crea `docs/roadmap/README.md` con el objetivo y las fases, y cada tarea se guarda como archivo independiente en `docs/roadmap/todo/`

#### Scenario: Cambio de estado

- **WHEN** una tarea pasa de un estado a otro
- **THEN** el archivo se mueve a la carpeta de destino, conserva su identificador, actualiza `status` y `updated` en su cabecera y deja de existir en la carpeta anterior

#### Scenario: Cabecera y carpeta discrepan

- **WHEN** el agente encuentra una tarea cuyo `status` no coincide con su carpeta
- **THEN** toma la carpeta como estado válido, corrige `status` y lo comunica a la persona

#### Scenario: Trabajo nuevo en un proyecto con roadmap

- **WHEN** la persona decide planificar una feature nueva o una continuación larga en un proyecto que ya tiene roadmap
- **THEN** se añade como fase nueva del mismo roadmap y no como un segundo roadmap

### Requirement: Las tareas tienen cabecera YAML, resumen y criterios de hecho

Cada tarea SHALL llamarse `RM-YYYYMMDD-HHMM-slug.md` y SHALL empezar con una cabecera YAML delimitada por `---` con las claves `id`, `title`, `phase`, `order`, `status`, `owner`, `created` y `updated`, y opcionalmente `depends_on` y `refs` como listas. `id` SHALL coincidir con el nombre del archivo sin extensión y `title` con el título `#` del documento. `phase` SHALL ser el número de una fase del `README.md`, `order` un entero que fija la posición dentro de la fase y `owner` uno de `agente` o `persona`. El identificador SHALL mantenerse aunque cambien la fase, el orden o el estado. Tras el título, la tarea SHALL incluir `## Resumen` con un único párrafo en lenguaje llano, `## Alcance` y `## Criterios de hecho`.

#### Scenario: Tarea nueva

- **WHEN** el agente crea una tarea del roadmap
- **THEN** el archivo incluye la cabecera completa, el título, el resumen, el alcance y los criterios de hecho

#### Scenario: Reordenar una tarea

- **WHEN** la persona decide cambiar la posición de una tarea
- **THEN** el agente modifica `order` o `phase` en su cabecera, actualiza `updated` y no cambia el nombre del archivo ni su identificador

#### Scenario: Tarea terminada

- **WHEN** el agente cierra una tarea
- **THEN** añade `## Resultado` con lo que quedó hecho y registra en `refs` el commit, la PR, el cambio OpenSpec o el diseño cuando existan

### Requirement: El roadmap se crea y se modifica con confirmación de la persona

El agente SHALL crear un roadmap, o añadir, reordenar, desglosar o descartar tareas y fases, solo cuando la persona lo pida o lo confirme de forma explícita. Antes de escribir SHALL presentar las fases y las tareas propuestas con su orden, su responsable y sus dependencias. El agente SHALL NOT dar por tomada una decisión de producto, de alcance o de arquitectura que esté pendiente: SHALL planificarla como una tarea de la persona. Las fases próximas SHALL desglosarse en tareas de una o pocas sesiones y las lejanas MAY quedar como tareas gruesas pendientes de desglosar. El agente MAY proponer un roadmap, una sola vez y sin escribir nada, al arrancar un proyecto desde cero o un trabajo que abarque muchas sesiones.

#### Scenario: Petición de un roadmap

- **WHEN** la persona pide crear el roadmap de un proyecto
- **THEN** el agente propone en la conversación las fases y las tareas ordenadas y no escribe ningún archivo hasta que la persona las confirme

#### Scenario: Decisión pendiente

- **WHEN** el plan depende de una decisión que la persona no ha tomado
- **THEN** el agente la incluye como tarea con `owner: persona` y hace depender de ella las tareas afectadas

#### Scenario: El plan se desvía de la realidad

- **WHEN** el agente detecta que una tarea ya no hace falta o que falta un paso previo
- **THEN** lo propone a la persona y no modifica el plan sin su confirmación

#### Scenario: Propuesta rechazada

- **WHEN** la persona rechaza la propuesta de crear un roadmap
- **THEN** el agente no crea ningún archivo ni repite la propuesta durante ese trabajo

### Requirement: El agente determina la siguiente tarea por orden y dependencias

Cuando la persona pida continuar el roadmap, el agente SHALL retomar la tarea que esté en `in-progress` si existe. Si no existe, la siguiente tarea SHALL ser la primera de `todo` por `phase` y, dentro de la fase, por `order`, entre las que tengan todas sus dependencias en `done`. Antes de empezar una tarea, el agente SHALL comprobar que ningún worktree abierto del proyecto la tiene ya en `in-progress`.

#### Scenario: Hay una tarea en curso

- **WHEN** la persona pide continuar el roadmap y hay una tarea en `in-progress`
- **THEN** el agente retoma esa tarea y no empieza otra

#### Scenario: Siguiente por orden

- **WHEN** no hay tareas en curso y varias tareas de `todo` tienen sus dependencias cumplidas
- **THEN** el agente elige la de menor fase y, dentro de ella, la de menor `order`

#### Scenario: Dependencia sin cumplir

- **WHEN** la primera tarea por orden depende de otra que no está en `done`
- **THEN** el agente no la empieza y considera la siguiente que tenga sus dependencias cumplidas

#### Scenario: Tarea ya cogida en un worktree

- **WHEN** la siguiente tarea figura en `in-progress` en un worktree abierto del proyecto
- **THEN** el agente no la empieza y lo comunica a la persona

### Requirement: El agente respeta las tareas de la persona

El agente SHALL NOT ejecutar ni dar por hecha una tarea con `owner: persona`, y SHALL NOT saltarla sin decirlo. Cuando la siguiente tarea sea de la persona, SHALL indicar qué se necesita de ella y MAY proponer la siguiente tarea no bloqueada, sin empezarla hasta que la persona lo pida. El agente SHALL mover una tarea de la persona a `done` solo cuando ella confirme que está resuelta.

#### Scenario: La siguiente tarea es de la persona

- **WHEN** la siguiente tarea tiene `owner: persona`
- **THEN** el agente explica qué necesita de la persona, propone la siguiente tarea no bloqueada si la hay y no empieza ninguna

#### Scenario: La persona confirma su tarea

- **WHEN** la persona indica que ha resuelto una tarea suya
- **THEN** el agente la mueve a `done`, anota el resultado y actualiza su cabecera

### Requirement: El agente ejecuta una tarea por petición

Al abordar una tarea, el agente SHALL moverla a `in-progress` antes de empezar, SHALL aplicar a su trabajo las mismas reglas y autorizaciones que a cualquier otro (flujo de features, OpenSpec, worktrees, diseño, QA y commits) y SHALL moverla a `done` solo cuando se cumplan sus criterios de hecho. Tras cerrar una tarea, el agente SHALL detenerse, informar del resultado y nombrar la siguiente tarea por su identificador. El agente SHALL encadenar varias tareas solo cuando la persona pida expresamente un tramo.

#### Scenario: Continuar el roadmap

- **WHEN** la persona pide continuar el roadmap sin indicar un tramo
- **THEN** el agente ejecuta una sola tarea, la cierra, informa y nombra la siguiente sin empezarla

#### Scenario: Tramo pedido expresamente

- **WHEN** la persona pide continuar hasta terminar una fase o un conjunto concreto de tareas
- **THEN** el agente encadena esas tareas y se detiene al llegar a una de la persona, a un fallo o al final del tramo

#### Scenario: La tarea requiere una autorización

- **WHEN** la tarea implica un commit, un cambio OpenSpec, un worktree u otra acción que las reglas condicionan a la confirmación de la persona
- **THEN** el agente la pide igual que en cualquier otro trabajo, porque el roadmap no la concede

#### Scenario: Criterios de hecho sin cumplir

- **WHEN** el trabajo de una tarea termina sin cumplir alguno de sus criterios de hecho
- **THEN** el agente la deja en `in-progress` e indica qué falta

### Requirement: El roadmap mantiene separadas las fuentes de contexto

Las tareas del roadmap SHALL pertenecer al repositorio del proyecto y SHALL representar trabajo planificado y ordenado. El trabajo que aparezca durante una tarea y quede fuera de su alcance SHALL tratarse según las reglas del backlog y SHALL entrar en el roadmap solo por decisión de la persona. Cuando una tarea use OpenSpec, sus pasos de detalle SHALL vivir en los artefactos del cambio y la tarea SHALL enlazarlo en `refs` sin duplicarlo. Con un roadmap con tareas abiertas, el siguiente paso recomendado al final de una iteración y la continuación recomendada del historial SHALL nombrar la siguiente tarea por su identificador.

#### Scenario: Proyecto independiente

- **WHEN** se crea el roadmap de un proyecto alojado bajo `projects/<nombre>`
- **THEN** los archivos se crean en el repositorio Git de ese proyecto y no en el del harness

#### Scenario: Hallazgo durante una tarea

- **WHEN** el agente detecta trabajo futuro fuera del alcance de la tarea en curso
- **THEN** lo propone para el backlog según sus reglas y no añade una tarea al roadmap por su cuenta

#### Scenario: Elemento del backlog planificado

- **WHEN** la persona decide planificar un elemento del backlog dentro del roadmap
- **THEN** la tarea del roadmap lo enlaza en `refs` y no copia su contenido

#### Scenario: Puesta al día

- **WHEN** la persona pide ponerse al día en un proyecto con roadmap
- **THEN** el agente revisa las tareas en `in-progress` y la siguiente de `todo` junto con el resto de fuentes

