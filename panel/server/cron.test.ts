import { describe, expect, it } from 'vitest';
import { describeCron, nextRun, parseCron } from './cron.ts';

// Fechas locales: las pruebas no dependen de la zona horaria de la máquina.
const d = (y: number, m: number, dia: number, h = 0, mi = 0) => new Date(y, m - 1, dia, h, mi);
const next = (expr: string, desde: Date) => {
  const s = parseCron(expr);
  if (!s) throw new Error(`expresión no válida: ${expr}`);
  return nextRun(s, desde);
};

describe('parseCron', () => {
  it('acepta cinco campos con listas, rangos, pasos y nombres', () => {
    expect(parseCron('0 7 * * *')).not.toBeNull();
    expect(parseCron('*/15 9-17 * * mon-fri')).not.toBeNull();
    expect(parseCron('0,30 8 1,15 jan,jul *')).not.toBeNull();
    expect(parseCron('0 0 * * 7')).not.toBeNull();
  });

  it('acepta @reboot y los alias', () => {
    expect(parseCron('@reboot')).toEqual({ reboot: true });
    for (const a of ['@daily', '@hourly', '@weekly', '@monthly', '@yearly', '@annually', '@midnight']) expect(parseCron(a)).not.toBeNull();
  });

  it('rechaza lo que no es una expresión', () => {
    for (const e of ['', '* * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 13 *', '* * * * 8', '5-1 * * * *', '*/0 * * * *', 'a b c d e', '@every 5m']) {
      expect(parseCron(e), e).toBeNull();
    }
  });
});

describe('nextRun', () => {
  it('@reboot no tiene próxima ejecución fija', () => {
    expect(nextRun({ reboot: true }, d(2026, 11, 29))).toBeNull();
  });

  it('diaria: hoy si aún no ha llegado la hora, mañana si ya pasó', () => {
    expect(next('0 7 * * *', d(2026, 11, 29, 6, 59))).toEqual(d(2026, 11, 29, 7, 0));
    expect(next('0 7 * * *', d(2026, 11, 29, 7, 0))).toEqual(d(2026, 11, 30, 7, 0));
    expect(next('0 7 * * *', d(2026, 11, 29, 11, 45))).toEqual(d(2026, 11, 30, 7, 0));
  });

  it('cada 15 minutos y cada hora', () => {
    expect(next('*/15 * * * *', d(2026, 11, 29, 10, 16))).toEqual(d(2026, 11, 29, 10, 30));
    expect(next('@hourly', d(2026, 11, 29, 23, 30))).toEqual(d(2026, 11, 30, 0, 0));
  });

  it('de lunes a viernes salta el fin de semana', () => {
    // El 29 de noviembre de 2026 es domingo.
    expect(next('30 8 * * 1-5', d(2026, 11, 29, 12, 0))).toEqual(d(2026, 11, 30, 8, 30));
    expect(next('30 8 * * 1-5', d(2026, 12, 4, 9, 0))).toEqual(d(2026, 12, 7, 8, 30));
  });

  it('con día del mes y de la semana restringidos basta con que se cumpla uno', () => {
    // Día 1 o lunes: desde el domingo 29 el primero que llega es el lunes 30.
    expect(next('0 0 1 * 1', d(2026, 11, 29, 12, 0))).toEqual(d(2026, 11, 30, 0, 0));
    // Con el día de la semana sin restringir se exigen ambos (día 1 de cualquier día de la semana).
    expect(next('0 0 1 * *', d(2026, 11, 29, 12, 0))).toEqual(d(2026, 12, 1, 0, 0));
  });

  it('salta de mes y de año', () => {
    expect(next('0 0 1 jan *', d(2026, 11, 29, 12, 0))).toEqual(d(2027, 1, 1, 0, 0));
    expect(next('@monthly', d(2026, 12, 31, 12, 0))).toEqual(d(2027, 1, 1, 0, 0));
  });

  it('el domingo vale 0 y 7', () => {
    expect(next('0 9 * * 7', d(2026, 11, 25, 0, 0))).toEqual(d(2026, 11, 29, 9, 0));
    expect(next('0 9 * * 0', d(2026, 11, 25, 0, 0))).toEqual(d(2026, 11, 29, 9, 0));
  });

  it('un 29 de febrero espera al año bisiesto dentro del límite de un año', () => {
    expect(next('0 0 29 2 *', d(2028, 3, 2, 0, 0))).toBeNull();
    expect(next('0 0 29 2 *', d(2027, 12, 1, 0, 0))).toEqual(d(2028, 2, 29, 0, 0));
  });

  it('una fecha imposible (30 de febrero) devuelve null', () => {
    expect(next('0 0 30 2 *', d(2026, 1, 1, 0, 0))).toBeNull();
  });
});

describe('describeCron', () => {
  it('describe las expresiones habituales', () => {
    expect(describeCron('@reboot')).toBe('al arrancar la distro');
    expect(describeCron('0 7 * * *')).toBe('cada día a las 07:00');
    expect(describeCron('30 14 * * *')).toBe('cada día a las 14:30');
    expect(describeCron('@daily')).toBe('cada día a las 00:00');
    expect(describeCron('@hourly')).toBe('cada hora en punto');
    expect(describeCron('@weekly')).toBe('cada domingo a las 00:00');
    expect(describeCron('@monthly')).toBe('el día 1 de cada mes a las 00:00');
    expect(describeCron('@yearly')).toBe('el día 1 de enero a las 00:00');
    expect(describeCron('* * * * *')).toBe('cada minuto');
    expect(describeCron('*/5 * * * *')).toBe('cada 5 minutos');
    expect(describeCron('15 * * * *')).toBe('cada hora, en el minuto 15');
    expect(describeCron('0 */2 * * *')).toBe('cada 2 horas');
    expect(describeCron('0 7,19 * * *')).toBe('cada día a las 07:00 y 19:00');
  });

  it('describe los días de la semana y del mes', () => {
    expect(describeCron('30 8 * * 1-5')).toBe('de lunes a viernes a las 08:30');
    expect(describeCron('0 9 * * mon')).toBe('cada lunes a las 09:00');
    expect(describeCron('0 9 * * 0,6')).toBe('los fines de semana a las 09:00');
    expect(describeCron('0 9 * * 1,4')).toBe('los lunes y jueves a las 09:00');
    expect(describeCron('0 9 * * 6')).toBe('cada sábado a las 09:00');
    expect(describeCron('0 3 1,15 * *')).toBe('los días 1 y 15 de cada mes a las 03:00');
    expect(describeCron('0 3 1 jan,jul *')).toBe('el día 1 de enero y julio a las 03:00');
    expect(describeCron('*/10 * * * 1-5')).toBe('cada 10 minutos, de lunes a viernes');
  });

  it('si no sabe describirla, la devuelve entre comillas; si no es válida, lo dice', () => {
    expect(describeCron('0 9-17 * * *')).toBe('cron «0 9-17 * * *»');
    expect(describeCron('0 0 1 * 1')).toBe('cron «0 0 1 * 1»');
    expect(describeCron('foo')).toBe('programación no válida: foo');
  });
});
