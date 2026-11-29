import type { JobInfo } from '../../shared/jobs.ts';

// Textos de Inicio › «Tareas programadas»: lógica pura, sin React.

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Días naturales de diferencia (hora local) de `t` respecto a `ahora`: 0 hoy, 1 mañana, -1 ayer. */
function dayOffset(t: number, ahora: number): number {
  const a = new Date(ahora);
  const b = new Date(t);
  const inicio = (f: Date) => Date.UTC(f.getFullYear(), f.getMonth(), f.getDate());
  return Math.round((inicio(b) - inicio(a)) / 86_400_000);
}

/** «hoy a las 07:00», «mañana a las 07:00», «ayer a las 11:45», «lun 30 nov a las 07:00». */
export function jobWhen(t: number, ahora: number): string {
  const f = new Date(t);
  const hora = `${pad(f.getHours())}:${pad(f.getMinutes())}`;
  const dia = dayOffset(t, ahora);
  if (dia === 0) return `hoy a las ${hora}`;
  if (dia === 1) return `mañana a las ${hora}`;
  if (dia === -1) return `ayer a las ${hora}`;
  const otroAnio = f.getFullYear() !== new Date(ahora).getFullYear();
  return `${DIAS_CORTOS[f.getDay()]} ${f.getDate()} ${MESES_CORTOS[f.getMonth()]}${otroAnio ? ` ${f.getFullYear()}` : ''} a las ${hora}`;
}

/** Próxima ejecución: «al próximo arranque» en las de `@reboot`; si además tiene hora fija, las dos. */
export function nextText(job: Pick<JobInfo, 'reboot' | 'next'>, ahora: number): string {
  if (job.next !== null) return job.reboot ? `${jobWhen(job.next, ahora)} o al próximo arranque` : jobWhen(job.next, ahora);
  return job.reboot ? 'al próximo arranque' : 'sin próxima ejecución';
}

/** Último lanzamiento conocido, o por qué no se sabe. */
export function lastText(job: Pick<JobInfo, 'source' | 'last' | 'ranToday'>, ahora: number): string {
  if (job.last !== null) return jobWhen(job.last, ahora);
  if (job.ranToday === null) return 'desconocido (no se puede leer el journal de cron)';
  return job.source === 'cron' ? 'sin lanzamientos en los últimos 7 días' : 'todavía no se ha lanzado';
}

/** Si se ha lanzado hoy; vacío si no se sabe. */
export function todayText(ranToday: boolean | null): string {
  if (ranToday === null) return '';
  return ranToday ? 'lanzada hoy' : 'aún no lanzada hoy';
}

/** Archivo de registro más reciente y cuándo se escribió: «data/logs/daily-2026-11-29.log · hoy a las 11:45». */
export function logText(log: NonNullable<JobInfo['log']>, ahora: number): string {
  return `${log.file} · ${jobWhen(log.mtime, ahora)}`;
}

/** Resumen accesible de una fila. */
export function jobLabel(job: Pick<JobInfo, 'name' | 'schedule' | 'status' | 'reboot' | 'next' | 'last' | 'source' | 'ranToday'>, proyecto: string, ahora: number): string {
  return [`${job.name} (${proyecto})`, job.schedule, job.status?.text, `próxima: ${nextText(job, ahora)}`, `último: ${lastText(job, ahora)}`]
    .filter((p): p is string => p !== undefined)
    .join('; ');
}
