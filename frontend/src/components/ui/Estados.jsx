import { AlertCircle, CheckCircle2, Info, Loader2, Search } from 'lucide-react';

// Componentes de estado con un mismo estilo en todo el sistema.

export const CampoFiltro = ({ etiqueta, htmlFor, className = '', children }) => (
  <div className={className}>
    <label htmlFor={htmlFor} className="block text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--ios-secondary)' }}>
      {etiqueta}
    </label>
    {children}
  </div>
);

export const Cargando = ({ texto = 'Cargando…', alto = 'h-40' }) => (
  <div className={`flex flex-col items-center justify-center ${alto} gap-3`} role="status">
    <Loader2 size={26} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
    <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>{texto}</p>
  </div>
);

export const EstadoVacio = ({ titulo = 'No se encontraron resultados', texto, icono: Icono = Search, accion }) => (
  <div className="ios-card p-8 text-center">
    <Icono size={26} className="mx-auto mb-3" style={{ color: 'var(--ios-tertiary)' }} />
    <p className="text-[13px] font-semibold" style={{ color: 'var(--ios-label)' }}>{titulo}</p>
    {texto && <p className="text-[12px] mt-1" style={{ color: 'var(--ios-secondary)' }}>{texto}</p>}
    {accion && <div className="mt-3">{accion}</div>}
  </div>
);

const ESTILO_AVISO = {
  error: { color: 'var(--ios-red)', fondo: 'var(--ios-red-light)', Icono: AlertCircle },
  advertencia: { color: 'var(--ios-orange)', fondo: 'var(--ios-orange-light)', Icono: AlertCircle },
  exito: { color: 'var(--ios-green)', fondo: 'var(--ios-green-light)', Icono: CheckCircle2 },
  info: { color: 'var(--ios-blue)', fondo: 'var(--ios-blue-light)', Icono: Info },
};

export const Aviso = ({ tipo = 'error', children, className = '' }) => {
  const { color, fondo, Icono } = ESTILO_AVISO[tipo] || ESTILO_AVISO.error;
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={`p-3 rounded-xl flex items-start gap-2 text-[12px] font-medium ${className}`}
      style={{ backgroundColor: fondo, color: tipo === 'advertencia' || tipo === 'info' ? 'var(--ios-label)' : color }}>
      <Icono size={15} className="shrink-0 mt-0.5" style={{ color }} />
      <div className="min-w-0">{children}</div>
    </div>
  );
};
