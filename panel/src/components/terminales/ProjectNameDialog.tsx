import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { PROJECT_NAME_MAX } from '../../../shared/settings-schema.ts';
import { checkProjectName, hasCustomName, namePatch } from '../../lib/projectInfo.ts';
import { useSettings } from '../../state/SettingsContext.tsx';
import type { ProjectInfo } from '../../types.ts';
import { Modal } from '../Modal.tsx';

/**
 * «Cambiar el nombre por el que se muestra»: el nombre visible del proyecto en
 * todo el panel, guardado en sus ajustes. Vacío (o igual a la carpeta) vuelve al
 * nombre de la carpeta. No toca el disco: la carpeta y el identificador no cambian.
 */
export function ProjectNameDialog({ project, onClose }: { project: ProjectInfo; onClose: () => void }) {
  const { update } = useSettings();
  const [nombre, setNombre] = useState(hasCustomName(project) ? project.name : '');
  const idCampo = useId();
  const idNota = useId();
  const idForm = useId();
  const comprobacion = checkProjectName(nombre, project.id);
  const longitud = Array.from(nombre.trim()).length;

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!comprobacion.ok) return;
    const actual = hasCustomName(project) ? project.name : null;
    if (comprobacion.name !== actual) update(namePatch(project.id, comprobacion.name));
    onClose();
  };

  return (
    <Modal
      title="Cambiar el nombre por el que se muestra"
      width={460}
      initialFocus="input"
      onClose={onClose}
      footer={
        <>
          {hasCustomName(project) && (
            <button
              type="button"
              className="btn btn--ghost btn--lg"
              onClick={() => {
                update(namePatch(project.id, null));
                onClose();
              }}
            >
              Usar el de la carpeta
            </button>
          )}
          <button type="button" className="btn btn--ghost btn--lg footer-push" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={idForm} className="btn btn--accent btn--lg" disabled={!comprobacion.ok}>
            Guardar
          </button>
        </>
      }
    >
      <form id={idForm} className="field" onSubmit={guardar}>
        <label htmlFor={idCampo} className="field__label">
          Nombre en el panel
        </label>
        <input
          id={idCampo}
          className="input"
          type="text"
          value={nombre}
          placeholder={project.id}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!comprobacion.ok}
          aria-describedby={idNota}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setNombre(e.target.value)}
        />
        <span id={idNota} className={comprobacion.ok ? 'field__note' : 'field__error'}>
          {comprobacion.ok
            ? `${longitud}/${PROJECT_NAME_MAX} caracteres. Vacío, se muestra el nombre de la carpeta (${project.id}); la carpeta no cambia.`
            : comprobacion.error}
        </span>
      </form>
    </Modal>
  );
}
