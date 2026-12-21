## Context

`sessions.ts` restringe Chat a Claude y `follow.ts` interpreta y valida transcripciones de Claude. El envío y las tarjetas interactivas también dependen de su TUI. En cambio, `voice-turns.ts` ya resuelve la conversación principal de Codex a partir del proceso de la terminal en Linux y de la referencia escrita por `codex-voice-hook.ts`.

La motivación y el alcance están en `proposal.md`. Se trabaja sobre el propio harness: no se propone un worktree de `projects/` ni un rediseño visual.

## Goals / Non-Goals

- Reutilizar el modelo de mensajes y herramientas del Chat y su lectura incremental, separando las particularidades del proveedor en el servidor.
- Conservar los límites de tamaño, validación de rutas y aislamiento entre sesiones.
- No interpretar eventos de razonamiento, instrucciones de sistema o de desarrollador como mensajes públicos del agente.
- No introducir un segundo agente ni sustituir la sesión interactiva por un proceso de ejecución independiente.
- No ampliar las funciones del mapa o del seguimiento de subagentes por el mero hecho de habilitar Chat.

## Decisions

### 1. Compartir la resolución de la conversación Codex

Extraer la asociación reutilizable de `voice-turns.ts`, manteniendo su uso para voz. Comprobar la identidad de la sesión de tmux y la conversación principal, su raíz configurada y la validez de la referencia. No elegir archivos por fecha o solo por directorio de trabajo: varias terminales pueden trabajar en el mismo proyecto. Una asociación ausente o ambigua desactiva Chat con un motivo comprensible.

El mecanismo existente de hooks y la inspección del proceso en Linux son puntos de partida, no una garantía de cobertura de todas las versiones. Las sesiones antiguas solo se habilitan cuando pueda demostrarse su asociación. No se exige reabrir una sesión que ya se pueda resolver.

### 2. Adaptador de lectura Codex sobre el contrato del Chat

Leer el JSONL por bloques con cursor y normalizar únicamente mensajes públicos, llamadas a herramientas y sus resultados. Elegir una representación canónica cuando Codex repita el mismo mensaje en varios tipos de evento. Correlacionar llamadas y resultados por su identificador, no por proximidad.

Conservar los controles de archivo regular, propietario y ruta real dentro de la raíz permitida del proveedor. No ampliar la raíz de Claude para aceptar Codex. Gestionar líneas incompletas, eventos desconocidos, truncados y cambios de conversación sin mezclar historiales. Reutilizar los contratos de eventos existentes cuando representen fielmente los datos; cualquier ampliación incompatible requiere revisión previa.

Alternativa descartada: interpretar la pantalla de la terminal como fuente del historial. Su contenido visible es parcial y no conserva la estructura de mensajes y herramientas.

### 3. Envío específico para Codex

Usar la terminal de tmux existente, con exclusión de envíos simultáneos y comprobación de su identidad y estado inmediatamente antes de escribir. Reconocer de forma explícita los estados de entrada compatibles de Codex; ante permiso, pregunta, menú o pantalla no reconocida, no pulsar teclas y ofrecer Terminal. No reutilizar los reconocedores de Claude para inferir el estado de Codex.

El éxito de la API significa entrega confirmada al agente; si no puede confirmarse, informar de la incertidumbre sin reenvíos ciegos que dupliquen mensajes. Los comandos con barra de Codex se derivan a Terminal en esta primera versión; `/btw` conserva su tratamiento especial exclusivamente en Claude.

### 4. Misma interfaz y capacidades por agente

Mantener el conmutador, búsqueda, mensajes, herramientas plegadas y compositor actuales. Ajustar disponibilidad, avisos y sondeo de preguntas para que Codex no entre en los flujos de tarjetas de Claude. El mapa y el seguimiento de subagentes mantienen sus restricciones actuales.

## Risks / Trade-offs

- Cambios del formato JSONL o de la TUI de Codex → muestras mínimas reproducibles y pruebas de formatos y pantallas; ante estado desconocido, derivar a Terminal.
- Asociación con una sesión antigua o con un subagente → validar identidad y conversación principal, rechazar referencias ambiguas y probar dos terminales del mismo proyecto.
- Mensajes repetidos o resultados desordenados → selección de eventos canónicos y correlación por identificador, con pruebas entre bloques de lectura.
- Texto escrito en un permiso o menú → comprobación previa y rechazo conservador; las interacciones se completan en Terminal.
- Regresión de voz o de Claude al extraer código compartido → mantener sus pruebas y añadir cobertura del uso compartido del resolvedor.
- Menor comodidad para comandos y permisos de Codex → aviso y acceso directo a Terminal, manteniendo disponible la lectura del Chat.

## Migration Plan

No se migran ni reescriben transcripciones. Al publicar, reiniciar el servidor del panel para cargar el adaptador. Las sesiones se evalúan según la asociación que pueda acreditarse; las que aún no tengan datos muestran el motivo. Documentar la necesidad de reabrir únicamente las sesiones que no puedan asociarse por los mecanismos disponibles.

Para revertir, restaurar la versión anterior del panel; las conversaciones y las terminales no dependen de datos nuevos persistidos por Chat.
