import { useEffect, useId, useState } from 'react';
import { WARNING_TEXTS, ownerLabel, progressPercent, progressText, rowStateText, taskKind, waitsForPerson } from '../../lib/roadmap.ts';
import type { Plan, Progress, TaskKind } from '../../lib/roadmap.ts';
import { projectHref } from '../../lib/route.ts';
import type { RoadmapTask } from '../../types.ts';
import { IconAlert } from '../Icons.tsx';

/** Icono de estado, solo decorativo: el estado va siempre también en texto. */
export function TaskIcon({ kind }: { kind: TaskKind }) {
  return (
    <svg className={`rm-ico rm-ico--${kind}`} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="7" strokeWidth="1.2" />
      {kind === 'done' && <path d="M4.8 8.2l2.1 2.1 4.2-4.4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}
      {kind === 'in-progress' && <circle className="rm-ico__dot" cx="8" cy="8" r="3.4" />}
      {kind === 'discarded' && <path d="M5.5 5.5l5 5M10.5 5.5l-5 5" strokeWidth="1.3" strokeLinecap="round" />}
    </svg>
  );
}

/** Barra de avance con «X de Y»; la barra es decorativa. */
export function ProgressBar({ progress, wide }: { progress: Progress; wide?: boolean }) {
  return (
    <span className={wide ? 'rm-progress rm-progress--wide' : 'rm-progress'}>
      <span className="rm-progress__bar" aria-hidden="true">
        <span style={{ width: `${progressPercent(progress)}%` }} />
      </span>
      <span className="rm-progress__text">
        {progressText(progress)}
        <span className="sr-only"> hechas</span>
      </span>
    </span>
  );
}

type RowsProps = { tasks: readonly RoadmapTask[]; all: ReadonlyMap<string, RoadmapTask>; project: string; selected: string | null };

function Rows(props: RowsProps) {
  return (
    <ul className="rm-rows">
      {props.tasks.map((t) => (
        // Un identificador puede estar repetido en dos carpetas.
        <li key={`${t.status}/${t.id}`}>
          <Row task={t} all={props.all} project={props.project} selected={props.selected === t.id} />
        </li>
      ))}
    </ul>
  );
}

function Row({ task: t, all, project, selected }: { task: RoadmapTask; all: ReadonlyMap<string, RoadmapTask>; project: string; selected: boolean }) {
  const kind = taskKind(t);
  const responsable = ownerLabel(t.owner);
  const clases = ['rm-row', `rm-row--${kind}`, t.isNext && 'rm-row--next', selected && 'rm-row--selected'];
  return (
    <a className={clases.filter(Boolean).join(' ')} href={projectHref('roadmap', project, t.id)} data-item={t.id} aria-current={selected ? 'true' : undefined}>
      <TaskIcon kind={kind} />
      <span className="rm-row__pos">{t.position ?? '—'}</span>
      <span className="rm-row__title">{t.title}</span>
      {t.isNext && <span className="rm-tag rm-tag--next">Siguiente</span>}
      {t.coarse && <span className="rm-tag rm-tag--coarse">por desglosar</span>}
      {responsable && <span className={`rm-tag rm-tag--${t.owner}`}>{responsable}</span>}
      <span className={`rm-row__state${waitsForPerson(t) ? ' rm-row__state--yours' : ''}`}>{rowStateText(t, all)}</span>
      {t.warnings.length > 0 && (
        <span className="rm-row__warn">
          <IconAlert size={14} />
          <span>
            <span className="sr-only">Aviso: </span>
            {t.warnings.map((w) => WARNING_TEXTS[w]).join(' ')}
          </span>
        </span>
      )}
    </a>
  );
}

function Section(props: RowsProps & { title: string; progress: Progress }) {
  const id = useId();
  return (
    <section className="rm-phase" aria-labelledby={id}>
      <div className="rm-phase__head">
        <h2 className="rm-phase__title" id={id}>
          {props.title}
        </h2>
        <ProgressBar progress={props.progress} />
      </div>
      {props.tasks.length > 0 ? <Rows {...props} /> : <p className="rm-phase__none">Sin tareas.</p>}
    </section>
  );
}

/** El plan por fases: una sección por fase y, al final, «Sin fase» y las descartadas plegadas. */
export function RoadmapPlan(props: { plan: Plan; all: ReadonlyMap<string, RoadmapTask>; project: string; selected: string | null }) {
  const { plan, all, project, selected } = props;
  const comunes = { all, project, selected };
  const [abiertas, setAbiertas] = useState(false);
  // La descartada abierta en el detalle se ve en la lista (y recupera el foco al cerrarlo).
  const elegidaDescartada = plan.discarded.some((t) => t.id === selected);
  useEffect(() => {
    if (elegidaDescartada) setAbiertas(true);
  }, [elegidaDescartada]);

  return (
    <div className="rm-plan">
      {plan.phases.map((g) => (
        <Section key={g.phase.number} {...comunes} title={`Fase ${g.phase.number} · ${g.phase.name}`} progress={g} tasks={g.tasks} />
      ))}
      {plan.orphans.tasks.length > 0 && <Section {...comunes} title="Sin fase" progress={plan.orphans} tasks={plan.orphans.tasks} />}
      {plan.discarded.length > 0 && (
        <details className="rm-phase rm-discarded" open={abiertas} onToggle={(e) => setAbiertas(e.currentTarget.open)}>
          <summary className="rm-phase__head rm-phase__title">Descartadas ({plan.discarded.length})</summary>
          <Rows {...comunes} tasks={plan.discarded} />
        </details>
      )}
    </div>
  );
}
