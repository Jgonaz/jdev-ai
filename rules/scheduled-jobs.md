# Tareas programadas de un proyecto (`.agent/jobs.yaml`)

Aplica cuando un proyecto tiene tareas programadas en el equipo de la persona
(líneas de su crontab o timers de `systemd --user`) y quiere que el panel
(Inicio › «Tareas programadas») sepa si la de hoy fue bien. Es opcional: sin
este archivo el panel ya detecta la tarea, su programación, su próxima
ejecución y su último lanzamiento; el archivo solo añade nombre, estado y
registros.

## Detección

El panel asigna cada línea del crontab y cada timer al proyecto cuya ruta
absoluta aparece en su comando (en un timer, en el `ExecStart` de su servicio).
Una tarea que no contiene la ruta de ningún proyecto visible ni del harness no
se muestra. Usa rutas absolutas en el comando: `cron` no expande `~`.

Las líneas del crontab que lanzan el mismo comando en el mismo proyecto (por
ejemplo, `@reboot` y `0 7 * * *` del mismo script) se muestran como una sola
tarea, con sus programaciones unidas, la próxima ejecución más cercana y el
último lanzamiento más reciente.

## Formato

Archivo versionado en la raíz del proyecto, `.agent/jobs.yaml`:

```yaml
jobs:
  - match: scripts/daily.sh     # texto que aparece en el comando de la tarea
    name: Actualización diaria  # opcional; por defecto, el script del comando
    status: scripts/status.sh   # opcional; relativo a la raíz del proyecto
    log: data/logs              # opcional; carpeta cuyo archivo más reciente se enlaza
```

- Una entrada se aplica a todas las tareas cuyo comando contiene `match`;
  gana la primera que case.
- `status` y `log` son rutas relativas que no salen del proyecto. Un archivo
  ilegible o con algún campo no válido se ignora entero, con un aviso en el
  registro del servidor del panel; nunca rompe Inicio.
- De `log` se muestra el archivo más reciente que acabe en `.log`, `.txt`,
  `.out` o `.err` (los bloqueos y marcas como `daily.lock` no cuentan).

## Comando de estado

El panel lo ejecuta, solo lectura y sin argumentos, al calcular Inicio (como
mucho una vez por minuto): sin shell, con la raíz del proyecto como carpeta de
trabajo, sin entrada estándar y con un límite de **5 segundos**. Es código del
proyecto: debe ser ejecutable, rápido, sin red y sin efectos.

- Muestra su **primera línea no vacía**, sin el prefijo `<nombre>:` si lo lleva
  (el nombre del proyecto o de la tarea).
- El estado sale del **primer símbolo** que aparezca en esa línea: `✔` correcta,
  `✖` fallida, `⏳` en curso, `⚠` pendiente. Sin símbolo, el estado es neutro y
  solo se muestra el texto.
- Un código de salida distinto de 0 o agotar el tiempo se muestra como «estado
  no disponible».

Un script que ya imprima una línea así para la terminal (p. ej.
`ProteRadar: ✔ web actualizada hoy a las 11:45`) sirve tal cual.

## Ejemplo

`projects/proteradar/.agent/jobs.yaml` declara su ejecución diaria con
`scripts/status.sh` como comando de estado y `data/logs` como registros.
