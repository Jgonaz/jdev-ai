import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inspectCodexInput, sendCodexMessage } from './codex-send.ts';
import { capturePane, pasteText, pressKey } from './tmux.ts';
import type { TmuxConfig } from './tmux.ts';

vi.mock('./tmux.ts', () => ({ capturePane: vi.fn(), pasteText: vi.fn(), pressKey: vi.fn() }));

// Extraído de Codex CLI 0.179.0 en tmux el 20-12-2026: entrada vacía, pegado
// multilínea y /model. Se omiten ruta, modelo y cuotas personales.
const screen = (text = '\x1b[2mAsk Codex to do anything') => [
  '  Local  ^x b cycle', '', '\x1b[1m›\x1b[0m ' + text.replaceAll('\n', '\n  '), '',
  '  modelo medium · Context 100% left · 0 in · 0 out', '',
].join('\n');
const menu = 'Select Model and Effort\n› 1. modelo (current)\n  enter select · esc back\n';
const cfg = { socket: 'codex-send-test' } as TmuxConfig;
let current: string;
const prepare = vi.fn(async () => true);
const validate = vi.fn(async () => true);
const confirm = vi.fn(async () => true);
const send = (text = 'hola') => sendCodexMessage(cfg, 'jdev-test-1', text, {
  prepare, validate, confirm, timing: { pasteMs: 1, pollMs: 1, confirmMs: 15 },
});

beforeEach(() => {
  vi.resetAllMocks();
  current = screen();
  prepare.mockResolvedValue(true);
  validate.mockResolvedValue(true);
  confirm.mockResolvedValue(true);
  vi.mocked(capturePane).mockImplementation(async () => current);
  vi.mocked(pasteText).mockImplementation(async (_cfg, _name, text) => { current = screen(text); return true; });
  vi.mocked(pressKey).mockImplementation(async () => { current = screen(); return true; });
});

describe('entrada Codex', () => {
  it('reconoce el pie posterior a una respuesta, con aviso de cuota y estado partido por anchura', () => {
    const afterTurn = screen()
      .replace('  Local  ^x b cycle', '  Worked for 3s\n  ⚠ 5h limit: 40% left · /status')
      .replace('  modelo medium · Context 100% left · 0 in · 0 out', '  modelo medium · Context 99% left · 5h 40%\n  left · weekly 36% left · 15K in · 20 out');
    expect(inspectCodexInput(afterTurn)).toEqual({ kind: 'empty', text: '' });
    expect(inspectCodexInput(afterTurn + '\n  Do you approve?\n  1. Yes').kind).toBe('blocked');
  });

  it('distingue el placeholder del mismo texto escrito por la persona', () => {
    expect(inspectCodexInput(screen()).kind).toBe('empty');
    expect(inspectCodexInput(screen('Ask Codex to do anything')).kind).toBe('draft');
    expect(inspectCodexInput(screen('uno\ndos'))).toEqual({ kind: 'draft', text: 'uno\ndos' });
    expect(inspectCodexInput(menu).kind).toBe('blocked');
    expect(inspectCodexInput('› \n').kind).toBe('blocked');
  });

  it.each([menu, screen('borrador previo'), '¿Autorizar este comando?\n› 1. Sí'])('no escribe ante una pantalla ocupada', async (value) => {
    current = value;
    expect(await send()).toMatchObject({ status: 409, body: { code: 'tui-busy' } });
    expect(pasteText).not.toHaveBeenCalled();
    expect(pressKey).not.toHaveBeenCalled();
  });

  it('entrega varias líneas con un único Enter y exige confirmación del registro', async () => {
    expect(await send('línea 1\nlínea 2')).toEqual({ status: 200, body: { sent: true } });
    expect(pasteText).toHaveBeenCalledWith(cfg, 'jdev-test-1', 'línea 1\nlínea 2');
    expect(pressKey).toHaveBeenCalledTimes(1);
    expect(pressKey).toHaveBeenCalledWith(cfg, 'jdev-test-1', 'Enter');
    expect(confirm).toHaveBeenCalled();
  });

  it('sin confirmación conserva la incertidumbre sin repetir Enter', async () => {
    confirm.mockResolvedValue(false);
    expect(await send()).toMatchObject({ status: 409, body: { code: 'delivery-uncertain' } });
    expect(pressKey).toHaveBeenCalledTimes(1);
  });

  it('si cambia la pantalla durante el pegado no pulsa Enter', async () => {
    vi.mocked(pasteText).mockImplementation(async () => { current = menu; return true; });
    expect(await send()).toMatchObject({ status: 409, body: { code: 'delivery-uncertain' } });
    expect(pressKey).not.toHaveBeenCalled();
  });

  it('rechaza un cambio de identidad antes de escribir', async () => {
    validate.mockResolvedValue(false);
    expect(await send()).toMatchObject({ status: 409, body: { code: 'tui-busy' } });
    expect(pasteText).not.toHaveBeenCalled();
  });

  it('los comandos no llegan a la terminal ni se interpretan como /btw de Claude', async () => {
    expect(await send('/btw pregunta')).toMatchObject({ status: 409 });
    expect(pasteText).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it('serializa los envíos para que no se mezclen sus pegados', async () => {
    let active = 0;
    let max = 0;
    prepare.mockImplementation(async () => { active++; max = Math.max(max, active); return true; });
    confirm.mockImplementation(async () => { active--; return true; });
    const results = await Promise.all([send('primero'), send('segundo')]);
    expect(results.map(r => r.status)).toEqual([200, 200]);
    expect(max).toBe(1);
  });
});
