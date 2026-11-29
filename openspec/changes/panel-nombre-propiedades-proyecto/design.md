## Decisiones

- **El nombre visible vive en los ajustes del proyecto**, junto a monograma, color, archivado y comando de arranque. El servidor resuelve `name = ajuste ?? carpeta`, así el cliente, que ya pinta `project.name` en todas partes, lo aplica en todo el panel sin cambios en cada pantalla. El identificador (`id`) sigue siendo la carpeta y es lo único que se usa para enlazar, filtrar y borrar.
- **El monograma por defecto sigue saliendo de la carpeta**: renombrar no cambia la identidad visual del proyecto; quien quiera otro monograma lo cambia en Ajustes.
- **Validación como «Tu nombre»**: una línea de hasta 60 caracteres, sin caracteres de control. El servidor guarda el texto recortado; vacío o igual a la carpeta borra el ajuste.
- **Propiedades en una ruta propia** (`/info`) que solo lee Git (`--no-optional-locks`, con `GIT_CEILING_DIRECTORIES` para no subir al harness desde un `.git` roto). Funciona también con el harness. Se reutiliza el recuento de cambios y commits sin subir de la comprobación de borrado, sin cambiar su comportamiento.
- **Enlace web del remoto** solo si la URL es reconocible (`https://…`, `ssh://git@host/…` o `git@host:dueño/repo`); las credenciales de una URL https no se muestran.
