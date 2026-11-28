import { describe, expect, it } from 'vitest';
import type { Blocker } from '../../shared/project-removal.ts';
import type { ProjectInfo } from '../types.ts';
import { IGNORED_FILES_NOTE, archivePatch, archivedProjects, archivedProjectsHeading, blockerLines, blockerTexts, canArchive, canDelete, confirmMatches, removalTitle, removalWarning } from './projectArchive.ts';

const proyecto = (id: string, extra: Partial<ProjectInfo> = {}): ProjectInfo =>
  ({ id, name: id, path: `/h/projects/${id}`, harness: false, branch: 'main', worktrees: [], mono: 'XX', color: '#fff', visible: true, defaultMono: 'XX', defaultColor: '#fff', runCommand: null, runSource: null, runDetected: null, ...extra }) as ProjectInfo;

describe('archivar proyectos', () => {
  it('solo se archiva un proyecto visible que no sea el harness', () => {
    expect(canArchive(proyecto('a'))).toBe(true);
    expect(canArchive(proyecto('a', { visible: false }))).toBe(false);
    expect(canArchive(proyecto('jdev-ai', { harness: true }))).toBe(false);
  });

  it('solo se elimina un proyecto archivado que no sea el harness', () => {
    expect(canDelete(proyecto('a', { visible: false }))).toBe(true);
    expect(canDelete(proyecto('a'))).toBe(false);
    expect(canDelete(proyecto('jdev-ai', { harness: true, visible: false }))).toBe(false);
  });

  it('los archivados son los no visibles y conservan el orden de la lista', () => {
    const lista = [proyecto('harness', { harness: true }), proyecto('b', { visible: false }), proyecto('c'), proyecto('a', { visible: false })];
    expect(archivedProjects(lista).map((p) => p.id)).toEqual(['b', 'a']);
    expect(archivedProjects([proyecto('x')])).toEqual([]);
  });

  it('el título lleva el número y el parche usa el mismo visible de Ajustes', () => {
    expect(archivedProjectsHeading(3)).toBe('Proyectos archivados (3)');
    expect(archivePatch('foo', true)).toEqual({ projects: { foo: { visible: false } } });
    expect(archivePatch('foo', false)).toEqual({ projects: { foo: { visible: true } } });
  });
});

describe('motivos de bloqueo', () => {
  it('redacta cada bloqueo con singular y plural', () => {
    expect(blockerLines({ type: 'dirty', count: 1 })).toEqual(['1 archivo sin commit']);
    expect(blockerLines({ type: 'dirty', count: 3 })).toEqual(['3 archivos sin commit']);
    expect(blockerLines({ type: 'stash', count: 2 })).toEqual(['2 entradas en el stash de Git']);
    expect(blockerLines({ type: 'unpushed', branch: 'feat/x', count: 2 })).toEqual(['La rama feat/x tiene 2 commits sin subir']);
    expect(blockerLines({ type: 'unpushed', branch: 'feat/x', count: 1 })).toEqual(['La rama feat/x tiene 1 commit sin subir']);
    expect(blockerLines({ type: 'unpushed', branch: 'HEAD', count: 1 })[0]).toMatch(/fuera de cualquier rama/);
    expect(blockerLines({ type: 'no-remote', count: 4 })[0]).toMatch(/no tiene remoto.*4 commits/);
    expect(blockerLines({ type: 'sessions', count: 1 })[0]).toMatch(/^1 sesión del panel sigue abierta/);
    expect(blockerLines({ type: 'sessions', count: 2 })[0]).toMatch(/^2 sesiones del panel siguen abiertas/);
    expect(blockerLines({ type: 'running' })).toEqual(['Su comando de arranque está en marcha']);
    expect(blockerLines({ type: 'not-archived' })).toEqual(['El proyecto no está archivado']);
    expect(blockerLines({ type: 'harness' })[0]).toMatch(/harness/);
    expect(blockerLines({ type: 'git-error', message: 'fatal: x' })).toEqual(['No se pudo comprobar el estado de Git: fatal: x']);
    expect(blockerLines({ type: 'git-error', message: '' })).toEqual(['No se pudo comprobar el estado de Git']);
  });

  it('cada worktree va en su propia línea', () => {
    expect(blockerLines({ type: 'worktrees', names: ['typescript-7', 'otro'] })).toEqual(['Worktree typescript-7 abierto', 'Worktree otro abierto']);
  });

  it('une los motivos de varios bloqueos en el orden recibido', () => {
    const b: Blocker[] = [{ type: 'dirty', count: 3 }, { type: 'worktrees', names: ['a', 'b'] }, { type: 'running' }];
    expect(blockerTexts(b)).toEqual(['3 archivos sin commit', 'Worktree a abierto', 'Worktree b abierto', 'Su comando de arranque está en marcha']);
    expect(blockerTexts([])).toEqual([]);
  });
});

describe('diálogo de eliminación', () => {
  it('el título y los avisos nombran el proyecto', () => {
    expect(removalTitle('foo')).toBe('No se puede eliminar foo');
    expect(removalWarning('foo')).toContain('projects/foo/');
    expect(removalWarning('foo')).toContain('No se puede deshacer');
    expect(IGNORED_FILES_NOTE).toMatch(/\.env/);
  });

  it('la confirmación exige el nombre exacto, sin tolerar mayúsculas ni espacios', () => {
    expect(confirmMatches('foo', 'foo')).toBe(true);
    for (const malo of ['', 'Foo', 'foo ', ' foo', 'fo']) expect(confirmMatches(malo, 'foo')).toBe(false);
  });
});
