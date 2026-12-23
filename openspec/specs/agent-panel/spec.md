# agent-panel Specification

## Purpose
Panel gráfico local del harness para lanzar, ver y usar en un solo sitio las terminales de agente de todos los proyectos, con su estado, título y ajustes visuales.
## Requirements
### Requirement: El panel se ejecuta solo en local y con token

El panel SHALL arrancarse con `bin/panel`, SHALL escuchar únicamente en `127.0.0.1` y SHALL exigir un token de acceso en cada petición HTTP y conexión WebSocket. El token SHALL generarse en el primer arranque, guardarse con permisos solo para el usuario y poder regenerarse. El servidor SHALL rechazar conexiones WebSocket cuyo origen no sea el propio panel.

#### Scenario: Arranque

- **WHEN** la persona ejecuta `bin/panel`
- **THEN** el panel arranca en `127.0.0.1` en el puerto configurado y muestra la URL de acceso con el token

#### Scenario: Petición sin token

- **WHEN** llega una petición o conexión sin token válido
- **THEN** el servidor la rechaza sin ejecutar ninguna acción

#### Scenario: Dependencias ausentes

- **WHEN** se ejecuta `bin/panel` sin Node, sin las dependencias del panel instaladas o sin tmux
- **THEN** termina con un mensaje que indica qué falta y cómo instalarlo, sin instalar nada por su cuenta

### Requirement: Las terminales viven en tmux

Cada terminal del panel SHALL corresponder a una sesión de tmux con un nombre reconocible por el panel. Cerrar el panel o el navegador SHALL NOT terminar las sesiones. El panel SHALL listar al arrancar las sesiones de tmux del panel que sigan vivas y SHALL permitir terminarlas de forma explícita.

#### Scenario: Reapertura del panel

- **WHEN** la persona cierra el navegador o detiene el panel y lo vuelve a abrir
- **THEN** las sesiones siguen vivas y aparecen en la barra lateral con su contenido

#### Scenario: Uso fuera del panel

- **WHEN** la persona ejecuta `tmux attach` sobre una sesión del panel desde otra terminal
- **THEN** trabaja en la misma sesión que muestra el panel

#### Scenario: Terminar una sesión

- **WHEN** la persona elige terminar una sesión desde el panel y lo confirma
- **THEN** el panel cierra esa sesión de tmux y la retira de la barra lateral

### Requirement: Nueva sesión mediante el lanzador

El diálogo Nueva sesión SHALL permitir elegir proyecto (incluido el propio harness), agente (Claude, Codex, Copilot u OpenCode, o «Terminal (sin agente)», que tiene su propio requisito), dónde trabaja (checkout principal, worktree nuevo con nombre de feature o worktree existente) y un prompt inicial opcional. Con un agente, el panel SHALL ejecutar `bin/agent` con las opciones equivalentes dentro de una sesión de tmux nueva y SHALL mostrar el comando antes de ejecutarlo. Las opciones que `bin/agent` no admite, como un worktree sobre el harness, SHALL no ofrecerse.

#### Scenario: Sesión en worktree nuevo

- **WHEN** la persona elige balanz.io, Claude, worktree nuevo con la feature `typescript-7` y confirma
- **THEN** se abre una terminal nueva que ejecuta `bin/agent balanz.io --wt typescript-7` y aparece en la barra lateral bajo balanz.io

#### Scenario: Harness sin worktree

- **WHEN** la persona elige el proyecto jdev-ai
- **THEN** el diálogo no ofrece crear ni usar un worktree

### Requirement: La barra lateral muestra sesiones con título y estado

La barra lateral SHALL agrupar las sesiones por proyecto y SHALL listar todos los proyectos visibles (los de `projects/` y el harness, salvo los ocultos en Ajustes) en su orden fijo, tengan o no sesiones o conversaciones: un proyecto sin ninguna SHALL mostrarse solo con su cabecera, desde la que se puede abrir una sesión nueva o arrancarlo. Un proyecto creado, clonado o borrado en `projects/` SHALL aparecer o desaparecer sin recargar el panel. De cada sesión SHALL mostrar su título, agente, rama o worktree, tiempo desde el último cambio y estado. Los estados SHALL ser: te espera (el agente necesita una respuesta o un permiso), trabajando, en reposo y hecha (la conversación está marcada como hecha en su estado de conversación o, por compatibilidad, su título lleva la marca antigua `[Closed]`). Los estados SHALL distinguirse por forma y texto además de por color; una conversación hecha SHALL mostrarse con un check y el texto «Hecha», sin tachar el título. Para agentes que no informan del estado, el panel SHALL mostrar solo si la sesión está viva.

Una sesión de Claude cuyo turno ha terminado SHALL seguir «trabajando» mientras el último Stop registre subagentes o shells en segundo plano en marcha, salvo las shells que parezcan procesos de larga vida (servidor de desarrollo, `start`, `serve`, `preview`, `watch`, `tail -f`, el monitor que Claude Code arma al publicar un artifact o al retomar la sesión y similares), que no hacen esperar a la persona. Pasará a «en reposo», con su aviso de turno terminado, cuando un Stop posterior ya no registre ninguna.

#### Scenario: Proyecto nuevo sin conversaciones

- **WHEN** la persona crea o clona un repositorio en `projects/` con el panel abierto
- **THEN** el proyecto aparece en la barra lateral en su sitio, solo con su cabecera, sin recargar y sin abrir antes una conversación

#### Scenario: Agente pide permiso

- **WHEN** Claude Code en una sesión del panel pide permiso para ejecutar un comando
- **THEN** la sesión pasa a «te espera» en la barra lateral, en su pestaña y en el contador de la cabecera

#### Scenario: La persona responde

- **WHEN** la persona envía un mensaje o concede el permiso
- **THEN** la sesión pasa a «trabajando» y, al terminar el turno del agente, a «en reposo»

#### Scenario: Tests en segundo plano

- **WHEN** Claude termina el turno con la suite de tests corriendo en una shell en segundo plano
- **THEN** la sesión sigue en «trabajando» y pasa a «en reposo» cuando Claude acaba el turno en que recibe el aviso de que la suite terminó

#### Scenario: Servidor en segundo plano

- **WHEN** Claude termina el turno con solo `pnpm dev` en segundo plano
- **THEN** la sesión pasa a «en reposo»

#### Scenario: Monitor de un artifact publicado

- **WHEN** Claude termina el turno con solo el monitor de cambios en directo que se arma al publicar un artifact
- **THEN** la sesión pasa a «en reposo»

#### Scenario: Título actualizado por el agente

- **WHEN** el agente cambia el título de la sesión con `bin/session-title`
- **THEN** el panel muestra el título nuevo sin recargar

#### Scenario: Agente sin hooks de estado

- **WHEN** una sesión ejecuta Copilot u OpenCode
- **THEN** el panel muestra la sesión como viva o terminada, sin estados de turno

#### Scenario: Conversación marcada como hecha con la marca antigua

- **WHEN** una conversación tiene el título `[Closed] Alternativas de ejercicios` y no tiene estado de conversación
- **THEN** el panel la muestra como «Hecha» con el título `Alternativas de ejercicios`

### Requirement: Renombrar sesiones desde el panel

El panel SHALL permitir renombrar una sesión desde un menú contextual (clic derecho o teclado) de la barra lateral y de las pestañas, con un título de hasta 80 caracteres sin caracteres de control. Para una sesión de Claude con transcript dentro del directorio de proyectos de Claude, el panel SHALL añadir al transcript una línea `custom-title` con el mismo formato que `bin/session-title`, sin añadir ni conservar la marca `[Closed]`, y SHALL rechazar un transcript fuera de ese directorio. Para el resto, el panel SHALL guardar el título en la propia sesión de tmux. El título nuevo SHALL mostrarse sin recargar. El panel SHALL NOT prohibir un título que empiece por `[Closed]`: lo guardará como texto y el diálogo SHALL avisar de que el panel seguirá leyéndolo como marca antigua de «hecha».

#### Scenario: Renombrar una sesión de Claude

- **WHEN** la persona elige «Renombrar…» en el menú contextual de una sesión de Claude y guarda «Revisar login»
- **THEN** el transcript recibe una línea `custom-title` con ese título y la barra lateral y la pestaña lo muestran

#### Scenario: Renombrar una sesión sin transcript

- **WHEN** la persona renombra una sesión de Codex
- **THEN** el panel guarda el título en la sesión de tmux y lo muestra en lugar del título por defecto

#### Scenario: Renombrar una conversación hecha con la marca antigua

- **WHEN** la persona renombra una conversación cuyo título es `[Closed] Revisar login` y que no tiene estado de conversación
- **THEN** el transcript recibe el título nuevo sin la marca, la conversación deja de contar como hecha y el diálogo lo advierte antes de guardar

#### Scenario: Título que empieza por la marca antigua

- **WHEN** la persona guarda el título `[Closed] Notas`
- **THEN** el panel lo guarda como texto y el diálogo avisa de que el panel lo leerá como conversación hecha

### Requirement: El estado de sesión se registra fuera del panel

El harness SHALL proporcionar `bin/session-state`, que el lanzador registra como hook de Claude Code y que escribe el estado de la sesión, su identificador, proyecto, agente, ruta del transcript y sesión de tmux en un archivo por sesión bajo el directorio de estado del usuario. El script SHALL funcionar aunque el panel no esté arrancado, SHALL NOT bloquear ni alterar el turno del agente ante un error y SHALL escribir el archivo de forma atómica.

Mientras Claude espera la respuesta a una pregunta (`AskUserQuestion`) o un permiso de herramienta, `bin/session-state` SHALL guardar, en un archivo aparte por sesión y de forma atómica, la pregunta completa o la herramienta con su entrada, tal como las da el hook, y SHALL borrarlo cuando la herramienta termina, la persona escribe, el turno acaba o la sesión termina.

#### Scenario: Panel detenido

- **WHEN** una sesión cambia de estado mientras el panel no está en marcha
- **THEN** el archivo de estado se actualiza y el panel lo muestra correctamente al arrancar

#### Scenario: Error al escribir el estado

- **WHEN** `bin/session-state` no puede escribir su archivo
- **THEN** termina sin salida ni código de error que interrumpa al agente

#### Scenario: Pregunta pendiente antes de llegar a la transcripción

- **WHEN** Claude lanza una pregunta y la transcripción todavía no la trae
- **THEN** el chat muestra la tarjeta de la pregunta y permite contestarla

#### Scenario: Permiso sin herramienta en el aviso

- **WHEN** Claude pide permiso para ejecutar un comando y el aviso solo dice «Claude needs your permission»
- **THEN** el chat muestra la herramienta y el comando antes de elegir

### Requirement: Distribución de terminales

El panel SHALL permitir ver una terminal, dos en columnas o cuatro en cuadrícula, abrir sesiones en pestañas y cambiar de terminal con atajos de teclado. Cada terminal SHALL ser plenamente interactiva (teclado, ratón, redimensionado y copiar y pegar) y SHALL ajustar el tamaño de la sesión de tmux al de su panel.

#### Scenario: Cambio de distribución

- **WHEN** la persona pasa de una a dos columnas
- **THEN** se muestran dos terminales y cada sesión se redimensiona a su nuevo tamaño

#### Scenario: Pestañas de varios proyectos

- **WHEN** hay abiertas pestañas de sesiones de proyectos distintos
- **THEN** cada una muestra el monograma y el color de su proyecto, como en la barra lateral, y su nombre en el tooltip

### Requirement: Reabrir la última pestaña cerrada

En el programa de escritorio, `Ctrl+Mayús+T` SHALL reabrir la última pestaña de sesión que la persona cerró. Si la sesión sigue viva en segundo plano, SHALL abrir su pestaña sin preguntar. Si la sesión se terminó y era una conversación de Claude, SHALL mostrar un diálogo que avisa de que se retomará antes de crear la sesión nueva. Las pestañas que ya vuelven a estar abiertas o que no se pueden recuperar (una terminal sin agente o un agente sin conversación terminados) SHALL saltarse. El panel SHALL recordar las 20 últimas pestañas cerradas también al recargar.

#### Scenario: Sesión en segundo plano

- **WHEN** la persona cierra la pestaña de una sesión viva y pulsa `Ctrl+Mayús+T`
- **THEN** la pestaña se vuelve a abrir y la terminal recibe el foco

#### Scenario: Sesión terminada

- **WHEN** la persona termina una sesión de Claude desde su pestaña y pulsa `Ctrl+Mayús+T`
- **THEN** aparece el diálogo «Reabrir sesión terminada» y, al confirmarlo, se retoma la conversación en una sesión nueva

### Requirement: Avisos de sesiones que esperan

Cuando una sesión pase a «te espera», el panel SHALL actualizar el contador del título de la pestaña del navegador o, en el programa de escritorio, de la ventana. Si la persona lo ha activado en Ajustes y ha concedido el permiso, SHALL mostrar una notificación del sistema: la del navegador cuando el panel se usa en un navegador y una notificación nativa cuando se usa en el programa de escritorio.

#### Scenario: Panel en segundo plano

- **WHEN** una sesión pasa a «te espera» mientras el panel no tiene el foco
- **THEN** el título de la pestaña muestra el número de sesiones que esperan y, si está activado, aparece una notificación del sistema

#### Scenario: Programa de escritorio en segundo plano

- **WHEN** una sesión pasa a «te espera» mientras la ventana del programa de escritorio no tiene el foco y las notificaciones están activadas
- **THEN** el título de la ventana muestra el número de sesiones que esperan y aparece una notificación nativa de Windows

### Requirement: Ajustes persistentes

El panel SHALL ofrecer una pantalla de Ajustes con tema (Carbón por defecto, Grafito, Pizarra, Fósforo, Papel y Alto contraste, y seguir el tema del sistema), color de acento, fuentes de interfaz, títulos y terminal, tamaños, opciones de terminal (cursor, distribución inicial, scroll, copiar al seleccionar), monograma, color y visibilidad por proyecto, interruptores de los detalles de personalidad, avisos y puerto. Los ajustes SHALL guardarse en un archivo de configuración del usuario fuera del repositorio y SHALL aplicarse sin reiniciar, salvo el puerto. Un tema guardado SHALL conservarse aunque cambie el tema por defecto. Cuando el sistema pida reducir el movimiento, las animaciones SHALL desactivarse aunque estén activadas.

#### Scenario: Cambio de tema

- **WHEN** la persona elige el tema Papel
- **THEN** todo el panel y las terminales cambian al tema claro y la elección se conserva al reabrir

#### Scenario: Tema por defecto

- **WHEN** la persona abre el panel sin ajustes guardados
- **THEN** el panel usa el tema Carbón

#### Scenario: Tema guardado antes del cambio de valor por defecto

- **WHEN** la persona tenía guardado el tema Grafito
- **THEN** el panel sigue usando Grafito

#### Scenario: Movimiento reducido

- **WHEN** el sistema operativo pide reducir el movimiento
- **THEN** el cursor del logo y las luces de estado dejan de animarse

### Requirement: Sesiones recientes que se pueden retomar en el panel

El panel SHALL listar por proyecto las sesiones recientes de Claude Code que no estén ya en el panel, a partir de los transcripts que Claude guarda para el checkout principal del proyecto y sus worktrees, con su título (el último `custom-title` o, si no hay, el último `ai-title`), worktree y fecha de última actividad. Cada una SHALL poder retomarse en una terminal nueva del panel mediante `bin/agent` con `--resume <id>`. Antes de retomar, el panel SHALL advertir que la sesión debe cerrarse en su ventana original y SHALL destacar las que tengan actividad muy reciente, porque podrían seguir abiertas.

En la barra lateral, las sesiones recientes que no estén marcadas como hechas SHALL mostrarse sueltas en su proyecto, debajo de sus sesiones en marcha, y las hechas SHALL agruparse en un apartado plegable «Terminadas (N)». Pendientes y hechas SHALL tener cada una su propio máximo por proyecto. Una sesión del panel en marcha SHALL seguir con las demás sesiones en marcha aunque esté hecha.

#### Scenario: Conversaciones a medias al abrir el panel

- **WHEN** la persona abre el panel sin terminales en marcha y balanz.io tiene conversaciones recientes sin marcar como hechas y otras hechas
- **THEN** ve las que no están hechas sueltas bajo balanz.io y las hechas dentro de «Terminadas», plegado

#### Scenario: Muchas hechas recientes

- **WHEN** las conversaciones más recientes de un proyecto están hechas y llenan su máximo, y hay otra más antigua sin hacer
- **THEN** la que no está hecha sigue apareciendo suelta en su proyecto

#### Scenario: Retomar una sesión abierta fuera del panel

- **WHEN** la persona elige «Retomar en el panel» en una sesión reciente de balanz.io y confirma el aviso
- **THEN** se abre una terminal nueva que ejecuta `bin/agent balanz.io -- --resume <id>` y la sesión deja de aparecer en recientes al pasar a la lista de terminales

#### Scenario: Sesión con actividad muy reciente

- **WHEN** el transcript de una sesión reciente se ha modificado en los últimos minutos
- **THEN** el panel la marca como posiblemente abierta en otra ventana y lo indica en el aviso de confirmación

#### Scenario: Sesión ya presente en el panel

- **WHEN** una sesión reciente corresponde a una terminal que ya está en el panel
- **THEN** no aparece en la lista de recientes

### Requirement: Visor de imágenes desde la terminal

El panel SHALL convertir en enlaces las rutas de archivos de imagen (`png`, `jpg`, `jpeg`, `gif`, `webp`, `svg`) que aparezcan en una terminal, tanto absolutas como relativas al directorio de trabajo de la sesión y aunque la ruta ocupe varias líneas por ajuste de la terminal. Al activar un enlace, el panel SHALL abrir un visor lateral con la imagen, su nombre, ruta, dimensiones y tamaño, controles para ajustar a la ventana, ver al 100 %, acercar, alejar, copiar la ruta y abrir en una pestaña nueva, y una tira con las imágenes enlazadas en esa terminal. Una imagen que no exista o no esté permitida SHALL mostrar un mensaje claro en el visor.

#### Scenario: Captura de QA

- **WHEN** el agente escribe `/tmp/jdev-qa/fitnessia/02-dashboard.png` en la terminal y la persona hace clic en la ruta
- **THEN** se abre el visor lateral con esa imagen ajustada a la ventana

#### Scenario: Ruta relativa

- **WHEN** aparece `docs/img/logo.png` en una sesión cuyo directorio es el checkout de un proyecto
- **THEN** el enlace abre `<checkout>/docs/img/logo.png`

#### Scenario: Ruta no permitida

- **WHEN** el enlace apunta a una imagen fuera de las carpetas permitidas
- **THEN** el visor indica que la imagen no se puede mostrar y el servidor no entrega el archivo

### Requirement: El servidor solo entrega imágenes permitidas

El servidor SHALL entregar archivos solo con token válido, solo si su extensión y su contenido son de imagen, si su tamaño no supera el límite configurado y si su ruta real, tras resolver enlaces simbólicos, está dentro de las carpetas permitidas: el harness con sus proyectos y worktrees, la carpeta de evidencias del QA, la de imágenes adjuntadas y la temporal del sistema. Los SVG SHALL entregarse con cabeceras que impidan ejecutar scripts.

#### Scenario: Intento de salir de las carpetas permitidas

- **WHEN** se pide una ruta con `..` o un enlace simbólico que apunta fuera de las carpetas permitidas
- **THEN** el servidor responde con error y no lee el archivo

### Requirement: Adjuntar imágenes al agente

La persona SHALL poder pegar una imagen del portapapeles o arrastrar un archivo de imagen sobre una terminal del panel. El panel SHALL guardarla en `${XDG_CACHE_HOME:-~/.cache}/jdev-ai/panel/uploads/` con un nombre único y permisos solo para el usuario, escribir su ruta absoluta en la entrada de la terminal sin enviarla y mostrar un aviso con miniatura y opción de verla. Los archivos que no sean imagen o superen el límite SHALL rechazarse con un aviso que explique el motivo. Pegar texto SHALL seguir funcionando como siempre. El servidor SHALL borrar las imágenes adjuntadas con más de 7 días.

#### Scenario: Pegar una captura

- **WHEN** la persona copia una captura y pulsa Ctrl+V con el foco en una terminal
- **THEN** la imagen se guarda, su ruta aparece en el prompt y se muestra el aviso «Imagen adjuntada»

#### Scenario: Arrastrar un archivo que no es imagen

- **WHEN** la persona suelta un vídeo sobre la terminal
- **THEN** no se guarda nada y aparece el aviso de rechazo con los tipos y el tamaño admitidos

### Requirement: Las sesiones del panel indican su superficie

Las sesiones que crea el panel SHALL arrancar con `JDEV_SURFACE=panel`. `bin/agent` SHALL exportar `JDEV_SURFACE=terminal` cuando no venga definida y SHALL rechazar otros valores. En Claude Code, al iniciar, reanudar o compactar una sesión, un hook SHALL añadir al contexto del agente en qué superficie trabaja la persona y qué regla seguir.

#### Scenario: Sesión creada desde el panel

- **WHEN** la persona abre o retoma una sesión de Claude desde el panel
- **THEN** el agente recibe en su contexto que trabaja en el panel gráfico

#### Scenario: Sesión abierta en una terminal

- **WHEN** la persona ejecuta `bin/agent` desde una terminal
- **THEN** el agente recibe en su contexto que trabaja en una terminal sin imágenes

### Requirement: Vista previa y apertura automática de imágenes

Al pasar el ratón sobre una ruta de imagen enlazada en una terminal, el panel SHALL mostrar junto a ella una miniatura flotante con el nombre y las dimensiones, sin necesidad de clic, que desaparece al salir del enlace. El panel SHALL ofrecer en Ajustes la opción «Abrir el visor al aparecer una imagen nueva», desactivada por defecto: con ella activa, cuando una terminal visible escriba una ruta de imagen permitida que no estaba en su tira, el visor se abre con esa imagen sin quitar el foco de la terminal.

#### Scenario: Pasar el ratón por una ruta

- **WHEN** la persona pasa el ratón por `/tmp/jdev-qa/fitnessia/02-dashboard.png` en una terminal
- **THEN** aparece una miniatura de esa imagen junto al enlace y se oculta al apartar el ratón

#### Scenario: Apertura automática activada

- **WHEN** la opción está activa y el agente escribe la ruta de una captura nueva en la terminal que la persona está viendo
- **THEN** el visor lateral se abre con esa captura y el foco sigue en la terminal

#### Scenario: Apertura automática desactivada

- **WHEN** la opción está desactivada, que es su valor por defecto
- **THEN** las rutas nuevas solo se enlazan y el visor no se abre solo

### Requirement: Pantalla Backlog con el backlog por estados

El panel SHALL ofrecer una pantalla Backlog, a la que se llega desde el menú «Proyectos» de la cabecera, con la lista de proyectos (los de `projects/` y el harness) y, para el elegido, sus elementos de `docs/backlog/` del checkout principal agrupados en columnas por estado: backlog, por hacer, en curso, y hecho y descartado plegados. Cada tarjeta SHALL mostrar título, tipo, prioridad y fecha de creación. La persona SHALL poder filtrar por tipo y prioridad y buscar por texto en título, identificador y resumen. Un proyecto sin `docs/backlog/` SHALL mostrar un estado vacío. La vista SHALL actualizarse sola cuando cambien los archivos del backlog.

#### Scenario: Ver el backlog de un proyecto

- **WHEN** la persona abre Backlog desde el menú Proyectos y elige balanz.io
- **THEN** ve sus elementos repartidos por estado según la carpeta en la que está cada archivo

#### Scenario: Cambio externo

- **WHEN** un agente mueve o crea un elemento del backlog mientras la pantalla está abierta
- **THEN** la columna correspondiente se actualiza sin recargar

#### Scenario: Elemento con formato antiguo

- **WHEN** un elemento no tiene cabecera YAML
- **THEN** se muestra con el título del documento, el estado de su carpeta y una marca de formato antiguo, sin romper la vista

### Requirement: Detalle de un elemento

Al elegir un elemento, el panel SHALL mostrar su identificador, título, propiedades de la cabecera, el resumen destacado con su tiempo estimado de lectura, el resto del documento plegable y una vista de la fuente Markdown. El Markdown SHALL pintarse sin interpretar HTML incrustado. Si el campo `status` no coincide con la carpeta, el panel SHALL indicarlo, tomando la carpeta como estado válido.

#### Scenario: Leer el resumen

- **WHEN** la persona abre un elemento con `## Resumen`
- **THEN** ve el resumen destacado antes del detalle, con su tiempo de lectura

### Requirement: Cambiar el estado desde el panel

La persona SHALL poder mover un elemento abierto a otro estado desde el detalle: «Pasar a por hacer» para los de backlog y «Mover a» con los estados permitidos por `rules/backlog.md`. El panel SHALL mover el archivo a la carpeta destino con `git mv` si está en seguimiento (o renombrarlo si no), SHALL actualizar solo los campos `status` y `updated` de la cabecera conservando el resto del archivo y SHALL NOT hacer commit. Si el archivo cambió en disco desde que la persona lo abrió, SHALL rechazar el movimiento y recargar el elemento. El panel SHALL mostrar en el proyecto cuántos cambios del backlog quedan sin commit.

#### Scenario: Elegir un elemento para abordarlo pronto

- **WHEN** la persona pulsa «Pasar a por hacer» en un elemento de backlog
- **THEN** el archivo pasa a `docs/backlog/todo/`, su cabecera dice `status: todo` con la fecha de hoy en `updated`, y el proyecto muestra un cambio sin commit

#### Scenario: Archivo modificado mientras tanto

- **WHEN** un agente edita el elemento después de que la persona lo abriera y la persona intenta moverlo
- **THEN** el panel no lo mueve, avisa de que ha cambiado y muestra la versión actual

#### Scenario: Elemento con formato antiguo

- **WHEN** la persona intenta mover un elemento sin cabecera YAML
- **THEN** el panel no lo mueve y explica que debe migrarse antes al formato actual

### Requirement: Trabajar en un elemento

El detalle SHALL ofrecer «Trabajar en esto», que abre el diálogo Nueva sesión con el proyecto del elemento y un prompt que pide abordar ese elemento por su identificador y ruta. El panel SHALL NOT mover el elemento por sí mismo: según `rules/backlog.md`, lo mueve el agente al empezar.

#### Scenario: Arrancar el trabajo

- **WHEN** la persona pulsa «Trabajar en esto» en un elemento de fitnessia
- **THEN** se abre Nueva sesión con fitnessia y un prompt con el identificador y la ruta del elemento, listo para revisar y lanzar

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

### Requirement: Confirmar los cambios del backlog

Cuando un proyecto tenga cambios sin commit en `docs/backlog/`, el panel SHALL ofrecer «Confirmar cambios», que abre un diálogo con los archivos afectados, la rama actual y un mensaje de commit propuesto en Conventional Commits con un punto por archivo, editable. Al confirmar, el panel SHALL hacer un commit que incluya solo `docs/backlog/`, aunque haya otros cambios en el índice, respetando los hooks del proyecto. Si la persona lo marca (marcado por defecto), SHALL subir después la rama a su remoto. Si el commit o el push fallan, el panel SHALL mostrar la salida del error y SHALL NOT reintentar con opciones que salten los hooks. El panel SHALL NOT hacer commits ni pushes sin esta confirmación explícita.

#### Scenario: Confirmar y subir

- **WHEN** la persona pulsa «Confirmar cambios», revisa el mensaje y confirma con «Subir también al remoto» marcado
- **THEN** se crea un commit solo con los cambios de `docs/backlog/`, se sube la rama y el aviso de cambios sin commit desaparece

#### Scenario: Otros cambios en el proyecto

- **WHEN** el proyecto tiene además cambios en el índice fuera de `docs/backlog/`
- **THEN** el commit no los incluye y siguen pendientes como estaban

#### Scenario: Falla un hook

- **WHEN** el hook de pre-commit o de pre-push del proyecto falla
- **THEN** el panel muestra su salida, no reintenta saltándose el hook y, si falló el push, indica que el commit sí quedó hecho en local

### Requirement: Pantalla Historial con las entradas de todos los proyectos

El panel SHALL ofrecer una pantalla Historial que liste las entradas `.agent/history/*.md` del checkout principal de cada proyecto y del harness, ignorando subcarpetas y archivos que no sean Markdown, ordenadas de más reciente a más antigua y agrupadas por día o, si la persona lo elige, por proyecto. Cada entrada SHALL mostrar hora, proyecto, estado (`finalizada`, `en curso` o `bloqueada`), título y su primer pendiente abierto si lo tiene. La persona SHALL poder filtrar por proyecto, por estado y por «Solo con Pendiente de ti», que por defecto deja solo las entradas con pendientes vigentes: las que son la última entrada de su proyecto, con el mismo criterio que `bin/session-status` (fecha y hora de `Fecha:` o del nombre, no la fecha de modificación), y tienen algún pendiente sin marcar. Debajo, la opción «Incluir pendientes antiguos» SHALL ampliar el filtro a las entradas anteriores con pendientes sin marcar. Ambas opciones SHALL recordarse junto con el resto de filtros; en unos filtros guardados que no incluyan la segunda, el panel SHALL darla por desactivada. Las entradas con `Fecha:` o `Estado:` fuera del formato SHALL mostrarse con la fecha del nombre o del archivo y un estado desconocido, sin romper la vista. La lista SHALL actualizarse sola cuando cambien los archivos.

#### Scenario: Agrupar por proyecto

- **WHEN** la persona elige la vista «Por proyecto» en la lista
- **THEN** las entradas se agrupan por proyecto con su monograma y su número de entradas, mostrando las tres más recientes de cada uno y «Ver más» para el resto, con los mismos filtros aplicados, y la elección se recuerda

#### Scenario: Ver qué espera de mí

- **WHEN** la persona activa «Solo con Pendiente de ti»
- **THEN** ve solo la última entrada de cada proyecto que tenga algún pendiente sin marcar, de todos los proyectos, aunque entradas anteriores conserven pendientes sin marcar

#### Scenario: Incluir pendientes antiguos

- **WHEN** la persona activa además «Incluir pendientes antiguos»
- **THEN** ve también las entradas anteriores con pendientes sin marcar, y la elección se recuerda al volver a Historial

#### Scenario: Entrada nueva

- **WHEN** un agente registra una entrada mientras la pantalla está abierta
- **THEN** aparece en la lista sin recargar

### Requirement: Lector de una entrada

Al elegir una entrada, el panel SHALL mostrar su proyecto, ruta, título, estado y fecha, el bloque «Pendiente de ti» destacado con cada punto y su estado, y el resto de secciones (resumen, decisiones, referencias, continuación recomendada y cualquier otra) pintadas con el visor de Markdown seguro. Si la entrada no es la última de su proyecto y tiene pendientes sin marcar, el bloque SHALL incluir una nota discreta «Entrada anterior: estos pendientes no cuentan como vigentes.».

#### Scenario: Leer una entrada

- **WHEN** la persona abre una entrada con «Pendiente de ti» y «Continuación recomendada»
- **THEN** ve los pendientes destacados arriba y la continuación al final

#### Scenario: Pendientes de una entrada anterior

- **WHEN** la persona abre una entrada con pendientes sin marcar que no es la última de su proyecto
- **THEN** el bloque «Pendiente de ti» indica que esos pendientes no cuentan como vigentes, y sigue permitiendo marcarlos uno a uno

### Requirement: Marcar pendientes como hechos

Cada punto de «Pendiente de ti» SHALL poder marcarse como hecho y desmarcarse desde el lector. El panel SHALL marcarlo en el propio archivo como `- [x] <texto> (hecho YYYY-MM-DD)` y, al desmarcarlo, SHALL devolverlo a `- <texto>`, sin tocar el resto de la entrada. Si el archivo cambió desde que se abrió, SHALL rechazar la operación y recargar la entrada. `bin/session-status` SHALL omitir los puntos marcados al mostrar «Pendiente de ti» en el resumen de inicio, y SHALL omitir el apartado si no queda ninguno.

#### Scenario: Pendiente resuelto

- **WHEN** la persona marca como hecho «Reinstalar la app en el iPhone y comprobar el teclado»
- **THEN** el archivo guarda `- [x] Reinstalar la app… (hecho <fecha de hoy>)`, la entrada deja de salir con «Solo con Pendiente de ti» si no le quedan pendientes, y el resumen de inicio del proyecto ya no lo muestra

#### Scenario: Archivo modificado mientras tanto

- **WHEN** un agente actualiza la entrada después de que la persona la abriera y la persona marca un pendiente
- **THEN** el panel no lo marca, avisa y muestra la versión actual

### Requirement: Limpiar los pendientes antiguos

Historial SHALL ofrecer «Marcar como hechos los pendientes antiguos» cuando haya entradas que no son la última de su proyecto con pendientes sin marcar. La acción SHALL abarcar el proyecto elegido en el filtro o, sin proyecto elegido, todos los proyectos, y SHALL pedir antes una confirmación accesible que diga cuántos pendientes y entradas se marcarán y que no se puede deshacer en bloque, solo desmarcando uno a uno. El panel SHALL marcar cada punto con la misma edición mínima y las mismas salvaguardas que al marcar un pendiente suelto (UTF-8 estricto, sin seguir enlaces y escribiendo de forma atómica), SHALL NOT tocar la última entrada de ningún proyecto, y SHALL omitir las entradas que no pueda editar sin alterarlas, como las que no están en UTF-8, informando de ellas en el aviso del resultado.

#### Scenario: Limpiar un proyecto

- **WHEN** la persona tiene elegido el proyecto balanz.io, pulsa «Marcar como hechos los pendientes antiguos» y confirma
- **THEN** los pendientes sin marcar de las entradas anteriores de balanz.io quedan como `- [x] … (hecho <fecha de hoy>)`, su última entrada y los demás proyectos no cambian, y un aviso dice cuántos pendientes y entradas se han marcado

#### Scenario: Entrada que no se puede editar

- **WHEN** una de las entradas anteriores no está en UTF-8
- **THEN** el panel la deja intacta, marca el resto y el aviso nombra la entrada omitida y el motivo

### Requirement: Retomar desde una entrada

El lector SHALL ofrecer «Retomar desde aquí», que abre Nueva sesión con el proyecto de la entrada y un prompt que pide ponerse al día desde esa entrada (por su ruta) y seguir su continuación recomendada, sin lanzar nada hasta que la persona confirme.

#### Scenario: Retomar un trabajo en curso

- **WHEN** la persona pulsa «Retomar desde aquí» en una entrada «en curso» de balanz.io
- **THEN** se abre Nueva sesión con balanz.io y un prompt con la ruta de la entrada, listo para revisar y lanzar

### Requirement: Pantalla Inicio con el resumen de todos los proyectos

El panel SHALL ofrecer una pantalla Inicio con:

- un saludo según la hora del día con el nombre de la persona, si el ajuste de saludo está activo;
- un resumen con el número de proyectos visibles, sesiones del panel y worktrees abiertos;
- los recuentos de sesiones que esperan, trabajando y en reposo, que llevan a Terminales;
- la sección «Necesita tu atención»;
- las tarjetas de proyectos;
- la actividad reciente.

La pantalla SHALL actualizarse sola con los cambios de sesiones, backlog e historial, y SHALL NOT escribir en los proyectos ni en el historial.

#### Scenario: Abrir el panel por la mañana

- **WHEN** la persona abre Inicio con dos sesiones trabajando y una que espera
- **THEN** ve el saludo de mañana con su nombre, el resumen y los recuentos «1 te espera», «2 trabajando» y los que estén en reposo

#### Scenario: Saludo desactivado

- **WHEN** el detalle de personalidad «Saludo según la hora» está desactivado
- **THEN** Inicio muestra un título neutro sin saludo

### Requirement: Necesita tu atención

La sección SHALL listar, en este orden:

1. Las sesiones que esperan a la persona, con su título, proyecto, tiempo desde el aviso y, si se conoce, el texto de lo que piden, y la acción «Responder», que abre esa terminal en Terminales.
2. En un apartado «Hechas que siguen abiertas», las sesiones marcadas como hechas que siguen abiertas en el panel, con cuándo y quién las marcó y su nota si la tienen, con la acción «Revisar», que abre su terminal, y la acción «Terminar», que pide confirmación y termina la sesión.
3. Un resumen de los pendientes vigentes del historial, los sin marcar de la última entrada de cada proyecto visible («N pendientes de ti», con el subtítulo «En la última entrada del historial de cada proyecto»), que lleva a Historial con «Solo con Pendiente de ti» activado y «Incluir pendientes antiguos» desactivado. Los pendientes de entradas anteriores SHALL NOT contar.

Las sesiones que esperan SHALL aparecer y contar aunque su proyecto esté oculto en Ajustes, con una nota «proyecto oculto», con el mismo criterio en la cabecera, el título de la pestaña y el recuento «te espera» de Inicio. Las hechas que siguen abiertas SHALL ser solo las de proyectos visibles y no archivadas.

Si no hay nada, SHALL mostrar un estado tranquilo.

#### Scenario: Una sesión pide permiso

- **WHEN** Claude pide permiso para ejecutar un comando en una sesión de fitnessia
- **THEN** Inicio muestra esa sesión arriba con el texto del aviso y «Responder» lleva a su terminal

#### Scenario: Sesión que espera en un proyecto oculto

- **WHEN** una sesión de un proyecto oculto en Ajustes pasa a esperar a la persona
- **THEN** aparece en «Necesita tu atención» con la nota «proyecto oculto» y cuenta en el aviso de la cabecera y en el recuento «te espera» de Inicio, mientras el proyecto sigue sin tarjeta

#### Scenario: Pendientes resueltos en una entrada posterior

- **WHEN** una entrada antigua conserva pendientes sin marcar y la última entrada del proyecto no tiene ninguno
- **THEN** Inicio no los cuenta

#### Scenario: Hecha que sigue abierta

- **WHEN** una sesión de un proyecto visible está marcada como hecha y sigue viva en el panel
- **THEN** Inicio la muestra en «Hechas que siguen abiertas» con «Revisar» y «Terminar», y «Revisar» abre su terminal

#### Scenario: Terminar una hecha

- **WHEN** la persona pulsa «Terminar» en una conversación hecha y confirma
- **THEN** el panel termina su sesión de tmux y la fila desaparece de «Hechas que siguen abiertas»

#### Scenario: Cancelar el cierre

- **WHEN** la persona pulsa «Terminar» y cancela el diálogo
- **THEN** la sesión sigue viva y en la lista

#### Scenario: Nada pendiente

- **WHEN** no hay sesiones que esperen, ni hechas abiertas, ni pendientes del historial
- **THEN** la sección muestra que no hay nada que atender

### Requirement: Tarjetas de proyecto por actividad

Inicio SHALL mostrar una tarjeta por proyecto visible, ordenadas por su última actividad, que es la más reciente entre sus sesiones, su historial y su backlog. Cada tarjeta SHALL incluir:

- monograma, nombre, rama actual y tiempo desde la última actividad;
- las sesiones del panel del proyecto con su estado;
- los recuentos de elementos en backlog, por hacer y en curso, y de worktrees;
- el título y el estado del último registro del historial;
- las acciones «Abrir terminales», «Backlog» y «Nueva sesión en este proyecto».

#### Scenario: Ir al backlog de un proyecto

- **WHEN** la persona pulsa «Backlog» en la tarjeta de balanz.io
- **THEN** el panel abre Backlog con balanz.io

### Requirement: Mensaje de la notificación en el estado de sesión

`bin/session-state` SHALL guardar en el archivo de estado, cuando el evento sea una notificación que deja la sesión esperando, el texto del aviso en un campo `message` recortado a 300 caracteres. Al pasar a otro estado, el campo SHALL quedar vacío. El resto del comportamiento del script no cambia.

#### Scenario: Permiso pedido

- **WHEN** llega una notificación de permiso con el texto «Claude needs your permission to use Bash»
- **THEN** el archivo de estado tiene `state: waiting` y `message` con ese texto

### Requirement: Ajustes de nombre y pantalla inicial

Ajustes SHALL incluir «Tu nombre», que se usa en el saludo y que, si está vacío, toma el primer nombre de `git config user.name`, y «Pantalla al abrir», con las opciones Inicio y Terminales. Al abrir el panel sin ruta, SHALL mostrar la pantalla elegida.

#### Scenario: Abrir en Terminales

- **WHEN** la persona elige «Pantalla al abrir: Terminales» y abre la URL del panel sin ruta
- **THEN** el panel muestra Terminales

### Requirement: Estado de la sesión en la cabecera de la terminal

La cabecera de cada terminal del panel SHALL mostrar:

1. El título de la sesión, con su estado y el menú de acciones a la derecha.
2. En una sola línea:
   - el proyecto;
   - la rama o, en un worktree, su nombre y rama;
   - el agente o, en sesiones de Claude con datos, el modelo y el esfuerzo;
   - el tiempo desde que se creó la sesión;
   - a continuación de lo anterior, la barra de contexto con el porcentaje y los tokens usados y disponibles, si hay datos.
3. Solo cuando haya trabajo en curso: chips con el número de subagentes activos, de shells en segundo plano y de artifacts publicados en la sesión. Cada chip SHALL desplegar el detalle: tipo de subagente y desde cuándo, comando de la shell, y enlace y título del artifact.

La barra de contexto SHALL ser neutra por debajo del 50 %, ámbar desde el 50 % y roja desde el 80 %, con el porcentaje en texto y, en rojo, un icono. El color y el icono SHALL decidirse con el porcentaje mostrado (redondeado): 49,6 % se muestra «50 %» y es ámbar; 79,6 %, «80 %» y rojo.

Si los datos llevan más de 15 minutos sin cambiar y la sesión no está trabajando, SHALL mostrarse atenuados y con su antigüedad, sin que el texto pierda contraste (4,5:1).

En columnas estrechas, SHALL ocultar el proyecto, el tiempo y los tokens, y mostrar el trabajo en curso como contadores junto al título.

Los datos de modelo, esfuerzo, contexto y trabajo en curso SHALL obtenerse solo de las sesiones de Claude lanzadas desde el panel. Las demás SHALL mostrar el proyecto, la rama, el agente y el tiempo.

#### Scenario: Sesión de Claude trabajando con subagentes

- **WHEN** una sesión de Claude del panel usa el 19 % del contexto y tiene tres subagentes activos
- **THEN** su cabecera muestra la barra de contexto al 19 % al final de la línea de datos y, debajo, el chip «3 subagentes», que al pulsarlo lista sus tipos y desde cuándo funcionan

#### Scenario: Contexto casi lleno

- **WHEN** el contexto de una sesión pasa del 80 %
- **THEN** la barra y el porcentaje se muestran en rojo con un icono de aviso

#### Scenario: Sesión de Codex

- **WHEN** la persona abre una sesión de Codex en el panel
- **THEN** la cabecera muestra el proyecto, la rama, «codex» y el tiempo, sin barra de contexto ni chips

#### Scenario: Sin trabajo en curso

- **WHEN** una sesión no tiene subagentes, shells en segundo plano ni artifacts
- **THEN** la cabecera ocupa dos filas, sin la fila de chips

### Requirement: Límites de la cuenta y agente por defecto en la cabecera global

La cabecera global del panel SHALL mostrar, en todas las pantallas salvo Ajustes:

- El agente por defecto de las sesiones nuevas, con un menú para cambiarlo, que guarda el mismo ajuste que el diálogo «Nueva sesión» (por debajo de 1024 px, solo con su icono, igual que «Nueva sesión»).
- Los límites de uso de 5 horas y de 7 días de la cuenta, como dos barras con su porcentaje y los mismos umbrales que el contexto (por debajo de 1280 px, solo con el porcentaje, sin barras). Al pulsarlos, SHALL mostrar a qué hora se reinicia cada uno y la antigüedad del dato.

Los límites SHALL tomarse de la sesión de Claude del panel con datos más recientes y SHALL ocultarse si no hay ninguna.

#### Scenario: Consultar cuándo se reinicia el límite

- **WHEN** la persona pulsa los límites con la ventana de 5 horas al 91 %
- **THEN** ve la barra de 5 h en rojo y que se reinicia hoy a las 21:20

#### Scenario: Cambiar el agente por defecto

- **WHEN** la persona elige Codex en el menú del agente por defecto
- **THEN** la cabecera muestra Codex y el diálogo «Nueva sesión» lo propone como agente

### Requirement: Statusline de Claude en las sesiones del panel

Cuando `bin/agent` lance Claude con `JDEV_SURFACE=panel`, SHALL configurar como statusline un script del harness que guarde los datos que recibe en el directorio de estado del panel y no imprima nada. Así la terminal del panel no repite lo que muestra la cabecera.

Con `JDEV_SURFACE=terminal`, `bin/agent` SHALL NOT cambiar la statusline de la persona.

Los datos de subagentes, tareas en segundo plano y artifacts SHALL llegar por hooks de Claude que solo escriben en el directorio de estado y nunca interrumpen al agente.

#### Scenario: Sesión del panel

- **WHEN** la persona abre una sesión de Claude desde el panel
- **THEN** la terminal no muestra la statusline y la cabecera del panel muestra sus datos

#### Scenario: Terminal normal

- **WHEN** la persona lanza `bin/agent` desde una terminal normal
- **THEN** Claude muestra la statusline configurada por la persona, sin cambios

### Requirement: Tooltip de las conversaciones de la barra lateral

Al pasar el ratón por una sesión o una conversación de la barra lateral que no está en el panel, o al darle el foco con el teclado, el panel SHALL mostrar un tooltip con su título completo, su proyecto, su rama o worktree y su agente.

Si la sesión está viva y tiene datos de la statusline, el tooltip SHALL añadir:

- el modelo y el esfuerzo;
- la barra de contexto con los mismos umbrales que la cabecera de la terminal;
- el tiempo de sesión;
- los subagentes, shells y artifacts en curso.

El tooltip SHALL cerrarse al salir de la fila, al perder el foco o con Esc.

#### Scenario: Título recortado

- **WHEN** la persona pasa el ratón por una sesión cuyo título no cabe en la barra
- **THEN** el tooltip muestra el título completo con su proyecto, rama y agente

#### Scenario: Sesión viva de Claude

- **WHEN** la persona pasa el ratón por una sesión de Claude viva con el contexto al 62 % y dos subagentes
- **THEN** el tooltip muestra también el modelo, el esfuerzo, la barra de contexto en ámbar, el tiempo y «2 subagentes»

### Requirement: Archivar conversaciones de la barra lateral

El menú contextual de las sesiones del panel y de las conversaciones que no están en el panel SHALL ofrecer «Archivar». Lo archivado SHALL dejar de mostrarse en su proyecto, en «Terminadas» y en «En segundo plano», y SHALL aparecer en una sección «Archivadas (N)» plegable, debajo de «En segundo plano». Esa sección SHALL ocultarse si está vacía.

Desde «Archivadas», la persona SHALL poder abrir una sesión, retomar una conversación y desarchivarlas.

Archivar SHALL NOT terminar la sesión ni cerrar su pestaña. Una sesión archivada que espera a la persona SHALL seguir contando en los avisos de la cabecera, el título de la pestaña e Inicio. En Inicio, las demás sesiones archivadas SHALL NOT contar en los recuentos «trabajando» y «en reposo» ni en las tarjetas de proyecto.

Las conversaciones archivadas SHALL NOT contar en el límite de las sesiones recientes: archivar una SHALL dejar aparecer la siguiente. Retomar una conversación archivada SHALL desarchivarla.

La lista de archivadas SHALL guardarse en la configuración del panel y conservarse al reiniciarlo. Las sesiones archivadas que dejan de existir SHALL salir de la lista.

El menú contextual de lo archivado SHALL ofrecer además «Eliminar definitivamente…», que SHALL pedir confirmación. En una conversación SHALL borrar del disco su transcript de Claude y el de sus subagentes; en una sesión SHALL terminarla y borrar también su transcript, si lo tiene. SHALL NOT poder eliminarse lo que no está archivado, ni una conversación con actividad en los últimos minutos o abierta en una sesión del panel.

#### Scenario: Archivar una sesión viva

- **WHEN** la persona archiva una sesión de Claude que sigue trabajando
- **THEN** desaparece de su proyecto, aparece en «Archivadas» con su luz de estado y sigue trabajando

#### Scenario: Desarchivar

- **WHEN** la persona elige «Desarchivar» en una conversación de «Archivadas»
- **THEN** vuelve a su proyecto, suelta si no está hecha o en «Terminadas» si lo está

#### Scenario: Archivar deja aparecer la siguiente

- **WHEN** un proyecto tiene más conversaciones que el límite de las sesiones recientes y la persona archiva una de ellas
- **THEN** su proyecto sigue mostrando el mismo número de conversaciones, con la siguiente en antigüedad

#### Scenario: Retomar una archivada

- **WHEN** la persona retoma una conversación de «Archivadas»
- **THEN** se crea la sesión en el panel y la conversación deja de estar archivada

#### Scenario: Eliminar definitivamente una conversación archivada

- **WHEN** la persona elige «Eliminar definitivamente…» en una conversación de «Archivadas» y lo confirma
- **THEN** su transcript se borra del disco, la conversación desaparece de «Archivadas» y ya no se puede retomar

#### Scenario: Sesión archivada que trabaja

- **WHEN** una sesión archivada está trabajando
- **THEN** Inicio no la cuenta en «trabajando» ni la muestra en la tarjeta de su proyecto

#### Scenario: Sesión archivada que espera

- **WHEN** una sesión archivada pide permiso
- **THEN** la cabecera y la pestaña cuentan «1 sesión te espera» e Inicio la muestra en «Necesita tu atención»

### Requirement: Proyecto por defecto de Worktrees

Al abrir Cambios sin proyecto en la ruta, el panel SHALL mostrar el primer proyecto visible con cambios en su checkout principal o en alguno de sus worktrees; si ninguno tiene, SHALL mostrar el último proyecto usado en Cambios o, si no lo hay, el primer proyecto visible. Backlog y Guías SHALL seguir mostrando el último proyecto usado.

#### Scenario: Un proyecto con worktrees

- **WHEN** la persona abre Proyectos › Cambios y solo balanz.io tiene cambios (en su checkout principal o en sus worktrees)
- **THEN** se muestran los cambios de balanz.io

#### Scenario: Ninguno con worktrees

- **WHEN** ningún proyecto tiene cambios y la persona no ha usado Cambios antes
- **THEN** se muestra el primer proyecto visible

#### Scenario: Lo escogido por defecto no se recuerda

- **WHEN** la persona abre Backlog de ccc, luego Proyectos › Cambios (que abre bbb, el único con cambios) y después Proyectos › Backlog
- **THEN** Backlog muestra ccc

#### Scenario: Backlog no cambia

- **WHEN** la persona abre Proyectos › Backlog sin proyecto en la ruta
- **THEN** se muestra el backlog del último proyecto usado

### Requirement: Seguimiento de subagentes y shells en segundo plano

Desde los desplegables de los chips de subagentes y shells de la cabecera de una terminal, el panel SHALL abrir una pestaña de seguimiento de solo lectura para cada subagente o shell, junto a las de terminal. Si ya está abierta, SHALL activarla.

La pestaña de un subagente SHALL mostrar:

- su descripción;
- su estado y desde cuándo;
- su tipo;
- la sesión que lo lanzó;
- el encargo;
- cada herramienta usada, con un verbo y su objetivo y un resumen del resultado, destacado si falla;
- sus mensajes;
- al terminar, su resultado final.

SHALL NOT mostrar el razonamiento interno.

La pestaña de una shell SHALL mostrar el comando, su estado, la sesión que la lanzó y las últimas 2 000 líneas de su salida como texto plano.

Ambas SHALL actualizarse en directo mientras el elemento sigue en marcha, con la opción «Seguir al final», y SHALL seguir abiertas con el estado «Terminado» cuando acabe.

El panel SHALL leer solo archivos del usuario, dentro de las carpetas de Claude:

- el transcript de subagentes junto al de la sesión;
- la salida de la shell en la ruta anunciada por Claude bajo su directorio temporal.

El panel SHALL hacerlo solo para sesiones del panel. Lo que no encuentre SHALL explicarlo en la vista.

#### Scenario: Ver qué hace un implementer

- **WHEN** la persona pulsa «implementer» en el desplegable de «3 subagentes»
- **THEN** se abre una pestaña con su encargo y la lista en directo de las herramientas que usa y sus mensajes

#### Scenario: Una herramienta falla

- **WHEN** el subagente ejecuta un comando que devuelve error
- **THEN** la línea de ese comando se muestra en rojo con el resumen del error

#### Scenario: Salida de una shell

- **WHEN** la persona pulsa «pnpm dev» en el desplegable de «1 shell»
- **THEN** se abre una pestaña con la salida del comando, que se actualiza sola y baja al final mientras «Seguir al final» está marcado

#### Scenario: El subagente termina

- **WHEN** el subagente seguido termina
- **THEN** la pestaña muestra «Terminado», la hora y su resultado final destacado, y sigue abierta hasta que la persona la cierra

#### Scenario: Archivo no disponible

- **WHEN** el transcript o la salida no existen o están fuera de las carpetas permitidas
- **THEN** la pestaña explica que no hay datos que mostrar, sin servir el archivo

### Requirement: Terminal sin agente

El diálogo Nueva sesión, el menú del agente por defecto de la cabecera y el ajuste del agente por defecto SHALL ofrecer «Terminal (sin agente)» como una opción más. Elegirla SHALL abrir una sesión de tmux del panel con una shell normal de la persona, para lanzar comandos o servidores, en la carpeta del proyecto (el propio harness incluido) o en la de un worktree existente. La sesión SHALL crearse como las demás (nombre, proyecto, worktree, fecha y superficie `panel`) y SHALL lanzar la shell de login interactiva de la persona (`$SHELL -l`, o `bash -l` si no hay `SHELL`) en lugar de `bin/agent`. El diálogo SHALL mostrar el comando antes de ejecutarlo y SHALL NOT ofrecer worktree nuevo ni prompt inicial. El servidor SHALL rechazar con un error 400 un worktree nuevo, un prompt, retomar una sesión o una carpeta que no exista.

Una terminal sin agente SHALL llevar un icono de terminal en lugar de la luz de estado, en la barra lateral, las pestañas, «En segundo plano», «Archivadas» y el tooltip, y su título por defecto SHALL ser «<proyecto> · Nueva terminal», como el de cualquier sesión nueva sin título. SHALL NOT tener statusline, seguimiento ni estado de turnos, aunque se lance un agente dentro de ella. SHALL NOT contar en los avisos (cabecera, título de la pestaña, notificaciones y sonidos) ni en los recuentos y las tarjetas de Inicio. Si la shell termina, la sesión SHALL mostrarse como terminada igual que las demás.

Una terminal sin agente SHALL funcionar con pestañas, distribuciones, scroll, renombrado, copia del comando para adjuntar, archivado y terminar sesión. «Retomar» y las sesiones recientes SHALL NOT aplicarse.

#### Scenario: Abrir una terminal en un proyecto

- **WHEN** la persona elige balanz.io, «Terminal (sin agente)», checkout principal y confirma
- **THEN** se abre una terminal nueva con su shell de login interactiva en la carpeta de balanz.io, llamada «balanz.io · Nueva terminal», con un icono de terminal en lugar de la luz

#### Scenario: Terminal en un worktree existente

- **WHEN** la persona elige «Terminal (sin agente)» y el worktree existente `typescript-7`
- **THEN** la shell arranca en la carpeta de ese worktree

#### Scenario: Opciones que no aplican

- **WHEN** la persona elige «Terminal (sin agente)» en el diálogo
- **THEN** el diálogo no ofrece worktree nuevo ni prompt inicial, y una petición que los incluya recibe un error 400

#### Scenario: Una terminal no avisa

- **WHEN** hay una terminal sin agente abierta
- **THEN** no cuenta en «N sesiones te esperan», ni en el título de la pestaña, ni en las notificaciones o sonidos, ni en «trabajando», «en reposo» o las tarjetas de Inicio

#### Scenario: La shell termina

- **WHEN** la persona escribe `exit` en la terminal
- **THEN** la sesión se muestra como terminada, como cualquier otra, hasta que se termina de forma explícita

#### Scenario: Agente lanzado dentro de la terminal

- **WHEN** la persona ejecuta `claude` dentro de una terminal sin agente
- **THEN** la terminal sigue sin luz de estado, sin statusline y sin avisos

### Requirement: Estado de conversación hecha o abierta

El harness SHALL guardar, fuera del título, si cada conversación está abierta o hecha, con la fecha, quién la marcó (la persona o el agente) y una nota opcional, en el directorio de estado local del usuario.

El agente SHALL marcarla con `bin/session-done` (o reabrirla con `--open`) en lugar de renombrarla. Cuando la persona vuelva a escribir en una conversación hecha abierta con `bin/agent`, un hook SHALL reabrirla.

El panel SHALL ofrecer «Marcar como hecha» y «Reabrir» en el menú contextual de las sesiones del panel, de sus pestañas y de las conversaciones que no están en el panel. El tooltip de una conversación hecha SHALL indicar cuándo y quién la marcó y su nota. Marcar como hecha SHALL NOT terminar ni archivar la sesión.

#### Scenario: La persona marca una conversación como hecha

- **WHEN** la persona elige «Marcar como hecha» en el menú de una sesión del panel
- **THEN** la sesión se muestra con el check «Hecha», su título no cambia y el tooltip dice «por ti»

#### Scenario: El agente cierra tras integrar

- **WHEN** el agente ejecuta `bin/session-done` al integrar una feature
- **THEN** el panel muestra la conversación como hecha «por el agente» y el título en `/resume` no lleva `[Closed]`

#### Scenario: Reabrir escribiendo

- **WHEN** la persona escribe en una conversación hecha abierta con `bin/agent`
- **THEN** la conversación vuelve a estar abierta

#### Scenario: Reabrir una marcada con la marca antigua

- **WHEN** la persona elige «Reabrir» en una conversación cuyo título empieza por `[Closed] `
- **THEN** queda abierta y su título guardado deja de llevar la marca

#### Scenario: Ocultar hechas

- **WHEN** la persona activa «Ocultar hechas» en la barra lateral
- **THEN** dejan de verse las sesiones y conversaciones hechas, salvo las que esperan a la persona

#### Scenario: Preferencia anterior «Ocultar cerradas»

- **WHEN** el navegador guardaba la preferencia «Ocultar cerradas» activada de una versión anterior
- **THEN** «Ocultar hechas» aparece activada, sin que la persona tenga que volver a elegirla

### Requirement: Actividad con los agentes en Inicio

Inicio SHALL mostrar una sección «tu actividad», calculada en el equipo a partir de los transcripts de Claude Code (incluidos sus subagentes) y de las sesiones de Codex, con filtros de periodo (esta semana, 30 días, todo) y de agente (todos, Claude, Codex).

La sección SHALL mostrar:

- tokens de salida, con su desglose de entrada y caché;
- sesiones;
- respuestas;
- horas activas.

Cada cifra SHALL compararse con el periodo anterior equivalente, salvo en «todo».

Además, la sección SHALL mostrar:

- un calendario de respuestas por día de las últimas 12 semanas, con la racha y el mejor día y una vista en tabla;
- los tokens de salida por proyecto;
- el reparto de respuestas por modelo, con leyenda y porcentajes;
- los subagentes y herramientas más usados.

Cada respuesta SHALL contarse una sola vez aunque el transcript la repita. El panel SHALL leer esos archivos solo para calcular las cifras, sin modificarlos, y SHALL guardar un resumen en caché para no releerlos enteros en cada visita. La sección SHALL poder ocultarse desde Ajustes.

#### Scenario: Ver la semana al empezar

- **WHEN** la persona abre Inicio
- **THEN** ve las cifras de la semana en curso con su variación frente a la anterior, el calendario y los repartos por proyecto y modelo

#### Scenario: Filtrar por agente

- **WHEN** la persona elige «Codex» en el filtro de agente
- **THEN** todas las cifras y gráficos de la sección cuentan solo las sesiones de Codex

#### Scenario: Primera vez

- **WHEN** el panel aún no ha terminado de leer los transcripts
- **THEN** la sección indica que está calculando y muestra lo que ya tiene, sin bloquear el resto de Inicio

#### Scenario: Respuesta repetida en el transcript

- **WHEN** un transcript contiene varias líneas con el uso de una misma respuesta
- **THEN** sus tokens y la respuesta se cuentan una sola vez

#### Scenario: Ocultar la sección

- **WHEN** la persona desactiva «Mostrar tu actividad» en Ajustes
- **THEN** Inicio deja de mostrar la sección

### Requirement: Arrancar y parar un proyecto desde la barra lateral

Cada proyecto de la barra lateral SHALL tener un botón para arrancar su comando de arranque. El botón SHALL:

1. Crear una terminal sin agente en la carpeta principal del proyecto o, si la persona lo elige, en uno de sus worktrees.
2. Ejecutar el comando dentro de la shell.
3. Abrir la terminal en una pestaña, titulada con el comando de arranque.

En la barra lateral, la terminal de arranque SHALL distinguirse de las sesiones de agente: SHALL llevar un ▶ en el color de «en marcha» en lugar de la luz de estado y su meta SHALL decir «en marcha». En su proyecto y en «En segundo plano» SHALL ir siempre por encima de las sesiones de agente. Mientras esté viva, el botón de parar SHALL mostrarse en el color de peligro.

La terminal SHALL seguir en marcha en segundo plano al cerrar su pestaña.

Mientras esa terminal siga viva, el botón SHALL servir para pararla: SHALL enviar `Ctrl+C` y SHALL terminar la sesión, también si el proceso no ha terminado a los pocos segundos.

SHALL haber como mucho una terminal de arranque por proyecto.

Si el proyecto tiene uno o más worktrees abiertos, el botón SHALL abrir antes un diálogo para elegir dónde arrancarlo: el checkout principal o uno de sus worktrees. El diálogo SHALL proponer el último lugar elegido en ese proyecto mientras siga existiendo y, si no, el checkout principal. En un worktree, el script `dev` SHALL detectarse en la carpeta del worktree.

El comando de arranque SHALL ser el comando propio del proyecto configurado en Ajustes. Si no hay ninguno, SHALL ser el script `dev` de su `package.json`, con el gestor que indique el proyecto. Si no hay ninguno de los dos, el botón SHALL estar desactivado y SHALL indicar cómo configurarlo.

#### Scenario: Arrancar un proyecto con script dev

- **WHEN** la persona pulsa ▶ en un proyecto con `pnpm-lock.yaml` y un script `dev`
- **THEN** se abre la terminal «pnpm dev» ejecutando `pnpm dev` y el botón pasa a un ■ rojo

#### Scenario: Dejarlo en segundo plano

- **WHEN** la persona cierra la pestaña de la terminal de arranque
- **THEN** el servidor sigue en marcha, la terminal aparece en «En segundo plano» y el botón sigue en ■

#### Scenario: Parar

- **WHEN** la persona pulsa ■
- **THEN** el panel envía `Ctrl+C`, termina la terminal y el botón vuelve a ▶

#### Scenario: Comando propio

- **WHEN** el proyecto tiene en Ajustes el comando `pnpm exec nuxt dev --port 3037`
- **THEN** ▶ ejecuta ese comando en lugar del detectado

#### Scenario: Sin comando

- **WHEN** el proyecto no tiene script `dev` ni comando propio
- **THEN** el botón está desactivado y su ayuda lleva a Ajustes › Proyectos

#### Scenario: Elegir worktree

- **WHEN** la persona pulsa ▶ en un proyecto con el worktree `login` abierto y elige «feat/login» en el diálogo
- **THEN** la terminal de arranque se abre en la carpeta de ese worktree

#### Scenario: Cancelar la elección

- **WHEN** la persona cierra el diálogo de elección sin arrancar
- **THEN** no se crea ninguna terminal y el botón sigue en ▶

#### Scenario: Pulsar arrancar dos veces

- **WHEN** la terminal de arranque de un proyecto ya está viva y se vuelve a pedir arrancarlo
- **THEN** el panel abre esa misma terminal sin crear otra

### Requirement: Vista chat de una terminal

Cada pestaña de terminal SHALL tener un conmutador entre dos vistas: «Terminal», que es la actual, y «Chat». La vista elegida SHALL recordarse por pestaña. Al alternar, la terminal SHALL conservar su conexión y su scroll.

La vista chat SHALL construirse a partir de la transcripción de la sesión de Claude o Codex. En ella:

1. Se SHALL mostrar los mensajes de la persona y las respuestas del agente. Las respuestas se SHALL pintar con Markdown saneado.
2. Las herramientas ejecutadas seguidas se SHALL agrupar en un desplegable, cerrado por defecto, que muestre cada acción con su resultado y marque los errores.
3. La vista se SHALL actualizar en directo mientras la transcripción crece.
4. Se SHALL poder buscar texto en toda la conversación, con resaltado de las coincidencias y navegación entre ellas. Los desplegables que contienen una coincidencia se SHALL abrir.
5. Se SHALL poder escribir y enviar un mensaje, también de varias líneas, a la sesión.
6. Cuando el agente espere una respuesta en la terminal que el chat no sepa contestar, se SHALL mostrar un aviso con un enlace a la vista terminal.
7. En Claude, los comandos (`/nombre args`) enviados o escritos SHALL mostrarse como tales en la conversación, con su salida local si la tiene.
8. En Claude, la respuesta de `/btw`, que Claude no guarda en la transcripción, SHALL mostrarse en el chat como una respuesta aparte que no forma parte de la conversación, y la ventana que abre en la terminal SHALL cerrarse.
9. Antes de enviar, si la terminal tiene abierta una ventana o un menú de Claude, el mensaje SHALL no enviarse y la vista SHALL explicar que hay que cerrarlo en la terminal, para que no se pierda.
10. Mientras Claude espere la respuesta a una pregunta (`AskUserQuestion`), el chat SHALL mostrar una tarjeta con cada pregunta, su cabecera y sus opciones con su descripción, y SHALL permitir contestarla: una opción en las de selección simple, varias en las de selección múltiple y un texto libre en cualquiera de ellas. La respuesta SHALL enviarse a la terminal de una vez, cuando estén contestadas todas las preguntas.
11. Mientras Claude espere un permiso para usar una herramienta, el chat SHALL mostrar la herramienta, lo que quiere hacer con ella (comando, archivo o URL) y las opciones que ofrece la terminal, y SHALL permitir elegir una.
12. Para contestar, el panel SHALL comprobar en la pantalla de la terminal que la pregunta o el permiso siguen abiertos y que cada paso queda como se espera. Si algo no coincide, SHALL dejar de pulsar teclas, no SHALL dar la respuesta por enviada y SHALL mostrar el aviso con el enlace a la terminal.
13. Cuando la pregunta tenga respuesta, se conteste desde el chat o desde la terminal, la tarjeta SHALL quedar en la conversación como respondida, con lo elegido. Un permiso contestado SHALL dejar de mostrarse como pendiente.

En las sesiones de otros agentes o sin agente, y cuando no pueda identificarse de forma inequívoca la conversación de Claude o Codex, el conmutador SHALL estar desactivado e indicar el motivo. El panel SHALL NOT asociar una conversación solo por compartir proyecto o por ser la más reciente. Si ya hay una referencia válida pero el archivo aún no se ha creado, SHALL mostrar una conversación vacía en espera y actualizarla cuando aparezca.

En Codex, el panel SHALL mostrar únicamente mensajes públicos de la persona y del agente, y llamadas a herramientas con sus resultados; SHALL NOT presentar como respuestas el razonamiento privado ni las instrucciones de sistema o de desarrollador. Los eventos que representen el mismo mensaje SHALL mostrarse una sola vez. Los tipos desconocidos y las líneas todavía incompletas SHALL NOT romper la lectura.

En Codex, las preguntas interactivas, permisos y menús SHALL resolverse desde Terminal. El Chat SHALL avisar y ofrecer cambiar a esa vista; SHALL NOT enviar texto ni pulsaciones para contestarlos. Antes de enviar un mensaje SHALL comprobar que la terminal corresponde a la sesión y presenta una entrada compatible. Si no puede confirmarlo, SHALL rechazar el envío y ofrecer Terminal. Si la entrega es incierta, SHALL indicarlo sin afirmar que se ha enviado ni reenviarlo automáticamente. Los comandos con barra de Codex SHALL derivarse a Terminal, incluido `/btw`, sin ejecutar el tratamiento específico de Claude.

La lectura SHALL limitarse a archivos regulares del usuario dentro de las carpetas de transcripciones permitidas para cada agente y SHALL NOT modificar dichos archivos. Un cambio o reinicio de la conversación SHALL reiniciar su lectura sin mezclar mensajes de conversaciones distintas. Las herramientas de subagentes registradas en la conversación principal no SHALL habilitar por sí solas su seguimiento ni el mapa de actividad para Codex.

Lo que se muestra de la transcripción SHALL pintarse como texto o como Markdown saneado, nunca como HTML crudo.

#### Scenario: Alternar a chat y volver

- **WHEN** la persona pulsa «Chat» en una sesión de Claude o Codex y después «Terminal»
- **THEN** ve la conversación y, al volver, la terminal sigue conectada y en el mismo punto

#### Scenario: Recordar la vista

- **WHEN** la persona deja una pestaña en «Chat» y recarga el panel
- **THEN** esa pestaña se abre en «Chat» y las demás conservan su vista

#### Scenario: Herramientas plegadas

- **WHEN** el agente ejecuta varias herramientas seguidas entre dos mensajes
- **THEN** aparecen agrupadas en un desplegable cerrado que indica cuántas son, y las que fallaron se marcan

#### Scenario: Buscar un texto antiguo

- **WHEN** la persona busca una palabra que aparece al principio de una conversación larga y en el resultado de una herramienta
- **THEN** ve el número de coincidencias, puede saltar entre ellas y el desplegable que la contiene se abre

#### Scenario: En directo

- **WHEN** el agente responde mientras la vista chat está abierta
- **THEN** la respuesta aparece sin recargar, y la vista baja sola si la persona estaba al final

#### Scenario: Enviar un mensaje de varias líneas

- **WHEN** la persona escribe un mensaje de dos líneas en la caja del chat y lo envía
- **THEN** el agente lo recibe como un único mensaje y aparece en la conversación

#### Scenario: El agente espera en la terminal

- **WHEN** la terminal muestra un menú o un diálogo de Claude que el chat no reconoce
- **THEN** la vista chat muestra un aviso con un enlace que cambia a la vista terminal

#### Scenario: Contestar una pregunta desde el chat

- **WHEN** Claude pregunta con dos preguntas, una de selección simple y otra de selección múltiple, y la persona elige una opción en la primera y dos en la segunda desde el chat y envía
- **THEN** Claude recibe esas respuestas como si se hubieran dado en la terminal y la tarjeta queda en el chat como respondida, con lo elegido

#### Scenario: Respuesta con texto libre

- **WHEN** la persona escribe su propia respuesta en lugar de elegir una opción y envía
- **THEN** Claude recibe ese texto como respuesta a esa pregunta

#### Scenario: Contestada desde la terminal

- **WHEN** hay una pregunta pendiente en el chat y la persona la contesta en la terminal
- **THEN** la tarjeta del chat pasa a respondida sin recargar y ya no se puede enviar

#### Scenario: La pantalla no coincide

- **WHEN** la persona envía una respuesta y la terminal no muestra el menú que se esperaba, por ejemplo porque se ha cerrado o ha cambiado de pestaña
- **THEN** el panel no pulsa más teclas, la tarjeta sigue pendiente y el chat muestra el aviso con el enlace a la terminal

#### Scenario: Permiso desde el chat

- **WHEN** Claude pide permiso para ejecutar un comando y la persona elige «Sí» en el chat
- **THEN** el chat muestra el comando antes de elegir, Claude lo ejecuta y el permiso deja de mostrarse como pendiente

#### Scenario: Pregunta al margen con /btw

- **WHEN** la persona envía en una sesión de Claude `/btw ¿qué archivo estábamos tocando?` desde el chat
- **THEN** la respuesta aparece en el chat marcada como pregunta al margen, la ventana de la terminal se cierra y el siguiente mensaje se envía con normalidad y el portapapeles del sistema no cambia

#### Scenario: Comando con salida

- **WHEN** la persona envía en una sesión de Claude `/goal close` o `/compact`
- **THEN** el chat muestra el comando y su salida local

#### Scenario: Comando que abre un menú

- **WHEN** la persona envía en una sesión de Claude un comando que abre un menú en la terminal, como `/model` sin argumentos
- **THEN** el chat avisa de que el comando espera en la terminal, con un enlace a esa vista, y no envía más mensajes hasta que se cierre

#### Scenario: Sesión de Codex

- **WHEN** la pestaña es una sesión de Codex con una conversación identificada de forma inequívoca
- **THEN** Chat está disponible y muestra sus mensajes y herramientas con búsqueda y actualización en directo

#### Scenario: Agente no compatible

- **WHEN** la pestaña es una sesión de otro agente no compatible o una terminal sin agente
- **THEN** Chat está desactivado y su ayuda explica el motivo

#### Scenario: Dos terminales Codex del mismo proyecto

- **WHEN** hay dos sesiones Codex del mismo proyecto con conversaciones distintas
- **THEN** cada Chat muestra exclusivamente la conversación asociada a su terminal, sin elegirla por la fecha del archivo

#### Scenario: Asociación ausente o ambigua

- **WHEN** no hay una referencia fiable o hay varias conversaciones candidatas para la terminal Codex
- **THEN** Chat permanece desactivado con un motivo y la terminal sigue disponible

#### Scenario: Transcripción pendiente de creación

- **WHEN** existe una referencia válida de la sesión pero el agente todavía no ha creado el archivo
- **THEN** el Chat muestra la conversación vacía en espera y la actualiza cuando se crea

#### Scenario: Mensajes duplicados y contenido privado

- **WHEN** el registro Codex contiene dos representaciones del mismo mensaje público y eventos de razonamiento o instrucciones internas
- **THEN** el mensaje público aparece una sola vez y el contenido privado no aparece como parte del Chat

#### Scenario: Lectura parcial

- **WHEN** una actualización termina a mitad de una línea o contiene un tipo de evento desconocido
- **THEN** la conversación sigue disponible y una línea incompleta se procesa cuando termina de escribirse

#### Scenario: Resultado de herramienta en otra actualización

- **WHEN** una herramienta de Codex aparece en una lectura y su resultado llega en otra
- **THEN** el resultado queda asociado a la llamada correcta, con su error si consta

#### Scenario: Permiso o menú Codex

- **WHEN** Codex tiene abierto un permiso, pregunta interactiva o menú
- **THEN** Chat indica que debe resolverse en Terminal, ofrece abrirla y no envía texto ni pulsaciones al diálogo

#### Scenario: Estado de entrada Codex desconocido

- **WHEN** la persona intenta enviar un mensaje y el panel no puede confirmar que Codex admite texto en esa pantalla
- **THEN** el envío se rechaza sin pulsaciones y se ofrece continuar en Terminal

#### Scenario: Entrega Codex incierta

- **WHEN** tras intentar entregar un mensaje no se puede confirmar su recepción
- **THEN** Chat indica que debe comprobarse en Terminal y no reenvía el mensaje automáticamente

#### Scenario: Comando Codex desde Chat

- **WHEN** la persona intenta enviar un comando con barra a Codex desde Chat
- **THEN** el panel indica que se ejecute en Terminal y no activa la lógica de comandos de Claude

#### Scenario: Archivo fuera de las carpetas permitidas

- **WHEN** una referencia apunta a un archivo ajeno al usuario, no regular o fuera de las carpetas permitidas, también mediante enlaces simbólicos
- **THEN** el panel rechaza su lectura y no muestra su contenido

#### Scenario: Cambio de conversación

- **WHEN** la terminal Codex pasa a otra conversación o la transcripción se reinicia
- **THEN** Chat reinicia su lectura sin mezclar el historial anterior con el nuevo

### Requirement: Cambios del checkout principal y de los worktrees

La pantalla Cambios SHALL mostrar directamente los cambios del checkout principal del proyecto y SHALL permitir elegir, con una pestaña por lugar, el checkout principal o cualquiera de sus worktrees. Cada pestaña SHALL indicar cuántos archivos cambiados tiene. La barra lateral SHALL indicar cuántos archivos cambiados tiene cada proyecto entre su checkout principal y sus worktrees.

Los cambios de cada lugar SHALL ser:

- **Checkout principal:** lo que aún no está en su rama remota: los commits locales sin subir, los cambios sin commit y los archivos nuevos sin seguimiento. Si la rama no tiene rama remota, SHALL ser solo lo que no tiene commit.
- **Worktree:** todo lo que aporta frente a la rama principal: los cambios entre el punto en que su rama se separó de la rama principal (merge-base) y su carpeta de trabajo, lo que incluye los commits de su rama, los cambios sin commit y los archivos nuevos sin seguimiento.

Para el lugar elegido, la pantalla SHALL mostrar:

1. Un árbol de los archivos cambiados, con carpetas plegables, carpetas de un solo hijo compactadas en una sola fila, la letra de estado de cada archivo (añadido, modificado, borrado, renombrado o sin seguimiento) y sus líneas añadidas y quitadas. El árbol SHALL poder recorrerse con el teclado.
2. El diff del archivo elegido, lado a lado (versión anterior a la izquierda y nueva a la derecha) o unificado (una columna), con números de línea y las líneas añadidas y quitadas distinguidas por algo más que el color. La persona SHALL poder cambiar entre ambos formatos; el formato por defecto SHALL ser lado a lado y el panel SHALL recordar la elección en ese navegador. Cuando no haya anchura suficiente para dos columnas, el panel SHALL mostrar el formato unificado.

Para un archivo binario o un diff que supere el límite de tamaño, el panel SHALL indicarlo en lugar del diff. Si el lugar no tiene cambios, SHALL decirlo.

El servidor SHALL ofrecer la lista de cambios y el diff de un archivo solo para el checkout principal o para worktrees del proyecto identificados por su nombre, y solo para archivos que estén en esa lista, y SHALL NOT modificar el repositorio.

#### Scenario: Entrar en Cambios de un proyecto

- **WHEN** la persona abre Cambios de balanz.io, que tiene un archivo modificado sin commit en su checkout principal y el worktree `typescript-7` con 10 archivos cambiados
- **THEN** el panel muestra las pestañas `main · 1` y `typescript-7 · 10`, con `main` elegida y el diff de su archivo

#### Scenario: Commits sin subir

- **WHEN** la rama `main` del checkout principal tiene un commit local que modifica `README.md` y no se ha subido
- **THEN** `README.md` aparece entre los cambios del checkout principal

#### Scenario: Sin rama remota

- **WHEN** la rama del checkout principal no tiene rama remota
- **THEN** solo aparecen los cambios sin commit y los archivos nuevos, y la barra indica que no hay rama remota

#### Scenario: El propio harness

- **WHEN** la persona abre Cambios de jdev-ai
- **THEN** ve los cambios de su checkout principal, sin pestañas de worktrees

#### Scenario: Ver los cambios de un worktree

- **WHEN** la persona elige la pestaña `typescript-7`, cuyo worktree tiene un commit que modifica `src/app.ts` y un archivo nuevo sin seguimiento `src/lib/nuevo.ts`
- **THEN** la dirección pasa a `#/cambios/balanz.io/wt/typescript-7` y el árbol muestra `src` con `app.ts` (M) y `lib/nuevo.ts` (U), con el diff del primer archivo

#### Scenario: Abrir un archivo

- **WHEN** la persona elige `src/app.ts` en el árbol
- **THEN** el panel muestra su diff lado a lado y la dirección pasa a `#/cambios/balanz.io/wt/typescript-7/src/app.ts`

#### Scenario: Cambiar a diff unificado

- **WHEN** la persona pulsa «Unificado» y después abre otro archivo o vuelve otro día
- **THEN** el panel muestra los diffs en una sola columna hasta que vuelva a elegir «Lado a lado»

#### Scenario: Cambios de la rama principal posteriores

- **WHEN** la rama principal ha recibido commits después de crear el worktree
- **THEN** esos commits no aparecen como cambios del worktree

#### Scenario: Archivo binario

- **WHEN** la persona elige una imagen modificada
- **THEN** el panel indica que es un archivo binario en lugar de mostrar el diff

#### Scenario: Diff demasiado grande

- **WHEN** el diff de un archivo supera el límite de tamaño
- **THEN** el panel indica que es demasiado grande para mostrarlo

#### Scenario: Lugar sin cambios

- **WHEN** el lugar elegido no tiene cambios
- **THEN** la vista dice que no hay cambios

#### Scenario: Worktree que ya no existe

- **WHEN** la persona abre `#/cambios/balanz.io/wt/borrado` y ese worktree no existe
- **THEN** el panel sustituye la dirección por `#/cambios/balanz.io` sin añadir una entrada al historial

#### Scenario: Archivo fuera de la lista

- **WHEN** se pide al servidor el diff de una ruta que no está entre los cambios del lugar, como `../../.ssh/id_rsa`
- **THEN** el servidor responde 404 sin leer el archivo

### Requirement: Consultar la URL de acceso sin arrancar el panel

`bin/panel --print-url` SHALL imprimir la URL de acceso con el token, tras las mismas comprobaciones de requisitos que el arranque, y SHALL terminar sin arrancar el servidor.

#### Scenario: Panel ya en marcha

- **WHEN** la persona ejecuta `bin/panel --print-url` con el panel arrancado
- **THEN** se imprime la URL de acceso y el panel en marcha no se ve afectado

### Requirement: Mapa de actividad de una sesión

El panel derecho de Terminales SHALL ser un solo panel de la sesión activa, sin selector de vistas. Mostrará, por este orden, el nombre de la sesión y su agente, el mapa de actividad, la línea de lo que se ejecuta en ese momento y los desplegables «Actividad reciente (N)», «Imágenes (N)» (solo si hay imágenes) y «Sesión». «Actividad reciente» y «Sesión» empezarán abiertos y el panel SHALL recordar si cada desplegable está abierto. El panel SHALL empezar a la altura de las tarjetas de terminal, bajo la barra de pestañas. Con una pestaña de seguimiento activa, el panel SHALL ser el de la sesión que la lanzó.

«Sesión» SHALL mostrar el proyecto, la rama, el worktree, el agente y la ruta del proyecto, el comando para adjuntar la sesión desde otra terminal con un botón para copiarlo, y los enlaces al backlog y al historial del proyecto.

El mapa SHALL mostrar un núcleo central y las estaciones Tú, Modelo, Memoria, Archivos, Shell, Red, Navegador, Agentes y Skills, y SHALL reflejar en directo la conversación de la sesión:

- cada herramienta SHALL lanzar un pulso del núcleo a su estación al empezar y de vuelta al terminar, y SHALL marcarse en rojo si falla o se rechaza;
- mientras una llamada siga en marcha, su estación SHALL indicar cuánto lleva;
- varias llamadas simultáneas en una estación SHALL mostrar su número;
- los errores SHALL dejar en su estación un contador rojo hasta el siguiente mensaje de la persona;
- el radio de cada estación SHALL ser más grueso cuanto más se haya usado en la sesión;
- una ruta SHALL unir las últimas estaciones visitadas, sin contar Modelo, y SHALL desvanecerse cuando el trabajo se detenga;
- un anillo alrededor del núcleo SHALL mostrar el porcentaje de contexto, con los mismos umbrales de color que la barra de la cabecera;
- cada subagente activo SHALL verse como un punto en la estación Agentes.

«Actividad reciente» SHALL mostrar las últimas 16 filas de actividad, con su estado (en marcha, hecha o fallida) y su duración. Las llamadas terminadas y consecutivas en una misma estación SHALL agruparse en una fila. El mapa SHALL seguir actualizándose aunque el desplegable esté cerrado.

Si en la conversación de la sesión se han compartido imágenes, entre «Actividad reciente» y «Sesión» SHALL aparecer un desplegable «Imágenes (N)», cerrado de entrada y cuyo estado se recuerda. Dentro, las imágenes SHALL mostrarse en cuadrículas de miniaturas, de la más reciente a la más antigua, en dos apartados: «Compartidas por ti» (las pegadas en Claude Code y las rutas de imagen de los mensajes de la persona) y «Compartidas por el agente» (las rutas de imagen de sus mensajes; las que solo lee con una herramienta SHALL NOT contar). Una ruta SHALL contar una sola vez, para quien la compartió primero. Al pulsar una miniatura, la imagen SHALL abrirse en un modal a su tamaño real, sin reducirla (con desplazamiento si no cabe en la ventana), con su nombre, quién la compartió, su ruta, controles para pasar a la anterior y a la siguiente y un botón para ampliar el modal a toda la ventana y volver a su tamaño. Una imagen que ya no se pueda leer SHALL mostrarse como un recuadro con su nombre y, al abrirla, el modal SHALL avisar de que ya no está en disco.

#### Scenario: Imágenes de los dos

- **WHEN** la persona ha pegado una captura en Claude Code y el agente ha citado en un mensaje la ruta de otra
- **THEN** «Imágenes (2)» muestra la captura en «Compartidas por ti» y la otra en «Compartidas por el agente»

#### Scenario: Imagen que ya no existe

- **WHEN** una imagen pegada vivía en `/tmp` y ya se borró
- **THEN** su miniatura es un recuadro con su nombre y, al pulsarla, el modal avisa de que ya no está en disco

Las etiquetas SHALL mostrar solo nombres (archivo, host de una URL, nombre del comando o de la herramienta), nunca contenidos.

El mapa SHALL usar los colores del tema activo. Con movimiento reducido, SHALL prescindir de pulsos, desplazamientos y giros, y conservar los encendidos y los fundidos. SHALL NOT animarse mientras no sea visible ni cuando no haya nada en movimiento.

El mapa SHALL obtenerse solo de la conversación que el panel ya lee para la vista chat, y solo para sesiones de Claude lanzadas desde el panel. En las demás, el panel SHALL mostrar una línea con el motivo y la información de «Sesión» a la vista, sin desplegable. Sin terminal activa, SHALL mostrar solo un aviso.

#### Scenario: El agente edita un archivo

- **WHEN** la sesión activa ejecuta Edit sobre `src/App.tsx`
- **THEN** un pulso va del núcleo a Archivos, la fila «Edit App.tsx» aparece como en marcha y, al terminar, el pulso vuelve y la fila muestra su duración

#### Scenario: Un comando falla

- **WHEN** un comando de Bash devuelve error
- **THEN** el pulso y la fila se muestran en rojo y la estación Shell queda con un contador rojo hasta el siguiente mensaje de la persona

#### Scenario: Comando de red

- **WHEN** la sesión ejecuta `gh pr view 12`
- **THEN** el pulso va a Red y la fila nombra el comando `gh`, sin argumentos sensibles

#### Scenario: Subagentes en marcha

- **WHEN** la sesión lanza dos subagentes en paralelo
- **THEN** la estación Agentes muestra `×2` y dos puntos que siguen ahí hasta que cada subagente termina

#### Scenario: Movimiento reducido

- **WHEN** el sistema pide movimiento reducido y la sesión lee un archivo
- **THEN** la estación Archivos y su radio se encienden y se apagan sin pulsos que viajen

#### Scenario: Sesión de Codex

- **WHEN** la sesión activa es de Codex
- **THEN** el panel explica en una línea que el mapa solo está disponible para sesiones de Claude del panel y muestra a la vista el proyecto, la rama, el comando para adjuntar y los enlaces

#### Scenario: Ver la actividad y la sesión

- **WHEN** la persona cierra «Sesión» y recarga el panel
- **THEN** «Sesión» sigue cerrado, «Actividad reciente (11)» sigue abierto con las 11 filas y el mapa se mantiene arriba

#### Scenario: Sesión retomada

- **WHEN** la persona abre el mapa de una sesión que ya llevaba trabajo
- **THEN** el mapa muestra los radios y las últimas filas reconstruidos desde la conversación, sin pulsos de lo que ya terminó

### Requirement: Pantalla Skills

La pantalla Skills SHALL listar las skills de cada proyecto, incluido el propio harness, y, en una entrada aparte de la barra lateral llamada «Usuario», las skills de usuario.

1. Las skills de un proyecto SHALL ser las subcarpetas con `SKILL.md` de `.claude/skills/`, `.agents/skills/`, `.codex/skills/`, `.github/skills/` y `.opencode/skills/` en la raíz de su checkout principal. El harness SHALL mostrar solo las suyas; si no tiene, SHALL mostrar el estado vacío.
2. Las skills de usuario SHALL ser las de `~/.claude/skills/` (incluidas las sincronizadas), `~/.agents/skills/`, `~/.codex/skills/` y las de los plugins de Claude Code instalados. Una carpeta que no exista SHALL ignorarse sin error.
3. Las copias con el mismo nombre SHALL mostrarse como una sola entrada con su descripción y las etiquetas de los agentes u orígenes que la tienen. Si el contenido de sus `SKILL.md` difiere, la entrada SHALL avisarlo y el lector SHALL permitir elegir qué copia leer.
4. Al elegir una skill, el panel SHALL mostrar su frontmatter como datos, su `SKILL.md` con el visor de Markdown saneado y los archivos de su carpeta, y la skill elegida SHALL ir en la ruta.
5. El panel SHALL ofrecer abrir la carpeta de la skill en VS Code. El servidor SHALL abrir solo carpetas de skills que él mismo ha descubierto, resueltas por proyecto, nombre y copia, nunca por una ruta enviada por el cliente, y SHALL lanzar el editor sin shell.
6. La lista SHALL dividirse en dos secciones, «Propias» y «De terceros». «De terceros» SHALL ser desplegable y empezar plegada en cada proyecto, salvo que no haya skills propias o que la skill abierta sea de terceros, en cuyo caso SHALL desplegarse. El lector SHALL indicar a cuál pertenece la skill. En un proyecto, una skill SHALL ser propia si alguna de sus copias declara en el frontmatter `metadata.author` igual al identificador del proyecto, sin distinguir mayúsculas ni separadores, y no declara `metadata.generatedBy`. De usuario, SHALL ser propia solo si el manifiesto de la sincronización con claude.ai la registra con un origen que no es de Anthropic. Una skill sin ninguna señal SHALL contarse como de terceros.
7. La barra lateral SHALL mostrar el número de skills de cada proyecto y de «Usuario».
8. El panel SHALL NOT crear, modificar ni borrar skills.

#### Scenario: Skill repetida en varios agentes

- **WHEN** un proyecto tiene `openspec-propose` en `.claude/skills/`, `.agents/skills/` y `.github/skills/` con el mismo contenido
- **THEN** la pantalla muestra una sola entrada `openspec-propose` con las etiquetas Claude, Codex y Copilot y sin aviso de diferencias

#### Scenario: Copias desincronizadas

- **WHEN** la copia de `.claude/skills/` de una skill difiere de la de `.agents/skills/`
- **THEN** la entrada avisa de que las copias difieren y el lector deja elegir cuál leer

#### Scenario: Harness sin skills propias

- **WHEN** la persona elige el harness en la pantalla Skills y este no tiene carpetas de skills
- **THEN** el panel muestra que no tiene skills, sin listar las de usuario

#### Scenario: Skills de usuario

- **WHEN** la persona elige «Usuario» en la barra lateral de Skills
- **THEN** el panel lista las skills de usuario con su origen, como si fuera otro proyecto

#### Scenario: Propias y de terceros

- **WHEN** SmashAdvisor tiene `racket-audit` con `metadata.author: smashadvisor`, las `openspec-*` con `metadata.author: openspec` y `generatedBy`, e `impeccable` sin autor
- **THEN** `racket-audit` aparece en «Propias» y las `openspec-*` e `impeccable` en «De terceros»

#### Scenario: Abrir en VS Code

- **WHEN** la persona pulsa «Abrir en VS Code» en una skill
- **THEN** se abre su carpeta en VS Code; si `code` no está disponible, el panel lo explica sin romper la pantalla

### Requirement: Pantalla MCPs

La pantalla MCPs SHALL listar los servidores MCP de cada proyecto, incluido el propio harness, y, en una entrada aparte de la barra lateral llamada «Usuario», los de usuario.

1. Los MCPs de un proyecto SHALL ser los de `.mcp.json`, los privados de ese proyecto en `~/.claude.json`, `.vscode/mcp.json`, `.codex/config.toml` y `opencode.json` u `opencode.jsonc` de la raíz de su checkout principal. En el harness SHALL incluir además los MCPs de los subagentes de `adapters/claude/agents.json`.
2. Los MCPs de usuario SHALL ser los de `~/.claude.json`, `~/.codex/config.toml`, `~/.config/opencode/opencode.json`, los de los plugins de Claude Code instalados y los conectores de claude.ai, estos solo con su nombre. Un archivo que no exista o no se pueda interpretar SHALL ignorarse sin error.
3. Los MCPs con el mismo nombre SHALL mostrarse como una sola entrada con las etiquetas de los agentes u orígenes que lo tienen. Si su configuración difiere, la entrada SHALL avisarlo.
4. La lista SHALL dividirse en «Locales» (los que ejecutan un comando en la máquina) y «Remotos» (los que se conectan a una URL y los conectores de claude.ai), sin mostrar las secciones vacías.
5. Al elegir un MCP, el panel SHALL mostrar, para cada copia, el archivo donde está definido, el transporte, el comando con sus argumentos o la URL, y los nombres de sus variables de entorno y cabeceras. El MCP elegido SHALL ir en la ruta.
6. Los valores de las variables de entorno y de las cabeceras, los de la query y las credenciales de la URL, y los argumentos que siguen a opciones con nombre de secreto SHALL NOT enviarse al navegador.
7. El panel SHALL ofrecer abrir en VS Code el archivo donde está definido el MCP, resuelto por el servidor a partir del proyecto, el nombre y la copia, nunca de una ruta enviada por el cliente, y sin shell.
8. La barra lateral SHALL mostrar el número de MCPs de cada proyecto y de «Usuario».
9. El panel SHALL NOT añadir, modificar, activar ni borrar MCPs.

#### Scenario: MCP configurado en varios agentes

- **WHEN** `vercel` está en el `.mcp.json` del plugin de Claude y en `~/.codex/config.toml` con la misma URL
- **THEN** «Usuario» muestra una sola entrada `vercel` en «Remotos», con las etiquetas «plugin vercel» y «Codex» y sin aviso de diferencias

#### Scenario: Secretos

- **WHEN** un MCP define `env: { GITHUB_TOKEN: "ghp_xxx" }` y la URL `https://x.dev/mcp?key=abc`
- **THEN** el detalle muestra `GITHUB_TOKEN` y `https://x.dev/mcp?key=•••`, y ninguna respuesta del servidor contiene `ghp_xxx` ni `abc`

#### Scenario: Proyecto sin MCPs

- **WHEN** la persona elige un proyecto sin archivos de configuración de MCP
- **THEN** el panel muestra que no tiene MCPs

#### Scenario: Conector de claude.ai

- **WHEN** la persona abre un conector de claude.ai en «Usuario»
- **THEN** ve su nombre y su origen, sin configuración ni botón «Abrir en VS Code»

### Requirement: Archivar y eliminar proyectos

El menú contextual de la cabecera de cada proyecto de la barra lateral, salvo el harness, SHALL ofrecer «Archivar proyecto». Archivar un proyecto SHALL equivaler a ocultarlo en Ajustes: SHALL NOT modificar nada en el disco, SHALL NOT terminar sus sesiones y la casilla de Ajustes SHALL reflejarlo.

Los proyectos archivados SHALL aparecer en una sección «Proyectos archivados (N)» plegable al final de la barra lateral, plegada por defecto y oculta si está vacía. Su menú contextual SHALL ofrecer «Restaurar», que lo vuelve a mostrar en su sitio, y «Eliminar del disco…».

«Eliminar del disco…» SHALL estar disponible solo para proyectos archivados y nunca para el harness. Antes de borrar, el panel SHALL comprobar si se perdería trabajo y SHALL bloquear el borrado, enumerando los motivos, si el proyecto tiene cambios sin commit (incluidos los archivos sin seguimiento), entradas en el stash, commits que no están en ningún remoto, worktrees, sesiones del panel vivas o su comando de arranque en marcha, o si no se puede comprobar su estado. Si no hay bloqueos, SHALL pedir que la persona escriba el nombre del proyecto para confirmar.

El servidor SHALL repetir la comprobación al recibir la orden y SHALL borrar solo una carpeta que sea un repositorio y un hijo directo de `projects/`, sin seguir enlaces simbólicos. Después SHALL quitar los ajustes propios del proyecto. SHALL NOT borrar los transcripts de sus conversaciones.

#### Scenario: Archivar un proyecto

- **WHEN** la persona elige «Archivar proyecto» en la cabecera de un proyecto
- **THEN** el proyecto sale de la lista principal, aparece en «Proyectos archivados» y su carpeta sigue intacta

#### Scenario: Restaurar un proyecto

- **WHEN** la persona elige «Restaurar» en un proyecto archivado
- **THEN** vuelve a la lista principal en su orden y deja de estar oculto en Ajustes

#### Scenario: Eliminación bloqueada

- **WHEN** la persona elige «Eliminar del disco…» en un proyecto archivado con una rama con commits sin subir
- **THEN** el panel explica que no se puede eliminar, indica la rama y el número de commits y no ofrece borrar

#### Scenario: Eliminar un proyecto limpio

- **WHEN** la persona elige «Eliminar del disco…» en un proyecto archivado sin bloqueos y escribe su nombre
- **THEN** se borra su carpeta de `projects/`, el proyecto desaparece de la barra lateral y se quitan sus ajustes

#### Scenario: El estado cambia antes de confirmar

- **WHEN** entre la comprobación y la confirmación aparece un cambio sin commit en el proyecto
- **THEN** el servidor rechaza el borrado y el panel muestra el nuevo motivo

#### Scenario: Proyecto no archivado

- **WHEN** llega una orden de borrar un proyecto que no está archivado o el harness
- **THEN** el servidor la rechaza sin tocar el disco

### Requirement: Nombre visible y propiedades de un proyecto

El menú contextual de la cabecera de cada proyecto de la barra lateral, harness incluido, SHALL mostrar arriba el nombre de la carpeta del repositorio como rótulo no seleccionable y, tras un separador, las opciones «Cambiar el nombre por el que se muestra…» y «Ver propiedades». En los proyectos que se pueden archivar, «Archivar proyecto» SHALL aparecer después, tras otro separador.

«Cambiar el nombre por el que se muestra…» SHALL abrir un diálogo para escribir un nombre de una línea, de hasta 60 caracteres y sin caracteres de control. El nombre SHALL guardarse en los ajustes del proyecto y SHALL sustituir al nombre de la carpeta en todo el panel. Un nombre vacío o igual al de la carpeta SHALL borrar el ajuste. Cambiar el nombre visible SHALL NOT modificar nada en el disco ni el identificador del proyecto, y la confirmación de «Eliminar del disco…» SHALL seguir pidiendo el nombre de la carpeta.

«Ver propiedades» SHALL abrir un diálogo con el nombre visible, la carpeta, la ruta, la rama actual, los worktrees, el comando de arranque, el remoto de Git, el último commit, el número de cambios sin commit y los commits sin subir. Consultar las propiedades SHALL NOT modificar el repositorio.

#### Scenario: Menú de la cabecera

- **WHEN** la persona hace clic derecho sobre la cabecera de un proyecto
- **THEN** el menú muestra el nombre de la carpeta como rótulo, un separador y las opciones «Cambiar el nombre por el que se muestra…» y «Ver propiedades»

#### Scenario: Cambiar el nombre visible

- **WHEN** la persona cambia el nombre visible de un proyecto a «Web cliente»
- **THEN** la barra lateral, las pestañas y el resto del panel muestran «Web cliente» y la carpeta no cambia

#### Scenario: Volver al nombre de la carpeta

- **WHEN** la persona deja vacío el nombre visible y guarda
- **THEN** el proyecto vuelve a mostrarse con el nombre de su carpeta

#### Scenario: Ver propiedades

- **WHEN** la persona elige «Ver propiedades» en un proyecto con remoto
- **THEN** el diálogo muestra su ruta, su rama, la URL del remoto, el último commit y si tiene cambios o commits sin subir

### Requirement: Tareas programadas en Inicio

Inicio SHALL mostrar una sección «Tareas programadas» con las tareas de la persona que pertenecen a un proyecto visible o al harness: las líneas de su crontab y sus timers de `systemd --user` cuyo comando contiene la ruta del proyecto. Si no hay ninguna, la sección SHALL NOT aparecer.

Cada tarea SHALL mostrar su proyecto, su nombre, cuándo se ejecuta en lenguaje natural, su próxima ejecución (en `@reboot`, «al próximo arranque»), su último lanzamiento si se conoce y si se ha lanzado hoy. Las líneas del crontab que lanzan el mismo comando en el mismo proyecto SHALL mostrarse como una sola tarea, con sus programaciones unidas, la próxima ejecución más cercana y el último lanzamiento más reciente.

Un proyecto MAY declarar sus tareas en `.agent/jobs.yaml` con `match` (texto del comando), `name`, `status` (comando de estado relativo a la raíz) y `log` (carpeta de registros). Si declara un comando de estado, el panel SHALL ejecutarlo con la raíz del proyecto como carpeta de trabajo y un límite de 5 segundos, SHALL mostrar su primera línea y SHALL deducir el estado de los símbolos `✔` (correcta), `✖` (fallida), `⏳` (en curso) y `⚠` (pendiente). Si declara una carpeta de registros, SHALL ofrecer su archivo más reciente.

La sección SHALL NOT modificar el crontab, los timers ni los proyectos, y un archivo `.agent/jobs.yaml` no válido, un journal ilegible o un comando de estado que falle SHALL NOT impedir mostrar el resto de Inicio.

#### Scenario: Tarea diaria con estado declarado

- **WHEN** el crontab tiene `0 7 * * * <harness>/projects/proteradar/scripts/daily.sh --once-a-day`, ProteRadar declara `scripts/status.sh` como comando de estado y la ejecución de hoy terminó bien a las 11:45
- **THEN** Inicio muestra la tarea de ProteRadar «cada día a las 07:00», con la próxima ejecución mañana a las 07:00 y el estado «✔ web actualizada hoy a las 11:45»

#### Scenario: Mismo script al arrancar y a una hora fija

- **WHEN** el crontab lanza el mismo comando de ProteRadar con `@reboot` y con `0 7 * * *`
- **THEN** Inicio muestra una sola tarea «al arrancar la distro y cada día a las 07:00», con la próxima ejecución «mañana a las 07:00 o al próximo arranque» y como último lanzamiento el más reciente de los dos

#### Scenario: Tarea al arrancar

- **WHEN** el crontab tiene una línea `@reboot` de un proyecto visible
- **THEN** Inicio la muestra «al arrancar la distro», con la próxima ejecución «al próximo arranque» y, como último lanzamiento, el último arranque de cron si el journal lo registra

#### Scenario: Tarea sin declaración

- **WHEN** un proyecto tiene una tarea en el crontab y no tiene `.agent/jobs.yaml`
- **THEN** Inicio la muestra con el nombre de su script, su programación, su próxima ejecución y su último lanzamiento, sin estado

#### Scenario: Comando de estado que falla

- **WHEN** el comando de estado de una tarea tarda más de 5 segundos o sale con error
- **THEN** la fila muestra «estado no disponible» y el resto de Inicio se carga con normalidad

#### Scenario: Tareas ajenas a los proyectos

- **WHEN** el crontab o los timers tienen tareas cuyo comando no contiene la ruta de ningún proyecto visible ni del harness
- **THEN** Inicio no las muestra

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

