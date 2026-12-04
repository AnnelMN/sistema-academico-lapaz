import { useEffect, useState } from 'react';
import { AlertCircle, Eye, Loader2 } from 'lucide-react';
import PlanillaNotas from '../../components/notas/PlanillaNotas';
import BotonRegistroExcel from '../../components/notas/BotonRegistroExcel';
import CabeceraPlanilla from '../../components/notas/CabeceraPlanilla';
import ResumenPlanilla from '../../components/notas/ResumenPlanilla';
import { getMisMaterias, getPeriodoActual, getPlanilla } from '../../services/notas.service';
import OpcionesProgramacion from '../../components/OpcionesProgramacion';
import { esHistorica, programacionInicial } from '../../utils/programaciones';

// Notas para el Director: SOLO LECTURA (las registra el profesor de cada materia).

const ETIQUETA_TRIMESTRE = { 1: '1.er', 2: '2.º', 3: '3.er' };

const DirectorNotas = () => {
  const [materias, setMaterias] = useState([]);
  const [periodo, setPeriodo] = useState(null);
  const [materiaId, setMateriaId] = useState('');
  const [trimestre, setTrimestre] = useState(null); // null = trimestre activo
  const [planilla, setPlanilla] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    Promise.all([getMisMaterias(), getPeriodoActual()])
      .then(([lista, actual]) => {
        if (!vigente) return;
        setMaterias(lista || []);
        setPeriodo(actual);
        if (lista?.length) setMateriaId(programacionInicial(lista));
      })
      .catch(() => vigente && setError('No se pudieron cargar las materias'));
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (!materiaId) return undefined;
    let vigente = true;
    getPlanilla(materiaId, trimestre)
      .then((datos) => { if (vigente) { setPlanilla(datos); setError(''); } })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudo cargar la planilla'));
    return () => { vigente = false; };
  }, [materiaId, trimestre]);

  const cargando = !planilla || planilla.materiaProgramadaId !== materiaId || (trimestre !== null && planilla.trimestre !== trimestre);

  const materiaActual = materias.find((m) => m.id === materiaId);

  return (
    <div className="space-y-5">
      <CabeceraPlanilla
        materia={materiaActual}
        planilla={planilla}
        cargando={cargando}
        modo="lectura"
        docente={materiaActual?.docente?.usuario?.nombre}
        filtros={(
          <>
            <div className="flex-1 min-w-[240px]">
              <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>
                Materia y curso
              </label>
              <select value={materiaId} onChange={(e) => setMateriaId(e.target.value)} className="ios-input w-full text-[12px]">
                <OpcionesProgramacion programaciones={materias} />
              </select>
            </div>
            <div className="w-48">
              <label className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>
                Trimestre
              </label>
              <select
                value={trimestre ?? planilla?.trimestre ?? ''}
                disabled={!planilla}
                onChange={(e) => setTrimestre(Number(e.target.value))}
                className="ios-input w-full text-[12px]"
              >
                {[1, 2, 3].map((t) => (
                  <option key={t} value={t}>{ETIQUETA_TRIMESTRE[t]} trimestre{periodo?.trimestre === t ? ' (activo)' : ''}</option>
                ))}
              </select>
            </div>
          </>
        )}
      >
        <BotonRegistroExcel materia={materiaActual} />
      </CabeceraPlanilla>

      <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
        <Eye size={14} /> Las notas las registra el profesor de cada materia; aquí solo se consultan.
      </div>

      {esHistorica(materiaActual) && (
        <div className="p-3 rounded-xl flex items-start gap-2 text-[12px]" style={{ backgroundColor: 'var(--ios-orange-light)', color: 'var(--ios-label)' }}>
          <AlertCircle size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--ios-orange)' }} />
          <span>
            <b>Asignación histórica:</b> su docente está desactivado, así que muestra las notas de antes. Las notas actuales de los
            estudiantes activos están en la asignación vigente de este curso, en «Asignaciones vigentes».
          </span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-medium" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {!error && materias.length === 0 && (
        <div className="ios-card p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>No hay materias programadas.</div>
      )}

      {!error && materiaId && (cargando ? (
        <div className="flex flex-col items-center justify-center h-40 gap-3">
          <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
          <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando planilla…</p>
        </div>
      ) : (
        <>
          {planilla.estudiantes?.length > 0 && <ResumenPlanilla planilla={planilla} />}
          <PlanillaNotas planilla={planilla} editable={false} />
        </>
      ))}
    </div>
  );
};

export default DirectorNotas;
