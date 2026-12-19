## Why

Quien trabaja con varias terminales quiere escuchar las respuestas mientras sigue con otra tarea. Piper permite sintetizarlas en el equipo que ejecuta el panel. Para obtener una voz más natural, la persona puede optar por enviar la prosa a Microsoft mediante Edge.

## What Changes

- Ofrecer en Ajustes la instalación opcional de Piper, voces de España, prueba, velocidad y volumen.
- Permitir escuchar la última respuesta final de Claude Code o Codex y activar la lectura automática por terminal. Filtrar ruido técnico y reproducir en orden, con pausa y cancelación.
- Identificar la sesión exacta que produjo cada respuesta y avisar cuando no pueda determinarse.

- Añadir Microsoft Edge como segundo motor opcional con detección de voces online de España y aviso de privacidad. En escritorio ofrecer las voces a través del servidor con `uvx` y `edge-tts`.

## Capabilities

### New Capabilities

- `panel-piper` incorpora la lectura de respuestas con Piper y las voces online opcionales de Edge.

### Modified Capabilities

Ninguna. La lectura es independiente de la vista de chat.

## Impact

El servidor del panel gestiona un entorno Python opcional y modelos descargados bajo demanda. La API autenticada del panel entrega audio de Piper, MP3 de Microsoft o prosa filtrada al cliente. El lanzador necesita vincular Codex con la terminal de tmux. Se mantienen los componentes actuales y el funcionamiento habitual sin Piper.
