import { useEffect, useState } from 'react';
import type { ProjectGitInfo } from '../../../shared/project-info.ts';
import { api } from '../../api.ts';
import { changesLine, commitDate, hasCustomName, runLabel, unpushedLines } from '../../lib/projectInfo.ts';
import type { ProjectInfo } from '../../types.ts';
import { IconCopy } from '../Icons.tsx';
import { Modal } from '../Modal.tsx';

/**
 * «Ver propiedades» de un proyecto: lo que el panel ya conoce (nombre, carpeta,
 * ruta, rama, worktrees y arranque) al momento y, en una petición aparte, lo que
 * hay que preguntar a Git (remoto, último commit y trabajo sin subir). Solo lee.
 */
export function ProjectPropertiesDialog({ project, onClose }: { project: ProjectInfo; onClose: () => void }) {
  const [git, setGit] = useState<ProjectGitInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    const control = new AbortController();
    api
      .projectInfo(project.id, control.signal)
      .then(setGit)
      .catch((e: unknown) => {
        if (!control.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => control.abort();
  }, [project.id]);

  const copiarRuta = async () => {
    try {
      await navigator.clipboard.writeText(project.path);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1600);
    } catch {
      // Sin permiso para el portapapeles: la ruta sigue visible para copiarla a mano.
    }
  };

  const pendiente = error ? <span className="field__error">No disponible</span> : <span className="prjinfo__loading">Cargando…</span>;

  return (
    <Modal
      title={`Propiedades de ${project.name}`}
      width={560}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn--ghost btn--lg footer-push" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      <dl className="sesinfo__dl prjinfo">
        <dt>Nombre visible</dt>
        <dd>{hasCustomName(project) ? project.name : <span className="prjinfo__muted">El de la carpeta</span>}</dd>
        <dt>Repositorio</dt>
        <dd className="mono-text">
          {project.id}
          {project.harness && <span className="prjinfo__muted"> · harness</span>}
        </dd>
        <dt>Ruta</dt>
        <dd className="mono-text prjinfo__path">
          <span>{project.path}</span>
          <button type="button" className="icon-btn" aria-label={copiado ? 'Ruta copiada' : 'Copiar ruta'} title={copiado ? 'Copiada' : 'Copiar ruta'} onClick={() => void copiarRuta()}>
            <IconCopy size={13} />
          </button>
        </dd>
        <dt>Rama</dt>
        <dd className="mono-text">{project.branch ?? 'desconocida'}</dd>
        <dt>Worktrees</dt>
        <dd className="mono-text">
          {project.worktrees.length === 0 ? (
            <span className="prjinfo__muted">Ninguno</span>
          ) : (
            project.worktrees.map((w) => (
              <div key={w.name}>
                {w.name}
                {w.branch && w.branch !== w.name && <span className="prjinfo__muted"> ({w.branch})</span>}
              </div>
            ))
          )}
        </dd>
        <dt>Arranque</dt>
        <dd className="mono-text">{runLabel(project)}</dd>
        <dt>Remoto</dt>
        <dd className="mono-text">
          {git === null ? (
            pendiente
          ) : git.remote === null ? (
            <span className="prjinfo__muted">Sin remoto</span>
          ) : (
            <>
              <span className="prjinfo__muted">{git.remote.name} · </span>
              {git.remote.webUrl ? (
                <a href={git.remote.webUrl} target="_blank" rel="noreferrer">
                  {git.remote.url}
                </a>
              ) : (
                git.remote.url
              )}
              {git.remotes > 1 && <span className="prjinfo__muted"> (+{git.remotes - 1})</span>}
            </>
          )}
        </dd>
        <dt>Último commit</dt>
        <dd>
          {git === null ? (
            pendiente
          ) : git.lastCommit === null ? (
            <span className="prjinfo__muted">Aún no hay commits</span>
          ) : (
            <>
              <div>{git.lastCommit.subject}</div>
              <div className="prjinfo__muted">
                <span className="mono-text">{git.lastCommit.hash}</span> · {git.lastCommit.author} · {commitDate(git.lastCommit)}
              </div>
            </>
          )}
        </dd>
        <dt>Cambios</dt>
        <dd>{git === null ? pendiente : changesLine(git)}</dd>
        <dt>Sin subir</dt>
        <dd>{git === null ? pendiente : unpushedLines(git).map((l) => <div key={l}>{l}</div>)}</dd>
      </dl>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
