import { useMemo } from 'react';
import { CampoFiltro } from './Estados';
import { esHistorica } from '../../utils/programaciones';
import { nombreCurso } from '../../utils/texto';

const GRADO = { 1: '1.º', 2: '2.º', 3: '3.º', 4: '4.º', 5: '5.º', 6: '6.º' };
const ordenCurso = (a, b) => a.nivel - b.nivel || String(a.paralelo).localeCompare(String(b.paralelo));

/**
 * Selección encadenada de una asignación (materia programada):
 *   [Gestión] → Curso (agrupado por grado) → Materia
 * Reemplaza al desplegable único con cientos de opciones. Se usa en Notas,
 * Asistencia, Reportes y Predicción (Director y Docente): cada rol solo recibe
 * del servidor las asignaciones que le corresponden.
 *
 * - programaciones: asignaciones de la gestión elegida (o de todas, si no hay `gestiones`)
 * - valor / onCambiar: id de la asignación elegida
 * - gestiones / gestion / onCambiarGestion: (opcional) la gestión la elige la página
 *   y el servidor devuelve solo las asignaciones de esa gestión
 * - mostrarDocente: muestra el docente de cada materia (Director)
 * - permitirTodas: agrega «Todos mis cursos» / «Todas las materias» (valor '')
 */
export default function SelectorProgramacion({
  programaciones = [], valor, onCambiar, gestiones, gestion, onCambiarGestion,
  mostrarDocente = false, permitirTodas = false, deshabilitado = false, className = '',
}) {
  const actual = programaciones.find((p) => p.id === valor) || null;

  // Gestión: la de la página (servidor) o la que se deduce de la lista
  const listaGestiones = useMemo(() => (
    gestiones || [...new Set(programaciones.map((p) => p.gestion))].sort((a, b) => b - a)
  ), [gestiones, programaciones]);
  const gestionSel = gestion ?? actual?.gestion ?? listaGestiones[0];
  const deLaGestion = useMemo(
    () => (gestiones ? programaciones : programaciones.filter((p) => p.gestion === gestionSel)),
    [gestiones, programaciones, gestionSel],
  );

  const cursos = useMemo(() => {
    const porId = new Map();
    for (const p of deLaGestion) if (p.curso && !porId.has(p.curso.id)) porId.set(p.curso.id, p.curso);
    return [...porId.values()].sort(ordenCurso);
  }, [deLaGestion]);
  const grados = [...new Set(cursos.map((c) => c.nivel))];

  const cursoSel = actual?.curso?.id || '';
  const materias = useMemo(() => deLaGestion
    .filter((p) => p.curso?.id === cursoSel)
    .sort((a, b) => Number(esHistorica(a)) - Number(esHistorica(b)) || a.materia.nombre.localeCompare(b.materia.nombre)),
  [deLaGestion, cursoSel]);

  // Al cambiar de curso se conserva la misma materia si existe; si no, la primera vigente
  const elegirCurso = (cursoId) => {
    if (!cursoId) { onCambiar(''); return; }
    const delCurso = deLaGestion.filter((p) => p.curso?.id === cursoId);
    const misma = delCurso.find((p) => p.materia.id === actual?.materia?.id && !esHistorica(p));
    onCambiar((misma || delCurso.find((p) => !esHistorica(p)) || delCurso[0])?.id || '');
  };

  // Gestión sin servidor: se busca el mismo curso y materia en la otra gestión
  const elegirGestion = (g) => {
    if (onCambiarGestion) { onCambiarGestion(g); return; }
    const otras = programaciones.filter((p) => p.gestion === g);
    const misma = otras.find((p) => p.curso?.nivel === actual?.curso?.nivel && p.curso?.paralelo === actual?.curso?.paralelo
      && p.materia.id === actual?.materia?.id);
    onCambiar((misma || otras.find((p) => !esHistorica(p)) || otras[0])?.id || '');
  };

  const etiquetaMateria = (p) => {
    let t = p.materia.nombre;
    if (mostrarDocente && p.docente?.usuario?.nombre) t += ` · ${p.docente.usuario.nombre}`;
    if (esHistorica(p)) t += ' (docente desactivado)';
    return t;
  };

  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      {listaGestiones.length > 1 && (
        <CampoFiltro etiqueta="Gestión" className="w-28">
          <select value={gestionSel ?? ''} onChange={(e) => elegirGestion(Number(e.target.value))} disabled={deshabilitado}
            className="ios-input w-full text-[12px] py-2.5" aria-label="Gestión">
            {listaGestiones.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </CampoFiltro>
      )}
      <CampoFiltro etiqueta="Curso" className="w-36">
        <select value={cursoSel} onChange={(e) => elegirCurso(e.target.value)} disabled={deshabilitado || !cursos.length}
          className="ios-input w-full text-[12px] py-2.5" aria-label="Curso">
          {(permitirTodas || !cursoSel) && <option value="">{permitirTodas ? 'Todos' : 'Elegir…'}</option>}
          {grados.length > 1
            ? grados.map((n) => (
              <optgroup key={n} label={`${GRADO[n] || `${n}.º`} de secundaria`}>
                {cursos.filter((c) => c.nivel === n).map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
              </optgroup>
            ))
            : cursos.map((c) => <option key={c.id} value={c.id}>{nombreCurso(c)}</option>)}
        </select>
      </CampoFiltro>
      <CampoFiltro etiqueta="Materia" className="flex-1 min-w-[200px]">
        <select value={valor || ''} onChange={(e) => onCambiar(e.target.value)} disabled={deshabilitado || !cursoSel}
          className="ios-input w-full text-[12px] py-2.5" aria-label="Materia">
          {!cursoSel && <option value="">{permitirTodas ? 'Todas' : 'Elija un curso'}</option>}
          {materias.map((p) => <option key={p.id} value={p.id}>{etiquetaMateria(p)}</option>)}
        </select>
      </CampoFiltro>
    </div>
  );
}
