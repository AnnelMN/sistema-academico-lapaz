import { useMemo, useState } from 'react';

/**
 * Paginación en el navegador para listas ya filtradas.
 * `reinicio`: cualquier valor (p. ej. los filtros) que, al cambiar, vuelve a la página 1.
 * Devuelve { visibles, pagina, setPagina, porPagina, total } para usar con <Paginacion />.
 */
export default function usePaginacion(lista, porPagina = 25, reinicio = '') {
  const [estado, setEstado] = useState({ pagina: 1, reinicio });
  // Al cambiar los filtros se vuelve a la página 1 (sin efectos ni renders extra)
  const pagina = estado.reinicio === reinicio ? estado.pagina : 1;
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(pagina, paginas);
  const visibles = useMemo(
    () => lista.slice((actual - 1) * porPagina, actual * porPagina),
    [lista, actual, porPagina],
  );
  const setPagina = (n) => setEstado({ pagina: n, reinicio });
  return { visibles, pagina: actual, setPagina, porPagina, total: lista.length };
}
