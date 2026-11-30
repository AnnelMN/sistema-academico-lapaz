import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { descargarRegistroExcel } from '../../services/notas.service';

// Descarga el registro oficial (.xlsm) de una materia: carátula, filiación,
// asistencia, registro y boletín de los 3 trimestres y centralizador anual,
// con el formato del registro pedagógico de la institución.
const nombreArchivo = (materia) => {
  const curso = materia?.curso ? `${materia.curso.nivel}${materia.curso.paralelo}` : 'curso';
  const base = `Registro_${materia?.materia?.nombre || 'materia'}_${curso}_${materia?.gestion || ''}`;
  return `${base.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/_+/g, '_')}.xlsm`;
};

export default function BotonRegistroExcel({ materia, className = 'ios-btn-ghost text-[13px]' }) {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState('');

  const descargar = async () => {
    if (!materia?.id || descargando) return;
    setDescargando(true);
    setError('');
    try {
      const blob = await descargarRegistroExcel(materia.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivo(materia);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo generar el registro');
    } finally {
      setDescargando(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={descargar}
        disabled={!materia?.id || descargando}
        className={className}
        title="Registro pedagógico oficial (.xlsm) con los 3 trimestres y el centralizador anual"
      >
        {descargando ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
        {descargando ? 'Generando…' : 'Registro oficial (XLSM)'}
      </button>
      {error && <span className="text-[11px] max-w-xs text-right" style={{ color: 'var(--ios-red)' }}>{error}</span>}
    </span>
  );
}
