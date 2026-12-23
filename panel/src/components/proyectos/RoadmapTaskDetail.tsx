import { useId, useRef } from 'react';
import type { CSSProperties } from 'react';
import { api, imageUrl, moveRoadmapTask } from '../../api.ts';
import { detailWithoutSummary, formatReadTime, headerText, resolveLocalPath } from '../../lib/backlog.ts';
import { STATE_LABELS, WARNING_TEXTS, allowedTargets, canMarkDone, taskKind, withListData } from '../../lib/roadmap.ts';
import { projectHref } from '../../lib/route.ts';
import { useBoardDetail } from '../../lib/useBoardDetail.ts';
import { useFocusTrap } from '../../lib/useFocusTrap.ts';
import type { ProjectInfo, RoadmapDetail, RoadmapState, RoadmapTask } from '../../types.ts';
import { IconAlert, IconClose, IconTerminal } from '../Icons.tsx';
import { Markdown } from '../Markdown.tsx';
import { DetailNotices, HeaderYaml, MoveMenu } from './DetailParts.tsx';
import { TaskIcon } from './RoadmapPlan.tsx';
import { Tabs, tabPanelProps } from './Tabs.tsx';

const DISCARD_REMINDER = 'Recuerda documentar el motivo del descarte en la tarea (rules/roadmap.md); puedes pedírselo al agente.';

const INVALID_HEADER = 'La cabecera YAML de la tarea no es válida: corrígela antes de moverla desde el panel.';

/** «Depende de» y «Desbloquea»: cada tarea con su estado, su posición y su título, enlazada a su detalle. */
function Related(props: { title: string; ids: readonly string[]; all: ReadonlyMap<string, RoadmapTask>; project: string }) {
  const id = useId();
  if (props.ids.length === 0) return null;
  return (
    <section className="ddet__section" aria-labelledby={id}>
      <h3 id={id} className="ddet__h">
        {props.title}
      </h3>
      <ul className="rm-deps">
        {props.ids.map((dep) => {
          const t = props.all.get(dep);
          return (
            <li key={dep}>
              {t ? (
                <a className="rm-dep" href={projectHref('roadmap', props.project, t.id)}>
                  <TaskIcon kind={taskKind(t)} />
                  <span className="sr-only">{STATE_LABELS[t.status]}: </span>
                  <span className="rm-row__pos">{t.position ?? '—'}</span>
                  <span className="rm-dep__title">{t.title}</span>
                </a>
              ) : (
                <span className="rm-dep rm-dep--missing">
                  <IconAlert size={14} />
                  <span className="rm-dep__title">{dep} (no existe)</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function RoadmapTaskDetail(props: {
  project: ProjectInfo;
  taskId: string;
  /** Las tareas de la última lista, para las dependencias. */
  all: ReadonlyMap<string, RoadmapTask>;
  /** Momento en que se cargó esa lista. */
  listStamp: number;
  /** Superpuesto al plan (anchos estrechos y sin diálogo abierto): atrapa el foco. */
  overlay: boolean;
  style?: CSSProperties;
  onClose: () => void;
  onMoved: () => void;
  /** La tarea no existe (404): la pantalla la quita de la URL. */
  onMissing: () => void;
  onWork: (task: RoadmapDetail) => void;
}) {
  const { project, taskId, all } = props;
  const enLista = all.get(taskId);
  const { detalle, error, pestana, setPestana, aviso, moviendo, descartado, titulo, cargar, mover, listaPosterior, cambiado, movidoFuera } =
    useBoardDetail<RoadmapDetail, RoadmapState>({
      projectId: project.id,
      itemId: taskId,
      load: api.roadmapTask,
      move: moveRoadmapTask,
      listItem: enLista,
      listStamp: props.listStamp,
      stateLabels: STATE_LABELS,
      movedWord: 'Movida',
      missingText: 'La tarea no existe o ya no está en el roadmap.',
      conflictText: 'La tarea ha cambiado mientras la tenías abierta; te muestro la versión actual.',
      onMoved: props.onMoved,
      onMissing: props.onMissing,
    });
  const raiz = useRef<HTMLElement>(null);
  // Escape lo gestiona la pantalla y el foco vuelve a la fila al cerrar (ver Detail.tsx).
  useFocusTrap(raiz, props.onClose, undefined, { active: props.overlay, closeOnEscape: false, restoreFocus: false, moveFocus: false });
  const idBase = useId();
  const idCabecera = useId();

  const tarea = detalle ? withListData(detalle, enLista, listaPosterior) : null;
  const ilegible = tarea?.warnings.includes('invalid-yaml') ?? false;
  const marcar = tarea !== null && canMarkDone(tarea);
  const abierta = tarea?.status === 'todo' || tarea?.status === 'in-progress';
  const cabecera = tarea ? headerText(tarea.source) : null;
  const resto = tarea ? detailWithoutSummary(tarea.body) : '';
  // Las imágenes relativas se resuelven en la carpeta del documento.
  const dirDoc = tarea ? `${project.path}/${tarea.path.replace(/\/[^/]*$/, '')}` : '';
  const imageHref = (src: string) => {
    const abs = project.path ? resolveLocalPath(dirDoc, src) : null;
    return abs ? imageUrl(abs) : null;
  };

  const darPorHecha = () => {
    // El botón desaparece al moverla: el foco pasa al título para no perderse.
    titulo.current?.focus({ preventScroll: true });
    void mover('done');
  };

  return (
    <aside className="ddet" aria-label="Detalle de la tarea" ref={raiz} style={props.style}>
      <div className="ddet__head">
        <div className="ddet__idrow">
          <span className="ddet__id">{tarea?.id ?? taskId}</span>
          <button type="button" className="icon-btn ddet__close" aria-label="Cerrar detalle" onClick={props.onClose}>
            <IconClose />
          </button>
        </div>
        {tarea && (
          <>
            <h2 className="ddet__title" ref={titulo} tabIndex={-1}>
              {tarea.title}
            </h2>
            <ul className="ddet__chips" aria-label="Propiedades">
              <li className="ddet__chip">{STATE_LABELS[tarea.status]}</li>
              <li className="ddet__chip">{tarea.phase === null ? 'Sin fase' : `Fase ${tarea.phase}`}</li>
              {tarea.order !== null && <li className="ddet__chip">orden {tarea.order}</li>}
              {tarea.owner === 'persona' && <li className="ddet__chip ddet__chip--warn">la haces tú</li>}
              {tarea.owner === 'agente' && <li className="ddet__chip">la hace el agente</li>}
            </ul>
            <Tabs
              tabs={[
                { value: 'lectura', label: 'Lectura' },
                { value: 'fuente', label: 'Fuente .md' },
              ]}
              value={pestana}
              onChange={setPestana}
              label="Vista de la tarea"
              idBase={idBase}
              className="ddet__tabs"
            />
          </>
        )}
      </div>

      <DetailNotices
        notice={aviso}
        changed={cambiado}
        movedTo={movidoFuera && enLista ? STATE_LABELS[enLista.status] : null}
        listed={enLista !== undefined}
        reminder={descartado && tarea?.status === 'discarded' ? DISCARD_REMINDER : null}
        onReload={() => cargar()}
      />

      {error && (
        <div className="ddet__body">
          <p className="ddet__error" role="alert">
            {error}
          </p>
        </div>
      )}
      {!tarea && !error && (
        <div className="ddet__body">
          <p className="ddet__loading">Cargando…</p>
        </div>
      )}

      {tarea && (
        <>
          <div className="ddet__body" {...tabPanelProps(idBase, pestana)} tabIndex={0}>
            {tarea.isNext && tarea.owner === 'persona' && (
              <p className="ddet__notice ddet__notice--warn">Es la siguiente tarea del roadmap y te espera a ti: el agente no la hace ni la salta.</p>
            )}
            {tarea.warnings.length > 0 && (
              <ul className="ddet__warnings">
                {tarea.warnings.map((w) => (
                  <li key={w} className="ddet__warning">
                    <IconAlert size={14} />
                    <span>{WARNING_TEXTS[w]}</span>
                  </li>
                ))}
              </ul>
            )}
            {pestana === 'fuente' ? (
              <pre className="ddet__source" aria-label={`Fuente de ${tarea.path}`}>
                {tarea.source}
              </pre>
            ) : (
              <>
                {tarea.summary && (
                  <section className="ddet__summary" aria-labelledby={`${idBase}-resumen`}>
                    <div className="ddet__summary-head">
                      <h3 id={`${idBase}-resumen`} className="ddet__h ddet__h--accent">
                        resumen
                      </h3>
                      <span className="ddet__read">{formatReadTime(tarea.readSeconds)}</span>
                    </div>
                    <Markdown source={tarea.summary} className="md--summary" imageHref={imageHref} />
                  </section>
                )}
                <Related title="depende de" ids={tarea.dependsOn} all={all} project={project.id} />
                <Related title="desbloquea" ids={tarea.unblocks} all={all} project={project.id} />
                {resto !== '' && (
                  <details className="ddet__full" open>
                    <summary className="ddet__h">detalle completo</summary>
                    <Markdown source={resto} className="md--detail" imageHref={imageHref} />
                  </details>
                )}
                {cabecera !== null && (
                  <section className="ddet__section" aria-labelledby={`${idBase}-cabecera`}>
                    <h3 id={`${idBase}-cabecera`} className="ddet__h">
                      cabecera
                    </h3>
                    <HeaderYaml text={cabecera} />
                  </section>
                )}
                <p className="ddet__path">{tarea.path}</p>
              </>
            )}
          </div>

          <div className="ddet__actions">
            {ilegible && (
              <p id={idCabecera} className="ddet__legacy-note">
                {INVALID_HEADER}
              </p>
            )}
            {marcar && (
              <button type="button" className="btn btn--lg rm-primary rm-done" disabled={moviendo} onClick={darPorHecha}>
                {moviendo ? 'Moviendo…' : 'Marcar como hecha'}
              </button>
            )}
            {abierta && (
              <button type="button" className={`btn btn--lg rm-work ${marcar ? 'btn--ghost' : 'rm-primary'}`} onClick={() => props.onWork(tarea)}>
                <IconTerminal size={14} />
                Trabajar en esto
              </button>
            )}
            <MoveMenu
              className="rm-move"
              targets={allowedTargets(tarea.status)}
              labels={STATE_LABELS}
              disabled={ilegible}
              busy={moviendo}
              onMove={(to) => void mover(to)}
              describedBy={idCabecera}
              disabledNote={INVALID_HEADER}
              trigger={{ className: 'btn btn--ghost btn--lg', content: 'Mover a…' }}
            />
          </div>
        </>
      )}
    </aside>
  );
}
