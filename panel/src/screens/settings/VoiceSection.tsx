import { useEffect, useState, useSyncExternalStore } from 'react';
import { voiceApi } from '../../api.ts';
import { EDGE_VOICES, edgeServerVoice, type VoiceStatus } from '../../../shared/voice.ts';
import { RangeField, SelectField } from '../../components/controls.tsx';
import { edgeVoices, preferences, queue } from '../../lib/voice.ts';

const preview = 'preview';

export function VoiceSection() {
  const [status, setStatus] = useState<VoiceStatus>();
  const [prefs, setPrefs] = useState(preferences);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edgeList, setEdgeList] = useState<SpeechSynthesisVoice[]>([]);
  useSyncExternalStore(queue.subscribe, queue.snapshot);

  function load() {
    setError('');
    voiceApi.status().then(setStatus, e => setError(e.message));
  }

  useEffect(() => {
    load();
    const sync = (event: StorageEvent) => {
      if (event.key === 'jdev-piper' || event.key === null) setPrefs(preferences());
    };
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('storage', sync);
      queue.stop(preview);
    };
  }, []);

  useEffect(() => {
    if (prefs.engine !== 'edge') {
      setEdgeList([]);
      return;
    }

    const synthesis = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : undefined;
    const refresh = () => {
      const available = edgeVoices();
      setEdgeList(available);
    };
    refresh();
    synthesis?.addEventListener('voiceschanged', refresh);
    return () => {
      synthesis?.removeEventListener('voiceschanged', refresh);
    };
  }, [prefs.engine]);

  const voices = status?.voices ?? [];
  const selected = voices.find(v => v.id === prefs.voice) ?? voices[0];
  const save = (patch: Partial<ReturnType<typeof preferences>>) => {
    const next = { ...prefs, ...patch };
    try {
      localStorage.setItem('jdev-piper', JSON.stringify(next));
      setPrefs(next);
    }
    catch { setError('El navegador no permite guardar la voz.'); }
  };
  const changeEngine = (engine: 'piper' | 'edge') => {
    queue.reset();
    setError('');
    setEdgeList([]);
    save(engine === 'edge' ? { engine, edgeVoice: '' } : { engine });
  };
  const install = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      setStatus(await voiceApi.install(selected.id));
      save({ voice: selected.id });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const probar = () => {
    if (prefs.engine === 'piper' && selected && !prefs.voice) save({ voice: selected.id });
    if (queue.blocked && queue.isActive(preview)) queue.resume();
    else if (queue.has(preview)) queue.stop(preview);
    else {
      setError('');
      queue.add({ key: preview, fail: setError });
    }
  };
  // Si el catálogo llega tarde, respetar la elección explícita de la vía del servidor.
  const viaServer = !edgeList.length || !!edgeServerVoice(prefs.edgeVoice);
  const options = viaServer
    ? EDGE_VOICES.map(v => ({ value: 'server:' + v.id, label: v.label }))
    : edgeList.map(v => ({ value: v.voiceURI, label: v.name.replace(/\s*[-–·]?\s*Spanish \(Spain\)$/i, '') }));
  const selectedEdgeVoice = options.some(v => v.value === prefs.edgeVoice);

  return (
    <section id="voz" className="set-section" aria-labelledby="h-voz">
      <div className="set-section__intro">
        <h2 id="h-voz" className="set-h2">Lectura en voz alta</h2>
        <p className="set-lead">Usa el altavoz de cada terminal para escuchar a Claude o Codex.</p>
      </div>
      <fieldset className="voice-fields" disabled={busy}>
        <div className="grid2">
          <SelectField label="Motor de voz" value={prefs.engine} options={[
            { value: 'piper', label: 'Piper · local y privado' },
            { value: 'edge', label: 'Microsoft Edge · voz neuronal online' },
          ]} onChange={engine => changeEngine(engine as 'piper' | 'edge')} />
          {prefs.engine === 'piper' && selected && <SelectField label="Voz · España" value={selected.id}
            options={voices.map(v => ({ value: v.id, label: v.label }))}
            onChange={voice => { queue.stop(preview); setError(''); save({ voice }); }} />}
        </div>
        {prefs.engine === 'edge' && <>
          <p className="hint" role="note">
            El contenido leído se envía a Microsoft. Para leer información privada, elige Piper.
          </p>
          {viaServer && <p className="hint">El servidor del panel usa <code>edge-tts</code> para obtener la voz sin abrir Edge. La primera lectura puede tardar unos segundos.</p>}
          <div className="grid2">
            <SelectField label="Voz · España" value={selectedEdgeVoice ? prefs.edgeVoice : ''}
              options={[{ value: '', label: 'Elige una voz' }, ...options]}
              onChange={edgeVoice => {
                setError('');
                if (!edgeVoice) queue.reset();
                else queue.stop(preview);
                save({ edgeVoice });
              }} />
          </div>
          {!selectedEdgeVoice && <p className="hint">Elige una voz para activar la lectura.</p>}
        </>}

        <div className="grid2">
          <RangeField label="Velocidad" min={0.5} max={2} step={0.1} unit="×" value={prefs.speed} onChange={speed => save({ speed })} />
          <RangeField label="Volumen" min={0} max={100} step={5} unit="%" value={Math.round(prefs.volume * 100)} onChange={n => save({ volume: n / 100 })} />
        </div>

        {prefs.engine === 'piper' && <>
          {selected && <p className="hint">Voz de Hugging Face · {selected.license}. {status?.installed ? 'Piper instalado.' : 'La instalación descarga Piper de PyPI en un entorno Python aislado.'}</p>}
          {!status && !error && <p role="status">Comprobando voces…</p>}
          {selected && !selected.installed && <button type="button" className="btn" onClick={install}>
            {busy ? 'Instalando…' : status?.installed ? 'Descargar voz' : 'Instalar Piper y voz'}
          </button>}
        </>}
        {(prefs.engine === 'edge' ? selectedEdgeVoice : selected?.installed) &&
          <button type="button" className="btn btn--ghost" onClick={probar}>
            {queue.isActive(preview) && queue.blocked ? 'Reproducir prueba' : queue.has(preview) ? 'Detener prueba' : 'Probar voz'}
          </button>}
      </fieldset>
      {error && <p role="alert">{error} {!status && prefs.engine === 'piper' && <button type="button" className="btn" onClick={load}>Reintentar</button>}</p>}
    </section>
  );
}
