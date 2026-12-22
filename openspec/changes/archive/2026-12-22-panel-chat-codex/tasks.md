## 1. Revisión

- [x] 1.1 Obtener el visto bueno sobre propuesta, escenarios y diseño antes de implementar, incluidos los límites de permisos y comandos en Codex.

## 2. Asociación y lectura

- [x] 2.1 Extraer y compartir la resolución de la conversación Codex entre voz y Chat; cubrir referencias ausentes, antiguas, ambiguas y dos terminales del mismo proyecto.
- [x] 2.2 Añadir el lector incremental Codex y su normalización de mensajes públicos, herramientas y resultados; cubrir duplicados, líneas parciales, eventos desconocidos y reinicio del cursor.
- [x] 2.3 Integrar disponibilidad y lectura en las rutas de sesión y conversación, conservando validaciones de archivo, identidad y aislamiento por proveedor.

## 3. Interacción

- [x] 3.1 Añadir envío para la TUI Codex con comprobación previa, mensajes multilínea, exclusión de envíos simultáneos y confirmación de entrega; probar permisos, menús y estados desconocidos sin pulsaciones.
- [x] 3.2 Adaptar el Chat a las capacidades del agente y derivar preguntas, permisos y comandos de Codex a Terminal sin activar las tarjetas ni el tratamiento de `/btw` de Claude.
- [x] 3.3 Cubrir la alternancia de vistas, búsqueda y actualización, así como las regresiones de Claude y voz y la conservación de las restricciones del mapa y subagentes.

## 4. Validación y documentación

- [x] 4.1 Ejecutar `bin/check`, que incluye las comprobaciones del panel cuando sus dependencias están instaladas; resolver los fallos atribuibles al cambio.
- [x] 4.2 Actualizar la documentación afectada y el changelog existente con el soporte de Chat Codex y sus límites.
- [x] 4.3 Presentar resultados y limitaciones, recomendar si procede QA y solicitar autorización antes de lanzarlo; registrar el cierre en el historial.

Validación: `bin/check` completo y OpenSpec estricto correctos. README actualizado; el harness no tiene changelog propio y no se ha creado uno. QA en navegador autorizado: lectura real de Codex y Claude, identificación de agente, herramientas plegadas, búsqueda, alternancia de vistas y restricción del mapa verificados sin errores de consola. El QA detectó que Codex 0.179 registra mensajes de usuario mediante procedencia por bloque; corregido y cubierto por una regresión que excluye AGENTS.md y el entorno. Envío real autorizado y verificado en un panel con datos y socket tmux aislados: tras una respuesta de inicialización, un mensaje de dos líneas enviado desde Chat recibió HTTP 200, apareció una sola vez, vació el borrador y obtuvo «QA OK», sin llamadas a herramientas. Se corrigió el reconocimiento del pie después de un turno y con la línea de cuota partida por anchura; su regresión mantiene el rechazo de menús. Terminal, socket, pestaña y servidor de QA cerrados. Se inspeccionaron entrada, borrador, pegado multilínea y selector de modelo de Codex 0.179.0 en terminales temporales sin enviar tareas al modelo.
