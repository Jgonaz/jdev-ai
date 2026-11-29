## Why

Los proyectos se acumulan en la barra lateral y su nombre es siempre el de la carpeta, que no siempre es el más claro. Tampoco hay un sitio donde consultar de un vistazo los datos de un repositorio (ruta, remoto, último commit o si tiene trabajo sin subir) sin abrir una terminal.

## What Changes

- El menú contextual de la cabecera de cada proyecto (clic derecho, tecla de menú o Mayús+F10) muestra arriba el **nombre del repositorio** (su carpeta) como rótulo no seleccionable y, tras un separador, **«Cambiar el nombre por el que se muestra…»** y **«Ver propiedades»**. «Archivar proyecto» sigue debajo, tras otro separador. El harness también tiene este menú, sin «Archivar».
- **Nombre visible**: un ajuste propio del proyecto (`name` en `projects.<id>` de los ajustes) que sustituye al nombre de la carpeta en todo el panel. Vacío o igual a la carpeta, se borra y vuelve al nombre de la carpeta. No renombra nada en el disco ni cambia el identificador.
- **Ver propiedades**: un diálogo con nombre visible, carpeta, ruta, rama, worktrees, comando de arranque, remoto de Git (con enlace web si se reconoce), último commit, cambios sin commit y commits sin subir.
- La confirmación de «Eliminar del disco…» sigue pidiendo el nombre de la **carpeta**, no el visible.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `agent-panel`: nombre visible y propiedades de un proyecto desde la barra lateral.

## Impact

- **Servidor del panel:** validación del nuevo campo `name` en los ajustes, `name` efectivo en la lista de proyectos y ruta `GET /api/projects/:id/info` (módulo `server/project-info.ts`), que reutiliza la consulta a Git de `project-removal.ts`.
- **Cliente:** rótulo y separadores en el menú contextual, diálogo de nombre y diálogo de propiedades.
- Sin dependencias nuevas.
- **Riesgos:** cualquier sitio que usara `project.name` como identificador dejaría de funcionar al renombrar; se revisan y pasan a `project.id` (en particular la confirmación del borrado).
