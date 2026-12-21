## Why

La vista Chat excluye las terminales Codex aunque el panel ya puede asociarlas con sus conversaciones para la lectura en voz alta. Se quiere leer y continuar esas conversaciones desde la misma interfaz que se usa con Claude.

## What Changes

- Habilitar Chat en sesiones de Codex cuya conversación pueda identificarse de forma inequívoca.
- Mostrar mensajes y herramientas, actualizar la conversación en directo y conservar búsqueda, plegado y alternancia con Terminal.
- Enviar mensajes, incluidos los de varias líneas, a la terminal Codex existente.
- Derivar a Terminal los permisos, preguntas interactivas y menús de Codex. Bloquear el envío cuando no se pueda confirmar que la terminal admite un mensaje.
- Mantener las funciones específicas de Claude, incluidas sus tarjetas de preguntas y permisos y el tratamiento de `/btw`.

Esta primera versión no amplía el mapa de actividad, el seguimiento de subagentes ni la gestión de conversaciones recientes a Codex. Los comandos de Codex se gestionan desde Terminal; no se presupone que compartan el comportamiento de los comandos de Claude.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `agent-panel`: ampliar el requisito «Vista chat de una terminal» a Codex, con asociación segura de conversación, lectura incremental y envío condicionado al estado de la terminal.

## Impact

- Servidor del panel: disponibilidad de Chat, asociación entre terminal y conversación, lector de transcripciones y rutas de conversación, envío y preguntas.
- Interfaz: reutilización del Chat actual y adaptación de avisos y funciones según el agente.
- Integración existente de voz: compartir la resolución de conversaciones Codex, conservando su comportamiento.
- Pruebas de lectura, asociación, API, envío y regresión de Claude; documentación y changelog al implementar.
- Sin dependencias nuevas ni migraciones de conversaciones. Los archivos de transcripción se leen sin modificarlos.

## Revisión previa a implementar

Propuesta, escenarios y diseño aprobados el 20 de diciembre de 2026, incluidos la asociación con la terminal, los límites de lectura y la derivación de interacciones a Terminal. Implementación autorizada; commits y publicación requieren autorización independiente.
