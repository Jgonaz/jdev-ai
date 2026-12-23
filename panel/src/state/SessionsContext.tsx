import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, wsUrl } from '../api.ts';
import { applyArchive } from '../lib/archive.ts';
import { sessionNamesKey } from '../lib/recent.ts';
import { effectiveProject } from '../lib/sessions.ts';
import { parseAccount } from '../lib/statusline.ts';
import type { AccountLimits, CommitPhase, Done, ProjectInfo, RecentSession, SessionInfo } from '../types.ts';
import { useSettings } from './SettingsContext.tsx';

type SessionsValue = {
  sessions: SessionInfo[];
  /** Proyectos con los overrides de Ajustes ya aplicados. */
  projects: ProjectInfo[];
  /** Socket de tmux del servidor (null hasta cargar la lista). */
  tmuxSocket: string | null;
  /** HOME del usuario del servidor (null hasta cargar la lista): expande las rutas «~/…». */
  home: string | null;
  loaded: boolean;
  connected: boolean;
  error: string | null;
  /** Límites de 5 h y 7 días de la cuenta (de la sesión de Claude del panel con datos más recientes); null si no se conocen. */
  account: AccountLimits | null;
  /** Añade o sustituye una sesión recién creada sin esperar al evento. */
  upsert: (s: SessionInfo) => void;
  reloadProjects: () => void;
  /** Sesiones recientes de Claude que se pueden retomar (sin las que ya están en el panel). */
  recent: RecentSession[];
  reloadRecent: () => void;
  /** Archiva o desarchiva una sesión del panel (por su nombre) o una conversación fuera del panel (por su id); lanza si el servidor la rechaza. */
  setArchived: (kind: 'session' | 'conversation', id: string, archived: boolean) => Promise<void>;
  /** Elimina definitivamente una sesión o conversación archivada (no se puede deshacer). */
  deleteArchived: (kind: 'session' | 'conversation', id: string) => Promise<void>;
  /** Marca una conversación como hecha (con nota opcional) o la reabre; lanza si el servidor lo rechaza. */
  setDone: (clave: string, state: 'done' | 'open', note?: string) => Promise<void>;
  /** Suscribe a los avisos `{type:'backlog', project}` de /ws/events; devuelve la baja. */
  onBacklogChange: (cb: (project: string) => void) => () => void;
  /** Suscribe a los avisos `{type:'history', project}` de /ws/events; devuelve la baja. */
  onHistoryChange: (cb: (project: string) => void) => () => void;
  /** Suscribe a las fases `{type:'backlog-commit', project, phase}` del commit del backlog; devuelve la baja. */
  onBacklogCommitPhase: (cb: (project: string, phase: CommitPhase) => void) => () => void;
  /** Suscribe a los avisos `{type:'roadmap', project}` de /ws/events; devuelve la baja. */
  onRoadmapChange: (cb: (project: string) => void) => () => void;
  /** Suscribe a las fases `{type:'roadmap-commit', project, phase}` del commit del roadmap; devuelve la baja. */
  onRoadmapCommitPhase: (cb: (project: string, phase: CommitPhase) => void) => () => void;
};

const Ctx = createContext<SessionsValue | null>(null);

const BACKOFF_MIN = 500;
const BACKOFF_MAX = 10_000;
const RECENT_POLL_MS = 30_000;
const RECENT_DEBOUNCE_MS = 600;

export function SessionsProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [rawProjects, setRawProjects] = useState<ProjectInfo[]>([]);
  const [tmuxSocket, setTmuxSocket] = useState<string | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentSession[]>([]);
  const [account, setAccount] = useState<AccountLimits | null>(null);
  const recentSeq = useRef(0);
  const backlogListeners = useRef(new Set<(project: string) => void>());
  const onBacklogChange = useCallback((cb: (project: string) => void) => {
    backlogListeners.current.add(cb);
    return () => {
      backlogListeners.current.delete(cb);
    };
  }, []);

  const historyListeners = useRef(new Set<(project: string) => void>());
  const onHistoryChange = useCallback((cb: (project: string) => void) => {
    historyListeners.current.add(cb);
    return () => {
      historyListeners.current.delete(cb);
    };
  }, []);

  const commitListeners = useRef(new Set<(project: string, phase: CommitPhase) => void>());
  const onBacklogCommitPhase = useCallback((cb: (project: string, phase: CommitPhase) => void) => {
    commitListeners.current.add(cb);
    return () => {
      commitListeners.current.delete(cb);
    };
  }, []);

  const roadmapListeners = useRef(new Set<(project: string) => void>());
  const onRoadmapChange = useCallback((cb: (project: string) => void) => {
    roadmapListeners.current.add(cb);
    return () => {
      roadmapListeners.current.delete(cb);
    };
  }, []);

  const roadmapCommitListeners = useRef(new Set<(project: string, phase: CommitPhase) => void>());
  const onRoadmapCommitPhase = useCallback((cb: (project: string, phase: CommitPhase) => void) => {
    roadmapCommitListeners.current.add(cb);
    return () => {
      roadmapCommitListeners.current.delete(cb);
    };
  }, []);

  // Una respuesta lenta no debe pisar a otra más reciente.
  const reloadRecent = useCallback(() => {
    const n = ++recentSeq.current;
    api
      .recent()
      .then((r) => {
        if (n === recentSeq.current) setRecent(r);
      })
      .catch(() => {
        // Es una ayuda secundaria: si falla se conserva la última lista.
      });
  }, []);

  const reloadProjects = useCallback(() => {
    api
      .projects()
      .then((p) => setRawProjects(p))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  // Carga inicial por REST: la lista aparece aunque el canal de eventos tarde.
  useEffect(() => {
    let cancelado = false;
    reloadProjects();
    api
      .sessions()
      .then(({ sessions: s, tmuxSocket: socket, home: casa }) => {
        if (cancelado) return;
        if (socket) setTmuxSocket(socket);
        if (casa) setHome(casa);
        setSessions((previas) => (previas.length > 0 ? previas : s));
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (cancelado) return;
        setError(e instanceof Error ? e.message : String(e));
        setLoaded(true);
      });
    return () => {
      cancelado = true;
    };
  }, [reloadProjects]);

  // Canal de eventos con reconexión exponencial.
  const intento = useRef(0);
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reintento: number | null = null;
    let cerrado = false;

    const conectar = () => {
      ws = new WebSocket(wsUrl('/ws/events'));
      ws.onopen = () => {
        intento.current = 0;
        setConnected(true);
        setError(null);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; sessions?: SessionInfo[]; account?: unknown; project?: unknown; phase?: unknown };
          if (msg.type === 'sessions' && Array.isArray(msg.sessions)) {
            setSessions(msg.sessions);
            setLoaded(true);
          } else if (msg.type === 'archive') {
            // Otra ventana archivó o desarchivó algo: las sesiones llegan solas, las conversaciones se recargan.
            reloadRecent();
          } else if (msg.type === 'conversations') {
            // Cambió el estado de alguna conversación (otra ventana, el agente...): las sesiones llegan solas.
            reloadRecent();
          } else if (msg.type === 'projects') {
            // Se creó, clonó o borró un proyecto en projects/: aparece sin recargar.
            reloadProjects();
          } else if (msg.type === 'account') {
            setAccount(parseAccount(msg.account));
          } else if (msg.type === 'backlog' && typeof msg.project === 'string') {
            const proyecto = msg.project;
            for (const cb of backlogListeners.current) cb(proyecto);
          } else if (msg.type === 'roadmap' && typeof msg.project === 'string') {
            const proyecto = msg.project;
            for (const cb of roadmapListeners.current) cb(proyecto);
          } else if (msg.type === 'history' && typeof msg.project === 'string') {
            const proyecto = msg.project;
            for (const cb of historyListeners.current) cb(proyecto);
          } else if (
            (msg.type === 'backlog-commit' || msg.type === 'roadmap-commit') &&
            typeof msg.project === 'string' &&
            (msg.phase === 'commit' || msg.phase === 'push' || msg.phase === 'done' || msg.phase === 'error')
          ) {
            const proyecto = msg.project;
            const fase = msg.phase;
            for (const cb of (msg.type === 'roadmap-commit' ? roadmapCommitListeners : commitListeners).current) cb(proyecto, fase);
          }
        } catch {
          // Mensaje ilegible: se ignora.
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (cerrado) return;
        const espera = Math.min(BACKOFF_MAX, BACKOFF_MIN * 2 ** intento.current++);
        reintento = window.setTimeout(conectar, espera);
      };
      ws.onerror = () => ws?.close();
    };
    conectar();
    return () => {
      cerrado = true;
      if (reintento !== null) window.clearTimeout(reintento);
      ws?.close();
    };
  }, [reloadRecent, reloadProjects]);

  // Al recuperar la conexión se refrescan también los proyectos (pueden haber cambiado)
  // y los límites de la cuenta, que no se envían al conectar.
  useEffect(() => {
    if (!connected) return;
    reloadProjects();
    let cancelado = false;
    api
      .account()
      .then((a) => {
        if (!cancelado) setAccount(parseAccount(a));
      })
      .catch(() => {
        // Es una ayuda secundaria: sin límites, el botón se oculta.
      });
    return () => {
      cancelado = true;
    };
  }, [connected, reloadProjects]);

  // Recientes: al cargar, al cambiar qué sesiones hay en el panel (con debounce),
  // cada 30 s y al volver a la ventana.
  const clave = sessionNamesKey(sessions);
  useEffect(() => {
    const t = window.setTimeout(reloadRecent, RECENT_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [clave, reloadRecent]);
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === 'visible') reloadRecent();
    };
    const periodico = window.setInterval(alVolver, RECENT_POLL_MS);
    window.addEventListener('focus', alVolver);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      window.clearInterval(periodico);
      window.removeEventListener('focus', alVolver);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [reloadRecent]);

  const projects = useMemo(
    () => rawProjects.map((p) => effectiveProject(p, settings.projects[p.id])),
    [rawProjects, settings.projects],
  );

  const upsert = useCallback((s: SessionInfo) => {
    setSessions((previas) => (previas.some((p) => p.name === s.name) ? previas.map((p) => (p.name === s.name ? s : p)) : [...previas, s]));
  }, []);

  // La respuesta trae la lista completa: se aplica al momento, sin esperar al evento ni a la recarga.
  const setArchived = useCallback(async (kind: 'session' | 'conversation', id: string, archived: boolean) => {
    const lista = await api.setArchived(kind, id, archived);
    setSessions((s) => applyArchive(s, lista));
    setRecent((r) => applyArchive(r, lista));
  }, []);

  // Lo eliminado sale de su lista al momento, sin esperar al evento ni a la recarga.
  const deleteArchived = useCallback(async (kind: 'session' | 'conversation', id: string) => {
    const lista = await api.deleteArchived(kind, id);
    if (kind === 'conversation') setRecent((r) => applyArchive(r.filter((x) => x.id !== id), lista));
    else setSessions((s) => applyArchive(s.filter((x) => x.name !== id), lista));
  }, []);

  // La respuesta se aplica al momento, sin esperar al evento ni a la recarga.
  const setDone = useCallback(async (clave: string, state: 'done' | 'open', note?: string) => {
    const r = await api.setConversationState(clave, state, note);
    const done: Done | null = r.done;
    setSessions((s) => s.map((x) => (x.conversationKey === clave ? { ...x, done } : x)));
    setRecent((s) => s.map((x) => (x.id === clave ? { ...x, done } : x)));
  }, []);

  const valor = useMemo<SessionsValue>(
    () => ({ sessions, projects, tmuxSocket, home, loaded, connected, error, account, upsert, reloadProjects, recent, reloadRecent, setArchived, deleteArchived, setDone, onBacklogChange, onHistoryChange, onBacklogCommitPhase, onRoadmapChange, onRoadmapCommitPhase }),
    [sessions, projects, tmuxSocket, home, loaded, connected, error, account, upsert, reloadProjects, recent, reloadRecent, setArchived, deleteArchived, setDone, onBacklogChange, onHistoryChange, onBacklogCommitPhase, onRoadmapChange, onRoadmapCommitPhase],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSessions(): SessionsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSessions fuera de SessionsProvider');
  return v;
}
