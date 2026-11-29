## Why

Algunos proyectos tienen tareas programadas en el equipo; por ejemplo, ProteRadar se actualiza con cron al arrancar la distro y a las 07:00. Hoy no hay forma de ver desde el panel qué tareas existen, cuándo se lanzaron por última vez, cuándo toca la siguiente ni si la de hoy ha ido bien: hay que abrir una terminal y mirar el crontab y los registros de cada proyecto.

## What Changes

- **Detección automática** en el servidor del panel de las tareas programadas de la persona: las líneas de su crontab (`crontab -l`) y los timers de `systemd --user`. Cada tarea se asigna al proyecto cuya ruta (`<harness>/projects/<id>/…`, o el propio harness) aparece en su comando. Las tareas que no pertenecen a ningún proyecto visible no se muestran.
- Por cada tarea: **cuándo se ejecuta** en lenguaje natural («cada día a las 07:00», «al arrancar la distro»), **próxima ejecución** calculada, **último lanzamiento** (journal de cron o datos del timer) y si **se ha lanzado hoy**.
- **Estado declarado por el proyecto (opcional)**: un archivo versionado `.agent/jobs.yaml` en la raíz del proyecto permite poner nombre a una tarea, indicar un **comando de estado** que el panel ejecuta en modo solo lectura para saber si la ejecución de hoy fue bien, falló, está en curso o está pendiente, y la carpeta de **registros** para enlazar el más reciente.
- **Inicio** gana una sección «Tareas programadas» con una fila por tarea. Se oculta si no hay ninguna.
- **ProteRadar** declara su ejecución diaria en `.agent/jobs.yaml`, con `scripts/status.sh` como comando de estado.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `agent-panel`: sección de tareas programadas en Inicio.

## Impact

- **Servidor del panel:** módulo nuevo `server/jobs.ts` (lectura de crontab, timers, journal y `.agent/jobs.yaml`, intérprete de expresiones cron) y ruta `GET /api/jobs`. Sin dependencias nuevas: el YAML ya se lee con `yaml` y el intérprete cron es propio (5 campos y alias `@reboot`, `@daily`, `@hourly`, `@weekly`, `@monthly`, `@yearly`).
- **Cliente:** sección nueva en Inicio.
- **Proyectos:** contrato nuevo y opcional `.agent/jobs.yaml`; ProteRadar lo adopta.
- **Riesgos:** el comando de estado es código del proyecto que el panel ejecuta (la misma confianza que el comando de arranque), con tiempo límite y caché; el journal puede no ser legible o no registrar los `@reboot` uno a uno; WSL sin systemd.
