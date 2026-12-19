# panel-piper Specification

## Purpose
Escuchar respuestas de agentes desde el panel con síntesis local o voces online opcionales de Microsoft.
## Requirements
### Requirement: Preparar la voz desde Ajustes

El panel SHALL permitir instalar Piper y voces de castellano de España bajo petición, probar la voz elegida y guardar voz, velocidad y volumen en el dispositivo.

#### Scenario: Primer uso

- **WHEN** se abre el panel sin Piper
- **THEN** la lectura está desactivada, no se descarga nada y las terminales funcionan normalmente

#### Scenario: Instalación y prueba

- **WHEN** la persona solicita instalar el motor y una voz
- **THEN** se indica el progreso y al terminar se puede escuchar una frase de prueba sin acceder a una conversación

#### Scenario: Falta un requisito o falla una descarga

- **WHEN** no se puede preparar el motor o la voz
- **THEN** Ajustes explica el motivo y permite reintentar sin perder voces operativas

### Requirement: Seleccionar la respuesta de la terminal

El panel SHALL ofrecer lectura manual de la última respuesta final y lectura automática opcional de las nuevas respuestas finales de Claude Code y Codex por terminal.

#### Scenario: Dos sesiones del mismo proyecto

- **WHEN** se solicita la lectura manual en una de ellas
- **THEN** se reproduce solo su última respuesta completa, omitiendo comandos, bloques de código, rutas largas, formato Markdown y eventos de herramientas

#### Scenario: Activación durante una conversación

- **WHEN** se activa la lectura automática y llega una nueva respuesta final
- **THEN** se reproduce una vez sin repetir mensajes anteriores, avances ni intervenciones de subagentes

#### Scenario: Sin fuente fiable o sin texto legible

- **WHEN** la sesión no está vinculada o no hay contenido que leer
- **THEN** la lectura manual explica el motivo sin leer la pantalla ni recurrir a otra conversación

### Requirement: Reproducción controlada

El cliente SHALL mantener una cola de reproducción por panel con pausa, reanudación y parada.

#### Scenario: Respuestas simultáneas

- **WHEN** llegan dos respuestas mientras otra está en pausa
- **THEN** esperan a la reanudación y se escuchan en orden sin solaparse

#### Scenario: Cancelación

- **WHEN** se detiene la lectura de una terminal o se cierra esa sesión
- **THEN** se descarta su audio en curso y pendiente y la cola puede continuar con las demás

#### Scenario: El navegador bloquea el audio

- **WHEN** el navegador exige una interacción
- **THEN** el panel permite iniciar la reproducción manualmente

### Requirement: Síntesis local protegida

El servidor SHALL aplicar los controles de acceso del panel, limitar los recursos de síntesis y mantener la síntesis de Piper fuera de servicios externos y excluir el texto y el audio de los registros de diagnóstico.

#### Scenario: Lectura sin conexión exterior

- **WHEN** ya están instalados el motor y la voz y se pide una lectura
- **THEN** la síntesis funciona sin Internet y el audio solo se entrega al cliente autorizado sin caché persistente

#### Scenario: Solicitud manipulada

- **WHEN** se solicita una voz ajena al catálogo o se proporciona una ruta de transcripción arbitraria
- **THEN** el servidor rechaza la petición sin ejecutar programas ni leer esa ruta

### Requirement: Voces online opcionales en Edge

El panel SHALL conservar Piper como motor inicial y permitir elegir explícitamente una voz online de Microsoft para español de España, con aviso previo sobre el envío de texto.

#### Scenario: Lectura en Edge

- **WHEN** la persona elige una voz disponible y solicita una lectura
- **THEN** el cliente recibe la prosa filtrada por fragmentos sin caché y la reproduce mediante la voz elegida con los controles de la cola

#### Scenario: Motor no disponible o cambiado

- **WHEN** una voz desaparece o se cambia el motor
- **THEN** no se sustituye la voz automáticamente ni se transfieren lecturas pendientes al nuevo motor y se permite volver a Piper

### Requirement: Voces online en la aplicación de escritorio

El panel SHALL permitir elegir una voz online incluso cuando WebView2 no exponga voces de Microsoft, sin abrir el navegador.

#### Scenario: Escritorio sin catálogo del navegador

- **WHEN** la persona elige el motor online sin voces nativas disponibles
- **THEN** el panel explica que el servidor pedirá el audio a Microsoft y permite elegir Elvira, Álvaro o Ximena sin preseleccionar ninguna

#### Scenario: Reproducción a través del servidor

- **WHEN** se prueba una voz del servidor o se solicita una lectura con ella
- **THEN** el servidor autenticado sintetiza solo la frase fija o el fragmento filtrado del turno solicitado, devuelve MP3 sin caché y admite cancelación

