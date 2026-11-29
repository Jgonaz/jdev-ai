// Intérprete de expresiones cron (5 campos y alias) para las tareas programadas
// de Inicio: calcula la próxima ejecución y la describe en castellano.
// Sin dependencias: solo lo que usa el panel, con la semántica de Vixie cron.

export type CronSchedule =
  | { reboot: true }
  | {
      reboot: false;
      minutes: Set<number>;
      hours: Set<number>;
      days: Set<number>;
      months: Set<number>;
      weekdays: Set<number>;
      /** El campo empieza por `*`: no restringe. Si ambos días están restringidos basta con que se cumpla uno. */
      daysStar: boolean;
      weekdaysStar: boolean;
    };

const ALIASES: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function parseValue(texto: string, min: number, max: number, nombres?: string[]): number | null {
  const t = texto.toLowerCase();
  if (nombres) {
    const i = nombres.indexOf(t);
    if (i >= 0) return min === 0 ? i : i + min;
  }
  if (!/^\d{1,2}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Valores que admite un campo (listas, rangos, pasos, `*` y nombres); null si no es válido. */
function parseField(campo: string, min: number, max: number, nombres?: string[]): Set<number> | null {
  const valores = new Set<number>();
  for (const parte of campo.split(',')) {
    const m = /^([^/]+)(?:\/(\d{1,2}))?$/.exec(parte);
    if (!m) return null;
    const paso = m[2] === undefined ? 1 : Number(m[2]);
    if (paso < 1) return null;
    let desde: number | null;
    let hasta: number | null;
    if (m[1] === '*') {
      desde = min;
      hasta = max;
    } else {
      const r = /^([^-]+)(?:-([^-]+))?$/.exec(m[1]!);
      if (!r) return null;
      desde = parseValue(r[1]!, min, max, nombres);
      // `a/n` sin rango equivale a `a-max/n` (como en Vixie cron).
      hasta = r[2] === undefined ? (m[2] === undefined ? desde : max) : parseValue(r[2], min, max, nombres);
    }
    if (desde === null || hasta === null || desde > hasta) return null;
    for (let v = desde; v <= hasta; v += paso) valores.add(v);
  }
  return valores.size > 0 ? valores : null;
}

/** Interpreta `@reboot`, un alias (`@daily`…) o cinco campos; null si no es una expresión válida. */
export function parseCron(expr: string): CronSchedule | null {
  const e = expr.trim();
  if (e.toLowerCase() === '@reboot') return { reboot: true };
  const campos = (ALIASES[e.toLowerCase()] ?? e).split(/\s+/);
  if (campos.length !== 5) return null;
  const [mi, ho, di, me, se] = campos as [string, string, string, string, string];
  const minutes = parseField(mi, 0, 59);
  const hours = parseField(ho, 0, 23);
  const days = parseField(di, 1, 31);
  const months = parseField(me, 1, 12, MONTH_NAMES);
  // El domingo es 0 o 7.
  const semana = parseField(se, 0, 7, WEEKDAY_NAMES);
  if (!minutes || !hours || !days || !months || !semana) return null;
  const weekdays = new Set([...semana].map((d) => d % 7));
  return { reboot: false, minutes, hours, days, months, weekdays, daysStar: di.startsWith('*'), weekdaysStar: se.startsWith('*') };
}

function dayMatches(s: Exclude<CronSchedule, { reboot: true }>, fecha: Date): boolean {
  const deMes = s.days.has(fecha.getDate());
  const deSemana = s.weekdays.has(fecha.getDay());
  return s.daysStar || s.weekdaysStar ? deMes && deSemana : deMes || deSemana;
}

const ANIO_MS = 366 * 24 * 3600_000;

/**
 * Próxima ejecución estrictamente posterior a `desde`, en hora local, buscando
 * como mucho un año. null en `@reboot` o si no ocurre nunca (p. ej. el 30 de febrero).
 */
export function nextRun(s: CronSchedule, desde: Date): Date | null {
  if (s.reboot) return null;
  let t = new Date(desde.getTime());
  t.setSeconds(0, 0);
  t.setMinutes(t.getMinutes() + 1);
  const limite = desde.getTime() + ANIO_MS;
  // Cada salto avanza un mes, un día, una hora o un minuto; el tope evita bucles con cambios de hora raros.
  for (let guarda = 0; t.getTime() <= limite && guarda < 200_000; guarda++) {
    if (!s.months.has(t.getMonth() + 1)) {
      t = new Date(t.getFullYear(), t.getMonth() + 1, 1, 0, 0);
    } else if (!dayMatches(s, t)) {
      t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0);
    } else if (!s.hours.has(t.getHours())) {
      t = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours() + 1, 0);
    } else if (!s.minutes.has(t.getMinutes())) {
      t = new Date(t.getTime() + 60_000);
    } else {
      return t;
    }
  }
  return null;
}

// ---------------------------------------------------------------- Descripción

const pad = (n: number) => String(n).padStart(2, '0');
const esNumero = (c: string) => /^\d{1,2}$/.test(c);
const esLista = (c: string) => /^\d{1,2}(,\d{1,2})+$/.test(c);

function lista(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** Parte horaria («a las 07:00», «cada 5 minutos»…); null si no se sabe describir. */
function describeTime(mi: string, ho: string): { texto: string; puntual: boolean } | null {
  const pasoMin = /^\*\/(\d{1,2})$/.exec(mi);
  const pasoHora = /^\*\/(\d{1,2})$/.exec(ho);
  if (mi === '*' && ho === '*') return { texto: 'cada minuto', puntual: false };
  if (pasoMin && ho === '*') return { texto: pasoMin[1] === '1' ? 'cada minuto' : `cada ${Number(pasoMin[1])} minutos`, puntual: false };
  if (esNumero(mi) && ho === '*') return { texto: Number(mi) === 0 ? 'cada hora en punto' : `cada hora, en el minuto ${Number(mi)}`, puntual: false };
  if (esNumero(mi) && pasoHora) {
    const n = Number(pasoHora[1]);
    return { texto: `${n === 1 ? 'cada hora' : `cada ${n} horas`}${Number(mi) === 0 ? '' : `, en el minuto ${Number(mi)}`}`, puntual: false };
  }
  if (esNumero(mi) && esNumero(ho)) return { texto: `a las ${pad(Number(ho))}:${pad(Number(mi))}`, puntual: true };
  if (esNumero(mi) && esLista(ho)) return { texto: `a las ${lista(ho.split(',').map((h) => `${pad(Number(h))}:${pad(Number(mi))}`))}`, puntual: true };
  return null;
}

function plural(dia: number): string {
  return dia === 0 || dia === 6 ? `${DIAS[dia]}s` : DIAS[dia]!;
}

/** Parte de días («cada día», «de lunes a viernes»…); null si no se sabe describir. */
function describeDays(di: string, me: string, se: string): string | null {
  if (di === '*' && me === '*' && se === '*') return 'cada día';
  const meses = me === '*' ? null : parseField(me, 1, 12, MONTH_NAMES);
  if (me !== '*' && !meses) return null;
  const nombresMes = meses ? lista([...meses].sort((a, b) => a - b).map((m) => MESES[m - 1]!)) : null;
  if (se === '*') {
    if (di === '*') return nombresMes ? `cada día de ${nombresMes}` : 'cada día';
    if (!/^\d{1,2}(,\d{1,2})*$/.test(di)) return null;
    const dias = [...new Set(di.split(',').map(Number))].sort((a, b) => a - b);
    if (dias.some((d) => d < 1 || d > 31)) return null;
    const dia = dias.length === 1 ? `el día ${dias[0]}` : `los días ${lista(dias.map(String))}`;
    return `${dia} de ${nombresMes ?? 'cada mes'}`;
  }
  // Con día de la semana: solo si el día del mes no restringe.
  if (di !== '*') return null;
  const parsed = parseField(se, 0, 7, WEEKDAY_NAMES);
  if (!parsed) return null;
  const dias = [...new Set([...parsed].map((d) => d % 7))].sort((a, b) => a - b);
  let texto: string;
  if (dias.length === 1) {
    texto = `cada ${DIAS[dias[0]!]}`;
  } else if (dias.length === 5 && dias.join() === '1,2,3,4,5') {
    texto = 'de lunes a viernes';
  } else if (dias.length === 2 && dias.join() === '0,6') {
    texto = 'los fines de semana';
  } else if (dias.length >= 3 && dias[dias.length - 1]! - dias[0]! === dias.length - 1) {
    texto = `de ${DIAS[dias[0]!]} a ${DIAS[dias[dias.length - 1]!]}`;
  } else {
    texto = `los ${lista(dias.map(plural))}`;
  }
  return nombresMes ? `${texto} de ${nombresMes}` : texto;
}

/**
 * Descripción en castellano de una expresión cron («cada día a las 07:00»,
 * «al arrancar la distro»). Si no sabe describirla, devuelve la expresión tal cual.
 */
export function describeCron(expr: string): string {
  const e = expr.trim();
  if (e.toLowerCase() === '@reboot') return 'al arrancar la distro';
  if (parseCron(e) === null) return `programación no válida: ${e}`;
  const lit = (ALIASES[e.toLowerCase()] ?? e).split(/\s+/) as [string, string, string, string, string];
  const hora = describeTime(lit[0], lit[1]);
  const dias = describeDays(lit[2], lit[3], lit[4]);
  if (!hora || !dias) return `cron «${e}»`;
  if (hora.puntual) return `${dias} ${hora.texto}`;
  return dias === 'cada día' ? hora.texto : `${hora.texto}, ${dias}`;
}
