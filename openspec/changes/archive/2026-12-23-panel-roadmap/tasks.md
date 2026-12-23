## 1. Diseño

- [x] 1.1 La persona elige la disposición del tablero (A, B o C) en https://claude.ai/artifact/LZAM1DWtDmWKUV1piixLxv: elegida la B, plan por fases
- [x] 1.2 Ajustar el diseño y el requisito de la pantalla Roadmap a la disposición elegida

## 2. Servidor: extraer lo común (solo refactor)

- [x] 2.1 Crear el módulo compartido con el análisis de la cabecera, la lectura de carpetas de estado, el almacén con movimiento por etag y el vigilante, parametrizado por carpeta, patrón de identificador, estados y transiciones
- [x] 2.2 Hacer que `backlog.ts` use el módulo conservando sus exportaciones y su comportamiento
- [x] 2.3 Parametrizar `backlog-commit.ts` con la carpeta, el prefijo del mensaje y los verbos por estado
- [x] 2.4 Comprobar que los tests del backlog pasan sin modificarlos (`backlog.test.ts`, `backlog-commit.test.ts`, `projects-api.test.ts`, `overview.test.ts`)

## 3. Servidor: roadmap

- [x] 3.1 `roadmap.ts`: configuración del tablero, análisis de la tarea (`phase`, `order`, `owner`, `depends_on`), lectura de las fases del `README.md` y avisos de datos incorrectos
- [x] 3.2 Función pura que ordena las tareas y calcula cuáles están listas, a cuáles esperan, la siguiente y las que esperan a la persona, con tests (dependencias inexistentes y ciclos incluidos)
- [x] 3.3 Endpoints `GET /roadmap`, `GET /roadmap/:tarea`, `POST /roadmap/:tarea/move`, `GET /roadmap/commit-preview` y `POST /roadmap/commit`, con tests
- [x] 3.4 Vigilante de `docs/roadmap/` y evento WebSocket `roadmap`
- [x] 3.5 Avance del roadmap y actividad en `overview.ts`, con tests

## 4. Cliente

- [x] 4.1 Tipos, API, ruta `#/roadmap/<proyecto>[/<tarea>]` y sexta pantalla en el menú Proyectos, con tests de rutas
- [x] 4.2 `lib/roadmap.ts`: etiquetas, agrupación por fase, prompts de «Trabajar en esto» y «Continuar el roadmap», con tests
- [x] 4.3 Pantalla Roadmap con el plan por fases, el filtro (todas, pendientes, te esperan), el resumen de avance y el estado vacío con «Crear el roadmap con un agente»
- [x] 4.4 Detalle de la tarea: propiedades, dependencias, tareas que desbloquea, «Marcar como hecha», «Mover a…» y «Trabajar en esto»
- [x] 4.5 Diálogo de commit parametrizado para `docs/roadmap/`
- [x] 4.6 Avance del roadmap y acceso en las tarjetas de Inicio
- [x] 4.7 Estilos en los seis temas, con el contraste comprobado

## 5. Documentación y cierre

- [x] 5.1 Actualizar `README.md` y `README.en.md` (menú Proyectos, pantalla Roadmap, Inicio) y precisar en `rules/roadmap.md` que la persona puede dar por hecha una tarea suya desde `todo`
- [x] 5.2 Ejecutar `bin/check` y `openspec validate panel-roadmap --strict`
- [x] 5.3 QA en el navegador contra el diseño aprobado, con el roadmap de ComoTeVeLaIA, si la persona da el visto bueno
- [x] 5.4 Mover `BL-20261222-2112-panel-pantalla-roadmap` a `done`, archivar el cambio OpenSpec y registrar el historial
