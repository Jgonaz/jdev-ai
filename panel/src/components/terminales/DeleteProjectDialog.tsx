import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, api } from '../../api.ts';
import type { Blocker } from '../../../shared/project-removal.ts';
import { IGNORED_FILES_NOTE, blockerTexts, confirmMatches, removalTitle, removalWarning } from '../../lib/projectArchive.ts';
import { useSessions } from '../../state/SessionsContext.tsx';
import { useSettings } from '../../state/SettingsContext.tsx';
import type { ProjectInfo } from '../../types.ts';
import { Modal } from '../Modal.tsx';

/**
 * «Eliminar del disco…» de un proyecto archivado. Al abrirse pide al servidor
 * qué se perdería: con bloqueos los enumera y solo deja cerrar; sin ellos pide
 * escribir el nombre de su carpeta (no el visible, que puede ser otro). El servidor repite la comprobación al borrar:
 * si aparece algo nuevo (409), el diálogo pasa a mostrar los nuevos motivos.
 */
export function DeleteProjectDialog({ project, onClose }: { project: ProjectInfo; onClose: () => void }) {
  const { reloadProjects } = useSessions();
  const { update } = useSettings();
  const [bloqueos, setBloqueos] = useState<Blocker[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [escrito, setEscrito] = useState('');
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idCampo = useId();

  useEffect(() => {
    const control = new AbortController();
    api
      .removalCheck(project.id, control.signal)
      .then((r) => setBloqueos(r.blockers))
      .catch((e: unknown) => {
        if (!control.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!control.signal.aborted) setCargando(false);
      });
    return () => control.abort();
  }, [project.id]);

  const bloqueado = bloqueos !== null && bloqueos.length > 0;
  const puedeBorrar = bloqueos !== null && !bloqueado && confirmMatches(escrito, project.id) && !borrando;

  const eliminar = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!puedeBorrar) return;
    setBorrando(true);
    setError(null);
    try {
      await api.removeProject(project.id, escrito);
      // El servidor ya quitó sus ajustes: se igualan aquí para que no quede un override de un proyecto que ya no existe.
      update({ projects: { [project.id]: null } });
      reloadProjects();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.blockers) setBloqueos(err.blockers);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBorrando(false);
    }
  };

  const cerrar = () => !borrando && onClose();

  return (
    <Modal
      title={bloqueado ? removalTitle(project.name) : `Eliminar ${project.name} del disco`}
      role="alertdialog"
      width={bloqueado ? 480 : 500}
      initialFocus="[data-cancel]"
      onClose={cerrar}
      footer={
        bloqueado ? (
          <button type="button" data-cancel className="btn btn--ghost btn--lg footer-push" onClick={onClose}>
            Cerrar
          </button>
        ) : (
          <>
            <button type="button" data-cancel className="btn btn--ghost btn--lg footer-push" onClick={onClose} disabled={borrando}>
              Cancelar
            </button>
            <button type="submit" form={`${idCampo}-form`} className="btn btn--danger btn--lg" disabled={!puedeBorrar}>
              {borrando ? 'Eliminando…' : 'Eliminar'}
            </button>
          </>
        )
      }
    >
      {bloqueado ? (
        <>
          <p className="confirm-text">Antes de borrarlo hay que resolver esto:</p>
          <ul className="confirm-list">
            {blockerTexts(bloqueos).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </>
      ) : cargando ? (
        <p className="confirm-text" role="status">
          Comprobando si se perdería trabajo…
        </p>
      ) : (
        bloqueos !== null && (
          <form id={`${idCampo}-form`} className="confirm-form" onSubmit={(e) => void eliminar(e)}>
            <p className="confirm-text">{removalWarning(project.id)}</p>
            <p className="confirm-text">{IGNORED_FILES_NOTE}</p>
            <label className="field" htmlFor={idCampo}>
              <span className="field__label">
                Escribe <strong>{project.id}</strong> para confirmar
              </span>
              <input
                id={idCampo}
                type="text"
                className="input input--mono"
                value={escrito}
                onChange={(e) => setEscrito(e.target.value)}
                disabled={borrando}
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          </form>
        )
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
