import { Users, CheckCircle2, XCircle, Clock3, TrendingUp } from 'lucide-react';

// a / b redondeado a entero (0,5 sube), igual que en el resto del sistema
const dividirRedondeando = (a, b) => Math.floor((2 * a + b) / (2 * b));

// Resumen de la planilla con las notas YA GUARDADAS (lo que aún no se guardó no cuenta).
// Las «Calificación pendiente» no se promedian ni cuentan como aprobadas/reprobadas.
const ResumenPlanilla = ({ planilla }) => {
  const estudiantes = planilla.estudiantes || [];
  const completas = estudiantes.filter((e) => e.tieneNota && e.total !== null && e.total !== undefined);
  const aprobados = completas.filter((e) => e.aprobado).length;
  const reprobados = completas.length - aprobados;
  const pendientes = estudiantes.length - completas.length;
  const promedio = completas.length
    ? dividirRedondeando(completas.reduce((s, e) => s + e.total, 0), completas.length)
    : null;

  const datos = [
    { icon: Users, etiqueta: 'Estudiantes', valor: estudiantes.length, color: 'var(--ios-blue)' },
    { icon: TrendingUp, etiqueta: 'Promedio', valor: promedio ?? '—', color: 'var(--ios-blue)' },
    { icon: CheckCircle2, etiqueta: 'Aprobados', valor: aprobados, color: 'var(--ios-green)' },
    { icon: XCircle, etiqueta: 'Reprobados', valor: reprobados, color: 'var(--ios-red)' },
    { icon: Clock3, etiqueta: 'Pendientes', valor: pendientes, color: 'var(--ios-secondary)' },
  ];

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {datos.map(({ icon: Icono, etiqueta, valor, color }) => (
          <div key={etiqueta} className="ios-card px-4 py-3 flex items-center gap-3">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ color, backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}
            >
              <Icono size={16} />
            </span>
            <div className="min-w-0">
              <div className="text-[18px] font-extrabold leading-none" style={{ color: 'var(--ios-label)' }}>{valor}</div>
              <div className="text-[10px] font-semibold uppercase tracking-wide mt-1" style={{ color: 'var(--ios-tertiary)' }}>{etiqueta}</div>
            </div>
          </div>
        ))}
      </div>
      <p className="text-[10.5px] mt-1.5" style={{ color: 'var(--ios-tertiary)' }}>
        Según las notas guardadas. «Pendientes»: estudiantes con alguna casilla o la autoevaluación por completar.
      </p>
    </div>
  );
};

export default ResumenPlanilla;
