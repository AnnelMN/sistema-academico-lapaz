import { useEffect, useMemo, useState } from 'react';
import { Save, AlertCircle, CheckCircle, Info, Loader2 } from 'lucide-react';
import SidebarLayout from '../../components/layout/SidebarLayout';
import PlanillaNotas from '../../components/notas/PlanillaNotas';
import GestionarCasillas from '../../components/notas/GestionarCasillas';
import SelectorTrimestre from '../../components/notas/SelectorTrimestre';
import ImportarExcel from '../../components/notas/ImportarExcel';
import BotonRegistroExcel from '../../components/notas/BotonRegistroExcel';
import CabeceraPlanilla from '../../components/notas/CabeceraPlanilla';
import ResumenPlanilla from '../../components/notas/ResumenPlanilla';
import { MENU_PROFESOR } from '../../constants/menuProfesor';
import { getPlanilla, guardarCalificaciones } from '../../services/notas.service';
import SelectorProgramacion from '../../components/ui/SelectorProgramacion';
import Buscador from '../../components/ui/Buscador';
import useAsignaciones from '../../hooks/useAsignaciones';
import { leerEntero, leerCasilla, MAX_AUTOEVALUACION, MAX_CASILLA } from '../../utils/calculoNotas';

// Registro de notas por casillas (escala SER 10 · SABER 45 · HACER 40 · AUTOEVALUACIÓN 5).
// El docente configura sus casillas, califica cada una en la escala de su dimensión
// (SER 0–10, SABER 0–45, HACER 0–40) y registra la autoevaluación (0 a 5).
// Los subtotales y el total se ven al instante; al guardar, el servidor recalcula.

const horaActual = () => new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });

// Quita del borrador las celdas de casillas que ya no existen (por ejemplo, una casilla quitada)
function podarCambios(cambios, planilla) {
  const ids = new Set(planilla.casillas.map((c) => c.id));
  return Object.fromEntries(Object.entries(cambios).filter(([clave]) => clave.startsWith('auto|') || ids.has(clave.split('|')[1])));
}

// Compara el borrador con lo guardado y arma lo que hay que enviar
function calcularPendientes(planilla, cambios) {
  const resultado = { calificaciones: [], autoevaluaciones: [], invalidos: 0 };
  if (!planilla) return resultado;
  const porId = new Map(planilla.estudiantes.map((e) => [e.id, e]));
  const maximoDe = new Map(planilla.casillas.map((c) => [c.id, MAX_CASILLA[c.dimension]]));
  for (const [clave, texto] of Object.entries(cambios)) {
    if (clave.startsWith('auto|')) {
      const estudianteId = clave.slice(5);
      const valor = leerEntero(texto, MAX_AUTOEVALUACION);
      if (Number.isNaN(valor)) { resultado.invalidos += 1; continue; }
      if (valor !== (porId.get(estudianteId)?.autoevaluacion ?? null)) {
        resultado.autoevaluaciones.push({ estudianteId, valor });
      }
    } else {
      const [estudianteId, casillaId] = clave.split('|');
      const valor = leerCasilla(texto, maximoDe.get(casillaId) ?? 0); // entero, 'NP' o null
      if (Number.isNaN(valor)) { resultado.invalidos += 1; continue; }
      if (valor !== (porId.get(estudianteId)?.valores[casillaId] ?? null)) {
        resultado.calificaciones.push({ estudianteId, casillaId, valor });
      }
    }
  }
  return resultado;
}

export default function RegistroNotas() {
  // Solo SUS asignaciones (el servidor filtra por docente), una gestión a la vez
  const asignaciones = useAsignaciones();
  const { programaciones: materias, valor: materiaId, setValor: setMateriaId, periodo } = asignaciones;
  const [busqueda, setBusqueda] = useState('');
  const [trimestre, setTrimestre] = useState(null); // null = trimestre activo
  const [planilla, setPlanilla] = useState(null);
  const [cambios, setCambios] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [resultado, setResultado] = useState(null); // resultado del último guardado de notas

  // Planilla de la materia y trimestre elegidos
  useEffect(() => {
    if (!materiaId) return undefined;
    let vigente = true;
    getPlanilla(materiaId, trimestre)
      .then((datos) => vigente && setPlanilla(datos))
      .catch((err) => vigente && setMensaje({ tipo: 'error', texto: err.response?.data?.error || 'No se pudo cargar la planilla' }));
    return () => { vigente = false; };
  }, [materiaId, trimestre]);

  const cargando = !planilla || planilla.materiaProgramadaId !== materiaId || (trimestre !== null && planilla.trimestre !== trimestre);
  const pendientes = useMemo(() => calcularPendientes(planilla, cambios), [planilla, cambios]);
  const cantidadCambios = pendientes.calificaciones.length + pendientes.autoevaluaciones.length;
  const hayBorrador = cantidadCambios > 0 || pendientes.invalidos > 0;

  // Aviso del navegador si se intenta salir o recargar con notas sin guardar
  useEffect(() => {
    if (!hayBorrador) return undefined;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [hayBorrador]);

  const alCambiar = (clave, texto) => {
    setCambios((c) => ({ ...c, [clave]: texto }));
    setMensaje(null);
  };

  const guardar = async () => {
    if (pendientes.invalidos > 0) {
      setResultado({ tipo: 'error', texto: `Hay ${pendientes.invalidos} casilla(s) con valores no válidos (en rojo): SER 0 a 10, SABER 0 a 45, HACER 0 a 40 (o NP si no presentó); autoevaluación 0 a 5. Corrígelas para guardar.` });
      return;
    }
    if (cantidadCambios === 0) return;
    setGuardando(true);
    setResultado(null);
    try {
      const nueva = await guardarCalificaciones({
        materiaProgramadaId: materiaId,
        calificaciones: pendientes.calificaciones,
        autoevaluaciones: pendientes.autoevaluaciones,
      });
      // Solo se confirma con la respuesta del servidor (que devuelve la planilla ya guardada)
      setPlanilla(nueva);
      setCambios({});
      setResultado({ tipo: 'exito', texto: `Notas guardadas correctamente (${cantidadCambios} cambio${cantidadCambios === 1 ? '' : 's'}) a las ${horaActual()}` });
    } catch (err) {
      setResultado({ tipo: 'error', texto: `No se guardaron las notas: ${err.response?.data?.error || 'no hubo respuesta del servidor. Revisa tu conexión e inténtalo de nuevo.'}` });
    } finally {
      setGuardando(false);
    }
  };

  const materiaActual = materias.find((m) => m.id === materiaId);

  // Importación del Excel confirmada por el servidor: se muestra la planilla ya guardada
  const alImportar = ({ guardadas, planilla: nueva }) => {
    setPlanilla(nueva);
    setCambios({});
    setMensaje(null);
    const partes = [`${guardadas.calificaciones} nota(s)`];
    if (guardadas.autoevaluaciones) partes.push(`${guardadas.autoevaluaciones} autoevaluación(es)`);
    setResultado({ tipo: 'exito', texto: `Excel importado correctamente: ${partes.join(' y ')} guardada(s) a las ${horaActual()}` });
  };

  return (
    <SidebarLayout
      menuGroups={MENU_PROFESOR}
      headerTitle="Registrar notas"
      headerSubtitle="Planilla por casillas del trimestre"
    >
      <div className="space-y-5">
        {/* Materia, trimestre, filtros y acciones */}
        <CabeceraPlanilla
          materia={materiaActual}
          planilla={planilla}
          cargando={cargando}
          modo="edicion"
          filtros={(
            <>
              <SelectorProgramacion
                className="flex-1 min-w-[260px]"
                programaciones={materias}
                valor={materiaId}
                onCambiar={(id) => { setMateriaId(id); setCambios({}); setMensaje(null); setResultado(null); }}
                gestiones={asignaciones.gestiones}
                gestion={asignaciones.gestion}
                onCambiarGestion={(g) => { asignaciones.setGestion(g); setCambios({}); setMensaje(null); setResultado(null); }}
                deshabilitado={hayBorrador || asignaciones.cargando}
              />
              <SelectorTrimestre
                valor={trimestre ?? planilla?.trimestre ?? null}
                activo={periodo?.gestion === materiaActual?.gestion ? (periodo?.trimestre ?? null) : null}
                deshabilitado={hayBorrador || !planilla}
                motivo={hayBorrador ? 'Guarda o descarta las notas sin guardar antes de cambiar de trimestre' : undefined}
                onCambiar={(t) => { setTrimestre(t); setCambios({}); setMensaje(null); setResultado(null); }}
              />
            </>
          )}
        >
          {planilla?.editable && !cargando && (
            <GestionarCasillas
              key={`${planilla.materiaProgramadaId}-${planilla.trimestre}`}
              planilla={planilla}
              materia={materiaActual}
              deshabilitado={guardando}
              motivo="Guardando notas…"
              onGuardado={(nueva) => { setPlanilla(nueva); setCambios((c) => podarCambios(c, nueva)); }}
            />
          )}
          {planilla?.editable && !cargando && (
            <ImportarExcel
              materia={materiaActual}
              trimestre={planilla.trimestre}
              deshabilitado={hayBorrador || guardando}
              motivo="Guarda o descarta las notas sin guardar antes de importar"
              onImportado={alImportar}
            />
          )}
          {materiaActual && (
            <BotonRegistroExcel materia={materiaActual} className="ios-btn-ghost text-[12px] flex items-center gap-2" />
          )}
          {planilla?.editable && (
            <button
              type="button"
              onClick={guardar}
              disabled={guardando || cargando || cantidadCambios === 0}
              className="ios-btn-primary flex items-center gap-2 text-[12px]"
            >
              <Save size={15} /> {guardando ? 'Guardando…' : `Guardar notas${cantidadCambios ? ` (${cantidadCambios})` : ''}`}
            </button>
          )}
        </CabeceraPlanilla>

        {!cargando && planilla.estudiantes?.length > 0 && <ResumenPlanilla planilla={planilla} />}

        {mensaje && (
          <div
            className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-medium"
            style={{
              backgroundColor: mensaje.tipo === 'exito' ? 'var(--ios-green-light)' : mensaje.tipo === 'error' ? 'var(--ios-red-light)' : 'var(--ios-blue-light)',
              color: mensaje.tipo === 'exito' ? 'var(--ios-green)' : mensaje.tipo === 'error' ? 'var(--ios-red)' : 'var(--ios-blue)',
            }}
          >
            {mensaje.tipo === 'exito' ? <CheckCircle size={15} /> : mensaje.tipo === 'error' ? <AlertCircle size={15} /> : <Info size={15} />}
            {mensaje.texto}
          </div>
        )}

        {asignaciones.error && (
          <div className="p-3 rounded-xl flex items-center gap-2 text-[12px] font-medium" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>
            <AlertCircle size={15} /> {asignaciones.error}
          </div>
        )}

        {!asignaciones.cargando && materias.length === 0 && !mensaje && !asignaciones.error && (
          <div className="ios-card p-8 text-center text-[13px]" style={{ color: 'var(--ios-secondary)' }}>
            No tienes materias asignadas.
          </div>
        )}

        {cargando && materiaId && (
          <div className="flex flex-col items-center justify-center h-40 gap-3">
            <Loader2 size={28} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
            <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando planilla…</p>
          </div>
        )}

        {!cargando && planilla.estudiantes?.length > 8 && (
          <div className="flex justify-end">
            <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar estudiante…" etiqueta="Buscar estudiante en la planilla" className="w-full sm:w-64" />
          </div>
        )}

        {!cargando && (
          <PlanillaNotas planilla={planilla} editable={planilla.editable} cambios={cambios} onCambio={alCambiar} filtro={busqueda} />
        )}

        {/* Barra de guardado: siempre visible al pie mientras haya cambios o un resultado */}
        {!cargando && planilla.editable && (hayBorrador || guardando || resultado) && (
          <div
            role="status"
            className="sticky bottom-3 z-20 ios-card p-3 flex flex-wrap items-center gap-3 text-[12px] font-medium"
            style={{
              boxShadow: 'var(--ios-shadow-md)',
              border: `1px solid ${resultado?.tipo === 'error' ? 'var(--ios-red)' : hayBorrador ? 'var(--ios-orange)' : 'var(--ios-green)'}`,
            }}
          >
            {guardando ? (
              <span className="flex items-center gap-2" style={{ color: 'var(--ios-blue)' }}>
                <Loader2 size={15} className="animate-spin" /> Guardando notas…
              </span>
            ) : (
              <span className="flex items-center gap-2" style={{ color: resultado?.tipo === 'error' ? 'var(--ios-red)' : hayBorrador ? 'var(--ios-orange)' : 'var(--ios-green)' }}>
                {resultado?.tipo === 'error' ? <AlertCircle size={15} /> : hayBorrador ? <Info size={15} /> : <CheckCircle size={15} />}
                {resultado?.tipo === 'error'
                  ? resultado.texto
                  : hayBorrador
                    ? `${cantidadCambios} cambio${cantidadCambios === 1 ? '' : 's'} sin guardar${pendientes.invalidos ? ` · ${pendientes.invalidos} valor(es) no válido(s)` : ''} · guarda o descarta para cambiar de materia o trimestre`
                    : resultado?.texto}
              </span>
            )}
            {hayBorrador && (
              <div className="flex gap-2 ml-auto">
                <button type="button" className="ios-btn-ghost text-[12px]" disabled={guardando} onClick={() => { setCambios({}); setResultado(null); }}>
                  Descartar
                </button>
                <button type="button" className="ios-btn-primary text-[12px] flex items-center gap-1.5" disabled={guardando || cantidadCambios === 0} onClick={guardar}>
                  <Save size={14} /> Guardar notas{cantidadCambios ? ` (${cantidadCambios})` : ''}
                </button>
              </div>
            )}
          </div>
        )}

        {!cargando && (
          <details className="group rounded-2xl text-[11.5px] leading-relaxed" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-label-2, var(--ios-label))' }}>
            <summary className="flex items-center gap-2 px-4 py-2.5 cursor-pointer select-none font-semibold list-none" style={{ color: 'var(--ios-blue)' }}>
              <Info size={15} className="flex-shrink-0" /> ¿Cómo se calcula la nota?
              <span className="ml-auto text-[10.5px] font-medium group-open:hidden" style={{ color: 'var(--ios-secondary)' }}>ver</span>
            </summary>
            <p className="px-4 pb-3.5 pl-[39px]">
              Cada componente es el promedio de sus casillas, redondeado (0,5 sube); un 0 sí cuenta. Si a un estudiante le falta alguna
              casilla, ese componente queda «pend.» y la nota final muestra «Pendiente» hasta completar SER, SABER, HACER y la
              autoevaluación. La columna «AS» (asistencia) se calcula sola con las listas: presente y licencia valen 1, atraso 2/3; sin listas no cuenta.
            </p>
          </details>
        )}
      </div>
    </SidebarLayout>
  );
}
