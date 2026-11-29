# Añadir un proyecto

Aplica cuando la persona te pide que añadas un proyecto al harness (clonarlo o
moverlo a `<harness>/projects/<nombre>/`). El panel lo descubre solo por estar
en esa carpeta; estos pasos dejan el resto listo.

1. Clona o mueve el repositorio a `<harness>/projects/<nombre>/`, conservando su
   `.git`. Para un repositorio privado de GitHub, usa `gh repo clone`.
2. Rellena el **comando de arranque** del botón ▶ del panel (Ajustes ›
   Proyectos › «Comando de arranque»), sin pedir confirmación:
   - Archivo: `${XDG_CONFIG_HOME:-~/.config}/jdev-ai/panel.json`, clave
     `projects.<nombre>.run`, donde `<nombre>` es el nombre exacto de la
     carpeta. Si el archivo no existe, créalo solo con esa clave.
   - Dedúcelo del proyecto: el script de desarrollo de `package.json` con su
     gestor (`packageManager` o el lockfile), el README o la documentación de
     despliegue. Debe ser una sola línea de hasta 500 caracteres que, ejecutada
     tal cual en la shell desde la raíz del proyecto, arranque el entorno de
     desarrollo.
   - Si ya hay un valor, no lo sobrescribas. Si no puedes deducir un comando
     fiable, no lo inventes: pregunta.
   - Edita el JSON conservando el resto de claves (por ejemplo, con `node`,
     que el panel ya necesita; `jq` puede no estar instalado), escribiendo a un
     temporal y renombrándolo, y comprueba después que sigue siendo JSON
     válido. El panel lee el archivo en cada petición; la pestaña de Ajustes
     abierta muestra el valor al recargarla.
3. Instala las dependencias, sin pedir confirmación, con el gestor que indique
   el proyecto (`packageManager`, el lockfile o su documentación) y respetando
   el lockfile: por ejemplo, `npm ci`, `pnpm install --frozen-lockfile`,
   `yarn install --immutable` o `bun install --frozen-lockfile`. Si el proyecto
   no tiene lockfile, usa la instalación normal del gestor y avisa de que se ha
   generado uno. Si la instalación falla o necesita algo que no tienes (una
   versión de runtime, credenciales o variables de entorno), no lo improvises:
   informa del error y pregunta. Si el gestor bloquea scripts de instalación
   de alguna dependencia, no los apruebes por tu cuenta: comprueba con las
   validaciones del proyecto si funciona sin ellos e informa de cuáles son.
4. Si el proyecto no tiene `AGENTS.md`, propón crearlo a partir de su código y
   su documentación, con un `CLAUDE.md` que lo importe (`@AGENTS.md`).
5. Propón ignorar `/.agent/history/` en el Git del proyecto.
6. Si el proyecto tiene tareas programadas en el crontab o en `systemd --user`,
   propón declararlas en `.agent/jobs.yaml` para que el panel muestre su
   estado (contrato en [`scheduled-jobs.md`](scheduled-jobs.md)).

Los pasos 4, 5 y 6 escriben en el repositorio del proyecto: hazlos solo tras
confirmación y con commit solo si la persona lo pide.
