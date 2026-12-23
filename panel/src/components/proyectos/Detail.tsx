import { useId, useRef } from 'react';
import type { CSSProperties } from 'react';
import { api, imageUrl, moveBacklogItem } from '../../api.ts';
import {
  STATE_LABELS,
  WARNING_TEXTS,
  allowedTargets,
  detailWithoutSummary,
  formatReadTime,
  headerText,
  resolveLocalPath,
  shortDate,
  visibleWarnings,
} from '../../lib/backlog.ts';
import { useBoardDetail } from '../../lib/useBoardDetail.ts';
import { useFocusTrap } from '../../lib/useFocusTrap.ts';
import type { BacklogDetail, BacklogItem, BacklogState, ProjectInfo } from '../../types.ts';
import { IconAlert, IconClose, IconDots, IconTerminal } from '../Icons.tsx';
import { Markdown } from '../Markdown.tsx';
import { DetailNotices, HeaderYaml, MoveMenu } from './DetailParts.tsx';
import { Tabs, tabPanelProps } from './Tabs.tsx';

const DISCARD_REMINDER = 'Recuerda documentar el motivo del descarte en el elemento (rules/backlog.md); puedes pedírselo al agente.';

const LEGACY_MOVE = 'Los elementos con formato antiguo o cabecera no válida no se pueden mover desde el panel: migra antes la cabecera al formato de rules/backlog.md.';

export function Detail(props: {
  project: ProjectInfo;
  itemId: string;
  /** Versión del elemento en la última lista, para avisar si ha cambiado en disco. */
  listItem: BacklogItem | undefined;
  /** Momento en que se cargó esa lista. */
  listStamp: number;
  /** Superpuesto al tablero (anchos estrechos y sin diálogo abierto): atrapa el foco. */
  overlay: boolean;
  style?: CSSProperties;
  onClose: () => void;
  onMoved: () => void;
  /** El elemento no existe (404): la pantalla quita el itemId de la URL. */
  onMissing: () => void;
  onWork: (item: BacklogDetail) => void;
}) {
  const { project, itemId } = props;
  const { detalle, error, pestana, setPestana, aviso, moviendo, descartado, titulo, cargar, mover, cambiado, movidoFuera } = useBoardDetail<
    BacklogDetail,
    BacklogState
  >({
    projectId: project.id,
    itemId,
    load: api.backlogItem,
    move: moveBacklogItem,
    listItem: props.listItem,
    listStamp: props.listStamp,
    stateLabels: STATE_LABELS,
    missingText: 'El elemento no existe o ya no está en el backlog.',
    conflictText: 'Ha cambiado mientras lo tenías abierto; te muestro la versión actual.',
    onMoved: props.onMoved,
    onMissing: props.onMissing,
  });
  const raiz = useRef<HTMLElement>(null);
  // Escape lo gestiona la pantalla (respeta menús y diálogos) y el foco vuelve a
  // la tarjeta al cerrar; aquí solo se mantiene Tab dentro del detalle.
  useFocusTrap(raiz, props.onClose, undefined, { active: props.overlay, closeOnEscape: false, restoreFocus: false, moveFocus: false });
  const idBase = useId();
  const idLegacy = useId();

  const legacy = detalle?.warnings.includes('legacy') ?? false;
  const cabecera = detalle ? headerText(detalle.source) : null;
  const resto = detalle ? detailWithoutSummary(detalle.body) : '';
  // Las imágenes relativas se resuelven en la carpeta del documento.
  const dirDoc = detalle ? `${project.path}/${detalle.path.replace(/\/[^/]*$/, '')}` : '';
  const imageHref = (src: string) => {
    const abs = project.path ? resolveLocalPath(dirDoc, src) : null;
    return abs ? imageUrl(abs) : null;
  };

  return (
    <aside className="ddet" aria-label="Detalle del elemento" ref={raiz} style={props.style}>
      <div className="ddet__head">
        <div className="ddet__idrow">
          <span className="ddet__id">{detalle?.id ?? itemId}</span>
          <button type="button" className="icon-btn ddet__close" aria-label="Cerrar detalle" onClick={props.onClose}>
            <IconClose />
          </button>
        </div>
        {detalle && (
          <>
            <h2 className="ddet__title" ref={titulo} tabIndex={-1}>
              {detalle.title}
            </h2>
            <ul className="ddet__chips" aria-label="Propiedades">
              <li className="ddet__chip">{STATE_LABELS[detalle.status]}</li>
              {detalle.type && <li className="ddet__chip">{detalle.type}</li>}
              {detalle.priority && <li className="ddet__chip">prioridad {detalle.priority}</li>}
              {detalle.created && <li className="ddet__chip ddet__chip--muted">creado {shortDate(detalle.created)}</li>}
              {legacy && <li className="ddet__chip ddet__chip--warn">formato antiguo</li>}
            </ul>
            <Tabs
              tabs={[
                { value: 'lectura', label: 'Lectura' },
                { value: 'fuente', label: 'Fuente .md' },
              ]}
              value={pestana}
              onChange={setPestana}
              label="Vista del elemento"
              idBase={idBase}
              className="ddet__tabs"
            />
          </>
        )}
      </div>

      <DetailNotices
        notice={aviso}
        changed={cambiado}
        movedTo={movidoFuera && props.listItem ? STATE_LABELS[props.listItem.status] : null}
        listed={props.listItem !== undefined}
        reminder={descartado && detalle?.status === 'discarded' ? DISCARD_REMINDER : null}
        onReload={() => cargar()}
      />

      {error && (
        <div className="ddet__body">
          <p className="ddet__error" role="alert">
            {error}
          </p>
        </div>
      )}
      {!detalle && !error && (
        <div className="ddet__body">
          <p className="ddet__loading">Cargando…</p>
        </div>
      )}

      {detalle && (
        <>
          <div className="ddet__body" {...tabPanelProps(idBase, pestana)} tabIndex={0}>
            {visibleWarnings(detalle.warnings).length > 0 && (
              <ul className="ddet__warnings">
                {visibleWarnings(detalle.warnings).map((w) => (
                  <li key={w} className="ddet__warning">
                    <IconAlert size={14} />
                    <span>{WARNING_TEXTS[w]}</span>
                  </li>
                ))}
              </ul>
            )}
            {pestana === 'fuente' ? (
              <pre className="ddet__source" aria-label={`Fuente de ${detalle.path}`}>
                {detalle.source}
              </pre>
            ) : (
              <>
                {detalle.summary && (
                  <section className="ddet__summary" aria-labelledby={`${idBase}-resumen`}>
                    <div className="ddet__summary-head">
                      <h3 id={`${idBase}-resumen`} className="ddet__h ddet__h--accent">
                        resumen
                      </h3>
                      <span className="ddet__read">{formatReadTime(detalle.readSeconds)}</span>
                    </div>
                    <Markdown source={detalle.summary} className="md--summary" imageHref={imageHref} />
                  </section>
                )}
                {cabecera !== null && (
                  <section className="ddet__section" aria-labelledby={`${idBase}-cabecera`}>
                    <h3 id={`${idBase}-cabecera`} className="ddet__h">
                      cabecera
                    </h3>
                    <HeaderYaml text={cabecera} />
                  </section>
                )}
                {resto !== '' && (
                  <details className="ddet__full" open>
                    <summary className="ddet__h">detalle completo</summary>
                    <Markdown source={resto} className="md--detail" imageHref={imageHref} />
                  </details>
                )}
                <p className="ddet__path">{detalle.path}</p>
              </>
            )}
          </div>

          <div className="ddet__actions">
            {legacy && (
              <p id={idLegacy} className="ddet__legacy-note">
                {LEGACY_MOVE}
              </p>
            )}
            {detalle.status === 'backlog' && (
              <button
                type="button"
                className="btn btn--lg ddet__promote"
                disabled={legacy || moviendo}
                aria-describedby={legacy ? idLegacy : undefined}
                onClick={() => void mover('todo')}
              >
                {moviendo ? 'Moviendo…' : 'Pasar a por hacer →'}
              </button>
            )}
            <button type="button" className="btn btn--accent btn--lg ddet__work" onClick={() => props.onWork(detalle)}>
              <IconTerminal size={14} />
              Trabajar en esto
            </button>
            <MoveMenu
              targets={allowedTargets(detalle.status)}
              labels={STATE_LABELS}
              disabled={legacy}
              busy={moviendo}
              onMove={(to) => void mover(to)}
              describedBy={idLegacy}
              disabledNote={LEGACY_MOVE}
              trigger={{ className: 'ddet__more', content: <IconDots />, label: 'Más acciones: mover a otro estado' }}
            />
          </div>
        </>
      )}
    </aside>
  );
}
