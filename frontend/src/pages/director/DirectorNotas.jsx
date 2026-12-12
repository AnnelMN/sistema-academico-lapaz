import { useEffect, useState } from 'react';
import { BookOpen, Eye } from 'lucide-react';
import PlanillaNotas from '../../components/notas/PlanillaNotas';
import BotonRegistroExcel from '../../components/notas/BotonRegistroExcel';
import CabeceraPlanilla from '../../components/notas/CabeceraPlanilla';
import ResumenPlanilla from '../../components/notas/ResumenPlanilla';
import SelectorTrimestre from '../../components/notas/SelectorTrimestre';
import SelectorProgramacion from '../../components/ui/SelectorProgramacion';
import Buscador from '../../components/ui/Buscador';
import { Aviso, Cargando, EstadoVacio } from '../../components/ui/Estados';
import useAsignaciones from '../../hooks/useAsignaciones';
import { getPlanilla } from '../../services/notas.service';
import { esHistorica } from '../../utils/programaciones';

// Notas para el Director: SOLO LECTURA (las registra el profesor de cada materia).
// Selección encadenada Gestión → Curso → Materia: el servidor envía una gestión a la vez.

const DirectorNotas = () => {
  const asignaciones = useAsignaciones();
  const { programaciones, valor: materiaId, setValor: setMateriaId, periodo } = asignaciones;
  const [trimestre, setTrimestre] = useState(null); // null = trimestre activo
  const [planilla, setPlanilla] = useState(null);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    if (!materiaId) return undefined;
    let vigente = true;
    getPlanilla(materiaId, trimestre)
      .then((datos) => { if (vigente) { setPlanilla(datos); setError(''); } })
      .catch((err) => vigente && setError(err.response?.data?.error || 'No se pudo cargar la planilla'));
    return () => { vigente = false; };
  }, [materiaId, trimestre]);

  const cargando = !planilla || planilla.materiaProgramadaId !== materiaId || (trimestre !== null && planilla.trimestre !== trimestre);
  const materiaActual = programaciones.find((m) => m.id === materiaId);
  const errorVisible = asignaciones.error || error;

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
            <SelectorProgramacion
              className="flex-1 min-w-[280px]"
              programaciones={programaciones}
              valor={materiaId}
              onCambiar={setMateriaId}
              gestiones={asignaciones.gestiones}
              gestion={asignaciones.gestion}
              onCambiarGestion={asignaciones.setGestion}
              mostrarDocente
              deshabilitado={asignaciones.cargando}
            />
            <SelectorTrimestre
              valor={trimestre ?? planilla?.trimestre ?? null}
              activo={periodo?.gestion === materiaActual?.gestion ? periodo?.trimestre : null}
              deshabilitado={!planilla}
              onCambiar={setTrimestre}
            />
          </>
        )}
      >
        <BotonRegistroExcel materia={materiaActual} />
      </CabeceraPlanilla>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
          <Eye size={14} /> Las notas las registra el profesor de cada materia; aquí solo se consultan.
        </div>
        {planilla?.estudiantes?.length > 0 && !cargando && (
          <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar estudiante…" etiqueta="Buscar estudiante" className="w-full sm:w-64" />
        )}
      </div>

      {esHistorica(materiaActual) && (
        <Aviso tipo="advertencia">
          <b>Asignación histórica:</b> su docente está desactivado, así que muestra las notas de antes. Las notas actuales de los
          estudiantes activos están en la asignación vigente de este curso.
        </Aviso>
      )}
      {errorVisible && <Aviso>{errorVisible}</Aviso>}

      {!errorVisible && asignaciones.cargando && <Cargando texto="Cargando materias…" />}
      {!errorVisible && !asignaciones.cargando && programaciones.length === 0 && (
        <EstadoVacio icono={BookOpen} titulo="No hay materias programadas" texto={`No hay asignaciones en la gestión ${asignaciones.gestion}.`} />
      )}

      {!errorVisible && !asignaciones.cargando && materiaId && (cargando ? <Cargando texto="Cargando planilla…" /> : (
        <>
          {planilla.estudiantes?.length > 0 && <ResumenPlanilla planilla={planilla} />}
          <PlanillaNotas planilla={planilla} editable={false} filtro={busqueda} />
        </>
      ))}
    </div>
  );
};

export default DirectorNotas;
