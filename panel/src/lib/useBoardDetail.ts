import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api.ts';
import type { MoveResult } from '../api.ts';

// Carga y movimiento del panel de detalle, común al backlog y al roadmap: lo que
// cambia entre ellos (peticiones y textos) llega como parámetro.

export type Notice = { kind: 'ok' | 'warn' | 'error'; text: string };

type Versionado = { id: string; etag: string; status: string };

export function useBoardDetail<D extends Versionado & { path: string }, S extends string>(opts: {
  projectId: string;
  itemId: string;
  load: (projectId: string, itemId: string) => Promise<D>;
  move: (projectId: string, itemId: string, to: S, etag: string) => Promise<MoveResult<D>>;
  /** Versión en la última lista, para avisar si ha cambiado en disco, y momento en que se cargó. */
  listItem: Versionado | undefined;
  listStamp: number;
  stateLabels: Record<S, string>;
  /** «Movido» o «Movida», según el género de lo que se mueve. */
  movedWord?: string;
  /** Aviso de un 404. */
  missingText: string;
  /** Aviso de un 409 que trae la versión actual. */
  conflictText: string;
  onMoved: () => void;
  /** No existe (404): la pantalla quita el identificador de la URL. */
  onMissing: () => void;
}) {
  const { projectId, itemId, load, onMoved, listItem } = opts;
  // En una ref: un callback nuevo de la pantalla no debe recargar el detalle.
  const alFaltar = useRef(opts.onMissing);
  alFaltar.current = opts.onMissing;
  const textoFalta = useRef(opts.missingText);
  textoFalta.current = opts.missingText;
  const [detalle, setDetalle] = useState<D | null>(null);
  const [cargadoEn, setCargadoEn] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pestana, setPestana] = useState<'lectura' | 'fuente'>('lectura');
  const [aviso, setAviso] = useState<Notice | null>(null);
  const [moviendo, setMoviendo] = useState(false);
  const [descartado, setDescartado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const seq = useRef(0);

  const cargar = useCallback(
    (opciones?: { keepNotice?: boolean }) => {
      const n = ++seq.current;
      if (!opciones?.keepNotice) setAviso(null);
      setDescartado(false);
      load(projectId, itemId)
        .then((d) => {
          if (n !== seq.current) return;
          setDetalle(d);
          setCargadoEn(Date.now());
          setError(null);
        })
        .catch((e: unknown) => {
          if (n !== seq.current) return;
          setDetalle(null);
          const noExiste = e instanceof ApiError && e.status === 404;
          setError(noExiste ? textoFalta.current : e instanceof Error ? e.message : String(e));
          if (noExiste) alFaltar.current();
        });
    },
    [load, projectId, itemId],
  );

  useEffect(() => {
    setDetalle(null);
    setError(null);
    setPestana('lectura');
    cargar();
  }, [cargar]);

  // Al abrir otro elemento, el foco va a su título (para lectores de pantalla y teclado).
  const enfocado = useRef<string | null>(null);
  useEffect(() => {
    if (detalle && enfocado.current !== detalle.id) {
      enfocado.current = detalle.id;
      titulo.current?.focus({ preventScroll: true });
    }
  }, [detalle]);

  const mover = async (to: S) => {
    if (!detalle || moviendo) return;
    setMoviendo(true);
    setAviso(null);
    setDescartado(false);
    const r = await opts.move(projectId, detalle.id, to, detalle.etag);
    setMoviendo(false);
    if (r.ok) {
      setDetalle(r.item);
      setCargadoEn(Date.now());
      setAviso({ kind: 'ok', text: `${opts.movedWord ?? 'Movido'} a ${opts.stateLabels[to]} (${r.item.path}).` });
      setDescartado(to === 'discarded');
      onMoved();
      return;
    }
    if (r.status === 409) {
      if (r.item) {
        setDetalle(r.item);
        setCargadoEn(Date.now());
      } else {
        cargar({ keepNotice: true });
      }
      setAviso({ kind: 'warn', text: r.item ? opts.conflictText : r.error });
      onMoved();
      return;
    }
    setAviso({ kind: 'error', text: r.status === 0 ? `${r.error} No se ha movido nada.` : r.error });
  };

  // Una lista posterior al detalle con otra versión (o sin el elemento). El etag
  // incluye la carpeta, pero se compara también el estado por si acaso.
  const listaPosterior = opts.listStamp > cargadoEn;
  const cambiado =
    detalle !== null && listaPosterior && (listItem === undefined || listItem.etag !== detalle.etag || listItem.status !== detalle.status);
  const movidoFuera = cambiado && listItem !== undefined && listItem.status !== detalle?.status;

  return { detalle, error, pestana, setPestana, aviso, moviendo, descartado, titulo, cargar, mover, listaPosterior, cambiado, movidoFuera };
}
