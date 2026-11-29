import { useRef, useState } from 'react';
import { Upload, X, Loader2, AlertCircle, AlertTriangle, CheckCircle, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { vistaPreviaImportacion, confirmarImportacion } from '../../services/notas.service';

// ════════════════════════════════════════════════════════════════════
// «Importar Excel»: el docente sube su registro oficial (.xlsm / .xlsx con el
// formato de "6to B sociales") llenado en Microsoft Excel.
//   1) Vista previa: el servidor valida y compara con lo guardado (no guarda nada).
//   2) El docente revisa: notas nuevas, notas que se SOBRESCRIBEN, errores y avisos.
//   3) Confirmar: solo entonces se guardan las notas.
// Una celda vacía en el archivo no cambia nada; la autoevaluación solo se importa
// si el docente lo marca. Las macros del archivo nunca se ejecutan.
// ════════════════════════════════════════════════════════════════════

const TAMANO_MAXIMO = 5 * 1024 * 1024;
const EXTENSIONES = /\.(xlsm|xlsx)$/i;
const DIMENSIONES = ['SER', 'SABER', 'HACER'];
const COLOR_ESTADO = {
  nueva: { fondo: 'var(--ios-green-light)', texto: 'var(--ios-green)' },
  cambia: { fondo: 'var(--ios-orange-light)', texto: 'var(--ios-orange)' },
  // El sistema tiene un dato más reciente que el archivo: se conserva el del sistema
  protegida: { fondo: 'var(--ios-blue-light)', texto: 'var(--ios-blue)' },
};

const mensajeDeError = (err, porDefecto) => err.response?.data?.error
  || (err.code === 'ECONNABORTED' ? 'El servidor tardó demasiado en responder. Inténtalo de nuevo.' : porDefecto);

function Cifra({ valor, etiqueta, color }) {
  return (
    <div className="flex-1 min-w-[92px] p-3 rounded-xl text-center" style={{ backgroundColor: 'var(--ios-bg)' }}>
      <div className="text-[20px] font-bold" style={{ color: color || 'var(--ios-label)' }}>{valor}</div>
      <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ios-secondary)' }}>{etiqueta}</div>
    </div>
  );
}

function Celda({ celda }) {
  const color = COLOR_ESTADO[celda.estado];
  return (
    <span
      className="inline-block px-1.5 py-0.5 rounded-md text-[11px] font-medium mr-1 mb-1 whitespace-nowrap"
      style={{ backgroundColor: color.fondo, color: color.texto }}
      title={celda.estado === 'cambia' ? 'Se sobrescribe la nota guardada' : 'Nota nueva'}
    >
      {celda.columna ? `${celda.columna}: ` : ''}
      {celda.estado === 'cambia' ? <><s>{celda.anterior}</s> → </> : ''}
      {celda.nuevo}
    </span>
  );
}

function Lista({ titulo, items, color, fondo, Icono }) {
  if (!items.length) return null;
  return (
    <div className="p-3 rounded-xl text-[12px]" style={{ backgroundColor: fondo }}>
      <div className="flex items-center gap-2 font-semibold mb-1" style={{ color }}>
        <Icono size={14} /> {titulo} ({items.length})
      </div>
      <ul className="list-disc pl-5 space-y-0.5 max-h-40 overflow-y-auto" style={{ color: 'var(--ios-label)' }}>
        {items.map((texto, i) => <li key={i}>{texto}</li>)}
      </ul>
    </div>
  );
}

function Ventana({ materia, trimestre, onCerrar, onImportado }) {
  const entrada = useRef(null);
  const [archivo, setArchivo] = useState(null);
  const [plan, setPlan] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [conAutoevaluacion, setConAutoevaluacion] = useState(false);
  const [aceptaSobrescribir, setAceptaSobrescribir] = useState(false);

  const revisar = async (elegido) => {
    setError('');
    setPlan(null);
    setAceptaSobrescribir(false);
    if (!elegido) return;
    if (!EXTENSIONES.test(elegido.name)) {
      setError('Elige el registro oficial en formato .xlsm o .xlsx. Si es un .xls antiguo, ábrelo en Excel y guárdalo como .xlsm.');
      return;
    }
    if (elegido.size > TAMANO_MAXIMO) {
      setError('El archivo supera el tamaño máximo de 5 MB.');
      return;
    }
    setArchivo(elegido);
    setCargando(true);
    try {
      setPlan(await vistaPreviaImportacion(materia.id, elegido));
    } catch (err) {
      setError(mensajeDeError(err, 'No se pudo revisar el archivo'));
    } finally {
      setCargando(false);
    }
  };

  const resumen = plan?.resumen;
  const auto = resumen?.autoevaluacion;
  const erroresAuto = plan ? plan.errores.filter((e) => e.soloAutoevaluacion) : [];
  const bloquean = plan ? plan.errores.filter((e) => !e.soloAutoevaluacion || conAutoevaluacion) : [];
  const sobrescriben = resumen ? resumen.cambian + (conAutoevaluacion ? auto.cambian : 0) : 0;
  const totalCambios = resumen ? resumen.nuevas + resumen.cambian + (conAutoevaluacion ? auto.nuevas + auto.cambian : 0) : 0;
  const casillasNuevas = resumen ? DIMENSIONES.filter((d) => resumen.casillasNuevas[d]).map((d) => `${resumen.casillasNuevas[d]} de ${d}`) : [];
  const puedeConfirmar = plan && !bloquean.length && totalCambios > 0 && (sobrescriben === 0 || aceptaSobrescribir) && !guardando;

  // Solo las filas con algo que guardar
  const filas = plan ? plan.filas.map((f) => ({
    ...f,
    celdas: f.celdas.filter((c) => c.estado !== 'igual' && c.estado !== 'protegida'),
    autoevaluacion: conAutoevaluacion && f.autoevaluacion && !['igual', 'protegida'].includes(f.autoevaluacion.estado) ? f.autoevaluacion : null,
  })).filter((f) => f.celdas.length || f.autoevaluacion) : [];

  const confirmar = async () => {
    if (!puedeConfirmar) return;
    setGuardando(true);
    setError('');
    try {
      const respuesta = await confirmarImportacion(materia.id, archivo, { huella: plan.huella, importarAutoevaluacion: conAutoevaluacion });
      onImportado(respuesta);
    } catch (err) {
      setError(mensajeDeError(err, 'No se guardaron las notas: no hubo respuesta del servidor.'));
      if (err.response?.status === 409) setPlan(null); // los datos cambiaron: hay que revisar otra vez
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(4px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-importar"
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col"
        style={{ backgroundColor: 'var(--ios-surface)', borderRadius: 'var(--ios-radius-lg)', boxShadow: 'var(--ios-shadow-md)' }}
      >
        {/* Encabezado */}
        <div className="flex items-start gap-3 p-5 pb-3" style={{ borderBottom: '1px solid var(--ios-separator)' }}>
          <FileSpreadsheet size={22} style={{ color: 'var(--ios-green)' }} className="mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <h3 id="titulo-importar" className="text-[16px] font-semibold" style={{ color: 'var(--ios-label)' }}>Importar registro desde Excel</h3>
            <p className="text-[12px]" style={{ color: 'var(--ios-secondary)' }}>
              {materia ? `${materia.curso.nivel}° ${materia.curso.paralelo} — ${materia.materia.nombre}` : ''} · Trimestre {trimestre} (activo) ·
              se lee la hoja «REG. {trimestre}TRIM.» del registro oficial
            </p>
          </div>
          <button type="button" onClick={onCerrar} disabled={guardando} className="ios-btn-ghost p-1.5" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={entrada}
              type="file"
              accept=".xlsm,.xlsx"
              className="hidden"
              onChange={(e) => { revisar(e.target.files?.[0]); e.target.value = ''; }}
            />
            <button type="button" className="ios-btn-primary text-[12px] flex items-center gap-2" disabled={cargando || guardando} onClick={() => entrada.current?.click()}>
              {cargando ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {cargando ? 'Revisando archivo…' : archivo ? 'Elegir otro archivo' : 'Elegir archivo (.xlsm o .xlsx)'}
            </button>
            {archivo && <span className="text-[12px] truncate max-w-xs" style={{ color: 'var(--ios-secondary)' }}>{archivo.name}</span>}
            {archivo && !plan && !cargando && (
              <button type="button" className="ios-btn-ghost text-[12px] flex items-center gap-1.5" onClick={() => revisar(archivo)} disabled={guardando}>
                <RefreshCw size={13} /> Revisar de nuevo
              </button>
            )}
          </div>

          {!plan && !error && !cargando && (
            <p className="text-[12px] leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
              Sube el registro oficial que llenaste en Excel. Primero verás una vista previa: <b>no se guarda nada</b> hasta que confirmes.
              Los estudiantes se reconocen por su nombre (tal como está en el sistema) y las casillas por su posición en SER, SABER y HACER.
              Una celda vacía no cambia la nota guardada; la asistencia y los promedios los calcula el sistema.
            </p>
          )}

          {error && (
            <div className="p-3 rounded-xl flex items-start gap-2 text-[12px] font-medium" style={{ backgroundColor: 'var(--ios-red-light)', color: 'var(--ios-red)' }}>
              <AlertCircle size={15} className="shrink-0 mt-0.5" /> {error}
            </div>
          )}

          {plan && (
            <>
              <div className="flex flex-wrap gap-2">
                <Cifra valor={`${resumen.estudiantesEmparejados}/${resumen.estudiantesEnArchivo}`} etiqueta="Estudiantes" />
                <Cifra valor={resumen.nuevas} etiqueta="Notas nuevas" color="var(--ios-green)" />
                <Cifra valor={resumen.cambian} etiqueta="Se sobrescriben" color={resumen.cambian ? 'var(--ios-orange)' : undefined} />
                <Cifra valor={resumen.iguales} etiqueta="Sin cambios" />
                {resumen.protegidas > 0 && <Cifra valor={resumen.protegidas} etiqueta="Se conservan (más recientes)" color="var(--ios-blue)" />}
                <Cifra valor={plan.errores.length} etiqueta="Errores" color={plan.errores.length ? 'var(--ios-red)' : undefined} />
              </div>

              <Lista titulo="Errores: corrígelos en el archivo y vuelve a subirlo" items={plan.errores.filter((e) => !e.soloAutoevaluacion).map((e) => e.mensaje)}
                color="var(--ios-red)" fondo="var(--ios-red-light)" Icono={AlertCircle} />
              <Lista titulo="Avisos" items={plan.avisos} color="var(--ios-orange)" fondo="var(--ios-orange-light)" Icono={AlertTriangle} />
              {casillasNuevas.length > 0 && (
                <div className="p-3 rounded-xl text-[12px]" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-label)' }}>
                  Al confirmar se crearán casillas nuevas: <b>{casillasNuevas.join(', ')}</b>, con el nombre que tienen en el archivo.
                </div>
              )}

              {/* Autoevaluación: solo si el docente lo decide */}
              <label className="flex items-start gap-2 p-3 rounded-xl text-[12px] cursor-pointer" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
                <input type="checkbox" className="mt-0.5" checked={conAutoevaluacion} disabled={guardando}
                  onChange={(e) => { setConAutoevaluacion(e.target.checked); setAceptaSobrescribir(false); }} />
                <span>
                  <b>Importar también la autoevaluación</b> (columna AH): {auto.nuevas} nueva(s), {auto.cambian} que cambian
                  {auto.iguales ? `, ${auto.iguales} igual(es)` : ''}. Si no lo marcas, la autoevaluación guardada no se toca.
                  {erroresAuto.length > 0 && (
                    <span className="block mt-1" style={{ color: 'var(--ios-red)' }}>
                      {erroresAuto.length} autoevaluación(es) con error{conAutoevaluacion ? ': ' + erroresAuto.map((e) => e.mensaje).join(' · ') : ' (solo impiden importar si la marcas).'}
                    </span>
                  )}
                </span>
              </label>

              {/* Detalle de lo que se guardará */}
              {filas.length > 0 && (
                <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--ios-separator)' }}>
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-secondary)' }}>
                        <th className="text-left font-semibold px-3 py-2 w-12">Fila</th>
                        <th className="text-left font-semibold px-3 py-2">Estudiante</th>
                        {DIMENSIONES.map((d) => <th key={d} className="text-left font-semibold px-3 py-2">{d}</th>)}
                        {conAutoevaluacion && <th className="text-left font-semibold px-3 py-2">Autoev.</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {filas.map((f) => (
                        <tr key={f.estudianteId} style={{ borderTop: '1px solid var(--ios-separator)', color: 'var(--ios-label)' }}>
                          <td className="px-3 py-1.5" style={{ color: 'var(--ios-tertiary)' }}>{f.fila}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap">{f.nombre}</td>
                          {DIMENSIONES.map((d) => (
                            <td key={d} className="px-3 py-1.5 align-top">
                              {f.celdas.filter((c) => c.dimension === d).map((c) => <Celda key={c.columna} celda={c} />)}
                            </td>
                          ))}
                          {conAutoevaluacion && (
                            <td className="px-3 py-1.5 align-top">{f.autoevaluacion && <Celda celda={f.autoevaluacion} />}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {!bloquean.length && totalCambios === 0 && (
                <div className="p-3 rounded-xl flex items-center gap-2 text-[12px]" style={{ backgroundColor: 'var(--ios-green-light)', color: 'var(--ios-green)' }}>
                  <CheckCircle size={15} /> El archivo coincide con lo guardado: no hay nada que importar.
                </div>
              )}

              {sobrescriben > 0 && !bloquean.length && (
                <label className="flex items-start gap-2 p-3 rounded-xl text-[12px] cursor-pointer" style={{ backgroundColor: 'var(--ios-orange-light)', color: 'var(--ios-label)' }}>
                  <input type="checkbox" className="mt-0.5" checked={aceptaSobrescribir} disabled={guardando} onChange={(e) => setAceptaSobrescribir(e.target.checked)} />
                  <span>
                    <b>Entiendo que se sobrescribirán {sobrescriben} nota(s) ya guardada(s)</b> (marcadas en naranja) con los valores del archivo.
                    El cambio queda registrado en la auditoría.
                  </span>
                </label>
              )}
            </>
          )}
        </div>

        {/* Pie */}
        <div className="flex flex-wrap items-center justify-end gap-3 p-4" style={{ borderTop: '1px solid var(--ios-separator)' }}>
          {plan && bloquean.length > 0 && (
            <span className="text-[12px] mr-auto" style={{ color: 'var(--ios-red)' }}>No se puede importar mientras haya errores.</span>
          )}
          <button type="button" className="ios-btn-ghost text-[12px]" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="button" className="ios-btn-primary text-[12px] flex items-center gap-2" disabled={!puedeConfirmar} onClick={confirmar}>
            {guardando ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
            {guardando ? 'Guardando…' : `Confirmar importación${totalCambios ? ` (${totalCambios})` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Botón «Importar Excel» + ventana de importación.
 * onImportado({ guardadas, planilla }) se llama solo cuando el servidor confirma el guardado.
 */
export default function ImportarExcel({ materia, trimestre, deshabilitado, motivo, onImportado }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        type="button"
        className="ios-btn-ghost text-[12px] flex items-center gap-2"
        onClick={() => setAbierta(true)}
        disabled={deshabilitado || !materia}
        title={deshabilitado ? motivo : 'Subir el registro oficial llenado en Excel (con vista previa antes de guardar)'}
      >
        <Upload size={14} /> Importar Excel
      </button>
      {abierta && (
        <Ventana
          materia={materia}
          trimestre={trimestre}
          onCerrar={() => setAbierta(false)}
          onImportado={(respuesta) => { setAbierta(false); onImportado(respuesta); }}
        />
      )}
    </>
  );
}
