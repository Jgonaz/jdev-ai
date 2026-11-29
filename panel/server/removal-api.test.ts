import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { startServer } from './main.ts';
import type { RunningServer } from './main.ts';
import { killServer, tmuxConfig } from './tmux.ts';
import type { TmuxConfig } from './tmux.ts';

vi.setConfig({ testTimeout: 30000 });

const execFileAsync = promisify(execFile);
const REAL_HARNESS = resolve(import.meta.dirname, '..', '..');

type Json = Record<string, any>;

// Comprobación y borrado de proyectos archivados, con un tmux propio y repositorios temporales.
describe('API de eliminación de proyectos', () => {
  const token = 'e'.repeat(64);
  const sock = `jdev-test-removal-${process.pid}-${Date.now().toString(36)}`;
  const shellPrevia = process.env.SHELL;
  let tmp: string;
  let harness: string;
  let srv: RunningServer;
  let cfg: TmuxConfig;
  let base: string;
  let ws: WebSocket;
  const eventos: { type: string }[] = [];
  const auth = { Authorization: `Bearer ${token}` };
  const tmuxCli = (...args: string[]) => execFileAsync('tmux', ['-L', sock, ...args], { env: { ...process.env, TMUX: '' } });
  const api = (metodo: string, ruta: string, cuerpo?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${ruta}`, {
      method: metodo,
      headers: { ...auth, ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  const git = (dir: string, ...args: string[]) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const dirDe = (id: string) => join(harness, 'projects', id);
  /** Repositorio con un commit, subido a un remoto bare local. */
  const proyecto = (id: string, extra: Record<string, string> = {}) => {
    const dir = dirDe(id);
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    for (const [n, c] of Object.entries({ 'a.txt': 'a', ...extra })) writeFileSync(join(dir, n), c);
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '--no-verify', '-m', 'x');
    execFileSync('git', ['init', '-q', '--bare', join(tmp, 'remotos', `${id}.git`)]);
    git(dir, 'remote', 'add', 'origin', join(tmp, 'remotos', `${id}.git`));
    git(dir, 'push', '-q', '-u', 'origin', 'main');
    return dir;
  };
  const archivar = (id: string, archived = true) => api('PUT', '/api/settings', { projects: { [id]: { visible: !archived } } });
  const comprobar = async (id: string) => (await (await api('GET', `/api/projects/${id}/removal-check`)).json()) as Json;
  const borrar = (id: string, confirm: unknown = id) => api('DELETE', `/api/projects/${id}`, { confirm });
  const ajustes = () => JSON.parse(readFileSync(join(tmp, 'config', 'panel.json'), 'utf8')) as Json;

  beforeAll(async () => {
    process.env.SHELL = '/bin/sh';
    tmp = mkdtempSync(join(tmpdir(), 'jdev-removal-api-'));
    harness = join(tmp, 'harness');
    mkdirSync(join(tmp, 'remotos'), { recursive: true });
    mkdirSync(join(tmp, 'dist'));
    proyecto('limpio');
    proyecto('sucio');
    proyecto('visible');
    proyecto('activo');
    proyecto('arranque', { 'package.json': JSON.stringify({ scripts: { dev: 'node -e "setInterval(()=>{},1000)"' } }) });
    cfg = tmuxConfig(harness, {}, { socket: sock, confFile: join(REAL_HARNESS, 'panel', 'tmux.conf') });
    srv = await startServer({
      harnessRoot: harness,
      port: 0,
      token,
      distDir: join(tmp, 'dist'),
      configDir: join(tmp, 'config'),
      tmux: cfg,
      stateDir: join(tmp, 'state'),
      claudeConfigDir: join(tmp, 'claude'),
      pollMs: 200,
      stateFallbackMs: 200,
      runStopWaitMs: 1500,
    });
    base = `http://127.0.0.1:${srv.port}`;
    ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws/events`, { headers: { ...auth, Origin: `http://localhost:${srv.port}` } });
    ws.on('message', (d) => eventos.push(JSON.parse(String(d))));
    await vi.waitFor(() => expect(eventos.length).toBeGreaterThan(0));
  });

  afterAll(async () => {
    ws?.close();
    await srv.close();
    let socketPath = '';
    try {
      socketPath = (await tmuxCli('start-server', ';', 'display-message', '-p', '#{socket_path}')).stdout.trim();
    } catch {
      // Sin servidor no hay nada que borrar.
    }
    await killServer(cfg);
    if (socketPath.endsWith(`/${sock}`)) rmSync(socketPath, { force: true });
    if (shellPrevia === undefined) delete process.env.SHELL;
    else process.env.SHELL = shellPrevia;
    rmSync(tmp, { recursive: true, force: true });
  });

  it('exige token y origen propio, y admite GET en la comprobación y DELETE en el proyecto', async () => {
    expect((await fetch(`${base}/api/projects/limpio/removal-check`)).status).toBe(401);
    expect((await fetch(`${base}/api/projects/limpio`, { method: 'DELETE', body: '{}' })).status).toBe(401);
    const post = await api('POST', '/api/projects/limpio/removal-check');
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET');
    const get = await api('GET', '/api/projects/limpio');
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('DELETE');
    const ajeno = await api('DELETE', '/api/projects/limpio', { confirm: 'limpio' }, { Origin: 'http://evil.example' });
    expect(ajeno.status).toBe(403);
    expect(existsSync(dirDe('limpio'))).toBe(true);
  });

  it('404 si el proyecto no existe', async () => {
    expect((await api('GET', '/api/projects/no-existe/removal-check')).status).toBe(404);
    expect((await borrar('no-existe')).status).toBe(404);
  });

  it('un proyecto sin archivar se rechaza sin tocar el disco', async () => {
    expect(await comprobar('visible')).toEqual({ ok: false, blockers: [{ type: 'not-archived' }] });
    const r = await borrar('visible');
    expect(r.status).toBe(409);
    expect(((await r.json()) as Json).blockers).toEqual([{ type: 'not-archived' }]);
    expect(existsSync(dirDe('visible'))).toBe(true);
  });

  it('el harness nunca se elimina', async () => {
    const id = 'harness';
    expect(await comprobar(id)).toEqual({ ok: false, blockers: [{ type: 'harness' }] });
    const r = await borrar(id);
    expect(r.status).toBe(409);
    expect(existsSync(harness)).toBe(true);
  });

  it('la confirmación debe ser el nombre exacto del proyecto (400)', async () => {
    await archivar('limpio');
    for (const confirm of [null, '', 'LIMPIO', 'otro', true, 3, 'limpio ']) {
      const r = await borrar('limpio', confirm);
      expect(r.status).toBe(400);
    }
    expect((await api('DELETE', '/api/projects/limpio')).status).toBe(400);
    expect(existsSync(dirDe('limpio'))).toBe(true);
  });

  it('un cambio sin commit entre la comprobación y la orden da 409 con el motivo nuevo', async () => {
    await archivar('sucio');
    expect(await comprobar('sucio')).toEqual({ ok: true, blockers: [] });
    writeFileSync(join(dirDe('sucio'), 'nuevo.txt'), 'x');
    const r = await borrar('sucio');
    expect(r.status).toBe(409);
    expect(((await r.json()) as Json).blockers).toEqual([{ type: 'dirty', count: 1 }]);
    expect(existsSync(join(dirDe('sucio'), 'nuevo.txt'))).toBe(true);
    expect(ajustes().projects.sucio).toEqual({ visible: false });
  });

  it('bloquea mientras haya una sesión viva del panel', async () => {
    await archivar('activo');
    const c = await api('POST', '/api/sessions', { project: 'activo', agent: 'shell', location: 'main' });
    expect(c.status).toBe(201);
    const nombre = ((await c.json()) as { session: { name: string } }).session.name;
    expect((await comprobar('activo')).blockers).toEqual([{ type: 'sessions', count: 1 }]);
    expect((await borrar('activo')).status).toBe(409);
    expect(existsSync(dirDe('activo'))).toBe(true);
    // Terminada la sesión, ya se puede.
    expect((await api('DELETE', `/api/sessions/${nombre}`, undefined, { 'X-Jdev-Confirm': 'yes' })).status).toBe(200);
    await vi.waitFor(async () => expect((await comprobar('activo')).ok).toBe(true));
  });

  it('bloquea con el arranque en marcha, sin contarlo además como sesión', async () => {
    await archivar('arranque');
    const r = await api('POST', '/api/projects/arranque/run');
    expect(r.status).toBe(201);
    expect((await comprobar('arranque')).blockers).toEqual([{ type: 'running' }]);
    expect((await borrar('arranque')).status).toBe(409);
    expect((await api('DELETE', '/api/projects/arranque/run')).status).toBe(200);
    await vi.waitFor(async () => expect((await comprobar('arranque')).ok).toBe(true));
  });

  it('propiedades de Git: remoto, último commit y trabajo sin subir; solo GET y 404 si no existe', async () => {
    const dir = dirDe('visible');
    writeFileSync(join(dir, 'nuevo.txt'), 'n');
    git(dir, 'commit', '-q', '--no-verify', '--allow-empty', '-m', 'sin subir');
    const r = await api('GET', '/api/projects/visible/info');
    expect(r.status).toBe(200);
    const info = (await r.json()) as Json;
    expect(info).toMatchObject({ remotes: 1, dirty: 1, stash: 0, noRemoteCommits: 0, unpushed: [{ branch: 'main', count: 1 }] });
    expect(info.remote).toMatchObject({ name: 'origin', url: join(tmp, 'remotos', 'visible.git'), webUrl: null });
    expect(info.lastCommit).toMatchObject({ subject: 'sin subir', author: 't' });
    expect(info.lastCommit.date).toBeGreaterThan(0);
    expect((await api('POST', '/api/projects/visible/info')).status).toBe(405);
    expect((await api('GET', '/api/projects/nada/info')).status).toBe(404);
    expect((await api('GET', '/api/projects/visible/info/x')).status).toBe(404);
    // El harness también tiene propiedades; recién creado, sin commits ni remoto.
    git(harness, 'init', '-q', '-b', 'main');
    const h = await api('GET', '/api/projects/harness/info');
    expect(h.status).toBe(200);
    expect(await h.json()).toMatchObject({ remote: null, remotes: 0, lastCommit: null, noRemoteCommits: 0 });
  });

  it('el nombre visible de los ajustes llega a la lista de proyectos sin cambiar el id', async () => {
    const lista = async () => ((await (await api('GET', '/api/projects')).json()) as { projects: Json[] }).projects;
    await api('PUT', '/api/settings', { projects: { visible: { name: 'Mi web' } } });
    await vi.waitFor(async () => expect((await lista()).find((p) => p.id === 'visible')?.name).toBe('Mi web'));
    await api('PUT', '/api/settings', { projects: { visible: { name: null } } });
    await vi.waitFor(async () => expect((await lista()).find((p) => p.id === 'visible')?.name).toBe('visible'));
  });

  it('borra un proyecto archivado y limpio: carpeta, ajustes, lista y aviso', async () => {
    await api('PUT', '/api/settings', { projects: { limpio: { mono: 'LL', color: '#6fb7ff' } } });
    expect(ajustes().projects.limpio).toEqual({ mono: 'LL', color: '#6fb7ff', visible: false });
    mkdirSync(`${dirDe('limpio')}.worktrees`);
    const antes = eventos.length;
    const r = await borrar('limpio');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ removed: true });
    expect(existsSync(dirDe('limpio'))).toBe(false);
    expect(existsSync(`${dirDe('limpio')}.worktrees`)).toBe(false);
    expect(ajustes().projects).not.toHaveProperty('limpio');
    const lista = ((await (await api('GET', '/api/projects')).json()) as { projects: { id: string }[] }).projects;
    expect(lista.map((p) => p.id)).not.toContain('limpio');
    expect(eventos.slice(antes).some((e) => e.type === 'projects')).toBe(true);
    // Los demás proyectos siguen intactos.
    expect(existsSync(dirDe('visible'))).toBe(true);
    expect((await api('GET', '/api/projects/limpio/removal-check')).status).toBe(404);
  });
});
