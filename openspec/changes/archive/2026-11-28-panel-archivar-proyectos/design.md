## Contexto

`server/projects.ts` lista los repositorios directos de `projects/` y aplica los ajustes de cada uno (`Settings.projects[id]`: `mono`, `color`, `visible`, `run`). La barra lateral (`lib/sidebarGroups.ts`) solo crea grupos para los proyectos con `visible`. `projects-watch.ts` ya hace que un proyecto borrado del disco desaparezca sin recargar. Las conversaciones ya tienen un patrón «Archivar → Archivadas (N) → Eliminar definitivamente…», que seguimos aquí.

## Decisiones

### Archivar = ocultar

No se crea una lista nueva: archivar pone `visible: false` y restaurar lo vuelve a poner a `true`, con el mismo `PUT` de ajustes que usa Ajustes. Así se conservan sin cambios todos los comportamientos que ya dependen de la visibilidad: las sesiones que esperan cuentan con la nota «proyecto oculto», el proyecto no tiene tarjeta en Inicio y no aparece en Cambios por defecto. En la barra lateral se usa el término «archivado». La casilla de Ajustes se mantiene.

Si el proyecto archivado tiene sesiones vivas, siguen en «Archivadas» o en «Te espera» como hasta ahora con los proyectos ocultos. No se terminan.

### Menú contextual de la cabecera

La cabecera de cada grupo gana un menú contextual (clic derecho y teclado, con el `ContextMenu` existente) con «Archivar proyecto». El harness no lo ofrece: es el proyecto en el que vive el panel y no tiene sentido apartarlo.

### Sección «Proyectos archivados»

Va debajo de «Archivadas», con el componente `Disclosure`, plegada por defecto y oculta si está vacía. Cada fila muestra el monograma, el color y el nombre. Menú contextual: «Restaurar» y «Eliminar del disco…».

### Comprobación previa (`GET /api/projects/:id/removal-check`)

Devuelve `{ ok: boolean, blockers: Blocker[] }`, con cada bloqueo tipado para que el cliente lo redacte:

| Bloqueo | Cómo se detecta |
|---|---|
| `dirty` (n archivos) | `git status --porcelain` (incluye sin seguimiento, no los ignorados) |
| `stash` (n entradas) | `git stash list` |
| `unpushed` (rama, n commits) | `git rev-list --count <rama> --not --remotes` para cada rama local |
| `no-remote` (n commits) | sin remotos y con commits |
| `worktrees` (nombres) | subcarpetas de `projects/<id>.worktrees/` |
| `sessions` (n) | sesiones del panel vivas con ese proyecto |
| `running` | su comando de arranque está en marcha |
| `not-archived` / `harness` | precondiciones |

Si git falla (repositorio corrupto), se bloquea con `git-error` en lugar de suponer que está limpio.

### Borrado (`DELETE /api/projects/:id`, cuerpo `{ confirm: "<id>" }`)

1. `confirm` debe coincidir exactamente con el id.
2. El id debe ser un nombre de carpeta simple (sin `/`, `..` ni que empiece por `.`); `lstat` debe dar un directorio real (no un enlace simbólico) directamente dentro de `projects/` y con `.git`.
3. Se repite la comprobación completa. Si aparece algún bloqueo, responde 409 con la lista.
4. `fs.rm(ruta, { recursive: true })`; si queda vacía, también la carpeta `projects/<id>.worktrees/`.
5. Se quita `Settings.projects[id]`, para que un repositorio clonado después con el mismo nombre empiece limpio.

La respuesta se envía cuando termina el borrado. El watcher actualiza la lista de proyectos para todos los clientes.

### Diálogo

- Con bloqueos: título «No se puede eliminar <proyecto>», la lista de motivos en lenguaje natural (p. ej. «3 archivos sin commit», «La rama feat/x tiene 2 commits sin subir», «Worktree typescript-7 abierto») y solo un botón «Cerrar».
- Sin bloqueos: aviso de que se borrará `projects/<proyecto>/` del disco y no se puede deshacer, una línea sobre los archivos ignorados por Git, un campo para escribir el nombre y el botón «Eliminar», en estilo de peligro y desactivado hasta que el nombre coincida.

### Archivos ignorados por Git

`.env`, bases de datos locales y similares no cuentan como trabajo sin guardar. El diálogo los avisa de forma genérica, sin bloquear ni enumerarlos (decidido en la revisión). Se descartó enumerar los `.env*` ignorados: añade complejidad para un aviso que ya cubre la línea genérica.

## Alternativas descartadas

- **Papelera** en lugar de borrar: añade una carpeta que también se acumula y hay que vaciar. Con el bloqueo, lo que se borra ya está respaldado en el remoto.
- **Lista de archivados aparte de `visible`:** duplicaría el concepto y obligaría a revisar cada sitio que filtra por visibilidad.
