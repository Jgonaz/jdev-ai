import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { JobsResponse } from '../shared/jobs.ts';
import { startServer } from './main.ts';
import type { RunningServer } from './main.ts';
import type { Exec } from './jobs.ts';
import { killServer, tmuxConfig } from './tmux.ts';
import type { TmuxConfig } from './tmux.ts';

const execFileAsync = promisify(execFile);
const REAL_HARNESS = resolve(import.meta.dirname, '..', '..');

describe('GET /api/jobs', () => {
  const token = 'b'.repeat(64);
  const sock = `jdev-test-jobs-${process.pid}-${Date.now().toString(36)}`;
  const tmp = mkdtempSync(join(tmpdir(), 'jdev-jobs-api-'));
  const harness = join(tmp, 'harness');
  const alfa = join(harness, 'projects', 'alfa');
  let srv: RunningServer;
  let cfg: TmuxConfig;
  let base: string;
  const llamadas: string[] = [];
  const get = (auth = true) => fetch(`${base}/api/jobs`, { headers: auth ? { Authorization: `Bearer ${token}` } : {} });

  // Salidas de ejemplo: el sistema real no interviene.
  const exec: Exec = async (file, args) => {
    llamadas.push(file);
    if (file === 'crontab') return { ok: true, stdout: `0 7 * * * ${alfa}/scripts/daily.sh\n30 6 * * * /usr/bin/ajeno\n`, stderr: '' };
    if (file === 'journalctl') return { ok: true, stdout: '', stderr: '' };
    if (file === 'systemctl' && args.includes('list-timers')) return { ok: true, stdout: '[]', stderr: '' };
    if (file.endsWith('status.sh')) return { ok: true, stdout: 'alfa: ✔ todo bien\n', stderr: '' };
    return { ok: false, stdout: '', stderr: '' };
  };

  beforeAll(async () => {
    execFileSync('git', ['init', '-q', '-b', 'main', harness], { stdio: 'ignore' });
    execFileSync('git', ['init', '-q', '-b', 'main', alfa], { stdio: 'ignore' });
    mkdirSync(join(alfa, '.agent'), { recursive: true });
    writeFileSync(join(alfa, '.agent', 'jobs.yaml'), 'jobs:\n  - match: scripts/daily.sh\n    name: Diaria\n    status: scripts/status.sh\n');
    mkdirSync(join(tmp, 'dist'));
    mkdirSync(join(tmp, 'config'));
    cfg = tmuxConfig(harness, {}, { socket: sock, confFile: join(REAL_HARNESS, 'panel', 'tmux.conf'), launcher: () => ['sh', '-c', 'sleep 60'] });
    srv = await startServer({
      harnessRoot: harness,
      port: 0,
      token,
      distDir: join(tmp, 'dist'),
      configDir: join(tmp, 'config'),
      tmux: cfg,
      stateDir: join(tmp, 'state'),
      claudeConfigDir: join(tmp, 'claude'),
      codexHome: join(tmp, 'codex'),
      cacheDir: join(tmp, 'cache'),
      uploadsDir: join(tmp, 'uploads'),
      jobsExec: exec,
    });
    base = `http://127.0.0.1:${srv.port}`;
  });

  afterAll(async () => {
    await srv.close();
    let socketPath = '';
    try {
      socketPath = (await execFileAsync('tmux', ['-L', sock, 'start-server', ';', 'display-message', '-p', '#{socket_path}'], { env: { ...process.env, TMUX: '' } })).stdout.trim();
    } catch {
      // Sin servidor no hay nada que borrar.
    }
    await killServer(cfg);
    if (socketPath.endsWith(`/${sock}`)) rmSync(socketPath, { force: true });
    rmSync(tmp, { recursive: true, force: true });
  });

  it('exige el token y solo admite GET', async () => {
    expect((await get(false)).status).toBe(401);
    const post = await fetch(`${base}/api/jobs`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET');
  });

  it('da las tareas de los proyectos visibles y reutiliza el resultado', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as JobsResponse;
    expect(cuerpo.jobs).toHaveLength(1);
    expect(cuerpo.jobs[0]).toMatchObject({
      project: 'alfa',
      name: 'Diaria',
      schedule: 'cada día a las 07:00',
      ranToday: false,
      status: { state: 'ok', text: '✔ todo bien' },
    });
    const antes = llamadas.length;
    const otra = (await (await get()).json()) as JobsResponse;
    expect(otra.updatedAt).toBe(cuerpo.updatedAt);
    expect(llamadas.length).toBe(antes);
  });
});
