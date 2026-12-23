import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  RoadmapError,
  RoadmapStore,
  RoadmapWatcher,
  TASK_ID_RE,
  parsePhases,
  parseTask,
  planTasks,
  roadmapPendingChanges,
  roadmapTransitions,
} from './roadmap.ts';
import type { RoadmapPhase, RoadmapState } from './roadmap.ts';
import { README, taskSource } from './roadmap-fixtures.ts';
import type { TaskOptions } from './roadmap-fixtures.ts';

const id = (slug: string) => `RM-20261222-2110-${slug}`;
const tarea = (slug: string, status: RoadmapState = 'todo', opts: TaskOptions = {}) =>
  parseTask(taskSource(id(slug), status, opts), { id: id(slug), file: `${id(slug)}.md`, status, etag: '1-1' });
const FASES: RoadmapPhase[] = [
  { number: 1, name: 'Validar', goal: null, exit: null },
  { number: 2, name: 'Construir', goal: null, exit: null },
];

describe('análisis de una tarea', () => {
  it('lee fase, orden, responsable, dependencias, título y resumen', () => {
    const t = tarea('b', 'todo', { phase: 2, order: 30, owner: 'persona', dependsOn: [id('a')] });
    expect(t).toMatchObject({
      id: id('b'),
      status: 'todo',
      title: 'Tarea b',
      phase: 2,
      order: 30,
      position: '2.30',
      owner: 'persona',
      dependsOn: [id('a')],
      created: '2026-12-22',
      updated: '2026-12-22',
      summary: 'Qué entrega la tarea.',
      readSeconds: 10,
      warnings: [],
      path: `docs/roadmap/todo/${id('b')}.md`,
    });
    expect(t.body.startsWith('## Resumen')).toBe(true);
  });

  it('avisa de lo que falta o no coincide sin ocultar la tarea', () => {
    const source = `---\nid: otro\nphase: "1"\nowner: nadie\nstatus: done\n---\n# Título\n`;
    const t = parseTask(source, { id: id('a'), file: `${id('a')}.md`, status: 'todo', etag: '1-1' });
    expect(t.warnings).toEqual(['status-mismatch', 'id-mismatch', 'missing-phase', 'missing-order', 'missing-owner']);
    expect(t).toMatchObject({ title: 'Título', phase: null, order: null, position: null, owner: null, dependsOn: [] });
  });

  it('una cabecera ilegible o ausente es invalid-yaml', () => {
    for (const source of ['---\nphase: [\n---\n# T\n', '---\nphase: 1\n# sin cerrar\n', '# Sin cabecera\n']) {
      expect(parseTask(source, { id: id('a'), file: `${id('a')}.md`, status: 'todo', etag: '1' }).warnings).toEqual(['invalid-yaml']);
    }
  });

  it('no descarta dependencias mal escritas', () => {
    const con = (valor: string) =>
      parseTask(`---\ndepends_on: ${valor}\n---\n`, { id: id('a'), file: 'a.md', status: 'todo', etag: '1' }).dependsOn;
    expect(con(id('b'))).toEqual([id('b')]);
    expect(con('[{ a: 1 }]')).toEqual(['(valor no válido)']);
  });

  it('TASK_ID_RE no admite rutas ni otros prefijos', () => {
    expect(TASK_ID_RE.test(id('una-tarea'))).toBe(true);
    for (const malo of ['../x', `${id('a')}.md`, `${id('a')}/b`, 'BL-20261222-2110-a', 'RM-2026-a', 'README']) expect(TASK_ID_RE.test(malo)).toBe(false);
  });
});

describe('fases del README', () => {
  it('lee número, nombre, objetivo y criterio de salida', () => {
    expect(parsePhases(README)).toEqual([
      { number: 1, name: 'Validar', goal: 'Comprobar que la idea\nfunciona.', exit: 'los resultados están\nrevisados.' },
      { number: 2, name: 'Construir', goal: 'Del prompt a la tarjeta.', exit: 'ha pasado el QA.' },
    ]);
  });

  it('admite fases sin objetivo ni criterio e ignora el código y otras secciones', () => {
    const texto = '```\n### Fase 9 · En código\n```\n### Fase 2 · Dos ###\n**Criterio de salida:** fin.\n\nNota suelta.\n\n### Fase 1 · Una\n\n## Notas\n\nFuera.\n';
    expect(parsePhases(texto)).toEqual([
      { number: 1, name: 'Una', goal: null, exit: null },
      { number: 2, name: 'Dos', goal: null, exit: 'fin.' },
    ]);
    expect(parsePhases('')).toEqual([]);
  });
});

describe('orden, siguiente y resumen', () => {
  it('ordena por fase y orden y marca la primera lista como siguiente', () => {
    const { tasks, next, summary } = planTasks(
      [
        tarea('d', 'todo', { phase: 2, order: 10, dependsOn: [id('c')] }),
        tarea('c', 'todo', { phase: 1, order: 30 }),
        tarea('b', 'todo', { phase: 1, order: 20, dependsOn: [id('a')], owner: 'persona' }),
        tarea('a', 'done', { phase: 1, order: 10 }),
        tarea('x', 'discarded', { phase: 2, order: 20 }),
      ],
      FASES,
    );
    expect(tasks.map((t) => t.position)).toEqual(['1.10', '1.20', '1.30', '2.10', '2.20']);
    expect(next).toBe(id('b'));
    expect(tasks.map((t) => [t.ready, t.isNext])).toEqual([[false, false], [true, true], [true, false], [false, false], [false, false]]);
    expect(tasks[3]!.waitingFor).toEqual([id('c')]);
    expect(tasks[0]!.unblocks).toEqual([id('b')]);
    expect(summary).toEqual({ total: 4, done: 1, inProgress: 0, waitingForPerson: 1 });
    expect(tasks.flatMap((t) => t.warnings)).toEqual([]);
  });

  it('una dependencia inexistente cuenta como no cumplida', () => {
    const { tasks, next } = planTasks([tarea('a', 'todo', { dependsOn: [id('nada')] }), tarea('b', 'todo', { order: 20 })], FASES);
    expect(tasks[0]).toMatchObject({ ready: false, waitingFor: [id('nada')], warnings: ['unknown-dependency'] });
    expect(next).toBe(id('b'));
  });

  it('una dependencia descartada tampoco se cumple', () => {
    const { tasks, next } = planTasks([tarea('a', 'discarded'), tarea('b', 'todo', { order: 20, dependsOn: [id('a')] })], FASES);
    expect(tasks[1]!.waitingFor).toEqual([id('a')]);
    expect(next).toBeNull();
  });

  it('detecta ciclos sin colgarse, también de una tarea consigo misma', () => {
    const { tasks, next } = planTasks(
      [
        tarea('a', 'todo', { order: 10, dependsOn: [id('b')] }),
        tarea('b', 'todo', { order: 20, dependsOn: [id('c')] }),
        tarea('c', 'todo', { order: 30, dependsOn: [id('a')] }),
        tarea('d', 'todo', { order: 40, dependsOn: [id('a')] }),
        tarea('e', 'todo', { order: 50, dependsOn: [id('e')] }),
      ],
      FASES,
    );
    expect(tasks.map((t) => t.warnings)).toEqual([['dependency-cycle'], ['dependency-cycle'], ['dependency-cycle'], [], ['dependency-cycle']]);
    expect(next).toBeNull();
  });

  it('la siguiente puede ser de la persona y se cuenta entre las que la esperan', () => {
    const r = planTasks([tarea('a', 'todo', { owner: 'persona' }), tarea('b', 'todo', { order: 20 })], FASES);
    expect(r.next).toBe(id('a'));
    expect(r.tasks[0]).toMatchObject({ owner: 'persona', isNext: true });
    expect(r.summary.waitingForPerson).toBe(1);
  });

  it('una tarea en curso no cambia cuál es la siguiente', () => {
    const r = planTasks([tarea('a', 'in-progress'), tarea('b', 'todo', { order: 20 })], FASES);
    expect(r.next).toBe(id('b'));
    expect(r.summary).toMatchObject({ inProgress: 1 });
  });

  it('con el roadmap completo no hay siguiente', () => {
    const r = planTasks([tarea('a', 'done'), tarea('b', 'discarded', { order: 20 })], FASES);
    expect(r.next).toBeNull();
    expect(r.summary).toEqual({ total: 1, done: 1, inProgress: 0, waitingForPerson: 0 });
  });

  it('avisa de fase desconocida y orden repetido, y deja al final lo que no tiene fase', () => {
    const sinFase = parseTask('---\norder: 1\nowner: agente\n---\n', { id: id('s'), file: 's.md', status: 'todo', etag: '1' });
    const r = planTasks([sinFase, tarea('z', 'todo', { phase: 7 }), tarea('a'), tarea('b')], FASES);
    expect(r.tasks.map((t) => [t.id, t.warnings])).toEqual([
      [id('a'), ['duplicate-order']],
      [id('b'), ['duplicate-order']],
      [id('z'), ['unknown-phase']],
      [id('s'), ['missing-phase']],
    ]);
  });

  it('con la cabecera inválida no se da por lista', () => {
    const rota = parseTask('# Rota\n', { id: id('r'), file: 'r.md', status: 'todo', etag: '1' });
    const r = planTasks([rota], FASES);
    expect(r.tasks[0]).toMatchObject({ ready: false, isNext: false });
    expect(r.next).toBeNull();
  });

  it('marca las tareas por desglosar y no modifica las recibidas', () => {
    const gruesa = tarea('a', 'todo', { phase: 7, summary: '**Tarea gruesa, Pendiente de\ndesglosar** al llegar.' });
    const r = planTasks([gruesa], FASES);
    expect(r.tasks[0]!.coarse).toBe(true);
    expect(planTasks([tarea('b')], FASES).tasks[0]!.coarse).toBe(false);
    expect(gruesa.warnings).toEqual([]);
  });
});

describe('lectura, movimiento y vigilancia en disco', () => {
  let tmp: string;
  let n = 0;
  const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  const escribir = (proy: string, estado: string, slug: string, contenido = taskSource(id(slug), estado)) => {
    mkdirSync(join(proy, 'docs', 'roadmap', estado), { recursive: true });
    writeFileSync(join(proy, 'docs', 'roadmap', estado, `${id(slug)}.md`), contenido);
  };
  const repo = () => {
    const proy = join(tmp, `p${n++}`);
    mkdirSync(join(proy, 'docs', 'roadmap'), { recursive: true });
    git(proy, 'init', '-q', '-b', 'main');
    writeFileSync(join(proy, 'docs', 'roadmap', 'README.md'), README);
    return proy;
  };

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'jdev-roadmap-'));
  });
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it('sin docs/roadmap no hay roadmap', async () => {
    const proy = join(tmp, 'vacio');
    mkdirSync(proy);
    expect(await new RoadmapStore().plan(proy)).toEqual({
      hasRoadmap: false,
      phases: [],
      tasks: [],
      next: null,
      summary: { total: 0, done: 0, inProgress: 0, waitingForPerson: 0 },
    });
  });

  it('ignora el README y los enlaces simbólicos, y reutiliza la caché', async () => {
    const proy = repo();
    escribir(proy, 'todo', 'a');
    writeFileSync(join(proy, 'docs', 'roadmap', 'todo', 'README.md'), '# No es una tarea\n');
    writeFileSync(join(proy, 'fuera.md'), taskSource(id('enlace'), 'todo'));
    symlinkSync(join(proy, 'fuera.md'), join(proy, 'docs', 'roadmap', 'todo', `${id('enlace')}.md`));
    const store = new RoadmapStore();
    const plan = await store.plan(proy);
    expect(plan.tasks.map((t) => t.id)).toEqual([id('a')]);
    expect(plan.phases).toHaveLength(2);
    await store.plan(proy);
    expect(store.reads).toBe(1);
    expect(await store.detail(proy, '../../fuera')).toBeNull();
    expect(await store.detail(proy, id('enlace'))).toBeNull();
  });

  it('no lee un README que sea un enlace simbólico', async () => {
    const proy = repo();
    rmSync(join(proy, 'docs', 'roadmap', 'README.md'));
    writeFileSync(join(proy, 'fuera.md'), README);
    symlinkSync(join(proy, 'fuera.md'), join(proy, 'docs', 'roadmap', 'README.md'));
    expect((await new RoadmapStore().plan(proy)).phases).toEqual([]);
  });

  it('las transiciones son las del diseño', () => {
    expect(roadmapTransitions('todo')).toEqual(['in-progress', 'done', 'discarded']);
    expect(roadmapTransitions('in-progress')).toEqual(['done', 'todo', 'discarded']);
    expect(roadmapTransitions('done')).toEqual(['todo', 'in-progress']);
    expect(roadmapTransitions('discarded')).toEqual(['todo']);
  });

  it('mueve una tarea en seguimiento con git mv, sin commit, y recalcula la siguiente', async () => {
    const proy = repo();
    escribir(proy, 'todo', 'a', taskSource(id('a'), 'todo', { owner: 'persona' }));
    escribir(proy, 'todo', 'b', taskSource(id('b'), 'todo', { order: 20, dependsOn: [id('a')] }));
    git(proy, 'add', '-A');
    git(proy, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--no-verify', '-m', 'inicio');
    const store = new RoadmapStore();
    const antes = (await store.detail(proy, id('a')))!;
    expect((await store.plan(proy)).next).toBe(id('a'));

    const movida = await store.move(proy, id('a'), 'done', antes.etag, '2026-12-23');
    expect(movida).toMatchObject({ status: 'done', updated: '2026-12-23', ready: false, unblocks: [id('b')] });
    expect(readFileSync(join(proy, movida.path), 'utf8')).toBe(
      antes.source.replace('status: todo', 'status: done').replace('updated: 2026-12-22', 'updated: 2026-12-23'),
    );
    expect(existsSync(join(proy, antes.path))).toBe(false);
    expect(git(proy, 'status', '--porcelain').trim()).toMatch(/^R  docs\/roadmap\/todo\/.* -> docs\/roadmap\/done\//);
    expect(await roadmapPendingChanges(proy)).toBe(1);
    expect((await store.plan(proy)).next).toBe(id('b'));
  });

  it('rechaza etag obsoleto, transición no permitida y cabecera inválida', async () => {
    const proy = repo();
    escribir(proy, 'discarded', 'a');
    escribir(proy, 'todo', 'rota', '---\nphase: [\n---\n# Rota\n');
    const store = new RoadmapStore();
    const a = (await store.detail(proy, id('a')))!;
    const rota = (await store.detail(proy, id('rota')))!;
    const fallo = async (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as RoadmapError);

    const conflicto = await fallo(store.move(proy, id('a'), 'todo', 'viejo'));
    expect(conflicto).toBeInstanceOf(RoadmapError);
    expect(conflicto!.status).toBe(409);
    expect(conflicto!.item).toMatchObject({ etag: a.etag, ready: false, unblocks: [] });
    expect((await fallo(store.move(proy, id('a'), 'done', a.etag)))!.status).toBe(400);
    expect((await fallo(store.move(proy, id('a'), 'backlog', a.etag)))!.status).toBe(400);
    expect((await fallo(store.move(proy, id('nada'), 'todo', a.etag)))!.status).toBe(404);
    const invalida = await fallo(store.move(proy, id('rota'), 'done', rota.etag));
    expect(invalida!.status).toBe(422);
    expect(invalida!.message).toContain('cabecera YAML');
    expect(readFileSync(join(proy, rota.path), 'utf8')).toBe(rota.source);
  });

  it('el vigilante avisa de cambios en las tareas y en el README', async () => {
    const proy = repo();
    escribir(proy, 'todo', 'a');
    const avisos: string[] = [];
    const w = new RoadmapWatcher({ projects: async () => [{ id: 'p', path: proy }], onChange: (p) => avisos.push(p), fallbackMs: 100, debounceMs: 20 });
    await w.start();
    try {
      writeFileSync(join(proy, 'docs', 'roadmap', 'README.md'), `${README}\nMás.\n`);
      await vi.waitFor(() => expect(avisos).toEqual(['p']), { timeout: 3000 });
      escribir(proy, 'in-progress', 'b');
      await vi.waitFor(() => expect(avisos).toEqual(['p', 'p']), { timeout: 3000 });
    } finally {
      w.stop();
    }
  });
});
