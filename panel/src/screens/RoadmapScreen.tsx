import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { api } from '../api.ts';
import { ResizeHandle } from '../components/ResizeHandle.tsx';
import { useRadioGroup } from '../components/useRadioGroup.ts';
import { CommitDialog } from '../components/proyectos/CommitDialog.tsx';
import { ProjectHeader, ProjectSidebar, ProjectsEmpty, useSidebarWidth } from '../components/proyectos/ProjectSidebar.tsx';
import { ProgressBar, RoadmapPlan } from '../components/proyectos/RoadmapPlan.tsx';
import { RoadmapTaskDetail } from '../components/proyectos/RoadmapTaskDetail.tsx';
import type { PanelLimits } from '../lib/panelWidth.ts';
import {
  CONTINUE_PROMPT,
  CREATE_PROMPT,
  FILTERS,
  buildPlan,
  byId,
  currentPhase,
  isComplete,
  pendingLabel,
  progressText,
  waitingLabel,
  workPrompt,
} from '../lib/roadmap.ts';
import type { RoadmapFilter } from '../lib/roadmap.ts';
import { projectHref } from '../lib/route.ts';
import { useMediaQuery } from '../lib/useMediaQuery.ts';
import { usePanelWidth } from '../lib/usePanelWidth.ts';
import { useProjectScreen } from '../lib/useProjectScreen.ts';
import { useSessions } from '../state/SessionsContext.tsx';
import { useWorkspace } from '../state/WorkspaceContext.tsx';
import type { RoadmapDetail, RoadmapList } from '../types.ts';

const POLL_MS = 30_000;
/** Igual que la media query del CSS en la que el detalle se superpone al plan. */
const OVERLAY_QUERY = '(max-width: 1099.98px)';

/** El mismo ancho guardado que el detalle del backlog. */
const DETAIL_LIMITS: PanelLimits = { min: 320, max: 760, default: 440 };

type Lista = { data: RoadmapList | null; error: string | null; stamp: number };

const NOTHING_TEXTS: Record<RoadmapFilter, string> = {
  all: 'Todavía no hay tareas en el roadmap.',
  pending: 'No queda ninguna tarea pendiente.',
  waiting: 'Ninguna tarea te espera ahora.',
};

/** Pantalla Roadmap: el plan por fases de `docs/roadmap/` del proyecto, con el detalle de cada tarea. */
export function RoadmapScreen(props: {
  project: string | null;
  item: string | null;
  /** Corrige el hash sin añadir una entrada al historial. */
  onReplaceHash: (hash: string) => void;
}) {
  const { onRoadmapChange } = useSessions();
  const { openDialog, dialogOpen } = useWorkspace();
  const { projects, visibles, ids, actual, loaded } = useProjectScreen('roadmap', { project: props.project, item: props.item }, props.onReplaceHash);
  const actualId = actual?.id ?? null;
  const tareaPedida = actual && props.project === actual.id ? props.item : null;
  // Tarea inexistente: su error se sigue mostrando aunque la URL ya no la lleve.
  const [perdida, setPerdida] = useState<{ project: string; item: string } | null>(null);
  const perdidaAqui = !tareaPedida && perdida && perdida.project === actualId ? perdida.item : null;
  const tarea = tareaPedida ?? perdidaAqui;
  const superpuesto = useMediaQuery(OVERLAY_QUERY);

  const [listas, setListas] = useState<Record<string, Lista>>({});
  const sidebar = useSidebarWidth();
  const anchoDetalle = usePanelWidth('proyectos-detalle', DETAIL_LIMITS);
  const [filtro, setFiltro] = useState<RoadmapFilter>('all');
  // Proyecto cuyo diálogo «Confirmar cambios» está abierto.
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const seqs = useRef<Record<string, number>>({});
  const raiz = useRef<HTMLDivElement>(null);
  const grupoFiltro = useRadioGroup(FILTERS, filtro, setFiltro);

  // Al cambiar de proyecto se quita el filtro.
  useEffect(() => {
    setFiltro('all');
  }, [actualId]);

  // Con otra tarea en la URL, la perdida deja de mostrarse.
  useEffect(() => {
    if (props.item) setPerdida(null);
  }, [props.item]);

  const { onReplaceHash } = props;
  const alFaltar = useCallback(() => {
    if (!actualId || !props.item || props.project !== actualId) return;
    setPerdida({ project: actualId, item: props.item });
    onReplaceHash(projectHref('roadmap', actualId));
  }, [actualId, props.item, props.project, onReplaceHash]);

  const cargarLista = useCallback((id: string) => {
    const n = (seqs.current[id] = (seqs.current[id] ?? 0) + 1);
    api
      .roadmap(id)
      .then((data) => {
        if (seqs.current[id] === n) setListas((l) => ({ ...l, [id]: { data, error: null, stamp: Date.now() } }));
      })
      .catch((e: unknown) => {
        if (seqs.current[id] !== n) return;
        const error = e instanceof Error ? e.message : String(e);
        setListas((l) => ({ ...l, [id]: { data: l[id]?.data ?? null, error, stamp: l[id]?.stamp ?? 0 } }));
      });
  }, []);

  // Recuentos de la barra lateral: una carga por proyecto visible.
  const clave = ids.join('\n');
  useEffect(() => {
    for (const id of clave.split('\n')) if (id) cargarLista(id);
  }, [clave, cargarLista]);

  // Avisos del servidor, al volver a la ventana y cada 30 s (para ver `pending` tras un commit).
  useEffect(() => {
    const baja = onRoadmapChange((p) => {
      if (ids.includes(p)) cargarLista(p);
    });
    const refrescar = () => {
      if (document.visibilityState !== 'visible' || !actualId) return;
      cargarLista(actualId);
    };
    const t = window.setInterval(refrescar, POLL_MS);
    window.addEventListener('focus', refrescar);
    document.addEventListener('visibilitychange', refrescar);
    return () => {
      baja();
      window.clearInterval(t);
      window.removeEventListener('focus', refrescar);
      document.removeEventListener('visibilitychange', refrescar);
    };
  }, [onRoadmapChange, ids, actualId, cargarLista]);

  const lista = actualId ? listas[actualId] : undefined;
  const datos = lista?.data ?? null;
  const tareas = useMemo(() => datos?.tasks ?? [], [datos]);
  const porId = useMemo(() => byId(tareas), [tareas]);
  const plan = useMemo(() => buildPlan(datos?.phases ?? [], tareas, filtro), [datos, tareas, filtro]);

  const cerrarDetalle = useCallback(() => {
    if (!actualId) return;
    const previa = tarea;
    setPerdida(null);
    // Con una tarea perdida el hash ya no la lleva y no habrá hashchange.
    window.location.hash = projectHref('roadmap', actualId);
    // El foco vuelve a la fila de la tarea cerrada.
    window.setTimeout(() => {
      if (previa) raiz.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(previa)}"]`)?.focus();
    }, 0);
  }, [actualId, tarea]);

  const alPulsar = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && tarea && !dialogOpen && !e.defaultPrevented) cerrarDetalle();
  };

  // Ninguna de las tres acciones mueve una tarea: abren «Nueva sesión» con el proyecto.
  const abrirSesion = (prompt: string) => {
    if (actual) openDialog({ project: actual.id, prompt });
  };
  const trabajar = (d: RoadmapDetail) => abrirSesion(workPrompt(d, d.path));

  // Recuento de la barra: tareas sin hacer de cada proyecto (null hasta cargar o sin roadmap).
  const recuentos = useMemo(
    () =>
      Object.fromEntries(
        visibles.map((p) => {
          const d = listas[p.id]?.data;
          return [p.id, d?.hasRoadmap ? d.summary.total - d.summary.done : null];
        }),
      ),
    [visibles, listas],
  );
  const avance = (id: string) => {
    const s = listas[id]?.data?.summary;
    return s ? progressText(s) : '';
  };

  if (!actual) return <ProjectsEmpty loaded={loaded} any={projects.length > 0} />;

  const detalleEnLinea = tarea !== null && !superpuesto;
  const pending = datos?.pending ?? 0;
  const fase = datos ? currentPhase(datos.phases, tareas) : null;
  const completo = isComplete(tareas);
  const vacio = plan.phases.length === 0 && plan.orphans.tasks.length === 0 && plan.discarded.length === 0;

  return (
    <div className="screen screen--proyectos" ref={raiz} onKeyDown={alPulsar}>
      <ProjectSidebar
        screen="roadmap"
        projects={visibles}
        currentId={actual.id}
        sidebar={sidebar}
        counts={recuentos}
        countLabel={(_n, id) => `${avance(id)} tareas hechas`}
        countText={(_n, id) => avance(id)}
        missingText={(id) => (listas[id]?.data?.hasRoadmap === false ? 'sin roadmap' : null)}
        reserved={detalleEnLinea ? anchoDetalle.width : 0}
      />

      <main className="pmain">
        <ProjectHeader project={actual} path="docs/roadmap/">
          <span className="phead__pending" aria-live="polite">
            {pendingLabel(pending)}
          </span>
          <span className="rm-actions">
            {pending > 0 && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmando(actual.id)}>
                Confirmar cambios
              </button>
            )}
            {datos?.hasRoadmap && (
              <button type="button" className="btn btn--sm rm-primary" onClick={() => abrirSesion(CONTINUE_PROMPT)}>
                Continuar el roadmap
              </button>
            )}
          </span>
        </ProjectHeader>

        <div className="ppanel">
          {lista?.error && (
            <p className="ptab__error" role="alert">
              No se pudo cargar el roadmap: {lista.error}
            </p>
          )}
          {!datos ? (
            !lista?.error && <p className="ptab__empty">Cargando roadmap…</p>
          ) : !datos.hasRoadmap ? (
            <div className="pempty rm-empty">
              <h2 className="pempty__title">Este proyecto no tiene roadmap</h2>
              <p className="pempty__text">
                Un roadmap es el plan de trabajo ordenado por fases: qué se va a hacer, en qué orden y qué pasos son tuyos. Un agente propone las fases y
                las tareas, y las escribe en docs/roadmap cuando las confirmas.
              </p>
              <button type="button" className="btn btn--lg rm-primary" onClick={() => abrirSesion(CREATE_PROMPT)}>
                Crear el roadmap con un agente
              </button>
              <p className="rm-empty__note">Abre una sesión nueva con la petición ya escrita.</p>
            </div>
          ) : (
            <>
              <div className="rm-summary" aria-live="polite">
                <ProgressBar progress={datos.summary} wide />
                {completo ? (
                  <span className="rm-summary__phase">Roadmap completo</span>
                ) : (
                  fase && (
                    <span className="rm-summary__phase">
                      Fase {fase.number} de {datos.phases[datos.phases.length - 1]!.number} · {fase.name}
                    </span>
                  )
                )}
                <span className="rm-summary__tags">
                  {datos.summary.waitingForPerson > 0 && <span className="rm-tag rm-tag--persona">{waitingLabel(datos.summary.waitingForPerson)}</span>}
                  {datos.summary.inProgress > 0 && <span className="rm-tag rm-tag--working">{datos.summary.inProgress} en curso</span>}
                </span>
              </div>
              <div className="rm-seg" aria-label="Filtrar las tareas" {...grupoFiltro.groupProps}>
                {FILTERS.map((f) => (
                  <button key={f.value} type="button" className="rm-seg__btn" {...grupoFiltro.radioProps(f)}>
                    {f.label}
                  </button>
                ))}
              </div>
              {vacio ? (
                <p className="ptab__empty" role="status">
                  {NOTHING_TEXTS[filtro]}
                </p>
              ) : (
                <RoadmapPlan key={actual.id} plan={plan} all={porId} project={actual.id} selected={tarea} />
              )}
            </>
          )}
        </div>
      </main>

      {tarea && (
        <>
          {/* Solo se ve por debajo de 1100 px (CSS); pulsarlo cierra el detalle. */}
          <div className="ddet-backdrop" aria-hidden="true" onClick={cerrarDetalle} />
          {!superpuesto && (
            <ResizeHandle side="right" limits={DETAIL_LIMITS} panel={anchoDetalle} label="Ancho del panel de detalle" reserved={sidebar.width} />
          )}
          <RoadmapTaskDetail
            style={anchoDetalle.style('--ddet-w', !superpuesto)}
            key={`${actual.id}/${tarea}`}
            project={actual}
            taskId={tarea}
            all={porId}
            listStamp={lista?.stamp ?? 0}
            overlay={superpuesto && !dialogOpen && confirmando === null}
            onClose={cerrarDetalle}
            onMoved={() => cargarLista(actual.id)}
            onMissing={alFaltar}
            onWork={trabajar}
          />
        </>
      )}

      {confirmando === actual.id && (
        <CommitDialog project={actual.id} board="roadmap" onClose={() => setConfirmando(null)} onFinished={() => cargarLista(actual.id)} />
      )}
    </div>
  );
}
