# Escuchar las respuestas de Claude y Codex

## Elegir el motor

En **Ajustes → Lectura en voz alta** puedes usar Piper en local o las voces online de Microsoft Edge. El panel conserva Piper como opción inicial. Al cambiar de motor se cancela la cola y tendrás que volver a activar la lectura automática en las terminales que quieras escuchar.

### Microsoft Edge

**Edge envía a Microsoft el texto que va a leer.** Necesita conexión a Internet. Para respuestas con datos privados, elige Piper. El filtrado de código y rutas no elimina toda la información confidencial.

1. Abre **Ajustes → Lectura en voz alta** en la aplicación de escritorio o en el navegador.
2. Elige **Microsoft Edge · voz neuronal online** y una voz de España, por ejemplo Elvira, Álvaro o Ximena.
3. Pulsa **Probar voz**. La prueba usa una frase fija. No necesitas abrir Edge, instalar Piper ni configurar una clave de Azure.

Si el navegador ofrece estas voces se usa su catálogo. Cuando faltan, como ocurre en la aplicación de escritorio, el servidor del panel pide el audio a Microsoft y la app lo reproduce. El selector indica cuándo se usa esta vía. Necesita `uvx` en el servidor (en WSL para la app). La primera lectura puede tardar unos segundos mientras `uvx` descarga el cliente [edge-tts](https://github.com/rany2/edge-tts) en su caché. Es un cliente extraoficial y una actualización del servicio podría interrumpirlo. Si falla, comprueba la conexión o vuelve a Piper.

Si la app sigue pidiendo que abras Edge después de actualizar, ciérrala y vuelve a abrirla. Si ya tenías `bin/panel` en marcha por separado, reinicia también ese servidor.

### Piper local

1. Abre **Ajustes → Lectura en voz alta** en el panel. Elige un modelo de castellano de España.
2. Pulsa **Instalar Piper y voz**. Necesitas Internet y Python 3 con `venv` y `ensurepip` (o `uv` si falta `ensurepip`) en la máquina del servidor (en WSL si usas la aplicación de Windows). Se descarga Piper de PyPI en un entorno aislado y la voz de Hugging Face. Puedes repetir la descarga si se interrumpe.
3. Pulsa **Probar voz**. La prueba usa una frase fija. Ajusta la velocidad y el volumen y vuelve a probar. El navegador guarda estas preferencias. Para añadir otra voz, selecciónala y pulsa **Descargar voz**.

Los archivos se guardan en `$XDG_STATE_HOME/jdev-ai/piper` o, por defecto, en `~/.local/state/jdev-ai/piper`. Una vez instalada la voz, la síntesis funciona sin Internet. El servidor genera el audio y lo reproduce el dispositivo desde el que abres el panel. Si hay alguien cerca, también podrá oír el contenido.

## Escuchar una terminal

Abre el altavoz junto al menú de la cabecera. **Escuchar última respuesta** lee el último turno terminado. **Leer automáticamente** empieza con el siguiente y solo se activa para esa terminal. Al cerrar la pestaña de la terminal se cancela su lectura. Cada ventana del panel tiene su propia cola. Si abres dos ventanas, activa la lectura en una sola para evitar duplicados.

Usa el mismo menú para pausar, reanudar, detener o quitar de la cola. Las otras terminales esperan su turno. Si el navegador bloquea el audio, abre el altavoz marcado con una exclamación y pulsa **Reproducir**.

## Si no aparece la respuesta

- En Linux y WSL, el panel puede recuperar la conversación activa de Codex aunque se iniciara antes de instalar los hooks. Si no puede identificarla, revisa `codex-voice-hook.ts` en `/hooks` y vuelve a probar cuando termine el siguiente turno. El panel no elige entre varias conversaciones principales abiertas a la vez en el mismo proceso.
- Solo se leen respuestas finales. Se omiten avances, solicitudes de permisos, herramientas y bloques de código. El filtro de comandos y rutas es aproximado.
- El panel consulta los eventos de fin de turno recientes. Claude descarta eventos de actividad mayores de 64 KiB. En Codex se examinan los últimos 2 MiB de la transcripción. Una respuesta muy larga o seguida de mucha actividad puede quedar fuera.
- En Piper, si falta Python o el módulo de entornos virtuales, prepara Python 3 con soporte para `venv` en el servidor (en Ubuntu, el paquete `python3-venv`). Si ya tienes `uv` en el PATH del panel, se usa automáticamente cuando falta `ensurepip`. Vuelve a pulsar el botón de instalación.
