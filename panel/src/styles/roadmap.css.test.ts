import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// El plan por fases usa solo variables de los temas y sus textos llegan a 4,5:1 en los seis.
const lee = (archivo: string) => readFileSync(new URL(archivo, import.meta.url), 'utf8');
const css = lee('./roadmap.css');
const tokens = lee('./tokens.css');

const temas = new Map([...tokens.matchAll(/:root(?:,\s*:root)?\[data-theme='(\w+)'\]\s*\{([^}]*)\}/g)].map(([, nombre, cuerpo]) => [nombre!, cuerpo!] as const));

type Rgb = [number, number, number];
const color = (tema: string, variable: string): Rgb => {
  const c = new RegExp(`${variable}:\\s*#([0-9a-fA-F]{6})`).exec(temas.get(tema)!)?.[1];
  if (!c) throw new Error(`${tema}: falta ${variable}`);
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
};
/** `color-mix(in srgb, a P%, b)`. */
const mezcla = (a: Rgb, p: number, b: Rgb): Rgb => a.map((v, i) => v * p + b[i]! * (1 - p)) as Rgb;
const luminancia = (c: Rgb): number => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contraste = (a: Rgb, b: Rgb): number => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe('estilos del roadmap', () => {
  it('no lleva colores propios', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
  });

  for (const tema of ['carbon', 'grafito', 'pizarra', 'fosforo', 'papel', 'contraste']) {
    it(`${tema}: el texto de las filas y de la acción principal llega a 4,5:1`, () => {
      const v = (nombre: string) => color(tema, nombre);
      const tarjeta = v('--bg-card');
      const fondos: [string, Rgb][] = [
        ['tarjeta', tarjeta],
        ['siguiente', mezcla(v('--link'), 0.09, tarjeta)],
        ['elegida', v('--bg-surface')],
        ['al pasar', mezcla(v('--bg-raised'), 0.55, tarjeta)],
      ];
      for (const [fondo, b] of fondos) {
        for (const texto of ['--fg', '--fg-soft', '--fg-muted', '--waiting-text', '--working-text']) {
          expect(contraste(v(texto), b), `${texto} en la fila ${fondo}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      // La posición de las filas atenuadas (la siguiente nunca lo está).
      for (const [fondo, b] of fondos.filter(([f]) => f !== 'siguiente')) {
        expect(contraste(v('--fg-faint'), b), `--fg-faint en la fila ${fondo}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const boton of ['--link', '--link-hover']) expect(contraste(v('--bg'), v(boton)), `--bg sobre ${boton}`).toBeGreaterThanOrEqual(4.5);
    });
  }
});
