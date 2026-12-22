import { isSlashCommand } from '../shared/chat.ts';
import { claveCerrojo, conCerrojo } from './chat-send.ts';
import { capturePane, pasteText, pressKey } from './tmux.ts';
import type { TmuxConfig } from './tmux.ts';

type Input = { kind: 'empty' | 'draft' | 'blocked'; text: string };
const BLOCKED: Input = { kind: 'blocked', text: '' };
const ansi = /\x1b\[[0-9;]*m/g;

/** Pantallas contrastadas con Codex 0.179.0. El color tenue distingue el
 * placeholder de un borrador que contenga exactamente las mismas palabras. */
export function inspectCodexInput(screen: string): Input {
  const raw = screen.split('\n');
  const lines = raw.map(l => l.replace(ansi, '').trimEnd());
  const prompt = lines.findLastIndex(l => l.startsWith('› '));
  if (prompt < 0) return BLOCKED;
  // «Local ^x b cycle» solo aparece al inicio: tras un turno hay duración y
  // avisos de cuota. La entrada se reconoce por el placeholder y su pie,
  // nunca por el último mensaje del historial.
  const footer = lines.findIndex((l, i) => i > prompt && /· Context \d+(?:[.,]\d+)?% left/.test(l));
  if (footer < 0) return BLOCKED;
  // Un menú o aviso interactivo bajo la entrada no es el compositor normal.
  if (lines.slice(footer + 1).some(l => l.trim() !== '' && !/^\s*(?:← for agents · \? for shortcuts|⚠ \d+ warnings? · f2 to view|left · weekly \d+%)/.test(l))) return BLOCKED;
  const text = [lines[prompt]!.slice(2), ...lines.slice(prompt + 1, footer).map(l => l.replace(/^ {2}/, ''))].join('\n').trimEnd();
  if (text === 'Ask Codex to do anything' && /\x1b\[(?:0;)?2mAsk Codex to do anything/.test(raw[prompt]!)) {
    return { kind: 'empty', text: '' };
  }
  return { kind: 'draft', text };
}

export type CodexSendOptions = {
  /** Comprueba terminal y conversación y prepara el cursor de confirmación.
   * Se ejecuta dentro del cerrojo, antes de pegar. */
  prepare: () => Promise<boolean>;
  validate: () => Promise<boolean>;
  /** Confirma el mensaje en la transcripción, sin escribir en ella. */
  confirm: () => Promise<boolean>;
  timing?: { pasteMs?: number; pollMs?: number; confirmMs?: number };
};

const busy = (error: string) => ({ status: 409, body: { error, code: 'tui-busy' } } as const);
const uncertain = () => ({ status: 409, body: {
  error: 'Comprueba en Terminal si el mensaje llegó a Codex antes de reenviarlo.', code: 'delivery-uncertain',
} } as const);
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const visible = (text: string) => text.split('\n').map(l => l.trimEnd()).join('\n').trimEnd();

export async function sendCodexMessage(cfg: TmuxConfig, name: string, text: string, options: CodexSendOptions) {
  return conCerrojo(claveCerrojo(cfg, name), async () => {
    if (isSlashCommand(text)) return busy('Los comandos de Codex se ejecutan desde Terminal.');
    if (!await options.prepare()) return busy('No se pudo confirmar la identidad de la terminal Codex.');
    const screen = await capturePane(cfg, name, true);
    if (screen === null || inspectCodexInput(screen).kind !== 'empty') {
      return busy('Codex tiene un borrador, un menú o una entrada no reconocida. Continúa en Terminal.');
    }
    if (!await options.validate()) return busy('La conversación de Codex ha cambiado. Continúa en Terminal.');
    // Tras empezar a pegar, cualquier fallo deja una entrega incierta. Nunca
    // repetimos Enter ni borramos texto de la terminal para intentar recuperarla.
    try {
      if (!await pasteText(cfg, name, text)) return uncertain();
      await wait(options.timing?.pasteMs ?? 1000);
      const pasted = await capturePane(cfg, name, true);
      const input = pasted === null ? BLOCKED : inspectCodexInput(pasted);
      if (input.kind !== 'draft' || visible(input.text) !== visible(text) || !await options.validate()) return uncertain();
      if (!await pressKey(cfg, name, 'Enter')) return uncertain();
      const end = Date.now() + (options.timing?.confirmMs ?? 5000);
      do {
        if (!await options.validate()) return uncertain();
        if (await options.confirm()) return { status: 200, body: { sent: true } } as const;
        await wait(options.timing?.pollMs ?? 150);
      } while (Date.now() < end);
      return uncertain();
    } catch { return uncertain(); }
  });
}
