import { useEffect, useState } from 'react';
import { getGestiones, getMisMaterias, getPeriodoActual } from '../services/notas.service';
import { programacionInicial } from '../utils/programaciones';

/**
 * Asignaciones (materias programadas) que puede ver el usuario, UNA gestión a la vez:
 * el Director recibe solo las de la gestión elegida (no las de todos los años) y el
 * docente solo las suyas. Se usa con <SelectorProgramacion />.
 *
 * Devuelve { gestiones, gestion, setGestion, programaciones, periodo, valor, setValor, cargando, error }.
 */
export default function useAsignaciones() {
  const [base, setBase] = useState(null);           // { gestiones, actual, periodo }
  const [gestion, setGestion] = useState(null);
  const [datos, setDatos] = useState({ gestion: null, lista: [] });
  const [valor, setValor] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    Promise.all([getGestiones(), getPeriodoActual()])
      .then(([g, periodo]) => {
        if (!vigente) return;
        const lista = g.gestiones || [];
        setBase({ gestiones: lista, periodo });
        setGestion(lista.includes(g.actual) ? g.actual : (lista[0] ?? g.actual));
      })
      .catch(() => vigente && setError('No se pudieron cargar las materias'));
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (!gestion) return undefined;
    let vigente = true;
    getMisMaterias(gestion)
      .then((lista) => {
        if (!vigente) return;
        setDatos({ gestion, lista: lista || [] });
        setValor((previo) => ((lista || []).some((p) => p.id === previo) ? previo : programacionInicial(lista || [])));
        setError('');
      })
      .catch(() => vigente && setError('No se pudieron cargar las materias'));
    return () => { vigente = false; };
  }, [gestion]);

  return {
    gestiones: base?.gestiones || [],
    gestion,
    setGestion,
    periodo: base?.periodo || null,
    programaciones: datos.lista,
    valor,
    setValor,
    cargando: !base || datos.gestion !== gestion,
    error,
  };
}
