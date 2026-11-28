// Anillo de progreso (0–100) para las tarjetas de indicadores
const Anillo = ({ valor, color, tamano = 56 }) => {
  const centro = tamano / 2;
  const grosor = 6;
  const radio = centro - grosor;
  const circunferencia = 2 * Math.PI * radio;
  const porcentaje = Math.max(0, Math.min(100, Number(valor) || 0));
  return (
    <svg width={tamano} height={tamano} viewBox={`0 0 ${tamano} ${tamano}`} aria-hidden="true" className="flex-shrink-0">
      <circle cx={centro} cy={centro} r={radio} fill="none" stroke="var(--ios-separator-2)" strokeWidth={grosor} />
      <circle
        cx={centro} cy={centro} r={radio} fill="none"
        stroke={color} strokeWidth={grosor} strokeLinecap="round"
        strokeDasharray={circunferencia}
        strokeDashoffset={circunferencia * (1 - porcentaje / 100)}
        transform={`rotate(-90 ${centro} ${centro})`}
        style={{ transition: 'stroke-dashoffset 0.8s ease' }}
      />
    </svg>
  );
};

export default Anillo;
