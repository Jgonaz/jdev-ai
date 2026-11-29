import { describe, expect, it } from 'vitest';
import { changesLine, checkProjectName, hasCustomName, namePatch, runLabel, unpushedLines } from './projectInfo.ts';

describe('checkProjectName', () => {
  it('vacío o igual a la carpeta vuelve al nombre de la carpeta', () => {
    expect(checkProjectName('   ', 'web')).toEqual({ ok: true, name: null });
    expect(checkProjectName(' web ', 'web')).toEqual({ ok: true, name: null });
  });

  it('recorta y valida longitud y caracteres', () => {
    expect(checkProjectName('  Mi web ', 'web')).toEqual({ ok: true, name: 'Mi web' });
    expect(checkProjectName('x'.repeat(61), 'web').ok).toBe(false);
    expect(checkProjectName('a\tb', 'web').ok).toBe(false);
    expect(checkProjectName('🚀'.repeat(60), 'web').ok).toBe(true);
  });
});

describe('textos de propiedades', () => {
  it('namePatch y hasCustomName', () => {
    expect(namePatch('web', null)).toEqual({ projects: { web: { name: null } } });
    expect(hasCustomName({ id: 'web', name: 'web' })).toBe(false);
    expect(hasCustomName({ id: 'web', name: 'Mi web' })).toBe(true);
  });

  it('runLabel', () => {
    expect(runLabel({ runCommand: null, runSource: null })).toBe('Ninguno');
    expect(runLabel({ runCommand: 'npm run dev', runSource: 'detected' })).toBe('npm run dev (detectado en package.json)');
    expect(runLabel({ runCommand: 'make', runSource: 'custom' })).toBe('make (propio)');
  });

  it('changesLine', () => {
    expect(changesLine({ dirty: 0, stash: 0 })).toBe('Sin cambios');
    expect(changesLine({ dirty: 1, stash: 2 })).toBe('1 archivo sin commit · 2 entradas en el stash');
  });

  it('unpushedLines', () => {
    expect(unpushedLines({ remotes: 1, unpushed: [], noRemoteCommits: 0 })).toEqual(['Todo subido']);
    expect(unpushedLines({ remotes: 1, unpushed: [{ branch: 'main', count: 2 }, { branch: 'HEAD', count: 1 }], noRemoteCommits: 0 })).toEqual([
      'main: 2 commits',
      '1 commit fuera de cualquier rama',
    ]);
    expect(unpushedLines({ remotes: 0, unpushed: [], noRemoteCommits: 3 })).toEqual(['3 commits sin remoto donde subirlos']);
    expect(unpushedLines({ remotes: 0, unpushed: [], noRemoteCommits: 0 })).toEqual(['Nada que subir']);
  });
});
