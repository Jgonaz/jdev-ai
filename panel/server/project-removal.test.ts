import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RemovalError, checkRemoval, isSimpleProjectId, removeProject } from './project-removal.ts';
import type { RemovalDeps } from './project-removal.ts';

vi.setConfig({ testTimeout: 30000 });

describe('borrado seguro de proyectos', () => {
  let tmp: string;
  let harness: string;
  let remoto: string;
  let overrides: Record<string, { visible?: boolean }>;
  let sesiones: number;
  let enMarcha: boolean;
  const olvidados: string[] = [];

  const git = (dir: string, ...args: string[]) =>
    execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const commit = (dir: string, nombre = 'a.txt') => {
    writeFileSync(join(dir, nombre), `${Math.random()}\n`);
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '--no-verify', '-m', 'x');
  };
  const proyecto = (id: string) => join(harness, 'projects', id);
  /** Repositorio con un commit, subido al remoto bare local y archivado. */
  const limpio = (id: string) => {
    const dir = proyecto(id);
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    commit(dir);
    execFileSync('git', ['init', '-q', '--bare', join(remoto, `${id}.git`)]);
    git(dir, 'remote', 'add', 'origin', join(remoto, `${id}.git`));
    git(dir, 'push', '-q', '-u', 'origin', 'main');
    overrides[id] = { visible: false };
    return dir;
  };
  const deps = (): RemovalDeps & { forgetSettings: (id: string) => void } => ({
    harnessRoot: harness,
    overrides: () => overrides,
    liveSessions: async () => sesiones,
    isRunning: async () => enMarcha,
    forgetSettings: (id) => {
      olvidados.push(id);
      delete overrides[id];
    },
  });
  const tipos = async (id: string) => (await checkRemoval(id, deps())).blockers.map((b) => b.type);

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'jdev-removal-'));
    harness = join(tmp, 'harness');
    remoto = join(tmp, 'remotos');
    mkdirSync(join(harness, 'projects'), { recursive: true });
    mkdirSync(remoto);
  });
  beforeEach(() => {
    overrides = {};
    sesiones = 0;
    enMarcha = false;
    olvidados.length = 0;
    for (const n of ['p', 'q', 'r', 'enlace', 'victima']) {
      rmSync(proyecto(n), { recursive: true, force: true });
      rmSync(`${proyecto(n)}.worktrees`, { recursive: true, force: true });
      rmSync(join(remoto, `${n}.git`), { recursive: true, force: true });
    }
  });
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  describe('comprobación', () => {
    it('un repositorio archivado, limpio y subido no tiene bloqueos', async () => {
      limpio('p');
      expect(await checkRemoval('p', deps())).toEqual({ ok: true, blockers: [] });
    });

    it('cuenta los archivos con cambios y sin seguimiento, pero no los ignorados', async () => {
      const dir = limpio('p');
      writeFileSync(join(dir, '.gitignore'), 'secreto.env\n');
      commit(dir, 'b.txt');
      git(dir, 'push', '-q');
      writeFileSync(join(dir, 'secreto.env'), 'x');
      expect(await tipos('p')).toEqual([]);
      writeFileSync(join(dir, 'a.txt'), 'cambiado');
      mkdirSync(join(dir, 'nueva'));
      writeFileSync(join(dir, 'nueva', 'uno.txt'), '1');
      writeFileSync(join(dir, 'nueva', 'dos.txt'), '2');
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'dirty', count: 3 }]);
    });

    it('cuenta las entradas del stash', async () => {
      const dir = limpio('p');
      writeFileSync(join(dir, 'a.txt'), 'cambiado');
      git(dir, 'stash', 'push', '-q');
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'stash', count: 1 }]);
    });

    it('indica la rama y los commits que no están en ningún remoto', async () => {
      const dir = limpio('p');
      git(dir, 'switch', '-q', '-c', 'feat/x');
      commit(dir, 'f1.txt');
      commit(dir, 'f2.txt');
      git(dir, 'switch', '-q', 'main');
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'unpushed', branch: 'feat/x', count: 2 }]);
      // Subida la rama, deja de bloquear.
      git(dir, 'push', '-q', 'origin', 'feat/x');
      expect(await tipos('p')).toEqual([]);
    });

    it('con HEAD suelto cuenta sus commits sin respaldo', async () => {
      const dir = limpio('p');
      git(dir, 'switch', '-q', '--detach');
      commit(dir, 'suelto.txt');
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'unpushed', branch: 'HEAD', count: 1 }]);
    });

    it('un repositorio con commits y sin remoto se bloquea; vacío, no', async () => {
      const dir = proyecto('q');
      mkdirSync(dir, { recursive: true });
      git(dir, 'init', '-q', '-b', 'main');
      overrides['q'] = { visible: false };
      expect(await tipos('q')).toEqual([]);
      commit(dir);
      commit(dir, 'b.txt');
      expect((await checkRemoval('q', deps())).blockers).toEqual([{ type: 'no-remote', count: 2 }]);
    });

    it('enumera los worktrees de <proyecto>.worktrees/', async () => {
      limpio('p');
      mkdirSync(join(`${proyecto('p')}.worktrees`, 'feat-a'), { recursive: true });
      mkdirSync(join(`${proyecto('p')}.worktrees`, 'feat-b'), { recursive: true });
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'worktrees', names: ['feat-a', 'feat-b'] }]);
    });

    it('bloquea con sesiones vivas y con el arranque en marcha', async () => {
      limpio('p');
      sesiones = 2;
      enMarcha = true;
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'sessions', count: 2 }, { type: 'running' }]);
    });

    it('un proyecto sin archivar solo devuelve not-archived', async () => {
      const dir = limpio('p');
      overrides['p'] = { visible: true };
      writeFileSync(join(dir, 'a.txt'), 'cambiado');
      expect((await checkRemoval('p', deps())).blockers).toEqual([{ type: 'not-archived' }]);
      delete overrides['p'];
      expect(await tipos('p')).toEqual(['not-archived']);
    });

    it('el harness solo devuelve harness', async () => {
      const r = await checkRemoval('harness', deps());
      expect(r).toEqual({ ok: false, blockers: [{ type: 'harness' }] });
    });

    it('un repositorio roto bloquea con git-error en lugar de suponerlo limpio', async () => {
      // El harness de la prueba no es un repositorio, pero con `.git` roto Git no debe subir a un padre.
      const dir = proyecto('r');
      mkdirSync(join(dir, '.git'), { recursive: true });
      overrides['r'] = { visible: false };
      const { blockers } = await checkRemoval('r', deps());
      expect(blockers.map((b) => b.type)).toEqual(['git-error']);
    });

    it('un proyecto que no existe o un id no válido dan error tipado', async () => {
      await expect(checkRemoval('no-existe', deps())).rejects.toMatchObject({ status: 404 });
      await expect(checkRemoval('..', deps())).rejects.toMatchObject({ status: 400 });
      await expect(checkRemoval('a/b', deps())).rejects.toMatchObject({ status: 400 });
      await expect(checkRemoval('.oculto', deps())).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('borrado', () => {
    it('borra la carpeta y la de worktrees vacía, y olvida sus ajustes', async () => {
      const dir = limpio('p');
      mkdirSync(`${dir}.worktrees`);
      await removeProject('p', deps());
      expect(existsSync(dir)).toBe(false);
      expect(existsSync(`${dir}.worktrees`)).toBe(false);
      expect(olvidados).toEqual(['p']);
    });

    it('repite la comprobación: un cambio nuevo lo rechaza con 409 y no toca el disco', async () => {
      const dir = limpio('p');
      writeFileSync(join(dir, 'nuevo.txt'), 'x');
      const error = await removeProject('p', deps()).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RemovalError);
      expect(error).toMatchObject({ status: 409, blockers: [{ type: 'dirty', count: 1 }] });
      expect(existsSync(join(dir, 'nuevo.txt'))).toBe(true);
      expect(olvidados).toEqual([]);
    });

    it('rechaza lo no archivado y el harness sin borrar nada', async () => {
      const dir = limpio('p');
      overrides['p'] = { visible: true };
      await expect(removeProject('p', deps())).rejects.toMatchObject({ status: 409, blockers: [{ type: 'not-archived' }] });
      expect(existsSync(dir)).toBe(true);
      await expect(removeProject('harness', deps())).rejects.toMatchObject({ status: 409, blockers: [{ type: 'harness' }] });
      expect(existsSync(harness)).toBe(true);
    });

    it('no sigue enlaces simbólicos ni borra su destino', async () => {
      const victima = join(tmp, 'victima-real');
      mkdirSync(join(victima, '.git'), { recursive: true });
      writeFileSync(join(victima, 'importante.txt'), 'x');
      symlinkSync(victima, proyecto('enlace'));
      overrides['enlace'] = { visible: false };
      await expect(removeProject('enlace', deps())).rejects.toMatchObject({ status: 400 });
      expect(existsSync(join(victima, 'importante.txt'))).toBe(true);
    });

    it('rechaza un id con ruta y una carpeta sin .git', async () => {
      mkdirSync(proyecto('victima'), { recursive: true });
      overrides['victima'] = { visible: false };
      await expect(removeProject('victima', deps())).rejects.toMatchObject({ status: 400 });
      await expect(removeProject('../harness', deps())).rejects.toMatchObject({ status: 400 });
      expect(existsSync(proyecto('victima'))).toBe(true);
    });

    it('con un worktree no borra', async () => {
      const dir = limpio('p');
      mkdirSync(join(`${dir}.worktrees`, 'feat'), { recursive: true });
      await expect(removeProject('p', deps())).rejects.toMatchObject({ status: 409 });
      expect(existsSync(dir)).toBe(true);
    });
  });

  it('isSimpleProjectId acepta nombres de carpeta y rechaza rutas', () => {
    expect(isSimpleProjectId('mi-proyecto.io')).toBe(true);
    for (const malo of ['', '.', '..', '.git', 'a/b', 'a\\b', 'x.worktrees', 'a\0b']) expect(isSimpleProjectId(malo)).toBe(false);
  });
});
