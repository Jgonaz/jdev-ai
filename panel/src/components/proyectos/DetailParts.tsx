import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import type { Notice } from '../../lib/useBoardDetail.ts';
import { IconAlert } from '../Icons.tsx';

// Piezas comunes a los detalles del backlog y del roadmap.

/** Cabecera YAML con las claves de primer nivel coloreadas y el valor de status destacado. */
export function HeaderYaml({ text }: { text: string }) {
  return (
    <pre className="ddet__yaml">
      <span className="ddet__yaml-sep">---</span>
      {'\n'}
      {text.split(/\r?\n/).map((l, i) => {
        const m = /^([A-Za-z_][\w-]*)(:)(.*)$/.exec(l);
        return (
          <span key={i}>
            {m ? (
              <>
                <span className="ddet__yaml-key">{m[1]}</span>
                {m[2]}
                {m[1] === 'status' ? <span className="ddet__yaml-status">{m[3]}</span> : m[3]}
              </>
            ) : (
              l
            )}
            {'\n'}
          </span>
        );
      })}
      <span className="ddet__yaml-sep">---</span>
    </pre>
  );
}

/** Menú «Mover a…»: los estados destino, con la carpeta de cada uno. */
export function MoveMenu<S extends string>(props: {
  targets: readonly S[];
  labels: Record<S, string>;
  disabled: boolean;
  busy: boolean;
  onMove: (to: S) => void;
  describedBy?: string;
  /** Por qué no se puede mover (con `disabled`). */
  disabledNote: string;
  /** El botón que abre el menú: su clase, su contenido y su nombre si no tiene texto. */
  trigger: { className: string; content: ReactNode; label?: string };
  /** Clase extra del contenedor. */
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const idMenu = useId();

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', fuera);
    raiz.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierto]);

  const alPulsar = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') {
      // Con el menú cerrado no hay nada que cerrar aquí: Escape sigue hacia el detalle.
      if (!abierto) return;
      // Solo cierra el menú, no el detalle.
      e.stopPropagation();
      setAbierto(false);
      raiz.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(raiz.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div className={props.className ? `menu ${props.className}` : 'menu'} ref={raiz} onKeyDown={alPulsar}>
      <button
        type="button"
        className={props.trigger.className}
        aria-label={props.trigger.label}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        {props.trigger.content}
      </button>
      {abierto && (
        <div id={idMenu} className="menu__list menu__list--up" role="menu" aria-label="Mover a…">
          <span className="menu__title" aria-hidden="true">
            Mover a…
          </span>
          {props.targets.map((d) => (
            <button
              key={d}
              type="button"
              role="menuitem"
              className="menu__item"
              disabled={props.disabled || props.busy}
              aria-describedby={props.disabled ? props.describedBy : undefined}
              onClick={() => {
                // La opción desaparece al cerrar el menú: el foco vuelve al botón para no caer en <body>
                // (desde ahí Escape ya no cerraba el detalle).
                raiz.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus();
                setAbierto(false);
                props.onMove(d);
              }}
            >
              <span className="menu__state">{props.labels[d]}</span>
              <span className="menu__folder">{d}/</span>
            </button>
          ))}
          {props.disabled && <p className="menu__note">{props.disabledNote}</p>}
        </div>
      )}
    </div>
  );
}

/** Avisos del detalle: el resultado de la última acción y los cambios hechos desde fuera. */
export function DetailNotices(props: {
  notice: Notice | null;
  /** El archivo ha cambiado en disco desde que se cargó el detalle. */
  changed: boolean;
  /** Estado al que se ha movido desde fuera, ya con su nombre; null si sigue donde estaba. */
  movedTo: string | null;
  /** Sigue en la última lista. */
  listed: boolean;
  /** Recordatorio tras descartar; null si no toca. */
  reminder: string | null;
  onReload: () => void;
}) {
  const { notice: aviso, changed: cambiado } = props;
  return (
    <div className="ddet__live" aria-live="polite">
      {aviso && !(cambiado && aviso.kind === 'ok') && (
        <p className={`ddet__notice ddet__notice--${aviso.kind}`} role={aviso.kind === 'error' ? 'alert' : undefined}>
          {aviso.kind !== 'ok' && <IconAlert size={14} />}
          {aviso.text}
        </p>
      )}
      {props.reminder !== null && !cambiado && <p className="ddet__notice ddet__notice--info">{props.reminder}</p>}
      {cambiado && (!aviso || aviso.kind === 'ok') && (
        <p className="ddet__notice ddet__notice--warn">
          <IconAlert size={14} />
          {props.movedTo !== null
            ? `Se ha movido a ${props.movedTo} desde fuera.`
            : props.listed
              ? 'El archivo ha cambiado en disco.'
              : 'El archivo ya no está donde estaba.'}{' '}
          <button type="button" className="link-btn" onClick={props.onReload}>
            Ver la versión actual
          </button>
        </p>
      )}
    </div>
  );
}
