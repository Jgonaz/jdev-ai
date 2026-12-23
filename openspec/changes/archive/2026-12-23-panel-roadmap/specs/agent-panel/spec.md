## ADDED Requirements

### Requirement: Pantalla Roadmap con las tareas por fase y orden

El panel SHALL ofrecer una pantalla Roadmap, a la que se llega desde el menú «Proyectos», con la lista de proyectos (los de `projects/` y el harness) y, para el elegido, las tareas de `docs/roadmap/` del checkout principal según `rules/roadmap.md`. Las tareas SHALL mostrarse como un plan por fases: una sección por fase, con el nombre leído de `docs/roadmap/README.md` y su avance, y dentro una fila por tarea ordenada por `order`, sin columnas por estado. Cada fila SHALL mostrar la posición de la tarea (fase y orden), su título, su estado según la carpeta, quién la hace (el agente o la persona) y, si espera a otras tareas, a cuáles. Una tarea cuyo resumen la declare pendiente de desglosar SHALL llevar esa marca. La persona SHALL poder filtrar entre todas las tareas, las pendientes y las que la esperan a ella. La pantalla SHALL mostrar el avance del roadmap (tareas hechas sobre el total, sin contar las descartadas) y el de cada fase. Las tareas descartadas SHALL quedar plegadas. Un proyecto sin `docs/roadmap/` SHALL mostrar un estado vacío que explique qué es un roadmap y ofrezca «Crear el roadmap con un agente», que abre el diálogo Nueva sesión con ese proyecto y un prompt que pide proponer su roadmap; el panel SHALL NOT crear archivos por esa acción. La vista SHALL actualizarse sola cuando cambien los archivos del roadmap.

#### Scenario: Ver el roadmap de un proyecto

- **WHEN** la persona abre Roadmap y elige un proyecto con roadmap
- **THEN** ve sus tareas por fase y en orden, cada una con su estado, su responsable y las tareas a las que espera

#### Scenario: Cambio externo

- **WHEN** un agente mueve una tarea mientras la pantalla está abierta
- **THEN** la tarea cambia de estado en pantalla sin recargar

#### Scenario: Proyecto sin roadmap

- **WHEN** la persona elige un proyecto que no tiene `docs/roadmap/`
- **THEN** ve un estado vacío que explica qué es un roadmap y, al pulsar «Crear el roadmap con un agente», se abre Nueva sesión con ese proyecto y el prompt ya escrito

#### Scenario: Filtrar las que esperan a la persona

- **WHEN** la persona elige «Te esperan»
- **THEN** solo quedan las tareas listas con `owner: persona`, dentro de sus fases

#### Scenario: Tarea con datos incorrectos

- **WHEN** una tarea tiene la cabecera inválida, le falta `phase`, `order` u `owner`, su fase no está en el `README.md`, repite el orden de otra tarea de su fase o depende de una tarea que no existe
- **THEN** la tarea se muestra con un aviso que dice qué falla, sin romper la vista; si no tiene una fase válida, aparece al final en «Sin fase»

### Requirement: Siguiente tarea y tareas que esperan a la persona

El panel SHALL destacar como siguiente la primera tarea de `todo` por `phase` y `order` cuyas dependencias estén todas en `done`, igual que `rules/roadmap.md`. Una dependencia que no exista SHALL contar como no cumplida. El panel SHALL distinguir las tareas de `todo` que están listas de las que esperan a otra, y SHALL diferenciar las tareas con `owner: persona`. La pantalla SHALL indicar cuántas tareas listas esperan a la persona y cuántas están en curso.

#### Scenario: La siguiente es de la persona

- **WHEN** la primera tarea lista por orden tiene `owner: persona`
- **THEN** aparece marcada como siguiente y como tarea de la persona, y cuenta entre las que la esperan

#### Scenario: Tarea bloqueada

- **WHEN** una tarea de `todo` depende de otra que no está en `done`
- **THEN** se muestra como en espera, con las tareas a las que espera, y no puede ser la siguiente

#### Scenario: Hay una tarea en curso

- **WHEN** hay una tarea en `in-progress`
- **THEN** se muestra como en curso y la siguiente sigue calculándose entre las de `todo`

#### Scenario: Roadmap terminado

- **WHEN** no queda ninguna tarea en `todo` ni en `in-progress`
- **THEN** la pantalla indica que el roadmap está completo y no destaca ninguna tarea

### Requirement: Detalle de una tarea del roadmap

Al elegir una tarea, el panel SHALL mostrar en un panel lateral su identificador, su título, sus propiedades (estado, fase, orden y responsable), su resumen destacado, las tareas de las que depende con su estado, las tareas a las que desbloquea, el resto del documento y una vista de la fuente Markdown. El Markdown SHALL pintarse sin interpretar HTML incrustado. Si la tarea es la siguiente y es de la persona, el detalle SHALL indicarlo. Si el campo `status` no coincide con la carpeta, el panel SHALL indicarlo, tomando la carpeta como estado válido.

#### Scenario: Ver de qué depende

- **WHEN** la persona abre una tarea con `depends_on`
- **THEN** ve cada dependencia con su posición, su título y si está hecha, y puede abrirla

#### Scenario: Ver qué desbloquea

- **WHEN** otras tareas dependen de la que la persona tiene abierta
- **THEN** el detalle las lista como tareas que desbloquea

### Requirement: Cambiar el estado de una tarea desde el panel

La persona SHALL poder mover una tarea a otro estado desde el detalle, con las transiciones de `rules/roadmap.md` y las vueltas atrás: de por hacer a en curso, hecha o descartada; de en curso a hecha, por hacer o descartada; de hecha a por hacer o en curso; y de descartada a por hacer. En una tarea lista con `owner: persona`, la acción principal SHALL ser «Marcar como hecha». El panel SHALL mover el archivo a la carpeta destino con `git mv` si está en seguimiento (o renombrarlo si no), SHALL actualizar solo los campos `status` y `updated` de la cabecera conservando el resto del archivo y SHALL NOT hacer commit. Si el archivo cambió en disco desde que la persona lo abrió, SHALL rechazar el movimiento y recargar la tarea. El panel SHALL NOT crear, editar ni reordenar tareas. El panel SHALL mostrar en el proyecto cuántos cambios del roadmap quedan sin commit.

#### Scenario: Dar por hecha una tarea propia

- **WHEN** la persona pulsa «Marcar como hecha» en una tarea suya que está en `todo`
- **THEN** el archivo pasa a `docs/roadmap/done/`, su cabecera dice `status: done` con la fecha de hoy en `updated`, el proyecto muestra un cambio sin commit y la siguiente tarea se recalcula

#### Scenario: Archivo modificado mientras tanto

- **WHEN** un agente edita la tarea después de que la persona la abriera y la persona intenta moverla
- **THEN** el panel no la mueve, avisa de que ha cambiado y muestra la versión actual

#### Scenario: Tarea con la cabecera inválida

- **WHEN** la persona intenta mover una tarea cuya cabecera YAML no es válida
- **THEN** el panel no la mueve y explica que antes hay que corregir la cabecera

### Requirement: Trabajar en una tarea y continuar el roadmap

El detalle de una tarea abierta (por hacer o en curso) SHALL ofrecer «Trabajar en esto», que abre el diálogo Nueva sesión con el proyecto de la tarea y un prompt que pide abordar esa tarea por su identificador y su ruta; en una tarea hecha o descartada el detalle SHALL ofrecer solo «Mover a…». La pantalla SHALL ofrecer «Continuar el roadmap», que abre el diálogo Nueva sesión con el proyecto y un prompt que pide continuar el roadmap. El panel SHALL NOT mover ninguna tarea por estas acciones: según `rules/roadmap.md`, la mueve el agente al empezar.

#### Scenario: Continuar el roadmap

- **WHEN** la persona pulsa «Continuar el roadmap» en un proyecto
- **THEN** se abre Nueva sesión con ese proyecto y el prompt «Continúa el roadmap», listo para revisar y lanzar

#### Scenario: Trabajar en una tarea concreta

- **WHEN** la persona pulsa «Trabajar en esto» en una tarea
- **THEN** se abre Nueva sesión con el proyecto y un prompt con el identificador y la ruta de la tarea, y la tarea no cambia de estado

### Requirement: Confirmar los cambios del roadmap

Cuando un proyecto tenga cambios sin commit en `docs/roadmap/`, el panel SHALL ofrecer «Confirmar cambios», con el mismo diálogo que el backlog: los archivos afectados, la rama actual y un mensaje de commit propuesto en Conventional Commits con un punto por archivo, editable. Al confirmar, el panel SHALL hacer un commit que incluya solo `docs/roadmap/`, aunque haya otros cambios en el índice, respetando los hooks del proyecto. Si la persona lo marca, SHALL subir después la rama a su remoto. Si el commit o el push fallan, el panel SHALL mostrar la salida del error y SHALL NOT reintentar con opciones que salten los hooks. El panel SHALL NOT hacer commits ni pushes sin esta confirmación explícita.

#### Scenario: Confirmar una tarea marcada como hecha

- **WHEN** la persona marca como hecha una tarea suya y pulsa «Confirmar cambios»
- **THEN** ve el archivo movido y un mensaje propuesto, y al confirmar se crea un commit solo con los cambios de `docs/roadmap/`

#### Scenario: Otros cambios en el proyecto

- **WHEN** el proyecto tiene además cambios fuera de `docs/roadmap/`
- **THEN** el commit no los incluye y siguen pendientes como estaban

### Requirement: Avance del roadmap en Inicio

La tarjeta de Inicio de un proyecto con roadmap SHALL mostrar cuántas tareas están hechas sobre el total, sin contar las descartadas, cuántas tareas listas esperan a la persona y un acceso a la pantalla Roadmap de ese proyecto. La actividad del roadmap SHALL contar para ordenar las tarjetas, como la del backlog. Un proyecto sin roadmap SHALL NOT mostrar nada de esto.

#### Scenario: Proyecto con tareas que esperan a la persona

- **WHEN** un proyecto tiene dos tareas listas con `owner: persona`
- **THEN** su tarjeta de Inicio muestra el avance del roadmap y que dos tareas la esperan

#### Scenario: Ir al roadmap de un proyecto

- **WHEN** la persona pulsa el acceso al roadmap en la tarjeta de un proyecto
- **THEN** el panel abre Roadmap con ese proyecto

#### Scenario: Proyecto sin roadmap

- **WHEN** un proyecto no tiene `docs/roadmap/`
- **THEN** su tarjeta no muestra avance ni acceso al roadmap

## MODIFIED Requirements

### Requirement: Pantallas de worktrees y guías del proyecto

El menú «Proyectos» de la cabecera SHALL ofrecer seis pantallas independientes: Backlog, Roadmap, Cambios, Guías, Skills y MCPs, con ruta propia (`#/backlog/<proyecto>[/<elemento>]`, `#/roadmap/<proyecto>[/<tarea>]`, `#/cambios/<proyecto>[/main[/<archivo>]|/wt/<worktree>[/<archivo>]]`, `#/guias/<proyecto>[/<guía>]`, `#/skills/<proyecto>[/<skill>]` y `#/mcps/<proyecto>[/<mcp>]`), cada una con su cabecera (monograma, nombre del proyecto y la carpeta que muestra) y una barra lateral de proyectos común que mantiene la pantalla en curso al elegir otro proyecto. Las rutas antiguas `#/proyectos…` y `#/worktrees…` SHALL redirigirse a las de cada pantalla. La pantalla Cambios SHALL mostrar, para el checkout principal del proyecto (también del propio harness) y para cada uno de sus worktrees, su rama, sus commits por delante y por detrás, si tiene cambios sin commit, las sesiones del panel que trabajan en él, con acceso a su terminal, la opción de abrir una sesión nueva ahí y sus cambios, según el requisito «Cambios del checkout principal y de los worktrees». La pantalla Guías SHALL mostrar los documentos de `docs/user-guides/` del proyecto, para leerlos con el mismo visor de Markdown. La pantalla Skills SHALL comportarse según el requisito «Pantalla Skills», la pantalla MCPs según el requisito «Pantalla MCPs» y la pantalla Roadmap según el requisito «Pantalla Roadmap con las tareas por fase y orden».

#### Scenario: Ir a la terminal de un worktree

- **WHEN** la persona elige la pestaña de un worktree en la pantalla Cambios y pulsa una de sus sesiones
- **THEN** el panel abre esa terminal en la pantalla Terminales

#### Scenario: Cambiar de proyecto sin cambiar de pantalla

- **WHEN** la persona está en Cambios de un proyecto y elige otro en la barra lateral
- **THEN** el panel muestra los Cambios del otro proyecto, con su propia cabecera, y no vuelve a Backlog

#### Scenario: Enlace antiguo

- **WHEN** la persona abre `#/proyectos/balanz.io/worktrees` o `#/worktrees/balanz.io`
- **THEN** el panel sustituye la dirección por `#/cambios/balanz.io` sin añadir una entrada al historial del navegador

#### Scenario: Enlace antiguo a un worktree

- **WHEN** la persona abre `#/worktrees/balanz.io/typescript-7`
- **THEN** el panel sustituye la dirección por `#/cambios/balanz.io/wt/typescript-7` sin añadir una entrada al historial

#### Scenario: Abrir el roadmap desde el menú

- **WHEN** la persona elige Roadmap en el menú Proyectos
- **THEN** el panel abre `#/roadmap/<proyecto>` con el último proyecto usado o el primero visible, y Roadmap queda marcada en el menú
