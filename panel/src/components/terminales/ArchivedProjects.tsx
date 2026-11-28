import { useId, useState } from 'react';
import { archivedProjects, archivedProjectsHeading } from '../../lib/projectArchive.ts';
import type { ProjectInfo } from '../../types.ts';
import { IconArchive, IconChevron } from '../Icons.tsx';
import { Monogram } from '../Monogram.tsx';
import type { useProjectMenu } from './ProjectMenu.tsx';

type ProjectHandlers = Pick<ReturnType<typeof useProjectMenu>, 'onContextMenu' | 'onKeyDown' | 'onClick'>;

/**
 * Apartado «Proyectos archivados (N)» de la barra lateral, debajo de «Archivadas»:
 * los proyectos que la persona apartó (ocultos en Ajustes), con su monograma y
 * color. Plegado por defecto y oculto si está vacío. El menú de cada fila ofrece
 * «Restaurar» y «Eliminar del disco…».
 *
 * No usa `Disclosure` (un menú emergente que se cierra con un clic fuera): es una
 * sección en el flujo, como «Archivadas», con el mismo botón con `aria-expanded`.
 */
export function ArchivedProjectsSection({ projects, menu }: { projects: readonly ProjectInfo[]; menu: ProjectHandlers }) {
  const [plegado, setPlegado] = useState(true);
  const idTitulo = useId();
  const idLista = useId();
  const archivados = archivedProjects(projects);
  if (archivados.length === 0) return null;
  return (
    <section className="slive slive--projects" aria-labelledby={idTitulo}>
      <h3 className="slive__heading" id={idTitulo}>
        <button type="button" className="slive__head" aria-expanded={!plegado} aria-controls={idLista} onClick={() => setPlegado(!plegado)}>
          <IconChevron size={11} className={`recent__chevron${plegado ? '' : ' recent__chevron--open'}`} />
          <IconArchive size={12} className="slive__icon" />
          <span>{archivedProjectsHeading(archivados.length)}</span>
        </button>
      </h3>
      <ul className="slive__list" id={idLista} hidden={plegado}>
        {archivados.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="slrow slrow--project"
              aria-label={`${p.name}, proyecto archivado`}
              aria-haspopup="menu"
              onClick={(e) => menu.onClick(e, p)}
              onContextMenu={(e) => menu.onContextMenu(e, p)}
              onKeyDown={(e) => menu.onKeyDown(e, p)}
            >
              <Monogram project={p} size="sm" />
              <span className="slrow__title">{p.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
