## ADDED Requirements

### Requirement: Tareas programadas en Inicio

Inicio SHALL mostrar una sección «Tareas programadas» con las tareas de la persona que pertenecen a un proyecto visible o al harness: las líneas de su crontab y sus timers de `systemd --user` cuyo comando contiene la ruta del proyecto. Si no hay ninguna, la sección SHALL NOT aparecer.

Cada tarea SHALL mostrar su proyecto, su nombre, cuándo se ejecuta en lenguaje natural, su próxima ejecución (en `@reboot`, «al próximo arranque»), su último lanzamiento si se conoce y si se ha lanzado hoy.

Un proyecto MAY declarar sus tareas en `.agent/jobs.yaml` con `match` (texto del comando), `name`, `status` (comando de estado relativo a la raíz) y `log` (carpeta de registros). Si declara un comando de estado, el panel SHALL ejecutarlo con la raíz del proyecto como carpeta de trabajo y un límite de 5 segundos, SHALL mostrar su primera línea y SHALL deducir el estado de los símbolos `✔` (correcta), `✖` (fallida), `⏳` (en curso) y `⚠` (pendiente). Si declara una carpeta de registros, SHALL ofrecer su archivo más reciente.

La sección SHALL NOT modificar el crontab, los timers ni los proyectos, y un archivo `.agent/jobs.yaml` no válido, un journal ilegible o un comando de estado que falle SHALL NOT impedir mostrar el resto de Inicio.

#### Scenario: Tarea diaria con estado declarado

- **WHEN** el crontab tiene `0 7 * * * <harness>/projects/proteradar/scripts/daily.sh --once-a-day`, ProteRadar declara `scripts/status.sh` como comando de estado y la ejecución de hoy terminó bien a las 11:45
- **THEN** Inicio muestra la tarea de ProteRadar «cada día a las 07:00», con la próxima ejecución mañana a las 07:00 y el estado «✔ web actualizada hoy a las 11:45»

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
