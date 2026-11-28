## 0. Proceso

- [x] 0.1 Revisión del cambio OpenSpec con la persona

## 1. Servidor del panel

- [x] 1.1 `server/project-removal.ts`: comprobación de bloqueos (status, stash, commits sin remoto, sin remoto, worktrees, sesiones, arranque, archivado, harness), con pruebas sobre repositorios temporales
- [x] 1.2 Borrado seguro: validación del id y de la ruta (sin enlaces simbólicos ni `..`), nueva comprobación, borrado y limpieza de los ajustes del proyecto, con pruebas
- [x] 1.3 Rutas `GET /api/projects/:id/removal-check` y `DELETE /api/projects/:id`, con pruebas de la API (incluidos 409 y la confirmación incorrecta)

## 2. Cliente

- [x] 2.1 Menú contextual en la cabecera de los proyectos con «Archivar proyecto» (no en el harness)
- [x] 2.2 Sección plegable «Proyectos archivados (N)» con «Restaurar» y «Eliminar del disco…»
- [x] 2.3 Diálogo de eliminación: lista de bloqueos o confirmación escribiendo el nombre
- [x] 2.4 Pruebas de la lógica del cliente (agrupación de archivados y textos de los bloqueos)

## 3. Cierre

- [ ] 3.1 Prueba en el panel: archivar, restaurar, intento bloqueado y borrado de un repositorio de prueba
- [x] 3.2 Documentación del panel
- [x] 3.3 `bin/check` y validaciones del panel
