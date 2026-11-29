## Decisiones

- **Detección sin configuración, estado declarado por el proyecto.** El panel puede saber por sí solo qué tareas hay y cuándo tocan, pero no si terminaron bien: cron no guarda el código de salida y `--once-a-day` hace que un lanzamiento pueda no hacer nada. Por eso el resultado lo aporta el proyecto, que es quien lo conoce, y el resto lo detecta el panel.
- **Declaración en `.agent/jobs.yaml` del proyecto**, no en los ajustes del panel. El comando de estado y la carpeta de registros son del proyecto, viajan con su repositorio y tienen sentido en cualquier equipo; los ajustes del panel son preferencias locales de presentación. `.agent/` ya es la carpeta de metadatos para agentes de cada proyecto. Formato:

  ```yaml
  jobs:
    - match: scripts/daily.sh     # texto que aparece en el comando de la tarea
      name: Actualización diaria  # opcional; por defecto, el script del comando
      status: scripts/status.sh   # opcional; relativo a la raíz del proyecto
      log: data/logs              # opcional; carpeta cuyo archivo más reciente se enlaza
  ```

  Una entrada se aplica a todas las tareas cuyo comando contenga `match` (en ProteRadar, a las dos líneas del crontab). Un archivo ilegible o con campos no válidos se ignora con un aviso en el registro del servidor; nunca rompe Inicio.
- **Contrato mínimo del comando de estado:** se ejecuta sin shell, con la raíz del proyecto como carpeta de trabajo, sin entrada estándar y con un límite de 5 segundos. El panel muestra su primera línea no vacía, sin el prefijo `<nombre>:` si lo lleva. El estado se deduce del primer símbolo que aparezca: `✔` correcta, `✖` fallida, `⏳` en curso y `⚠` pendiente; sin símbolo, el estado es neutro y solo se muestra el texto. Así `scripts/status.sh` de ProteRadar sirve tal cual y otros proyectos no necesitan JSON. Un código de salida distinto de 0 o agotar el tiempo se muestra como «estado no disponible».
- **Último lanzamiento:**
  - cron: última línea `(<usuario>) CMD (<comando>)` del journal de `cron.service` (`journalctl -u cron -o short-unix`) en los últimos 7 días. Para `@reboot`, el journal solo registra «Running @reboot jobs», así que se usa ese instante (el último arranque de cron) como lanzamiento. Si el journal no es legible, el dato queda como desconocido.
  - systemd: `LastTriggerUSec` y `NextElapseUSecRealtime` del timer y `Result` del servicio que activa (`systemctl --user show`), que además dan un estado sin necesidad de declarar nada.
- **Próxima ejecución:** intérprete propio de los 5 campos (listas, rangos, pasos, `*`, nombres de mes y día) con la semántica de cron cuando día del mes y día de la semana están restringidos a la vez (basta con que se cumpla uno). Se busca minuto a minuto con saltos por campo, hasta un año. `@reboot` no tiene próxima ejecución fija: «al próximo arranque». Las líneas con variables de entorno (`PATH=…`), comentarios o vacías se saltan; los comentarios inmediatamente anteriores a una tarea no se usan.
- **«Hoy»:** se considera lanzada hoy si el último lanzamiento conocido es del día local actual. El estado declarado, si existe, tiene prioridad para el resumen de la fila.
- **Coste:** `/api/jobs` cachea el resultado 60 segundos y vuelve a calcular cuando el `mtime` de `.agent/jobs.yaml` cambia. Inicio lo pide al cargar y cada minuto mientras está visible. Todo es solo lectura.
- **Qué se muestra:** solo tareas de proyectos visibles o del harness, ordenadas por próxima ejecución (las de `@reboot` al final). La sección no aparece si no hay ninguna.

## Fuera de alcance

- Crear, editar o lanzar tareas desde el panel.
- Tareas del sistema (crontab de root, `/etc/cron.*`, timers de sistema) y el Programador de tareas de Windows.
- Avisos o notificaciones cuando una tarea falla.
