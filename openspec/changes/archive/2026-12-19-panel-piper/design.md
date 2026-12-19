## Context

El navegador o la aplicación de escritorio reproducen el sonido. El servidor suele ejecutarse en WSL. Claude dispone de transcripciones vinculadas a tmux. El índice de actividad de Codex agrupa consumo y no identifica por sí solo la conversación de una terminal.

## Goals / Non-Goals

Incorporar lectura manual y automática en los controles actuales de la terminal y Ajustes. Quedan fuera la locución de la salida cruda, los avisos interactivos de permisos, la ejecución sin panel y los proveedores remotos distintos de las voces online de Microsoft Edge elegidas en el panel.

## Decisions

- Aislar Piper en un entorno virtual del usuario fuera del repositorio. Bajo acción explícita descargar desde PyPI una versión fijada y desde el catálogo de Piper los modelos elegidos con su configuración. Mostrar origen y licencia de las voces. Verificar los ficheros antes de activarlos. No usar permisos de administrador.
- Reutilizar la relación de Claude con tmux. En Linux y WSL, vincular Codex con la única transcripción principal abierta para escritura por el proceso de su terminal, comprobando la creación de la sesión tmux y los metadatos de la transcripción. Como alternativa, usar el hook de Codex limitado al panel. Comprobar sesión, origen principal y ubicación válida de la transcripción. Invalidar al reiniciar. Nunca inferir por directorio o fecha. Si falta autorización del hook, explicar cómo recuperar la vinculación.
- Ampliar la API autenticada para consultar disponibilidad, instalar, probar y leer. Aceptar identificadores cerrados de voz y sesión. Validar origen, método, tamaño y parámetros. Entregar audio sin caché. Evitar comandos construidos con texto, pasar la prosa por entrada estándar y limitar tiempo y concurrencia.
- Distinguir turnos con un identificador estable. Al activar, tomar como referencia el último turno completado. Extraer prosa mediante el analizador Markdown existente y sintetizar por fragmentos para poder cancelar respuestas largas.
- Usar una cola en cada cliente y conservar solo las preferencias de voz, velocidad y volumen. La activación automática dura mientras la terminal siga abierta en ese panel.

## Risks / Trade-offs

- Una sesión anterior al hook puede no exponer sus archivos abiertos. Si no hay una asociación segura, no reproducir.
- La voz puede revelar información a personas cercanas. Mantener la lectura desactivada inicialmente y dar acceso directo a detenerla.
- La instalación descarga código y modelos. Limitar fuentes, versiones y destinos, y conservar la instalación operativa si una actualización falla.
- Con varias pestañas se podrían oír dos colas si se activa la lectura en ambas. Con Piper el servidor genera el audio. Con voces nativas de Edge la API autenticada devuelve un fragmento de prosa sin caché para que SpeechSynthesis lo envíe a Microsoft.
- WebView2 puede carecer de voces online. En ese caso el selector ofrece tres voces identificadas como voces del servidor. Solo una petición explícita de audio online con un identificador permitido activa `uvx` con `edge-tts` 7.4.2. El texto se entrega por entrada estándar y el MP3 se devuelve sin caché. Este cliente extraoficial depende de la disponibilidad del servicio de Microsoft. El cambio de motor cancela las lecturas y desactiva la lectura automática. No hay sustitución silenciosa de voces.
