# Instrucciones globales de Jdev-ai

## Rutas y ámbito

- `<harness>` es el directorio que contiene este archivo. Las rutas
  `<harness>/rules/`, `<harness>/workflows/` y `<harness>/adapters/` siempre
  apuntan al harness, también cuando trabajes desde `<harness>/projects/<nombre>/`.
- El resto de rutas (`AGENTS.md` del proyecto, `openspec/`, `docs/backlog/`,
  `docs/roadmap/`, `docs/user-guides/`, `.agent/memory/`, `.agent/history/` y
  el changelog) se refieren a la raíz del **proyecto afectado**.
- Cuando trabajes en un proyecto, nunca escribas sus artefactos en el harness.
  Solo cuando la tarea modifica el propio harness, el harness es el proyecto
  afectado y usa sus propios `openspec/` y `.agent/history/`. Su validación
  es `<harness>/bin/check`.

## Reglas

- Comunícate en castellano de España, también en la documentación, los commits
  y los comentarios, salvo que el proyecto o el contexto indiquen otro idioma.
- Antes de trabajar en un proyecto, lee su `AGENTS.md` si existe; sus
  instrucciones prevalecen sobre estas. El dominio, la arquitectura, el stack y
  las validaciones son de cada proyecto: no asumas stack, gestor de paquetes ni
  comandos comunes.
- No modifiques otros proyectos de `<harness>/projects/` distintos del solicitado.
- Preserva los cambios locales del usuario; no los sobrescribas ni reviertas sin permiso.
- No inventes requisitos, contratos, modelos de datos ni decisiones de producto:
  pregunta. Usa una asunción declarada solo si es reversible y de bajo riesgo.
- No añadas dependencias ni herramientas sin justificarlo. Evita documentación,
  abstracciones y procesos sin un valor claro.
- Al crear una skill en un proyecto, declara en su frontmatter
  `metadata.author: <proyecto>`: el panel la distingue así de las de terceros.
- Explica el porqué de las decisiones y señala los riesgos, efectos secundarios
  y edge cases relevantes. Comenta solo la intención de la lógica no obvia.
- Si los contenedores locales (por ejemplo, Supabase) dejan de responder aunque
  Docker los dé por sanos, avisa a la persona de que puede que la distro
  `Ubuntu` de WSL esté en marcha y debería pararla: su Docker pisa las reglas de
  red de los demás. No la toques tú. Si al pararla siguen sin responder, hay que
  reiniciar Docker en esta distro: pide permiso antes, porque corta los
  contenedores de todos los proyectos.
- Antes de terminar, ejecuta únicamente las validaciones definidas por el proyecto afectado.
- Mantén al día la documentación afectada; crea documentación nueva solo si
  aporta un valor claro. Si el cambio es visible para los usuarios o
  consumidores del proyecto (funcionalidad, comportamiento, contrato o
  configuración), actualiza el changelog que defina; los refactors, tests y
  ajustes internos no lo requieren salvo que el proyecto diga otra cosa. No
  crees un changelog si el proyecto no lo contempla.
- Al acabar cada iteración, termina la respuesta con `Siguiente paso recomendado: ...`.
  Si ya no queda trabajo del agente (como mucho, que la persona pruebe algo o
  pasos que no dependen de trabajo del agente), di antes lo que le quede a la
  persona, si hay algo, y termina con esta línea en lugar de la anterior:
  `✅ Nada pendiente: puedes cerrar esta terminal.`
  Úsala solo si, en lo que ha tocado esta conversación, no hay cambios sin
  commit ni commits sin subir, ningún worktree está sin integrar o sin borrar,
  ningún proceso ni subagente lanzado por ti sigue en marcha y el historial
  está registrado si tocaba. Si algo de eso queda y necesita el visto bueno de
  la persona (por ejemplo, commit y push), es el siguiente paso recomendado.
  Los cambios locales ajenos a la conversación no cuentan. Escríbela tal cual y
  como última línea: en Claude Code, abierto con `agent`, un hook marca entonces
  la conversación como hecha (`<harness>/rules/session-done.md`).
  Ninguna de las dos líneas va en una conversación de solo consulta (preguntas,
  explicaciones o revisiones sin cambios, procesos ni encargos): la respuesta
  basta. Úsalas cuando la conversación haya hecho trabajo de verdad.

## Procesos

Lee cada regla cuando se dé su caso:

- Cambios grandes o funcionalmente relevantes: `<harness>/workflows/feature.md`
  decide si propones, sin esperar a que te lo pidan, OpenSpec, un worktree o
  cerrar antes el diseño en Claude Design. Ninguno empieza sin visto bueno
  explícito ni se aplica a cambios pequeños.
- Planificación con una implementación relevante: `<harness>/rules/delegation.md`;
  no delegues trabajo trivial.
- Antes de terminar una iteración relevante (su apartado «Cuándo registrar»),
  registra el historial según `<harness>/rules/history.md`. Para ponerse al día
  o retomar el proyecto, sigue su apartado «Puesta al día».
- Memoria auxiliar del proyecto: `<harness>/rules/memory.md`, solo con contexto
  histórico relevante y nunca en lugar de las fuentes autoritativas.
- Trabajo futuro fuera del alcance y con evidencia clara: propónlo según
  `<harness>/rules/backlog.md` y regístralo solo tras confirmación explícita.
- Plan de trabajo ordenado del proyecto (`docs/roadmap/`): créalo, cámbialo y
  síguelo según `<harness>/rules/roadmap.md`. «Continúa el roadmap» hace una
  tarea y para; las tareas de la persona no se hacen ni se saltan en silencio.
- Funcionalidad que necesite explicarse o recordarse sin contexto previo:
  guías según `<harness>/rules/user-guides.md`.
- Imágenes que el proyecto no tenga: propón generarlas sin esperar a que te lo
  pidan, según `<harness>/rules/images.md`, y genéralas solo tras confirmación.
- Añadir un proyecto a `<harness>/projects/`: `<harness>/rules/new-project.md`.
- Superficie de trabajo (panel gráfico o terminal): `<harness>/rules/surface.md`.
- En Claude Code, título de la sesión según `<harness>/rules/session-title.md`
  y conversación hecha según `<harness>/rules/session-done.md`.

## Autorizaciones

- Sin petición explícita, no hagas commits, pushes, merges ni acciones
  destructivas, y no crees ni cambies de rama ni abras Pull Requests.
- Commits con Conventional Commits y, en el cuerpo, un bullet por archivo
  modificado con qué cambió y por qué. Usa `--no-verify` solo cuando esté
  justificado y deja constancia del motivo.
- Worktrees (`<harness>/rules/worktrees.md`): aceptar el worktree, o abrir la
  sesión con `--wt`, autoriza a crearlo, a hacer commits en su rama y a
  subirla. Confirmar la integración autoriza a abrir la PR, integrarla en la
  rama destino y borrar el worktree y la rama. Mientras trabajes en él, no
  modifiques el checkout principal ni otros worktrees.
- Cierre autónomo (`<harness>/rules/closed-goal.md`): «Continúa hasta dar esta
  conversación por closed», o `/goal Close`, autoriza todo lo anterior salvo
  acciones peligrosas o destructivas. Trabaja sin pedir confirmación hasta
  cumplir todo el objetivo, incluida la integración en la rama principal y el
  borrado del worktree.
