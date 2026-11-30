// Porcentaje de asistencia acumulado con su barra (verde ≥ 80, naranja ≥ 60, rojo < 60)
const BarraPorcentaje = ({ porcentaje, ancho = 'w-32' }) => {
  if (porcentaje === null || porcentaje === undefined) {
    return <span className="text-[11px] italic" style={{ color: 'var(--ios-tertiary)' }}>Sin registros</span>;
  }
  const color = porcentaje >= 80 ? 'var(--ios-green)' : porcentaje >= 60 ? 'var(--ios-orange)' : 'var(--ios-red)';
  return (
    <div className={`flex items-center gap-2 ${ancho}`}>
      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, porcentaje)}%`, backgroundColor: color }} />
      </div>
      <span className="text-[12px] font-bold w-10 text-right tabular-nums" style={{ color: 'var(--ios-label)' }}>{porcentaje}%</span>
    </div>
  );
};

export default BarraPorcentaje;
