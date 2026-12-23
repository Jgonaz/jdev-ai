---
id: BL-20261222-2112-panel-pantalla-roadmap
title: "Pantalla Roadmap en el panel gráfico"
type: feature
status: done
priority: media
created: 2026-12-22
updated: 2026-12-23
refs:
  - "rules/roadmap.md"
  - "openspec/specs/project-roadmap/spec.md"
  - "panel/server/backlog.ts"
  - "panel/src/components/proyectos/Board.tsx"
  - "openspec/changes/archive/2026-12-23-panel-roadmap/"
  - "https://claude.ai/artifact/LZAM1DWtDmWKUV1piixLxv"
---

# Pantalla Roadmap en el panel gráfico

## Resumen

Los proyectos ya pueden tener un roadmap en `docs/roadmap/` (fases y tareas
ordenadas, con un archivo por tarea), pero el panel no lo muestra: hoy solo se
ve abriendo los archivos. Falta una pantalla Roadmap, hermana de Backlog, que
enseñe las tareas en columnas por estado, ordenadas por fase y posición, con
la siguiente tarea destacada y las que esperan a la persona bien visibles. Es
el segundo hito acordado al crear la convención; se dejó aparte para poder
usar antes el roadmap con los agentes. **Hecho el 2026-12-23**: la pantalla
existe con la disposición «plan por fases» y lo común con el backlog se
extrajo a un módulo compartido del servidor.

## Contexto

Al crear la convención (2026-12-22) se revisó cómo está hecho el backlog en el
panel. Se puede reutilizar tal cual el marco de pantalla de proyecto
(`ProjectSidebar`, `ProjectHeader`, `useProjectScreen`), el analizador de
cabeceras (`parseHeader`) y el patrón del vigilante de archivos
(`BacklogWatcher`). Lo demás tiene el backlog cableado:

- los estados y sus transiciones (`panel/server/backlog.ts`,
  `panel/src/lib/backlog.ts`, `panel/src/types.ts`);
- el prefijo `BL-` del identificador, también en las rutas
  (`panel/src/lib/route.ts`);
- el tablero y el detalle (`Board.tsx`, `Detail.tsx`), con columnas y botones
  fijos;
- el commit (`panel/server/backlog-commit.ts`): la ruta `docs/backlog` y el
  prefijo del mensaje.

El roadmap necesita además cosas que el backlog no tiene: orden por `phase` y
`order` en lugar de prioridad y fecha, las fases leídas de
`docs/roadmap/README.md`, la marca de «siguiente» según orden y dependencias,
el responsable (`agente` o `persona`), la ruta `#/roadmap/<proyecto>` y los
recuentos en Inicio.

## Próximo paso

Proponer un cambio OpenSpec sobre `agent-panel` y, como la pantalla añade
fases, orden y la marca de «siguiente», valorar un diseño previo en Claude
Design. Decidir antes si se extrae un módulo común para backlog y roadmap o se
duplica, y si el panel podrá reordenar tareas o solo moverlas de estado.

## Criterios de cierre

- El menú Proyectos tiene una pantalla Roadmap con las tareas por estado,
  ordenadas por fase y posición, y con la siguiente tarea destacada.
- Las tareas de la persona se distinguen de las del agente.
- El detalle de una tarea permite moverla de estado y abrir una sesión para
  trabajar en ella, como en el backlog.
- Inicio muestra el avance del roadmap de cada proyecto que lo tenga.

## Resultado

Implementada con el cambio OpenSpec `panel-roadmap` y el diseño
https://claude.ai/artifact/LZAM1DWtDmWKUV1piixLxv (disposición B). El panel
muestra el plan por fases, la siguiente tarea y las que esperan a la persona,
permite mover tareas y confirmar los cambios con commit, y enseña el avance en
Inicio. No crea, edita ni reordena tareas. QA hecho en el navegador, con las
pruebas mutables sobre un proyecto temporal.
