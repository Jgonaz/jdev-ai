import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { preferences, queue } from '../../lib/voice.ts';
import type { VoiceSession } from '../../../shared/voice.ts';
import { IconSpeaker } from '../Icons.tsx';

export function VoiceButton({ name, created }: VoiceSession) {
  const key = name + ':' + created;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useSyncExternalStore(queue.subscribe, queue.snapshot);
  const active = queue.isActive(key);
  const pending = queue.has(key);
  const auto = queue.automatic(key);
  const error = queue.error(key);
  const loading = queue.fetching(key);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);
  const label = active && queue.blocked ? 'Pulsa para reproducir' : error || (pending ? 'Lectura en curso' : auto ? 'Lectura automática' : 'Lectura en voz alta');
  return (
    <div className="menu" ref={root} onKeyDown={e => {
      if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); }
    }}>
      <button className="icon-btn voice-button" title={label} aria-label={label} aria-expanded={open}
        data-enabled={auto || pending} onClick={() => setOpen(v => !v)}>
        <IconSpeaker />{(error || (active && queue.blocked)) && <span>!</span>}
      </button>
      {open && <div className="menu__list voice-menu" role="group" aria-label="Lectura en voz alta">
        {preferences().engine === 'edge' && <p className="hint">Edge enviará el texto a Microsoft.</p>}
        {active && <button className="menu__item" onClick={() => queue.paused ? queue.resume() : queue.pause()}>
          {queue.blocked ? 'Reproducir' : queue.paused ? 'Reanudar' : 'Pausar'}
        </button>}
        {pending ? <button className="menu__item" onClick={() => queue.stop(key)}>{active ? 'Detener lectura' : 'Quitar de la cola'}</button>
          : <button className="menu__item" disabled={loading} onClick={() => void queue.read({ name, created }, false)}>Escuchar última respuesta</button>}
        <label className="menu__item"><input type="checkbox" checked={auto} onChange={() => {
          if (auto) queue.close(key);
          else void queue.read({ name, created }, true);
        }} />Leer automáticamente</label>
        {error && <p className="hint" role="alert">{error}</p>}
      </div>}
    </div>
  );
}
