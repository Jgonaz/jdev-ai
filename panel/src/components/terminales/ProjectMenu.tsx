import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { archivePatch, canArchive, canDelete } from '../../lib/projectArchive.ts';
import { useSettings } from '../../state/SettingsContext.tsx';
import type { ProjectInfo } from '../../types.ts';
import { ContextMenu } from '../ContextMenu.tsx';
import type { MenuAction } from '../ContextMenu.tsx';
import { IconArchive, IconRestore, IconTrash } from '../Icons.tsx';
import { DeleteProjectDialog } from './DeleteProjectDialog.tsx';

type Target = { id: number; project: ProjectInfo; x: number; y: number; origin: HTMLElement | null };

// Igual que en los menús de las sesiones y las conversaciones: algunos navegadores
// lanzan además «contextmenu» con la tecla ContextMenu; un clic real anula la guarda.
const KEY_GUARD_MS = 500;

/**
 * Menú contextual de un proyecto de la barra lateral. En la cabecera de un
 * proyecto visible ofrece «Archivar proyecto» (no al harness); en «Proyectos
 * archivados», «Restaurar» y «Eliminar del disco…» (esta no para el harness).
 * Se abre con clic derecho, la tecla ContextMenu o Mayús+F10 y, en las filas
 * archivadas, también con un clic. El llamador pasa los manejadores a cada
 * elemento y coloca `menu` una sola vez; `open` indica si hay un menú abierto.
 */
export function useProjectMenu() {
  const [target, setTarget] = useState<Target | null>(null);
  const contador = useRef(0);
  const ultimaTecla = useRef(0);

  useEffect(() => {
    const raton = () => {
      ultimaTecla.current = 0;
    };
    window.addEventListener('mousedown', raton, true);
    return () => window.removeEventListener('mousedown', raton, true);
  }, []);

  const abrir = useCallback((project: ProjectInfo, x: number, y: number, origin: HTMLElement | null) => {
    contador.current += 1;
    setTarget({ id: contador.current, project, x, y, origin });
  }, []);

  const onContextMenu = useCallback(
    (e: MouseEvent<HTMLElement>, project: ProjectInfo) => {
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() - ultimaTecla.current < KEY_GUARD_MS) return;
      abrir(project, e.clientX, e.clientY, e.currentTarget);
    },
    [abrir],
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>, project: ProjectInfo) => {
      if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
      e.preventDefault();
      e.stopPropagation();
      ultimaTecla.current = Date.now();
      const caja = e.currentTarget.getBoundingClientRect();
      abrir(project, caja.left + Math.min(24, caja.width / 2), caja.bottom - 4, e.currentTarget);
    },
    [abrir],
  );

  // Clic en una fila archivada: no tiene otra acción, así que abre su menú bajo ella (sin depender del clic derecho).
  const onClick = useCallback(
    (e: MouseEvent<HTMLElement>, project: ProjectInfo) => {
      const caja = e.currentTarget.getBoundingClientRect();
      abrir(project, e.clientX || caja.left + 24, e.clientY || caja.bottom - 4, e.currentTarget);
    },
    [abrir],
  );

  const alTerminar = useCallback((id: number) => setTarget((t) => (t?.id === id ? null : t)), []);
  const menu: ReactNode = target ? <Host key={target.id} target={target} onDone={alTerminar} /> : null;
  return { menu, open: target !== null, onContextMenu, onKeyDown, onClick };
}

function Host({ target, onDone }: { target: Target; onDone: (id: number) => void }) {
  const { project, x, y, origin, id } = target;
  const { update } = useSettings();
  const [menuAbierto, setMenuAbierto] = useState(true);
  const [eliminando, setEliminando] = useState(false);
  const devolverFoco = useRef(false);

  useEffect(() => {
    if (menuAbierto || eliminando) return;
    if (devolverFoco.current && origin?.isConnected) origin.focus();
    onDone(id);
  }, [menuAbierto, eliminando, origin, id, onDone]);

  const actions: MenuAction[] = [];
  if (canArchive(project)) {
    actions.push({ id: 'archivar', label: 'Archivar proyecto', icon: <IconArchive size={14} />, onSelect: () => update(archivePatch(project.id, true)) });
  }
  if (!project.visible) {
    actions.push({ id: 'restaurar', label: 'Restaurar', icon: <IconRestore size={14} />, onSelect: () => update(archivePatch(project.id, false)) });
  }
  if (canDelete(project)) {
    actions.push({ id: 'eliminar', label: 'Eliminar del disco…', icon: <IconTrash size={14} />, danger: true, onSelect: () => setEliminando(true) });
  }

  // Sin acciones que ofrecer (el harness visible) no hay menú que cerrar: se retira el anfitrión.
  const sinAcciones = actions.length === 0;
  useEffect(() => {
    if (sinAcciones) onDone(id);
  }, [sinAcciones, id, onDone]);

  return (
    <>
      {menuAbierto && !sinAcciones && (
        <ContextMenu
          label={`Acciones de ${project.name}`}
          actions={actions}
          x={x}
          y={y}
          onClose={(devolver) => {
            if (devolver) devolverFoco.current = true;
            setMenuAbierto(false);
          }}
          onPick={(a) => {
            // Al archivar la cabecera desaparece y al restaurar la fila también; «Eliminar» abre un diálogo propio: solo se devuelve el foco si el origen sigue ahí.
            devolverFoco.current = a.id !== 'eliminar';
            setMenuAbierto(false);
            a.onSelect();
          }}
        />
      )}
      {eliminando && <DeleteProjectDialog project={project} onClose={() => setEliminando(false)} />}
    </>
  );
}
