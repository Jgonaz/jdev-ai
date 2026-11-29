## ADDED Requirements

### Requirement: Nombre visible y propiedades de un proyecto

El menú contextual de la cabecera de cada proyecto de la barra lateral, harness incluido, SHALL mostrar arriba el nombre de la carpeta del repositorio como rótulo no seleccionable y, tras un separador, las opciones «Cambiar el nombre por el que se muestra…» y «Ver propiedades». En los proyectos que se pueden archivar, «Archivar proyecto» SHALL aparecer después, tras otro separador.

«Cambiar el nombre por el que se muestra…» SHALL abrir un diálogo para escribir un nombre de una línea, de hasta 60 caracteres y sin caracteres de control. El nombre SHALL guardarse en los ajustes del proyecto y SHALL sustituir al nombre de la carpeta en todo el panel. Un nombre vacío o igual al de la carpeta SHALL borrar el ajuste. Cambiar el nombre visible SHALL NOT modificar nada en el disco ni el identificador del proyecto, y la confirmación de «Eliminar del disco…» SHALL seguir pidiendo el nombre de la carpeta.

«Ver propiedades» SHALL abrir un diálogo con el nombre visible, la carpeta, la ruta, la rama actual, los worktrees, el comando de arranque, el remoto de Git, el último commit, el número de cambios sin commit y los commits sin subir. Consultar las propiedades SHALL NOT modificar el repositorio.

#### Scenario: Menú de la cabecera

- **WHEN** la persona hace clic derecho sobre la cabecera de un proyecto
- **THEN** el menú muestra el nombre de la carpeta como rótulo, un separador y las opciones «Cambiar el nombre por el que se muestra…» y «Ver propiedades»

#### Scenario: Cambiar el nombre visible

- **WHEN** la persona cambia el nombre visible de un proyecto a «Web cliente»
- **THEN** la barra lateral, las pestañas y el resto del panel muestran «Web cliente» y la carpeta no cambia

#### Scenario: Volver al nombre de la carpeta

- **WHEN** la persona deja vacío el nombre visible y guarda
- **THEN** el proyecto vuelve a mostrarse con el nombre de su carpeta

#### Scenario: Ver propiedades

- **WHEN** la persona elige «Ver propiedades» en un proyecto con remoto
- **THEN** el diálogo muestra su ruta, su rama, la URL del remoto, el último commit y si tiene cambios o commits sin subir
