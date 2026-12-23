# Roadmap del proyecto

El roadmap es el plan de trabajo ordenado de un proyecto: qué se va a construir,
en qué orden y quién hace cada paso. Sirve para arrancar un proyecto desde cero,
para una feature grande y para una continuación larga. Es documentación
compartida y versionada del proyecto; el agente lo sigue tarea a tarea.

## Qué va en el roadmap y qué no

- **Roadmap**: trabajo planificado de antemano y ordenado. Cada tarea es un
  entregable verificable de una o pocas sesiones.
- **Backlog** ([`backlog.md`](backlog.md)): lo que aparece sin planear. El
  trabajo que surja durante una tarea y quede fuera de su alcance se propone
  para el backlog; entra en el roadmap solo si la persona lo decide, y entonces
  la tarea lo enlaza en `refs` sin copiarlo.
- **OpenSpec**: los requisitos y los pasos de detalle de una tarea viven en los
  artefactos de su cambio. La tarea del roadmap lo enlaza en `refs`.
- **Historial**: cómo terminó una iteración. Con un roadmap abierto, su
  «Continuación recomendada» nombra la siguiente tarea por su identificador.

No conviertas en tareas los pasos internos de una implementación ni dupliques
en el roadmap lo que ya tenga una fuente autoritativa.

## Ubicación y estructura

Cada proyecto tiene como mucho un roadmap, dividido en fases, en su propio
repositorio Git (nunca en el del harness):

```text
docs/roadmap/
├── README.md      objetivo del roadmap y fases en orden
├── todo/          planificado
├── in-progress/
├── done/
└── discarded/
```

Una feature nueva o una continuación larga en un proyecto que ya tiene roadmap
se añade como fase nueva, no como otro roadmap.

`README.md` explica en pocas líneas el objetivo del roadmap y lista las fases
en orden, cada una con este formato:

```markdown
### Fase 1 · Nombre de la fase

Objetivo de la fase en una o dos frases.

**Criterio de salida:** cómo sabremos que la fase está terminada.
```

Cada tarea vive en un archivo Markdown independiente dentro de una sola carpeta
de estado. La carpeta es la fuente de verdad del estado: si el campo `status`
no coincide con ella, manda la carpeta; corrige `status` y avisa a la persona.

Transiciones:

- `todo` → `in-progress` al empezar a trabajar en la tarea.
- `in-progress` → `done` cuando se cumplen sus criterios de hecho.
- `todo` → `done` solo en una tarea de la persona, cuando ella confirma que
  está resuelta (se lo dice al agente o la marca como hecha en el panel).
- `in-progress` → `todo` si se aparca sin terminar; anota en la tarea lo hecho.
- `todo` o `in-progress` → `discarded` por decisión de la persona, con el
  motivo en la tarea.

## Formato de las tareas

El nombre sigue el patrón del backlog, con otro prefijo:

```text
RM-YYYYMMDD-HHMM-slug.md
```

El identificador es estable: no cambia al mover la tarea de estado, de fase ni
de posición. Si ya existe el mismo nombre, añade un sufijo breve.

```markdown
---
id: RM-YYYYMMDD-HHMM-slug
title: Título breve
phase: 1
order: 10
status: todo
owner: agente
depends_on:
  - RM-YYYYMMDD-HHMM-otra-tarea
created: YYYY-MM-DD
updated: YYYY-MM-DD
refs:
  - cambio OpenSpec, elemento del backlog, diseño, commit o PR
---

# Título breve

## Resumen

Un único párrafo para la persona, en lenguaje llano: qué entrega la tarea y
por qué va en este punto del plan.

## Alcance

Qué incluye y qué queda fuera.

## Criterios de hecho

Cómo sabremos que la tarea está terminada.

## Resultado

Se añade al cerrar: qué quedó hecho y qué cambió respecto a lo previsto.
```

Reglas de la cabecera:

- Todas las claves son obligatorias salvo `depends_on` y `refs`, que son listas
  y se omiten si están vacías. La cabecera es plana: valores simples y listas
  de textos, sin mapas anidados.
- `id` coincide con el nombre del archivo sin `.md`, y `title`, con el título
  `#` del documento.
- `phase` es el número de una fase del `README.md`.
- `order` es un entero que fija la posición dentro de la fase. Usa huecos de 10
  (10, 20, 30…) para poder insertar una tarea tocando un solo archivo. No se
  repite dentro de una fase.
- `status` es el nombre de la carpeta: `todo`, `in-progress`, `done` o
  `discarded`.
- `owner` es `agente` o `persona`. Es `persona` cuando solo ella puede hacerla:
  una decisión, una compra, una cuenta o una prueba manual.
- `depends_on` lista los identificadores de las tareas que deben estar en
  `done` antes de empezar esta.
- Las fechas van en formato `YYYY-MM-DD`. Actualiza `updated` cada vez que
  cambie el contenido, el estado o la posición.

No incluyas secretos, credenciales ni datos personales innecesarios.

## Crear y cambiar el plan

El plan es de la persona. El agente lo crea o lo modifica solo cuando ella lo
pide o lo confirma de forma explícita:

1. Lee las fuentes del proyecto (`AGENTS.md`, documentación, OpenSpec, backlog
   en `todo` y la conversación).
2. Propone en la conversación las fases y las tareas en orden, con quién hace
   cada una y de qué depende.
3. Escribe los archivos solo después de la confirmación.

Al planificar:

- **No inventes decisiones.** Una decisión de producto, de alcance o de
  arquitectura que esté pendiente se planifica como tarea con `owner: persona`,
  y las tareas afectadas dependen de ella.
- **Detalle progresivo.** Desglosa las fases próximas en tareas de una o pocas
  sesiones. Las lejanas pueden quedar como tareas gruesas, marcadas como
  pendientes de desglosar, que se concretan con la persona al llegar.
- **Tareas verificables.** Cada una entrega algo que se puede comprobar. Ni
  micropasos ni epopeyas sin criterio de hecho.

Insertar, reordenar, desglosar o descartar tareas y fases es decisión de la
persona. Si el plan se desvía de la realidad (una tarea ya no hace falta, falta
un paso previo), proponlo y espera su confirmación. Para reordenar cambia
`order` o `phase`, nunca el nombre del archivo.

Puedes proponer crear un roadmap, una sola vez y sin escribir nada, al arrancar
un proyecto desde cero o un trabajo que vaya a ocupar muchas sesiones. Si la
persona lo rechaza, no lo repitas en ese trabajo.

## Seguir el roadmap

Cuando la persona pida continuar el roadmap («continúa el roadmap», «siguiente
tarea»):

1. **Determina la tarea.** Si hay una en `in-progress`, retómala. Si no, es la
   primera de `todo` por `phase` y, dentro de la fase, por `order`, entre las
   que tienen todas sus dependencias en `done`.
2. **Comprueba que nadie la tiene.** Si el proyecto tiene worktrees abiertos,
   mira que ninguno la tenga ya en `in-progress`: el cambio de estado viaja con
   la rama y el checkout principal no lo ve hasta integrarla.
3. **Si es de la persona, no la hagas.** Explica qué necesitas de ella y, si
   hay otra tarea no bloqueada, propónla sin empezarla. No la saltes en
   silencio ni la des por resuelta. Muévela a `done` solo cuando la persona
   confirme que está hecha.
4. **Empieza.** Mueve la tarea a `in-progress` y actualiza `status` y `updated`.
5. **Trabaja como siempre.** Aplica [`workflows/feature.md`](../workflows/feature.md)
   y las autorizaciones de `AGENTS.md`. El roadmap no autoriza commits, OpenSpec,
   worktrees, diseño ni QA: se proponen y se confirman igual que en cualquier
   otro trabajo.
6. **Cierra.** Cuando se cumplan los criterios de hecho, mueve la tarea a
   `done`, añade `## Resultado` y registra en `refs` el commit, la PR, el
   cambio OpenSpec o el diseño. Si falta algún criterio, déjala en
   `in-progress` e indica qué falta.
7. **Para e informa.** Di qué quedó hecho, si se ha completado una fase y cuál
   es la siguiente tarea, por su identificador.

Una petición, una tarea. Encadena varias solo si la persona pide un tramo
concreto («hasta terminar la fase 1»), y aun así detente al llegar a una tarea
suya, a un fallo o al final del tramo.

En cada movimiento usa `git mv` si el archivo está en seguimiento. Los cambios
del roadmap se incluyen en el commit del trabajo cuando la persona lo autorice;
mover una tarea no autoriza un commit.

Mientras el roadmap tenga tareas abiertas, el «Siguiente paso recomendado» del
final de cada iteración nombra la siguiente tarea, salvo que haya algo más
urgente.

## Consultar el roadmap

Cuando la persona pida ver el roadmap, muestra las fases con su avance, la
tarea en curso, la siguiente y las que esperan a la persona. No cargues las
tareas de `done` y `discarded` salvo que haga falta.
