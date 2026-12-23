import { useCallback, useEffect, useMemo, useState } from 'react';

export type Route = 'inicio' | 'terminales' | 'backlog' | 'roadmap' | 'cambios' | 'guias' | 'skills' | 'mcps' | 'historial' | 'ajustes';

/** Pantalla que se muestra con la URL sin ruta (ajuste «Pantalla al abrir»). */
export type StartScreen = 'inicio' | 'terminales';

/** Pantallas de un proyecto, a las que se llega desde el menú «Proyectos». */
export type ProjectScreen = 'backlog' | 'roadmap' | 'cambios' | 'guias' | 'skills' | 'mcps';
export const PROJECT_SCREENS: readonly ProjectScreen[] = ['backlog', 'roadmap', 'cambios', 'guias', 'skills', 'mcps'];

/**
 * Identificador reservado de la entrada «Usuario» de las pantallas Skills y MCPs
 * (`#/skills/~usuario`, `#/mcps/~usuario`): lo de usuario se muestra como si fuera un
 * proyecto más. Los identificadores de proyecto son nombres de carpeta, así que
 * en teoría podría chocar con uno que empiece por `~`; en esas pantallas gana el de usuario.
 */
export const USER_PROJECT = '~usuario';

/** ¿La ruta pide la entrada «Usuario» (que solo existe en Skills y MCPs)? */
export const isUserEntry = (pantalla: ProjectScreen, proyecto: string | null): boolean => (pantalla === 'skills' || pantalla === 'mcps') && proyecto === USER_PROJECT;

export const isProjectScreen = (r: Route | string | null | undefined): r is ProjectScreen => PROJECT_SCREENS.some((p) => p === r);

export type ResolvedRoute = {
  route: Route;
  /**
   * Proyecto de las rutas por proyecto (`#/backlog/<id>`, `#/roadmap/<id>`, `#/cambios/<id>`,
   * `#/guias/<id>`, `#/skills/<id>`, `#/mcps/<id>`) y del historial (`#/historial/<id>/<archivo>`).
   */
  project: string | null;
  /**
   * Elemento del backlog de `#/backlog/<id>/<itemId>`, tarea de `#/roadmap/<id>/<tarea>`, nombre de la skill de
   * `#/skills/<id>/<nombre>`, nombre del MCP de `#/mcps/<id>/<nombre>`, ruta de la guía de
   * `#/guias/<id>/<ruta>`, lugar de `#/cambios/<id>/(main[/<archivo>]|wt/<worktree>[/<archivo>])`
   * (ver `parseCambiosItem`) o archivo de la entrada de `#/historial/<id>/<archivo>`.
   */
  item: string | null;
  /** La URL no lleva ruta: la pantalla es la de «Pantalla al abrir». */
  implicit: boolean;
  /** El hash pedido no es una ruta conocida y debe quitarse (vuelve a la pantalla al abrir). */
  normalize: boolean;
  /**
   * Hash al que hay que sustituir el pedido: las rutas antiguas `#/proyectos…`
   * (de enlaces guardados) se traducen a las de cada pantalla. null si no hay que corregir.
   */
  redirect: string | null;
};

const decodificar = (s: string | undefined): string | null => {
  if (s === undefined || s === '') return null;
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};

/** Ruta de una guía (`a/b.md`) o de un lugar de Cambios (`wt/ts/src/a.ts`) a partir de los segmentos de la URL, o null si no hay o alguno no se decodifica. */
const decodificarRuta = (partes: string[]): string | null => {
  if (partes.length === 0) return null;
  const decodificadas = partes.map(decodificar);
  return decodificadas.every((d) => d !== null) ? decodificadas.join('/') : null;
};

// `worktrees` es el nombre antiguo de la pantalla Cambios.
const NOMBRES_ANTIGUOS: Record<string, ProjectScreen> = { worktrees: 'cambios', guias: 'guias', backlog: 'backlog' };

// Formato de los identificadores del backlog (el mismo que ITEM_ID_RE de server/backlog.ts).
const ITEM_ID = /^BL-[0-9]{8}-[0-9]{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Y el de las tareas del roadmap (el mismo que TASK_ID_RE de server/roadmap.ts).
const TASK_ID = /^RM-[0-9]{8}-[0-9]{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function resolveRoute(hash: string, start: StartScreen = 'inicio'): ResolvedRoute {
  const clave = hash.replace(/^#\/?/, '');
  const base = { project: null, item: null, implicit: false, normalize: false, redirect: null };
  if (clave === '') return { ...base, route: start, implicit: true };
  if (clave === 'ajustes' || clave === 'terminales' || clave === 'inicio') return { ...base, route: clave };
  const partes = clave.split('/');
  if ((partes[0] === 'backlog' || partes[0] === 'roadmap') && partes.length <= 3) {
    const route = partes[0];
    const project = decodificar(partes[1]);
    const item = decodificar(partes[2]);
    // Un elemento o una tarea con formato imposible se quita de la URL sin preguntar al servidor.
    if (partes[2] !== undefined && (item === null || !(route === 'backlog' ? ITEM_ID : TASK_ID).test(item))) {
      return { ...base, route, project, redirect: projectHref(route, project, null) };
    }
    return { ...base, route, project, item };
  }
  // Cambios y Guías: el elemento (`main/<archivo>`, `wt/<worktree>/<archivo>`, la guía) puede tener subcarpetas, así que ocupa el resto de la URL.
  if (partes[0] === 'cambios') {
    const project = decodificar(partes[1]);
    const item = decodificarRuta(partes.slice(2));
    // Un lugar o archivo que no se puede decodificar, o que no es `main…` ni `wt/<worktree>…`, se quita de la URL.
    if (partes.length > 2 && (item === null || parseCambiosItem(item) === null)) {
      return { ...base, route: 'cambios', project, redirect: projectHref('cambios', project, null) };
    }
    return { ...base, route: 'cambios', project, item };
  }
  // Ruta antigua `#/worktrees[/<id>[/<worktree>[/<archivo>]]]`: es la de Cambios con ese worktree.
  if (partes[0] === 'worktrees') {
    const project = decodificar(partes[1]);
    const wt = decodificarRuta(partes.slice(2));
    const item = wt === null ? null : cambiosItem({ kind: 'wt', name: wt.split('/')[0]! }, wt.split('/').slice(1).join('/') || null);
    return { ...base, route: 'cambios', project, item, redirect: projectHref('cambios', project, item) };
  }
  if (partes[0] === 'guias') {
    const project = decodificar(partes[1]);
    const item = decodificarRuta(partes.slice(2));
    // Una guía que no se puede decodificar se quita de la URL.
    if (partes.length > 2 && item === null) {
      return { ...base, route: 'guias', project, redirect: projectHref('guias', project, null) };
    }
    return { ...base, route: 'guias', project, item };
  }
  // Skills y MCPs: el elemento es el nombre de la skill o del MCP, un solo segmento.
  if ((partes[0] === 'skills' || partes[0] === 'mcps') && partes.length <= 3) {
    const route = partes[0];
    const project = decodificar(partes[1]);
    const item = decodificar(partes[2]);
    if (partes[2] !== undefined && item === null) {
      return { ...base, route, project, redirect: projectHref(route, project, null) };
    }
    return { ...base, route, project, item };
  }
  // Ruta antigua `#/proyectos[/<id>[/<elemento o pestaña>]]`: se traduce a la de la pantalla.
  // Los identificadores del backlog empiezan por `BL-`, así que un elemento nunca se confunde con una pestaña.
  if (partes[0] === 'proyectos' && partes.length <= 3) {
    const project = decodificar(partes[1]);
    const tercero = partes[2];
    const pantalla: ProjectScreen = (tercero !== undefined && Object.hasOwn(NOMBRES_ANTIGUOS, tercero) ? NOMBRES_ANTIGUOS[tercero] : undefined) ?? 'backlog';
    const item = pantalla === 'backlog' && tercero !== 'backlog' ? decodificar(tercero) : null;
    return { ...base, route: pantalla, project, item, redirect: projectHref(pantalla, project, item) };
  }
  if (partes[0] === 'historial' && partes.length <= 3) {
    const project = decodificar(partes[1]);
    const item = decodificar(partes[2]);
    // Una entrada necesita proyecto y archivo; si falta alguno se muestra la lista sola.
    return project && item ? { ...base, route: 'historial', project, item } : { ...base, route: 'historial' };
  }
  return { ...base, route: start, implicit: true, normalize: true };
}

export function parseRoute(hash: string): Route {
  return resolveRoute(hash).route;
}

export function routeHref(ruta: Route): string {
  return `#/${ruta}`;
}

/**
 * Ruta de una pantalla de proyecto: `#/backlog[/<id>[/<itemId>]]`, `#/roadmap[/<id>[/<tarea>]]`,
 * `#/cambios[/<id>[/<lugar>]]` (el elemento es `cambiosItem(lugar, archivo)`) o
 * `#/guias[/<id>[/<ruta de la guía>]]`, `#/skills[/<id>[/<nombre>]]` o `#/mcps[/<id>[/<nombre>]]`. Sin proyecto, la pantalla elige el último
 * usado, o el primero visible (Cambios, el primero con cambios). El elemento de
 * Cambios y Guías conserva sus `/` y codifica cada tramo; el del Backlog, el del Roadmap y el de
 * Skills y MCPs (un nombre) se codifica entero.
 */
export function projectHref(pantalla: ProjectScreen, proyecto?: string | null, item?: string | null): string {
  const raiz = `#/${pantalla}`;
  if (!proyecto) return raiz;
  const p = `${raiz}/${encodeURIComponent(proyecto)}`;
  if (!item) return p;
  return pantalla === 'backlog' || pantalla === 'roadmap' || pantalla === 'skills' || pantalla === 'mcps' ? `${p}/${encodeURIComponent(item)}` : `${p}/${item.split('/').map(encodeURIComponent).join('/')}`;
}

/** Dónde se miran los cambios: el checkout principal o un worktree por nombre. */
export type PlaceRef = { kind: 'main' } | { kind: 'wt'; name: string };

/**
 * Lugar y archivo del elemento de `#/cambios/<id>/<elemento>`: `main[/<archivo>]` o
 * `wt/<worktree>[/<archivo>]`; sin elemento es el checkout principal. null si el
 * elemento no tiene esa forma (el prefijo evita confundir un worktree con una carpeta).
 */
export function parseCambiosItem(item: string | null): { place: PlaceRef; file: string | null } | null {
  if (item === null || item === '') return { place: { kind: 'main' }, file: null };
  const partes = item.split('/');
  if (partes[0] === 'main') return { place: { kind: 'main' }, file: partes.slice(1).join('/') || null };
  if (partes[0] === 'wt' && partes[1]) return { place: { kind: 'wt', name: partes[1] }, file: partes.slice(2).join('/') || null };
  return null;
}

/** Elemento de la ruta de Cambios para un lugar y, opcionalmente, un archivo de sus cambios; null es el checkout principal sin archivo. */
export function cambiosItem(place: PlaceRef, file?: string | null): string | null {
  if (place.kind === 'main') return file ? `main/${file}` : null;
  return file ? `wt/${place.name}/${file}` : `wt/${place.name}`;
}

/** `#/historial` o `#/historial/<proyecto>/<archivo>`. */
export function historyHref(proyecto?: string | null, archivo?: string | null): string {
  if (!proyecto || !archivo) return '#/historial';
  return `#/historial/${encodeURIComponent(proyecto)}/${encodeURIComponent(archivo)}`;
}

/**
 * Hash canónico de una pantalla de proyecto para lo que se muestra, o null si el
 * pedido ya lo es. Un proyecto inexistente u oculto se sustituye por el mostrado
 * (sin elemento), y el elemento se quita si no se muestra (`withItem` falso: un
 * elemento, una guía o un worktree que no existe).
 */
export function canonicalProjectHref(
  pantalla: ProjectScreen,
  pedido: { project: string | null; item: string | null },
  mostrado: string,
  withItem = true,
): string | null {
  const item = pedido.project === mostrado && withItem ? pedido.item : null;
  return pedido.project === mostrado && pedido.item === item ? null : projectHref(pantalla, mostrado, item);
}

/**
 * Enrutado mínimo por hash: no hace falta una librería para siete pantallas.
 * Sin ruta se muestra la pantalla de `start` (y la sigue si cambia el ajuste);
 * las rutas desconocidas se quitan de la URL con replaceState, para que Atrás
 * no vuelva a la ruta rota.
 */
export function useRoute(start: StartScreen): {
  ruta: Route;
  proyecto: string | null;
  elemento: string | null;
  /** La pantalla sale de «Pantalla al abrir» (URL sin ruta). */
  implicita: boolean;
  navegar: (r: Route) => void;
  /** Sustituye el hash sin añadir una entrada al historial (Atrás no vuelve a la URL corregida). */
  reemplazar: (hash: string) => void;
} {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const aplicar = () => {
      const actual = window.location.hash;
      const resuelta = resolveRoute(actual);
      if (resuelta.normalize) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setHash('');
      } else if (resuelta.redirect !== null) {
        // Ruta antigua de Proyectos: se sustituye por la de su pantalla, sin entrada nueva en el historial.
        window.history.replaceState(null, '', window.location.pathname + window.location.search + resuelta.redirect);
        setHash(resuelta.redirect);
      } else setHash(actual);
    };
    aplicar();
    window.addEventListener('hashchange', aplicar);
    return () => window.removeEventListener('hashchange', aplicar);
  }, []);
  const navegar = useCallback((r: Route) => {
    window.location.hash = routeHref(r);
  }, []);
  // replaceState no emite hashchange: se actualiza el estado a mano.
  const reemplazar = useCallback((nuevo: string) => {
    window.history.replaceState(null, '', nuevo);
    setHash(nuevo);
  }, []);
  const resuelta = useMemo(() => resolveRoute(hash, start), [hash, start]);
  return {
    ruta: resuelta.route,
    proyecto: resuelta.project,
    elemento: resuelta.item,
    implicita: resuelta.implicit,
    navegar,
    reemplazar,
  };
}
