import { readdir, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { openRegularFile } from './safefile.ts';
import type { Done } from './conversations.ts';
import type { Project } from './projects.ts';
import { TitleReader, bestTitle, parseTitle } from './titles.ts';
import { parseCodexConversationLines } from './codex-conversation.ts';

// Conversaciones recientes de Claude Code y Codex que se pueden retomar en el panel. Claude
// guarda cada conversación en <configDir>/projects/<slug>/<sessionId>.jsonl,
// donde <slug> es la ruta absoluta del directorio de trabajo con cada carácter
// que no sea [A-Za-z0-9] sustituido por «-». El checkout principal de un
// proyecto y cada uno de sus worktrees tienen su propia carpeta.

const HORA = 60 * 60 * 1000;

/** Solo se listan las sesiones con actividad en los últimos 30 días. */
export const RECENT_MAX_AGE_MS = 30 * 24 * HORA;
/**
 * Máximo de sesiones recientes por proyecto (checkout principal y worktrees
 * juntos), aparte para las pendientes y para las hechas: muchas hechas
 * recientes no deben esconder una pendiente más antigua.
 */
export const RECENT_MAX_PER_PROJECT = 15;
/** Máximo de conversaciones archivadas por proyecto: su cuota es aparte, no gasta la de las demás. */
export const RECENT_MAX_ARCHIVED_PER_PROJECT = 15;
/** Una sesión modificada hace menos de esto puede seguir abierta en otra ventana. */
export const POSSIBLY_OPEN_MS = 3 * 60 * 1000;
/**
 * Una sesión sin mensajes (solo metadatos de arranque o un título) no sirve para
 * retomar. Criterio barato: se busca una línea `"type":"user"` o
 * `"type":"assistant"` en los primeros MESSAGE_PROBE_BYTES del transcript; si el
 * archivo es mayor y no aparece, se da por no vacío (no merece más lectura).
 */
export const MESSAGE_PROBE_BYTES = 256 * 1024;

const MESSAGE_LINE = /"type":\s*"(?:user|assistant)"/;
// Los transcripts de sesión se llaman <uuid>.jsonl; otros (p. ej. agent-*.jsonl) se ignoran.
export const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type RecentSession = {
  id: string;
  agent: 'claude' | 'codex';
  project: string;
  /** Nombre del worktree ('' en el checkout principal). */
  worktree: string;
  title: string;
  /** Hecha según su estado de conversación o, si no tiene, la marca antigua del título; null si está abierta. */
  done: Done | null;
  /** mtime del transcript, en milisegundos desde la época. */
  lastActivity: number;
  /** Actividad en los últimos POSSIBLY_OPEN_MS: podría seguir abierta en otra ventana. */
  possiblyOpen: boolean;
  sizeBytes: number;
};

/** Slug de la carpeta de transcripts de Claude para un directorio de trabajo. */
export function projectSlug(ruta: string): string {
  return ruta.replace(/[^A-Za-z0-9]/g, '-');
}

type Location = { project: string; worktree: string; dir: string };

type Candidate = {
  id: string;
  agent: 'claude' | 'codex';
  path: string;
  location: Location;
  mtimeMs: number;
  size: number;
  codexTitle?: string | null;
  hasPublicMessage?: boolean;
};

type MessageProbe = { mtimeMs: number; size: number; has: boolean };
type CodexProbe = { mtimeMs: number; size: number; cwd: string; title: string | null; hasPublicMessage: boolean };

const CODEX_ROLLOUT = /^rollout-(?:.*-)?([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:_[0-9a-f-]{36})?\.jsonl$/i;
const CODEX_PROBE_BYTES = 256 * 1024;
const CODEX_TITLE_MAX = 120;

export type RecentIndexOptions = {
  /** <configDir>/projects de Claude. */
  projectsDir: string;
  /** <codexHome>/sessions, con rollouts en carpetas YYYY/MM/DD. */
  codexSessionsDir?: string;
  titles?: TitleReader;
  now?: () => number;
  /**
   * «Hecha» de una conversación a partir de su id y de si su título lleva la marca
   * antigua `[Closed] `. Sin ella, solo cuenta la marca (con `at` desconocido).
   */
  doneOf?: (id: string, legacyClosed: boolean) => Done | null;
};

export class RecentIndex {
  private readonly projectsDir: string;
  private readonly titles: TitleReader;
  private readonly now: () => number;
  private readonly doneOf: (id: string, legacyClosed: boolean) => Done | null;
  private readonly probes = new Map<string, MessageProbe>();
  private readonly codexSessionsDir: string | null;
  private readonly codexProbes = new Map<string, CodexProbe>();

  constructor(opts: RecentIndexOptions) {
    this.projectsDir = opts.projectsDir;
    this.codexSessionsDir = opts.codexSessionsDir ?? null;
    this.titles = opts.titles ?? new TitleReader();
    this.now = opts.now ?? Date.now;
    this.doneOf = opts.doneOf ?? ((_id, legacy) => (legacy ? { at: null, by: 'agent', note: null } : null));
  }

  // Una carpeta de transcripts por checkout principal y por worktree existente;
  // los worktrees de proyectos que ya no existen quedan fuera al partir de la lista actual.
  private locations(projects: readonly Project[]): Location[] {
    return projects.flatMap((p) => [
      { project: p.id, worktree: '', dir: join(this.projectsDir, projectSlug(p.path)) },
      ...p.worktrees.map((w) => ({ project: p.id, worktree: w.name, dir: join(this.projectsDir, projectSlug(w.path)) })),
    ]);
  }

  private async candidates(location: Location): Promise<Candidate[]> {
    let nombres: string[];
    try {
      nombres = await readdir(location.dir);
    } catch {
      return [];
    }
    const resultado = await Promise.all(
      nombres
        .filter((n) => n.endsWith('.jsonl') && SESSION_ID.test(n.slice(0, -'.jsonl'.length)))
        .map(async (n): Promise<Candidate | null> => {
          const path = join(location.dir, n);
          try {
            const st = await stat(path);
            // Las subcarpetas (subagentes) no cuentan: solo los archivos directos.
            if (!st.isFile()) return null;
            return { id: n.slice(0, -'.jsonl'.length), agent: 'claude', path, location, mtimeMs: st.mtimeMs, size: st.size };
          } catch {
            return null;
          }
        }),
    );
    return resultado.filter((c) => c !== null);
  }

  private async hasMessages(c: Candidate): Promise<boolean> {
    if (c.size === 0) return false;
    const previo = this.probes.get(c.path);
    if (previo && previo.mtimeMs === c.mtimeMs && previo.size === c.size) return previo.has;
    let has = false;
    try {
      const abierto = await openRegularFile(c.path);
      if (!abierto) return false;
      const fh = abierto.fh;
      try {
        const largo = Math.min(c.size, MESSAGE_PROBE_BYTES);
        const buf = Buffer.alloc(largo);
        const { bytesRead } = await fh.read(buf, 0, largo, 0);
        has = MESSAGE_LINE.test(buf.subarray(0, bytesRead).toString('utf8')) || c.size > MESSAGE_PROBE_BYTES;
      } finally {
        await fh.close();
      }
    } catch {
      return false;
    }
    this.probes.set(c.path, { mtimeMs: c.mtimeMs, size: c.size, has });
    return has;
  }

  private async codexRollouts(projects: readonly Project[], wantedId?: string, since?: number): Promise<Candidate[]> {
    if (!this.codexSessionsDir) return [];
    const projectByPath = new Map<string, { project: string; worktree: string }>();
    for (const project of projects) {
      projectByPath.set(resolve(project.path), { project: project.id, worktree: '' });
      for (const worktree of project.worktrees) {
        projectByPath.set(resolve(worktree.path), { project: project.id, worktree: worktree.name });
      }
    }
    const paths: string[] = [];
    let years;
    try { years = await readdir(this.codexSessionsDir, { withFileTypes: true }); } catch { return []; }
    for (const year of years) {
      if (!year.isDirectory() || !/^\d{4}$/.test(year.name)) continue;
      let months;
      try { months = await readdir(join(this.codexSessionsDir, year.name), { withFileTypes: true }); } catch { continue; }
      for (const month of months) {
        if (!month.isDirectory() || !/^\d{2}$/.test(month.name)) continue;
        const monthPath = join(this.codexSessionsDir, year.name, month.name);
        let days;
        try { days = await readdir(monthPath, { withFileTypes: true }); } catch { continue; }
        for (const day of days) {
          if (!day.isDirectory() || !/^\d{2}$/.test(day.name)) continue;
          const dayPath = join(monthPath, day.name);
          let files;
          try { files = await readdir(dayPath, { withFileTypes: true }); } catch { continue; }
          for (const file of files) {
            if (file.isFile() && CODEX_ROLLOUT.test(file.name)) paths.push(join(dayPath, file.name));
          }
        }
      }
    }

    const byId = new Map<string, Candidate>();
    const vistos = new Set(paths);
    for (const path of paths) {
      const id = CODEX_ROLLOUT.exec(basename(path))?.[1];
      if (!id || (wantedId && id !== wantedId)) continue;
      let actual;
      try { actual = await stat(path); } catch { continue; }
      if (!actual.isFile() || (since !== undefined && actual.mtimeMs < since)) continue;
      let probe = this.codexProbes.get(path);
      if (!probe || probe.mtimeMs !== actual.mtimeMs || probe.size !== actual.size) {
        const abierto = await openRegularFile(path);
        if (!abierto) continue;
        try {
          if (typeof process.getuid === 'function' && abierto.stat.uid !== process.getuid()) continue;
          const mtimeMs = abierto.stat.mtimeMs;
          const size = abierto.stat.size;
          const prefix = Buffer.alloc(Math.min(size, CODEX_PROBE_BYTES));
          const { bytesRead } = await abierto.fh.read(prefix, 0, prefix.length, 0);
          const texto = prefix.subarray(0, bytesRead).toString('utf8');
          const firstLine = texto.split('\n', 1)[0]!;
          let header: unknown;
          try { header = JSON.parse(firstLine); } catch { continue; }
          if (typeof header !== 'object' || header === null || Array.isArray(header)) continue;
          const row = header as { type?: unknown; payload?: unknown };
          if (row.type !== 'session_meta' || typeof row.payload !== 'object' || row.payload === null || Array.isArray(row.payload)) continue;
          const meta = row.payload as { id?: unknown; source?: unknown; thread_source?: unknown; cwd?: unknown };
          if (meta.id !== id || !['cli', 'exec'].includes(String(meta.source)) || (meta.thread_source && meta.thread_source !== 'user')) continue;
          if (typeof meta.cwd !== 'string' || !meta.cwd.startsWith('/')) continue;
          const cwd = resolve(meta.cwd);
          const events = parseCodexConversationLines(texto);
          const firstUser = events.find((event) => event.type === 'user');
          let title: string | null = null;
          if (firstUser?.type === 'user') {
            const compact = firstUser.text.replace(/\s+/g, ' ').trim();
            title = compact.length > CODEX_TITLE_MAX ? `${compact.slice(0, CODEX_TITLE_MAX - 1)}…` : compact;
          }
          probe = {
            mtimeMs,
            size,
            cwd,
            title,
            // Igual que con Claude, un transcript grande que empieza con
            // contexto interno cuenta como conversación sin leerlo entero.
            hasPublicMessage: events.some((event) => event.type === 'user' || event.type === 'message') || size > CODEX_PROBE_BYTES,
          };
          this.codexProbes.set(path, probe);
          while (this.codexProbes.size > 2000) this.codexProbes.delete(this.codexProbes.keys().next().value!);
        } catch {
          // Un rollout que rota o desaparece durante la lectura no bloquea la lista.
          continue;
        } finally {
          await abierto.fh.close();
        }
      }
      const location = projectByPath.get(probe.cwd);
      if (!location) continue;
      const next: Candidate = {
        id,
        agent: 'codex',
        path,
        location: { ...location, dir: dirname(path) },
        mtimeMs: probe.mtimeMs,
        size: probe.size,
        codexTitle: probe.title,
        hasPublicMessage: probe.hasPublicMessage,
      };
      const previous = byId.get(id);
      if (!previous || next.mtimeMs > previous.mtimeMs) byId.set(id, next);
    }
    for (const path of this.codexProbes.keys()) if (!vistos.has(path)) this.codexProbes.delete(path);
    return [...byId.values()];
  }

  /**
   * Sesiones recientes de los proyectos dados, de la más reciente a la más
   * antigua, sin las de `exclude` (ids que ya están en el panel), sin las
   * vacías y con los límites de RECENT_MAX_AGE_MS y RECENT_MAX_PER_PROJECT
   * (uno para las pendientes y otro para las hechas). Los ids de `archived` no cuentan en ese máximo (archivar deja ver las
   * siguientes): se listan aparte, con su propio máximo, y solo dentro de los
   * últimos RECENT_MAX_AGE_MS; las más antiguas no se muestran aunque sigan archivadas.
   */
  async list(
    projects: readonly Project[],
    exclude: ReadonlySet<string> = new Set(),
    archived: Iterable<string> = [],
  ): Promise<RecentSession[]> {
    const archivadas = new Set(archived);
    const ahora = this.now();
    const porProyecto = new Map<string, Candidate[]>();
    const claude = await Promise.all(this.locations(projects).map((l) => this.candidates(l)));
    const codex = await this.codexRollouts(projects, undefined, ahora - RECENT_MAX_AGE_MS);
    for (const lista of [...claude, codex]) {
      for (const c of lista) {
        if (ahora - c.mtimeMs > RECENT_MAX_AGE_MS || exclude.has(c.id)) continue;
        const propios = porProyecto.get(c.location.project) ?? [];
        propios.push(c);
        porProyecto.set(c.location.project, propios);
      }
    }

    const salida: RecentSession[] = [];
    for (const lista of porProyecto.values()) {
      lista.sort((a, b) => b.mtimeMs - a.mtimeMs || a.id.localeCompare(b.id));
      let nPendientes = 0;
      let nHechas = 0;
      let nArchivadas = 0;
      for (const c of lista) {
        const archivada = archivadas.has(c.id);
        const llenas = nPendientes >= RECENT_MAX_PER_PROJECT && nHechas >= RECENT_MAX_PER_PROJECT;
        if (archivada ? nArchivadas >= RECENT_MAX_ARCHIVED_PER_PROJECT : llenas) continue;
        if (c.agent === 'codex' ? !c.hasPublicMessage : !(await this.hasMessages(c))) continue;
        const bruto = c.agent === 'codex' ? c.codexTitle ?? null : bestTitle(await this.titles.readTitles(c.path));
        const parsed = c.agent === 'claude' && bruto !== null ? parseTitle(bruto) : null;
        const done = this.doneOf(c.id, parsed?.closed ?? false);
        if (!archivada && (done ? nHechas : nPendientes) >= RECENT_MAX_PER_PROJECT) continue;
        salida.push({
          id: c.id,
          agent: c.agent,
          project: c.location.project,
          worktree: c.location.worktree,
          title: c.agent === 'codex'
            ? bruto && bruto !== '' ? bruto : `Codex · ${c.id.slice(0, 8)}`
            : parsed && parsed.title !== '' ? parsed.title : `Sin título · ${c.id.slice(0, 8)}`,
          done,
          lastActivity: Math.round(c.mtimeMs),
          possiblyOpen: ahora - c.mtimeMs < POSSIBLY_OPEN_MS,
          sizeBytes: c.size,
        });
        if (archivada) nArchivadas++;
        else if (done) nHechas++;
        else nPendientes++;
      }
    }
    salida.sort((a, b) => b.lastActivity - a.lastActivity || a.id.localeCompare(b.id));
    return salida;
  }

  /** Ruta del transcript de una conversación en los proyectos dados, o null si no existe. */
  async transcriptPath(projects: readonly Project[], id: string): Promise<string | null> {
    if (!SESSION_ID.test(id)) return null;
    for (const l of this.locations(projects)) {
      const ruta = join(l.dir, `${id}.jsonl`);
      try {
        if ((await stat(ruta)).isFile()) return ruta;
      } catch {
        // No está en esta carpeta.
      }
    }
    for (const c of await this.codexRollouts(projects, id)) if (c.id === id) return c.path;
    return null;
  }

  /**
   * Proyecto y worktree al que pertenece el transcript de una sesión, o null si
   * no existe en ningún proyecto actual. No aplica los límites de `list`.
   */
  async locate(projects: readonly Project[], id: string): Promise<{ project: string; worktree: string; agent: 'claude' | 'codex' } | null> {
    if (!SESSION_ID.test(id)) return null;
    for (const l of this.locations(projects)) {
      try {
        if ((await stat(join(l.dir, `${id}.jsonl`))).isFile()) return { project: l.project, worktree: l.worktree, agent: 'claude' };
      } catch {
        // No está en esta carpeta.
      }
    }
    const codex = (await this.codexRollouts(projects, id)).find((candidate) => candidate.id === id);
    if (codex) return { project: codex.location.project, worktree: codex.location.worktree, agent: 'codex' };
    return null;
  }
}
