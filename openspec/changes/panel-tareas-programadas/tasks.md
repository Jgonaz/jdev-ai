## 0. Proceso

- [x] 0.1 Revisión del cambio con la persona

## 1. Servidor del panel

- [x] 1.1 Intérprete de expresiones cron (próxima ejecución y descripción en castellano), con pruebas
- [x] 1.2 Lectura del crontab y de los timers de `systemd --user`, y asignación a proyectos, con pruebas
- [x] 1.3 Último lanzamiento desde el journal de cron y desde los timers, con pruebas sobre salidas de ejemplo
- [x] 1.4 Lectura y validación de `.agent/jobs.yaml` y ejecución del comando de estado (tiempo límite, símbolos), con pruebas
- [x] 1.5 Ruta `GET /api/jobs` con caché

## 2. Cliente

- [x] 2.1 Sección «Tareas programadas» en Inicio, con textos en lógica pura y pruebas

## 3. ProteRadar

- [x] 3.1 `.agent/jobs.yaml` con la ejecución diaria, su comando de estado y sus registros

## 4. Cierre

- [x] 4.1 Prueba en el panel con las tareas reales de ProteRadar
- [x] 4.2 Documentación del panel (README y README.en) y regla o guía del contrato `.agent/jobs.yaml`
- [x] 4.3 `bin/check` y validaciones del panel
