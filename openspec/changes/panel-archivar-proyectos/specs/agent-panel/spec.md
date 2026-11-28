## ADDED Requirements

### Requirement: Archivar y eliminar proyectos

El menú contextual de la cabecera de cada proyecto de la barra lateral, salvo el harness, SHALL ofrecer «Archivar proyecto». Archivar un proyecto SHALL equivaler a ocultarlo en Ajustes: SHALL NOT modificar nada en el disco, SHALL NOT terminar sus sesiones y la casilla de Ajustes SHALL reflejarlo.

Los proyectos archivados SHALL aparecer en una sección «Proyectos archivados (N)» plegable al final de la barra lateral, plegada por defecto y oculta si está vacía. Su menú contextual SHALL ofrecer «Restaurar», que lo vuelve a mostrar en su sitio, y «Eliminar del disco…».

«Eliminar del disco…» SHALL estar disponible solo para proyectos archivados y nunca para el harness. Antes de borrar, el panel SHALL comprobar si se perdería trabajo y SHALL bloquear el borrado, enumerando los motivos, si el proyecto tiene cambios sin commit (incluidos los archivos sin seguimiento), entradas en el stash, commits que no están en ningún remoto, worktrees, sesiones del panel vivas o su comando de arranque en marcha, o si no se puede comprobar su estado. Si no hay bloqueos, SHALL pedir que la persona escriba el nombre del proyecto para confirmar.

El servidor SHALL repetir la comprobación al recibir la orden y SHALL borrar solo una carpeta que sea un repositorio y un hijo directo de `projects/`, sin seguir enlaces simbólicos. Después SHALL quitar los ajustes propios del proyecto. SHALL NOT borrar los transcripts de sus conversaciones.

#### Scenario: Archivar un proyecto

- **WHEN** la persona elige «Archivar proyecto» en la cabecera de un proyecto
- **THEN** el proyecto sale de la lista principal, aparece en «Proyectos archivados» y su carpeta sigue intacta

#### Scenario: Restaurar un proyecto

- **WHEN** la persona elige «Restaurar» en un proyecto archivado
- **THEN** vuelve a la lista principal en su orden y deja de estar oculto en Ajustes

#### Scenario: Eliminación bloqueada

- **WHEN** la persona elige «Eliminar del disco…» en un proyecto archivado con una rama con commits sin subir
- **THEN** el panel explica que no se puede eliminar, indica la rama y el número de commits y no ofrece borrar

#### Scenario: Eliminar un proyecto limpio

- **WHEN** la persona elige «Eliminar del disco…» en un proyecto archivado sin bloqueos y escribe su nombre
- **THEN** se borra su carpeta de `projects/`, el proyecto desaparece de la barra lateral y se quitan sus ajustes

#### Scenario: El estado cambia antes de confirmar

- **WHEN** entre la comprobación y la confirmación aparece un cambio sin commit en el proyecto
- **THEN** el servidor rechaza el borrado y el panel muestra el nuevo motivo

#### Scenario: Proyecto no archivado

- **WHEN** llega una orden de borrar un proyecto que no está archivado o el harness
- **THEN** el servidor la rechaza sin tocar el disco
