import { saludoSegunHora } from '../../utils/saludo';

// Recuadro de bienvenida de los paneles: saludo según la hora de La Paz,
// datos del periodo, silueta del Illimani y franja tricolor.
// `children` se muestra a la derecha (por ejemplo, un selector de trimestre).
const BienvenidaPanel = ({ nombre, etiquetas = [], children }) => (
  <section
    className="relative overflow-hidden rounded-3xl px-6 py-6 sm:px-8 sm:py-7 text-white"
    style={{ background: 'linear-gradient(135deg, var(--ios-blue) 0%, var(--ios-blue-dark) 100%)', boxShadow: 'var(--ios-shadow-blue)' }}
  >
    <svg
      className="absolute right-0 bottom-0 h-full w-[70%] max-w-[560px] pointer-events-none"
      viewBox="0 0 560 200" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"
    >
      <path d="M0 200V150L80 138L150 112L210 92L250 70L280 58L310 72L340 46L370 64L410 30L450 70L500 110L560 128V200Z" fill="#FFFFFF" opacity="0.10" />
      <path d="M238 78L250 70L280 58L310 72L340 46L370 64L410 30L450 70L470 86L452 90L436 80L418 96L400 82L384 94L364 80L346 92L330 76L312 90L294 78L276 90L258 80Z" fill="#FFFFFF" opacity="0.22" />
      <path d="M0 200V176L120 166L240 174L360 158L480 170L560 160V200Z" fill="#FFFFFF" opacity="0.08" />
    </svg>

    <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[13px] font-medium" style={{ color: 'rgba(255,255,255,0.75)' }}>
          {saludoSegunHora()}{nombre ? ',' : ''}
        </p>
        <h2 className="text-[24px] sm:text-[28px] font-extrabold tracking-tight leading-tight">
          {nombre}
        </h2>
        {etiquetas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-3">
            {etiquetas.map((texto) => (
              <span
                key={texto}
                className="text-[11px] font-semibold px-3 py-1 rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}
              >
                {texto}
              </span>
            ))}
          </div>
        )}
      </div>
      {children && <div className="flex-shrink-0">{children}</div>}
    </div>

    <div className="absolute left-0 right-0 bottom-0 flex h-[4px]" aria-hidden="true">
      <span className="flex-1" style={{ backgroundColor: '#D52B1E' }} />
      <span className="flex-1" style={{ backgroundColor: '#F9E300' }} />
      <span className="flex-1" style={{ backgroundColor: '#007934' }} />
    </div>
  </section>
);

export default BienvenidaPanel;
