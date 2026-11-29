// Tareas programadas de los proyectos que muestra Inicio (lo comparten servidor y cliente).

/** Estado de una tarea: correcta, fallida, en curso, pendiente, sin símbolo (solo texto) o no disponible. */
export type JobState = 'ok' | 'failed' | 'running' | 'pending' | 'neutral' | 'unavailable';

export type JobStatus = {
  state: JobState;
  /** Primera línea del comando de estado (sin el prefijo «<nombre>:») o el texto fijo de `unavailable`. */
  text: string;
};

export type JobInfo = {
  /**
   * Identificador estable dentro de una respuesta: `cron-<línea>` (la primera, si varias líneas
   * del crontab con el mismo comando se agrupan en una tarea) o `timer-<unidad>`.
   */
  id: string;
  /** Identificador del proyecto (o del harness) al que pertenece la tarea. */
  project: string;
  source: 'cron' | 'systemd';
  /** Nombre declarado en `.agent/jobs.yaml` o, sin él, el script del comando. */
  name: string;
  command: string;
  /** Cuándo se ejecuta, en lenguaje natural («cada día a las 07:00»). */
  schedule: string;
  /** Próxima ejecución con hora fija (ms desde la época); null si solo se lanza al arrancar (ver `reboot`) o si no se conoce. */
  next: number | null;
  /** La tarea (o una de sus líneas agrupadas) se lanza al arrancar. */
  reboot: boolean;
  /** Último lanzamiento conocido (ms desde la época); null si no se conoce o no hay ninguno. */
  last: number | null;
  /** Lanzada hoy (día local del servidor); null si no se puede saber (journal ilegible). */
  ranToday: boolean | null;
  /** Estado declarado por el proyecto o, en un timer sin declaración, el del servicio; null si no hay. */
  status: JobStatus | null;
  /** Archivo más reciente de la carpeta de registros declarada: ruta relativa al proyecto y su fecha. */
  log: { file: string; mtime: number } | null;
};

/** GET /api/jobs. */
export type JobsResponse = {
  jobs: JobInfo[];
  /** Cuándo se calculó (ms desde la época): la respuesta se reutiliza hasta 60 s. */
  updatedAt: number;
};
