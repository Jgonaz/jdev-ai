import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startServer } from './main.ts';
import type { RunningServer } from './main.ts';
import { README, taskSource } from './roadmap-fixtures.ts';
import { killServer, tmuxConfig } from './tmux.ts';
import type { TmuxConfig } from './tmux.ts';

const execFileAsync = promisify(execFile);
const REAL_HARNESS = resolve(import.meta.dirname, '..', '..');
const A = 'RM-20261222-2110-a';
const B = 'RM-20261222-2110-b';
const ROTA = 'RM-20261222-2110-rota';

type Json = Record<string, any>;

// Git aislado: sin configuración global ni del sistema (hooks, firmas).
const ENV_GIT = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'] as const;

describe('API del roadmap', () => {
  const token = 'r'.repeat(64);
  const sock = `jdev-test-roadmap-${process.pid}-${Date.now().toString(36)}`;
  const auth = { Authorization: `Bearer ${token}` };
  let envPrevio: Record<string, string | undefined> = {};
  let tmp: string;
  let proy: string;
  let srv: RunningServer;
  let cfg: TmuxConfig;
  let base: string;

  const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  const escribir = (estado: string, id: string, contenido = taskSource(id, estado)) => {
    mkdirSync(join(proy, 'docs', 'roadmap', estado), { recursive: true });
    writeFileSync(join(proy, 'docs', 'roadmap', estado, `${id}.md`), contenido);
  };
  const api = (metodo: string, ruta: string, cuerpo?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}${ruta}`, {
      method: metodo,
      headers: { ...auth, ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  const json = async (r: Response) => (await r.json()) as Json;

  // Abre /ws/events y junta los eventos de los tipos pedidos.
  async function escuchar(...tipos: string[]) {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws/events`, { headers: { ...auth, Origin: `http://localhost:${srv.port}` } });
    const recibidos: Json[] = [];
    ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as Json;
      if (tipos.includes(m.type)) recibidos.push(m);
    });
    await new Promise((ok) => ws.once('open', ok));
    return { ws, recibidos };
  }
  const esperar = async (cond: () => boolean) => {
    for (let i = 0; i < 150 && !cond(); i++) await new Promise((ok) => setTimeout(ok, 20));
    expect(cond()).toBe(true);
  };

  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), 'jdev-roadmap-api-'));
    const global = join(tmp, 'gitconfig');
    writeFileSync(global, '[user]\n\tname = Prueba\n\temail = prueba@example.com\n');
    envPrevio = Object.fromEntries(ENV_GIT.map((k) => [k, process.env[k]]));
    for (const k of ENV_GIT) delete process.env[k];
    process.env.GIT_CONFIG_GLOBAL = global;
    process.env.GIT_CONFIG_NOSYSTEM = '1';

    const harness = join(tmp, 'harness');
    proy = join(harness, 'projects', 'foo');
    mkdirSync(proy, { recursive: true });
    mkdirSync(join(harness, 'projects', 'sin'), { recursive: true });
    git(join(harness, 'projects', 'sin'), 'init', '-q', '-b', 'main');
    git(proy, 'init', '-q', '-b', 'main');
    escribir('todo', A, taskSource(A, 'todo', { owner: 'persona' }));
    escribir('todo', B, taskSource(B, 'todo', { order: 20, dependsOn: [A] }));
    escribir('todo', ROTA, '---\nphase: [\n---\n# Rota\n');
    writeFileSync(join(proy, 'docs', 'roadmap', 'README.md'), README);
    writeFileSync(join(proy, 'codigo.txt'), 'uno\n');
    git(proy, 'add', '-A');
    git(proy, 'commit', '-q', '--no-verify', '-m', 'inicio');

    mkdirSync(join(tmp, 'dist'));
    cfg = tmuxConfig(harness, {}, {
      socket: sock,
      confFile: join(REAL_HARNESS, 'panel', 'tmux.conf'),
      launcher: () => ['sh', '-c', 'sleep 60'],
    });
    srv = await startServer({
      harnessRoot: harness,
      port: 0,
      token,
      distDir: join(tmp, 'dist'),
      configDir: join(tmp, 'config'),
      tmux: cfg,
      stateDir: join(tmp, 'state'),
      claudeConfigDir: join(tmp, 'claude'),
      uploadsDir: join(tmp, 'uploads'),
      homeDir: join(tmp, 'home'),
      pollMs: 200,
      stateFallbackMs: 200,
      backlogFallbackMs: 200,
    });
    base = `http://127.0.0.1:${srv.port}`;
  });

  afterAll(async () => {
    await srv.close();
    let socketPath = '';
    try {
      socketPath = (
        await execFileAsync('tmux', ['-L', sock, 'start-server', ';', 'display-message', '-p', '#{socket_path}'], {
          env: { ...process.env, TMUX: '' },
        })
      ).stdout.trim();
    } catch {
      // Sin servidor no hay nada que borrar.
    }
    await killServer(cfg);
    if (socketPath.endsWith(`/${sock}`)) rmSync(socketPath, { force: true });
    for (const k of ENV_GIT) {
      if (envPrevio[k] === undefined) delete process.env[k];
      else process.env[k] = envPrevio[k];
    }
    rmSync(tmp, { recursive: true, force: true });
  });

  it('exige token en todas las rutas', async () => {
    for (const [metodo, ruta] of [
      ['GET', '/api/projects/foo/roadmap'],
      ['GET', `/api/projects/foo/roadmap/${A}`],
      ['POST', `/api/projects/foo/roadmap/${A}/move`],
      ['GET', '/api/projects/foo/roadmap/commit-preview'],
      ['POST', '/api/projects/foo/roadmap/commit'],
    ] as const) {
      expect((await fetch(`${base}${ruta}`, { method: metodo })).status, ruta).toBe(401);
    }
  });

  it('lista fases, tareas ordenadas, siguiente y resumen', async () => {
    const r = await api('GET', '/api/projects/foo/roadmap');
    expect(r.status).toBe(200);
    const c = await json(r);
    expect(Object.keys(c).sort()).toEqual(['hasRoadmap', 'next', 'pending', 'phases', 'summary', 'tasks']);
    expect(c).toMatchObject({ hasRoadmap: true, pending: 0, next: A, summary: { total: 3, done: 0, inProgress: 0, waitingForPerson: 1 } });
    expect(c.phases.map((f: Json) => [f.number, f.name])).toEqual([[1, 'Validar'], [2, 'Construir']]);
    expect(c.tasks.map((t: Json) => t.id)).toEqual([A, B, ROTA]);
    expect(Object.keys(c.tasks[0]).sort()).toEqual(
      [
        'coarse', 'created', 'dependsOn', 'etag', 'file', 'id', 'isNext', 'order', 'owner', 'phase', 'position', 'readSeconds',
        'ready', 'status', 'summary', 'title', 'unblocks', 'updated', 'waitingFor', 'warnings',
      ].sort(),
    );
    expect(await json(await api('GET', '/api/projects/sin/roadmap'))).toEqual({
      hasRoadmap: false,
      pending: 0,
      phases: [],
      tasks: [],
      next: null,
      summary: { total: 0, done: 0, inProgress: 0, waitingForPerson: 0 },
    });
  });

  it('devuelve el detalle y valida proyecto, identificador y método', async () => {
    const c = await json(await api('GET', `/api/projects/foo/roadmap/${B}`));
    expect(c.item).toMatchObject({
      id: B,
      path: `docs/roadmap/todo/${B}.md`,
      source: taskSource(B, 'todo', { order: 20, dependsOn: [A] }),
      header: { owner: 'agente' },
      ready: false,
      waitingFor: [A],
      position: '1.20',
    });
    expect(c.item.body.startsWith('## Resumen')).toBe(true);
    expect((await api('GET', '/api/projects/foo/roadmap/RM-20261222-2110-zz')).status).toBe(404);
    expect((await api('GET', '/api/projects/foo/roadmap/..%2F..%2Fcodigo')).status).toBe(400);
    expect((await api('GET', `/api/projects/foo/roadmap/${A}.md`)).status).toBe(400);
    expect((await api('GET', '/api/projects/foo/roadmap/README.md')).status).toBe(400);
    expect((await api('GET', '/api/projects/nada/roadmap')).status).toBe(404);
    expect((await api('POST', '/api/projects/foo/roadmap')).status).toBe(405);
    expect((await api('GET', `/api/projects/foo/roadmap/${A}/move`)).status).toBe(405);
    expect((await api('POST', '/api/projects/foo/roadmap/commit-preview')).status).toBe(405);
    expect((await api('GET', '/api/projects/foo/roadmap/commit')).status).toBe(405);
  });

  it('mueve con etag, avisa por /ws/events y lo refleja en Inicio', async () => {
    const { ws, recibidos } = await escuchar('roadmap');
    try {
      const inicio = await json(await api('GET', '/api/overview'));
      const porId = (c: Json) => Object.fromEntries(c.projects.map((p: Json) => [p.id, p.roadmap]));
      expect(porId(inicio).foo).toEqual({ total: 3, done: 0, waitingForPerson: 1, next: { id: A, title: 'Tarea a', position: '1.10' } });
      expect(porId(inicio).sin).toBeNull();

      const { item } = await json(await api('GET', `/api/projects/foo/roadmap/${A}`));
      const ruta = `/api/projects/foo/roadmap/${A}/move`;
      expect((await api('POST', ruta, { to: 'done', etag: item.etag }, { Origin: 'http://evil.example' })).status).toBe(403);
      const conflicto = await api('POST', ruta, { to: 'done', etag: 'viejo' });
      expect(conflicto.status).toBe(409);
      expect((await json(conflicto)).item).toMatchObject({ etag: item.etag, isNext: true });
      expect((await api('POST', ruta, { to: 'backlog', etag: item.etag })).status).toBe(400);
      expect((await api('POST', ruta, { to: 'todo', etag: item.etag })).status).toBe(400);
      expect((await api('POST', ruta, 'no-json')).status).toBe(400);
      const rota = (await json(await api('GET', `/api/projects/foo/roadmap/${ROTA}`))).item;
      const invalida = await api('POST', `/api/projects/foo/roadmap/${ROTA}/move`, { to: 'done', etag: rota.etag });
      expect(invalida.status).toBe(422);
      expect((await json(invalida)).error).toContain('cabecera YAML');

      const r = await api('POST', ruta, { to: 'done', etag: item.etag }, { Origin: `http://localhost:${srv.port}` });
      expect(r.status).toBe(200);
      const { item: movida } = await json(r);
      expect(movida).toMatchObject({ status: 'done', path: `docs/roadmap/done/${A}.md`, isNext: false, unblocks: [B] });
      expect(readFileSync(join(proy, movida.path), 'utf8')).toContain('status: done');
      await esperar(() => recibidos.length > 0);
      expect(recibidos[0]).toEqual({ type: 'roadmap', project: 'foo' });
      const lista = await json(await api('GET', '/api/projects/foo/roadmap'));
      expect(lista).toMatchObject({ pending: 1, next: B });
      // El aviso invalida la caché del resumen de Inicio.
      expect(porId(await json(await api('GET', '/api/overview'))).foo).toMatchObject({ done: 1, waitingForPerson: 0, next: { id: B } });
    } finally {
      ws.close();
    }
  });

  it('avisa de cambios externos en el roadmap', async () => {
    const { ws, recibidos } = await escuchar('roadmap');
    try {
      escribir('in-progress', 'RM-20261222-2110-externa', taskSource('RM-20261222-2110-externa', 'in-progress', { order: 90 }));
      await esperar(() => recibidos.length > 0);
      rmSync(join(proy, 'docs', 'roadmap', 'in-progress', 'RM-20261222-2110-externa.md'));
    } finally {
      ws.close();
    }
  });

  it('confirma solo docs/roadmap y deja el resto como estaba', async () => {
    writeFileSync(join(proy, 'codigo.txt'), 'dos\n');
    writeFileSync(join(proy, 'otro.txt'), 'nuevo\n');
    git(proy, 'add', 'otro.txt');
    const previa = await json(await api('GET', '/api/projects/foo/roadmap/commit-preview'));
    expect(previa.files).toEqual([{ status: 'moved', path: `docs/roadmap/done/${A}.md`, from: `docs/roadmap/todo/${A}.md` }]);
    expect(previa.message).toBe(
      `docs(roadmap): marca ${A} como hecha\n\n- docs/roadmap/done/${A}.md: movido desde todo a done\n`,
    );

    expect((await api('POST', '/api/projects/foo/roadmap/commit', { message: ' ', push: false })).status).toBe(400);
    expect((await api('POST', '/api/projects/foo/roadmap/commit', { message: 'x', push: false, fingerprint: 'viejo' })).status).toBe(409);
    const sinRemoto = await api('POST', '/api/projects/foo/roadmap/commit', { message: 'x', push: true });
    expect(sinRemoto.status).toBe(409);

    const { ws, recibidos } = await escuchar('roadmap', 'roadmap-commit', 'backlog-commit');
    try {
      const r = await api('POST', '/api/projects/foo/roadmap/commit', { message: previa.message, push: false, fingerprint: previa.fingerprint });
      expect(r.status).toBe(200);
      expect(await json(r)).toMatchObject({ pushed: false });
      await esperar(() => recibidos.some((m) => m.type === 'roadmap'));
      expect(recibidos.filter((m) => m.type !== 'roadmap')).toEqual([
        { type: 'roadmap-commit', project: 'foo', phase: 'commit' },
        { type: 'roadmap-commit', project: 'foo', phase: 'done' },
      ]);
    } finally {
      ws.close();
    }
    expect(git(proy, 'show', '--name-status', '--format=', 'HEAD').trim()).toMatch(/^R\d+\tdocs\/roadmap\/todo\/.*\tdocs\/roadmap\/done\/[^\n]*$/);
    expect(git(proy, 'status', '--porcelain').split('\n').filter(Boolean).sort()).toEqual([' M codigo.txt', 'A  otro.txt']);
    const vacio = await api('POST', '/api/projects/foo/roadmap/commit', { message: 'x', push: false });
    expect(vacio.status).toBe(409);
    expect((await json(vacio)).error).toBe('No hay cambios del roadmap sin commit.');
  });
});
