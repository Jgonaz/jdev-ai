import { describe, expect, it } from 'vitest';
import { jobLabel, jobWhen, lastText, logText, nextText, todayText } from './jobs.ts';

const f = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const ahora = f(2026, 11, 29, 12, 0);

describe('jobWhen', () => {
  it('dice hoy, mañana y ayer con la hora', () => {
    expect(jobWhen(f(2026, 11, 29, 7, 0), ahora)).toBe('hoy a las 07:00');
    expect(jobWhen(f(2026, 11, 30, 7, 5), ahora)).toBe('mañana a las 07:05');
    expect(jobWhen(f(2026, 11, 28, 23, 59), ahora)).toBe('ayer a las 23:59');
  });

  it('otro día lleva el día de la semana y la fecha; otro año, también el año', () => {
    expect(jobWhen(f(2026, 12, 7, 8, 30), ahora)).toBe('lun 7 dic a las 08:30');
    expect(jobWhen(f(2027, 1, 1, 0, 0), ahora)).toBe('vie 1 ene 2027 a las 00:00');
  });

  it('hoy y mañana se cuentan por día natural, no por 24 horas', () => {
    const tarde = f(2026, 11, 29, 23, 30);
    expect(jobWhen(f(2026, 11, 30, 0, 10), tarde)).toBe('mañana a las 00:10');
  });
});

describe('nextText', () => {
  it('las de @reboot esperan al próximo arranque', () => {
    expect(nextText({ reboot: true, next: null }, ahora)).toBe('al próximo arranque');
    expect(nextText({ reboot: false, next: f(2026, 11, 30, 7, 0) }, ahora)).toBe('mañana a las 07:00');
    expect(nextText({ reboot: false, next: null }, ahora)).toBe('sin próxima ejecución');
    expect(nextText({ reboot: true, next: f(2026, 11, 30, 7, 0) }, ahora)).toBe('mañana a las 07:00 o al próximo arranque');
  });
});

describe('lastText y todayText', () => {
  it('muestra el último lanzamiento o por qué no se conoce', () => {
    expect(lastText({ source: 'cron', last: f(2026, 11, 29, 7, 0), ranToday: true }, ahora)).toBe('hoy a las 07:00');
    expect(lastText({ source: 'cron', last: null, ranToday: null }, ahora)).toContain('desconocido');
    expect(lastText({ source: 'cron', last: null, ranToday: false }, ahora)).toBe('sin lanzamientos en los últimos 7 días');
    expect(lastText({ source: 'systemd', last: null, ranToday: false }, ahora)).toBe('todavía no se ha lanzado');
  });

  it('dice si se ha lanzado hoy y calla si no se sabe', () => {
    expect(todayText(true)).toBe('lanzada hoy');
    expect(todayText(false)).toBe('aún no lanzada hoy');
    expect(todayText(null)).toBe('');
  });
});

describe('logText y jobLabel', () => {
  it('muestra el registro y cuándo se escribió', () => {
    expect(logText({ file: 'data/logs/daily-2026-11-29.log', mtime: f(2026, 11, 29, 11, 45) }, ahora)).toBe('data/logs/daily-2026-11-29.log · hoy a las 11:45');
  });

  it('resume la fila para lectores de pantalla', () => {
    const job = {
      name: 'Actualización diaria',
      schedule: 'cada día a las 07:00',
      status: { state: 'ok' as const, text: '✔ web actualizada hoy a las 11:45' },
      reboot: false,
      next: f(2026, 11, 30, 7, 0),
      last: f(2026, 11, 29, 7, 0),
      source: 'cron' as const,
      ranToday: true,
    };
    expect(jobLabel(job, 'ProteRadar', ahora)).toBe(
      'Actualización diaria (ProteRadar); cada día a las 07:00; ✔ web actualizada hoy a las 11:45; próxima: mañana a las 07:00; último: hoy a las 07:00',
    );
    expect(jobLabel({ ...job, status: null }, 'ProteRadar', ahora)).not.toContain('✔');
  });
});
