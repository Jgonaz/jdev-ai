import { useCallback, useEffect, useRef, useState } from 'react';
import type { JobInfo, JobsResponse } from '../../../shared/jobs.ts';
import { api } from '../../api.ts';
import { jobLabel, lastText, logText, nextText, todayText } from '../../lib/jobs.ts';
import { fallbackProject } from '../../lib/sessions.ts';
import { useNow } from '../../lib/useNow.ts';
import { useSessions } from '../../state/SessionsContext.tsx';
import { Monogram } from '../Monogram.tsx';

const REFRESH_MS = 60_000;
const REFRESH_DEBOUNCE_MS = 400;

/**
 * GET /api/jobs: al montar, cada minuto mientras la pestaña está visible y al volver
 * a la ventana. Un fallo no molesta: la sección solo se muestra con datos y el resto de
 * Inicio no depende de ella (se conservan los últimos datos buenos).
 */
function useJobs(): JobsResponse | null {
  const [data, setData] = useState<JobsResponse | null>(null);
  const seq = useRef(0);
  const cargar = useCallback((señal?: AbortSignal) => {
    const n = ++seq.current;
    api
      .jobs(señal)
      .then((r) => {
        if (n === seq.current) setData(r);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    cargar(ctrl.signal);
    let debounce: number | null = null;
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      if (debounce !== null) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => cargar(), REFRESH_DEBOUNCE_MS);
    };
    const cada = window.setInterval(() => {
      if (document.visibilityState === 'visible') cargar();
    }, REFRESH_MS);
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      ctrl.abort();
      if (debounce !== null) window.clearTimeout(debounce);
      window.clearInterval(cada);
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [cargar]);

  return data;
}

function JobRow({ job, ahora }: { job: JobInfo; ahora: number }) {
  const { projects } = useSessions();
  const p = projects.find((x) => x.id === job.project) ?? fallbackProject(job.project);
  const hoy = todayText(job.ranToday);
  return (
    <li className={`job${job.status ? ` job--${job.status.state}` : ''}`} aria-label={jobLabel(job, p.name, ahora)}>
      <div className="job__head">
        <Monogram project={p} size="md" />
        <span className="job__title">
          <span className="job__name">{job.name}</span>
          <span className="job__project">{p.name}</span>
        </span>
        {job.status && (
          <span className={`job__status job__status--${job.status.state}`}>
            <span className="sr-only">Estado: </span>
            {job.status.text}
          </span>
        )}
      </div>
      <dl className="job__facts">
        <div className="job__fact">
          <dt>Se ejecuta</dt>
          <dd>{job.schedule}</dd>
        </div>
        <div className="job__fact">
          <dt>Próxima</dt>
          <dd>{nextText(job, ahora)}</dd>
        </div>
        <div className="job__fact">
          <dt>Último lanzamiento</dt>
          <dd>
            {lastText(job, ahora)}
            {hoy && <span className="job__today"> · {hoy}</span>}
          </dd>
        </div>
        {job.log && (
          <div className="job__fact">
            <dt>Registro</dt>
            <dd className="job__log" title="Archivo más reciente de la carpeta de registros del proyecto">
              {logText(job.log, ahora)}
            </dd>
          </div>
        )}
      </dl>
    </li>
  );
}

/** Tareas programadas de los proyectos visibles (cron y timers de systemd --user). Solo lee; sin tareas, no aparece. */
export function JobsSection() {
  const data = useJobs();
  const ahora = useNow();
  if (!data || data.jobs.length === 0) return null;
  return (
    <section className="inicio__section" aria-labelledby="h-tareas">
      <div className="inicio__section-head">
        <h2 id="h-tareas" className="inicio__h2">
          <span className="inicio__h2-mark" aria-hidden="true">
            ›
          </span>{' '}
          tareas programadas
        </h2>
        <span className="inicio__note">Por próxima ejecución</span>
      </div>
      <ul className="inicio__jobs">
        {data.jobs.map((j) => (
          <JobRow key={j.id} job={j} ahora={ahora} />
        ))}
      </ul>
    </section>
  );
}
