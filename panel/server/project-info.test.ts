import { describe, expect, it } from 'vitest';
import { remoteWebUrl, stripCredentials } from '../shared/project-info.ts';

describe('remoteWebUrl', () => {
  it('reconoce https, ssh y la forma scp, sin .git ni barra final', () => {
    expect(remoteWebUrl('https://github.com/o/r.git')).toBe('https://github.com/o/r');
    expect(remoteWebUrl('https://gitlab.com/grupo/sub/r/')).toBe('https://gitlab.com/grupo/sub/r');
    expect(remoteWebUrl('git@github.com:o/r.git')).toBe('https://github.com/o/r');
    expect(remoteWebUrl('ssh://git@host.example:2222/o/r.git')).toBe('https://host.example/o/r');
    expect(remoteWebUrl('https://token@github.com/o/r.git')).toBe('https://github.com/o/r');
  });

  it('devuelve null con rutas locales y formas no reconocibles', () => {
    expect(remoteWebUrl('/tmp/remotos/r.git')).toBeNull();
    expect(remoteWebUrl('file:///tmp/r.git')).toBeNull();
    expect(remoteWebUrl('C:\\repos\\r')).toBeNull();
    expect(remoteWebUrl('https://github.com/')).toBeNull();
  });
});

describe('stripCredentials', () => {
  it('quita usuario y contraseña solo de URLs http(s)', () => {
    expect(stripCredentials('https://u:p@host/o/r')).toBe('https://host/o/r');
    expect(stripCredentials('git@github.com:o/r.git')).toBe('git@github.com:o/r.git');
  });
});
