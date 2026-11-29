import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  JobsService,
  UNAVAILABLE,
  collectJobs,
  describeCalendar,
  execStartCommand,
  journalReadable,
  jobsFile,
  lastCronLaunch,
  latestLog,
  ownerOf,
  parseCronJournal,
  parseCrontab,
  parseJobsFile,
  parseShow,
  parseStatusOutput,
  parseSystemdTime,
  runCommand,
  scriptName,
} from './jobs.ts';
import type { Exec, ExecResult, JobsProject } from './jobs.ts';

const CRONTAB = `# ProteRadar: scrape, notas, generación y publicación, una vez al día (registro en data/logs/).
# Al arrancar esta distro y a las 07:00; --once-a-day evita repetirlo el mismo día.
PATH=/usr/local/bin:/usr/bin
@reboot /h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day
0 7 * * * /h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day

*/10 * * * * /usr/bin/otra-cosa
`;

const JOURNAL = `1795946701.410735 JgonazPC cron[180]: (CRON) INFO (Running @reboot jobs)
1795947427.526513 JgonazPC CRON[41948]: pam_unix(cron:session): session opened for user root(uid=0) by root(uid=0)
1795947427.526970 JgonazPC CRON[41949]: (root) CMD (cd / && run-parts --report /etc/cron.hourly)
1795990800.100000 JgonazPC CRON[50000]: (jgonazdev) CMD (/h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day)
1795951324.449420 JgonazPC cron[180]: (jgonazdev) RELOAD (crontabs/jgonazdev)
`;

const okExec = (stdout: string): ExecResult => ({ ok: true, stdout, stderr: '' });
const failExec: ExecResult = { ok: false, stdout: '', stderr: 'error' };

describe('parseCrontab', () => {
  it('lee las tareas y salta comentarios, variables y líneas vacías', () => {
    expect(parseCrontab(CRONTAB)).toEqual([
      { schedule: '@reboot', command: '/h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day' },
      { schedule: '0 7 * * *', command: '/h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day' },
      { schedule: '*/10 * * * *', command: '/usr/bin/otra-cosa' },
    ]);
  });

  it('salta una línea con una programación no válida', () => {
    expect(parseCrontab('99 7 * * * /x\n@nunca /y\n')).toEqual([]);
  });
});

describe('journal de cron', () => {
  const j = parseCronJournal(JOURNAL);

  it('separa los arranques de cron y las tareas lanzadas', () => {
    expect(j.reboots).toEqual([1795946701000]);
    expect(j.runs.map((r) => r.command)).toEqual(['cd / && run-parts --report /etc/cron.hourly', '/h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day']);
  });

  it('@reboot usa el último arranque de cron; el resto, la última línea CMD con ese comando', () => {
    const [reboot, diaria, otra] = parseCrontab(CRONTAB) as [never, never, never];
    expect(lastCronLaunch(j, reboot)).toBe(1795946701000);
    expect(lastCronLaunch(j, diaria)).toBe(1795990800000);
    expect(lastCronLaunch(j, otra)).toBeNull();
  });

  it('un journal sin arranque de cron deja @reboot desconocido', () => {
    expect(lastCronLaunch(parseCronJournal(''), { schedule: '@reboot', command: 'x' })).toBeNull();
  });

  it('distingue un journal ilegible de uno vacío', () => {
    expect(journalReadable(okExec(JOURNAL))).toBe(true);
    expect(journalReadable(okExec('-- No entries --\n'))).toBe(true);
    expect(journalReadable(failExec)).toBe(false);
    expect(journalReadable({ ok: true, stdout: '-- No entries --\n', stderr: 'Hint: You are currently not seeing messages from other users and the system.' })).toBe(false);
  });
});

describe('ownerOf', () => {
  const harness: JobsProject = { id: 'jdev-ai', name: 'Jdev-ai', path: '/h/jdev-ai', harness: true, visible: true };
  const pr: JobsProject = { id: 'proteradar', name: 'ProteRadar', path: '/h/jdev-ai/projects/proteradar', harness: false, visible: true };
  const todos = [harness, pr];

  it('asigna la tarea al proyecto de ruta más larga, no al harness que la contiene', () => {
    expect(ownerOf('/h/jdev-ai/projects/proteradar/scripts/daily.sh --once-a-day', todos)).toBe(pr);
    expect(ownerOf('/h/jdev-ai/bin/panel', todos)).toBe(harness);
    expect(ownerOf('cd /h/jdev-ai/projects/proteradar && ./x.sh', todos)).toBe(pr);
    expect(ownerOf('bash "/h/jdev-ai/projects/proteradar/x.sh"', todos)).toBe(pr);
  });

  it('no confunde rutas que solo comparten el prefijo', () => {
    expect(ownerOf('/h/jdev-ai/projects/proteradar2/x.sh', todos)).toBeNull();
    expect(ownerOf('/h/jdev-ai-otro/x.sh', todos)).toBeNull();
    expect(ownerOf('/h/jdev-ai/projects/proteradar.worktrees/a/x.sh', todos)).toBeNull();
  });

  it('una carpeta de projects/ que no es un proyecto conocido no se atribuye al harness', () => {
    expect(ownerOf('/h/jdev-ai/projects/desconocido/x.sh', todos)).toBeNull();
  });

  it('las tareas ajenas no tienen proyecto', () => {
    expect(ownerOf('/usr/bin/otra-cosa', todos)).toBeNull();
  });
});

describe('scriptName', () => {
  it('toma el script de la ruta del proyecto', () => {
    expect(scriptName('/p/scripts/daily.sh --once-a-day', '/p')).toBe('daily.sh');
    expect(scriptName('bash /p/scripts/daily.sh', '/p')).toBe('daily.sh');
    expect(scriptName('find . -delete', '/p')).toBe('find');
  });
});

describe('parseJobsFile', () => {
  it('lee las declaraciones', () => {
    const r = parseJobsFile('jobs:\n  - match: scripts/daily.sh\n    name: Actualización diaria\n    status: scripts/status.sh\n    log: data/logs\n  - match: otro\n');
    expect(r).toEqual({
      ok: true,
      jobs: [{ match: 'scripts/daily.sh', name: 'Actualización diaria', status: 'scripts/status.sh', log: 'data/logs' }, { match: 'otro' }],
    });
  });

  it('ignora el archivo entero ante cualquier campo no válido', () => {
    const malos = [
      'jobs: 3',
      '- match: x',
      'jobs:\n  - name: sin match',
      'jobs:\n  - match: 5',
      'jobs:\n  - match: x\n    name: [a]',
      'jobs:\n  - match: x\n    status: /bin/ls',
      'jobs:\n  - match: x\n    status: ../fuera.sh',
      'jobs:\n  - match: x\n    log: ../../logs',
      'jobs: [\n',
    ];
    for (const m of malos) expect(parseJobsFile(m).ok, m).toBe(false);
  });
});

describe('parseStatusOutput', () => {
  const nombres = ['ProteRadar', 'proteradar'];

  it('quita el prefijo del nombre y deduce el estado del símbolo', () => {
    expect(parseStatusOutput('ProteRadar: ✔ web actualizada hoy a las 11:45\n', nombres)).toEqual({ state: 'ok', text: '✔ web actualizada hoy a las 11:45' });
    expect(parseStatusOutput('proteradar: ✖ falló\n   Registro: x\n', nombres)).toEqual({ state: 'failed', text: '✖ falló' });
    expect(parseStatusOutput('ProteRadar: ⏳ actualización en curso (desde las 10:00)', nombres).state).toBe('running');
    expect(parseStatusOutput('ProteRadar: ⚠ pendiente', nombres).state).toBe('pending');
  });

  it('sin símbolo el estado es neutro y se muestra el texto', () => {
    expect(parseStatusOutput('\n\n  todo tranquilo  \n', nombres)).toEqual({ state: 'neutral', text: 'todo tranquilo' });
  });

  it('solo quita un prefijo que sea un nombre conocido', () => {
    expect(parseStatusOutput('Otra cosa: ✔ bien', nombres).text).toBe('Otra cosa: ✔ bien');
  });

  it('gana el primer símbolo que aparece', () => {
    expect(parseStatusOutput('✖ falló (último ✔ ayer)', nombres).state).toBe('failed');
  });

  it('una salida vacía no es un estado', () => {
    expect(parseStatusOutput('  \n', nombres)).toEqual(UNAVAILABLE);
  });
});

describe('systemd', () => {
  const SERVICIO = `Result=success
ActiveState=inactive
ExecStart={ path=find ; argv[]=find /home/u/.cache -type f -mtime +30 -delete ; ignore_errors=no ; start_time=[n/a] ; stop_time=[n/a] ; pid=0 ; code=(null) ; status=0/0 }
`;

  it('lee las claves repetidas de systemctl show', () => {
    const m = parseShow('Id=a.timer\nTimersMonotonic={ OnUnitActiveUSec=1d ; next_elapse=1d }\nTimersMonotonic={ OnStartupUSec=5min ; next_elapse=5min }\nNextElapseUSecRealtime=\n');
    expect(m.get('TimersMonotonic')).toHaveLength(2);
    expect(m.get('NextElapseUSecRealtime')).toEqual(['']);
  });

  it('extrae el comando de ExecStart', () => {
    expect(execStartCommand(parseShow(SERVICIO).get('ExecStart'))).toBe('find /home/u/.cache -type f -mtime +30 -delete');
    expect(execStartCommand(undefined)).toBe('');
  });

  it('lee las fechas locales de systemctl y descarta las vacías', () => {
    expect(parseSystemdTime('Sun 2026-11-29 11:12:41 CET')).toBe(new Date(2026, 10, 29, 11, 12, 41).getTime());
    expect(parseSystemdTime('')).toBeNull();
    expect(parseSystemdTime('n/a')).toBeNull();
  });

  it('describe los calendarios habituales y deja el resto literal', () => {
    expect(describeCalendar('*-*-* 07:00:00')).toBe('cada día a las 07:00');
    expect(describeCalendar('*-*-* 07:30:15')).toBe('cada día a las 07:30:15');
    expect(describeCalendar('daily')).toBe('cada día a las 00:00');
    expect(describeCalendar('Mon *-*-* 07:00:00')).toBe('calendario de systemd «Mon *-*-* 07:00:00»');
  });
});

describe('latestLog', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'jdev-jobs-log-'));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  it('devuelve el registro más reciente y no cuenta bloqueos ni marcas', () => {
    const dir = join(tmp, 'data', 'logs');
    mkdirSync(dir, { recursive: true });
    const poner = (n: string, seg: number) => {
      writeFileSync(join(dir, n), 'x');
      utimesSync(join(dir, n), seg, seg);
    };
    poner('daily-2026-11-28.log', 1000);
    poner('daily-2026-11-29.log', 2000);
    poner('last-success', 3000);
    poner('daily.lock', 4000);
    expect(latestLog(tmp, 'data/logs')).toEqual({ file: 'data/logs/daily-2026-11-29.log', mtime: 2_000_000 });
  });

  it('sin carpeta o sin registros devuelve null', () => {
    expect(latestLog(tmp, 'no/existe')).toBeNull();
    mkdirSync(join(tmp, 'vacia'));
    expect(latestLog(tmp, 'vacia')).toBeNull();
  });
});

describe('runCommand', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'jdev-jobs-run-'));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));
  const script = (nombre: string, cuerpo: string) => {
    writeFileSync(join(tmp, nombre), `#!/bin/sh\n${cuerpo}\n`);
    chmodSync(join(tmp, nombre), 0o755);
    return join(tmp, nombre);
  };

  it('ejecuta en la carpeta indicada, sin entrada estándar y devuelve la salida', async () => {
    const r = await runCommand(script('a.sh', 'pwd; cat; echo fin'), [], { cwd: tmp, timeoutMs: 2000 });
    expect(r.ok).toBe(true);
    expect(r.stdout).toContain(tmp);
    expect(r.stdout).toContain('fin');
  });

  it('no lanza con un código de salida distinto de 0, un comando inexistente o el tiempo agotado', async () => {
    expect((await runCommand(script('b.sh', 'echo mal; exit 3'), [], { timeoutMs: 2000 })).ok).toBe(false);
    expect((await runCommand(join(tmp, 'no-existe'), [], { timeoutMs: 2000 })).ok).toBe(false);
    const lento = Date.now();
    expect((await runCommand(script('c.sh', 'sleep 5'), [], { timeoutMs: 150 })).ok).toBe(false);
    expect(Date.now() - lento).toBeLessThan(3000);
  });
});

// ---------------------------------------------------------------- collectJobs y servicio

describe('collectJobs y JobsService', () => {
  let tmp: string;
  let harness: JobsProject;
  let pr: JobsProject;
  let oculto: JobsProject;
  const ahora = new Date(2026, 10, 29, 12, 0, 0).getTime();
  const seg = (y: number, m: number, d: number, h: number, mi: number) => new Date(y, m - 1, d, h, mi).getTime() / 1000;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'jdev-jobs-'));
    harness = { id: 'jdev-ai', name: 'Jdev-ai', path: tmp, harness: true, visible: true };
    pr = { id: 'proteradar', name: 'ProteRadar', path: join(tmp, 'projects', 'proteradar'), harness: false, visible: true };
    oculto = { id: 'oculto', name: 'oculto', path: join(tmp, 'projects', 'oculto'), harness: false, visible: false };
    for (const p of [pr, oculto]) mkdirSync(join(p.path, 'scripts'), { recursive: true });
    mkdirSync(join(pr.path, '.agent'));
    mkdirSync(join(pr.path, 'data', 'logs'), { recursive: true });
    writeFileSync(join(pr.path, 'data', 'logs', 'daily-2026-11-29.log'), 'x');
    writeFileSync(
      jobsFile(pr.path),
      'jobs:\n  - match: scripts/daily.sh\n    name: Actualización diaria\n    status: scripts/status.sh\n    log: data/logs\n',
    );
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  type Llamada = { file: string; args: string[]; cwd?: string; timeoutMs: number };
  /** Ejecutor de ejemplo: crontab, journalctl y systemctl responden con salidas de muestra; el comando de estado se simula. */
  function fakeExec(r: { crontab?: ExecResult; journal?: ExecResult; timers?: ExecResult; status?: ExecResult; show?: Record<string, ExecResult> } = {}) {
    const llamadas: Llamada[] = [];
    const exec: Exec = async (file, args, opts) => {
      llamadas.push({ file, args, cwd: opts.cwd, timeoutMs: opts.timeoutMs });
      if (file === 'crontab') return r.crontab ?? okExec(cronOf(pr, oculto));
      if (file === 'journalctl') return r.journal ?? okExec(journalOf(pr));
      if (file === 'systemctl' && args.includes('list-timers')) return r.timers ?? okExec('[]');
      if (file === 'systemctl') return r.show?.[args[2]!] ?? failExec;
      return r.status ?? okExec('ProteRadar: ✔ web actualizada hoy a las 11:45\n');
    };
    return { exec, llamadas };
  }
  const cronOf = (p: JobsProject, o: JobsProject) =>
    `@reboot ${p.path}/scripts/daily.sh --once-a-day\n0 7 * * * ${p.path}/scripts/daily.sh --once-a-day\n0 9 * * * ${o.path}/scripts/x.sh\n30 6 * * * /usr/bin/ajeno\n`;
  const journalOf = (p: JobsProject) =>
    `${seg(2026, 11, 29, 9, 30)} PC cron[180]: (CRON) INFO (Running @reboot jobs)\n${seg(2026, 11, 29, 7, 0)} PC CRON[1]: (u) CMD (${p.path}/scripts/daily.sh --once-a-day)\n`;
  const deps = (exec: Exec, avisos: string[] = []) => ({ exec, now: () => ahora, warn: (m: string) => avisos.push(m) });

  it('agrupa en una tarea las dos líneas de ProteRadar con su programación, próxima ejecución, último lanzamiento y estado declarado', async () => {
    const { exec, llamadas } = fakeExec();
    const jobs = await collectJobs(deps(exec), [harness, pr, oculto]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      id: 'cron-0',
      project: 'proteradar',
      source: 'cron',
      name: 'Actualización diaria',
      schedule: 'al arrancar la distro y cada día a las 07:00',
      next: new Date(2026, 10, 30, 7, 0).getTime(),
      reboot: true,
      // El más reciente de los dos: el arranque de las 09:30, posterior al lanzamiento de las 07:00.
      last: seg(2026, 11, 29, 9, 30) * 1000,
      ranToday: true,
      status: { state: 'ok', text: '✔ web actualizada hoy a las 11:45' },
      log: { file: 'data/logs/daily-2026-11-29.log' },
    });

    // Una sola ejecución del comando de estado, con la raíz del proyecto como carpeta y 5 s de límite.
    const estados = llamadas.filter((l) => l.file === join(pr.path, 'scripts/status.sh'));
    expect(estados).toEqual([{ file: join(pr.path, 'scripts/status.sh'), args: [], cwd: pr.path, timeoutMs: 5000 }]);
  });

  it('no muestra tareas ajenas ni de proyectos ocultos', async () => {
    const { exec } = fakeExec();
    const jobs = await collectJobs(deps(exec), [harness, pr, oculto]);
    expect(jobs.some((j) => j.command.includes('ajeno') || j.command.includes('oculto'))).toBe(false);
  });

  it('sin crontab, sin tareas y sin llamar al journal', async () => {
    const { exec, llamadas } = fakeExec({ crontab: failExec });
    expect(await collectJobs(deps(exec), [harness, pr])).toEqual([]);
    expect(llamadas.some((l) => l.file === 'journalctl')).toBe(false);
  });

  it('sin declaración muestra el script, sin estado ni registro', async () => {
    rmSync(jobsFile(pr.path));
    const { exec, llamadas } = fakeExec();
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs[0]).toMatchObject({ name: 'daily.sh', status: null, log: null });
    expect(llamadas.some((l) => l.file.endsWith('status.sh'))).toBe(false);
  });

  it('un comando de estado que falla da «estado no disponible» y el resto sigue', async () => {
    const { exec } = fakeExec({ status: failExec });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.status).toEqual({ state: 'unavailable', text: 'estado no disponible' });
  });

  it('un archivo jobs.yaml no válido se ignora con un aviso y las tareas se muestran sin declaración', async () => {
    writeFileSync(jobsFile(pr.path), 'jobs: 3\n');
    const avisos: string[] = [];
    const { exec } = fakeExec();
    const jobs = await collectJobs(deps(exec, avisos), [harness, pr]);
    expect(jobs[0]).toMatchObject({ name: 'daily.sh', status: null });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('jobs.yaml');
  });

  it('con el journal ilegible el último lanzamiento y «hoy» quedan desconocidos', async () => {
    const { exec } = fakeExec({ journal: failExec });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs.map((j) => [j.last, j.ranToday])).toEqual([[null, null]]);
  });

  it('con el journal legible y sin lanzamientos, no se ha lanzado hoy', async () => {
    const { exec } = fakeExec({ journal: okExec('-- No entries --\n') });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs.map((j) => [j.last, j.ranToday])).toEqual([[null, false]]);
  });

  it('un último lanzamiento de otro día no cuenta como hoy', async () => {
    const ayer = `${seg(2026, 11, 28, 7, 0)} PC CRON[1]: (u) CMD (${pr.path}/scripts/daily.sh --once-a-day)\n`;
    const { exec } = fakeExec({ journal: okExec(ayer) });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs[0]).toMatchObject({ last: seg(2026, 11, 28, 7, 0) * 1000, ranToday: false });
  });

  it('no agrupa líneas con comandos distintos y une más de dos programaciones', async () => {
    const cron = `@reboot ${pr.path}/scripts/daily.sh\n0 7 * * * ${pr.path}/scripts/daily.sh\n0 19 * * *  ${pr.path}/scripts/daily.sh\n0 8 * * * ${pr.path}/scripts/otro.sh\n`;
    const { exec } = fakeExec({ crontab: okExec(cron), journal: okExec('') });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs.map((j) => [j.id, j.schedule])).toEqual([
      ['cron-0', 'al arrancar la distro, cada día a las 07:00 y cada día a las 19:00'],
      ['cron-3', 'cada día a las 08:00'],
    ]);
  });

  it('una tarea del harness sin declaración se asigna al harness', async () => {
    const { exec } = fakeExec({ crontab: okExec(`15 5 * * 1-5 ${tmp}/bin/limpiar\n`), journal: okExec('') });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ project: 'jdev-ai', name: 'limpiar', schedule: 'de lunes a viernes a las 05:15' });
  });

  it('incluye los timers de systemd --user con su estado y su programación', async () => {
    const ShowServicio = `Result=success\nActiveState=inactive\nExecStart={ path=${pr.path}/scripts/limpiar.sh ; argv[]=${pr.path}/scripts/limpiar.sh --rapido ; ignore_errors=no ; start_time=[n/a] }\n`;
    const showTimer = `LastTriggerUSec=Sun 2026-11-29 11:12:41 CET\nNextElapseUSecRealtime=Mon 2026-11-30 11:21:31 CET\nTimersCalendar={ OnCalendar=*-*-* 11:00:00 ; next_elapse=x }\n`;
    const { exec } = fakeExec({
      crontab: failExec,
      timers: okExec(JSON.stringify([{ unit: 'limpiar.timer', activates: 'limpiar.service' }, { unit: 'ajeno.timer', activates: 'ajeno.service' }])),
      show: { 'limpiar.service': okExec(ShowServicio), 'limpiar.timer': okExec(showTimer), 'ajeno.service': okExec('ExecStart={ path=find ; argv[]=find /tmp ; ignore_errors=no }\n') },
    });
    const jobs = await collectJobs(deps(exec), [harness, pr]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      id: 'timer-limpiar.timer',
      source: 'systemd',
      name: 'limpiar.sh',
      schedule: 'cada día a las 11:00',
      last: new Date(2026, 10, 29, 11, 12, 41).getTime(),
      next: new Date(2026, 10, 30, 11, 21, 31).getTime(),
      ranToday: true,
      status: { state: 'ok', text: '✔ última ejecución correcta' },
    });
  });

  it('un servicio de systemd fallido da estado fallido; en curso, en curso', async () => {
    const show = (res: string, activo: string) =>
      okExec(`Result=${res}\nActiveState=${activo}\nExecStart={ path=x ; argv[]=${pr.path}/s.sh ; ignore_errors=no }\n`);
    const timer = okExec('LastTriggerUSec=Sun 2026-11-29 11:12:41 CET\n');
    const lista = okExec(JSON.stringify([{ unit: 'a.timer', activates: 'a.service' }]));
    const a = await collectJobs(deps(fakeExec({ crontab: failExec, timers: lista, show: { 'a.service': show('exit-code', 'failed'), 'a.timer': timer } }).exec), [harness, pr]);
    expect(a[0]!.status).toEqual({ state: 'failed', text: '✖ la última ejecución falló (exit-code)' });
    const b = await collectJobs(deps(fakeExec({ crontab: failExec, timers: lista, show: { 'a.service': show('success', 'activating'), 'a.timer': timer } }).exec), [harness, pr]);
    expect(b[0]!.status?.state).toBe('running');
  });

  it('sin systemd (el comando falla) solo salen las tareas de cron', async () => {
    const { exec } = fakeExec({ timers: failExec });
    expect(await collectJobs(deps(exec), [harness, pr])).toHaveLength(1);
  });

  it('ejecuta de verdad el comando de estado del proyecto con el ejecutor real', async () => {
    const script = join(pr.path, 'scripts', 'status.sh');
    writeFileSync(script, '#!/bin/sh\necho "ProteRadar: ⚠ pendiente ($(basename "$(pwd)"))"\n');
    chmodSync(script, 0o755);
    const { exec: falso } = fakeExec();
    const mixto: Exec = (file, args, opts) => (file.endsWith('status.sh') ? runCommand(file, args, opts) : falso(file, args, opts));
    const jobs = await collectJobs(deps(mixto), [harness, pr]);
    expect(jobs[0]!.status).toEqual({ state: 'pending', text: '⚠ pendiente (proteradar)' });
  });

  describe('caché', () => {
    const servicio = (exec: Exec, hora = { v: ahora }, avisos: string[] = []) =>
      new JobsService({ projects: async () => [harness, pr, oculto], exec, now: () => hora.v, warn: (m) => avisos.push(m) });
    const crontabLlamadas = (l: Llamada[]) => l.filter((x) => x.file === 'crontab').length;

    it('reutiliza el resultado 60 s y vuelve a calcular después', async () => {
      const { exec, llamadas } = fakeExec();
      const hora = { v: ahora };
      const s = servicio(exec, hora);
      const a = await s.get();
      hora.v += 59_000;
      expect(await s.get()).toBe(a);
      expect(crontabLlamadas(llamadas)).toBe(1);
      hora.v += 2_000;
      const b = await s.get();
      expect(b).not.toBe(a);
      expect(b.updatedAt).toBe(hora.v);
      expect(crontabLlamadas(llamadas)).toBe(2);
    });

    it('recalcula antes si cambia el mtime de .agent/jobs.yaml', async () => {
      const { exec, llamadas } = fakeExec();
      const s = servicio(exec);
      await s.get();
      const t = new Date(Date.now() + 5000);
      utimesSync(jobsFile(pr.path), t, t);
      await s.get();
      expect(crontabLlamadas(llamadas)).toBe(2);
    });

    it('recalcula si cambia la lista de proyectos visibles', async () => {
      const { exec, llamadas } = fakeExec();
      const lista = { v: [harness, pr] };
      const s = new JobsService({ projects: async () => lista.v, exec, now: () => ahora, warn: () => undefined });
      await s.get();
      lista.v = [harness, pr, { ...oculto, visible: true }];
      const r = await s.get();
      expect(crontabLlamadas(llamadas)).toBe(2);
      expect(r.jobs.some((j) => j.project === 'oculto')).toBe(true);
    });

    it('avisa una sola vez de un jobs.yaml no válido aunque se recalcule', async () => {
      writeFileSync(jobsFile(pr.path), 'jobs: 3\n');
      const { exec } = fakeExec();
      const hora = { v: ahora };
      const avisos: string[] = [];
      const s = servicio(exec, hora, avisos);
      await s.get();
      hora.v += 61_000;
      await s.get();
      expect(avisos).toHaveLength(1);
    });
  });
});
