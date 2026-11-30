// Iniciales del usuario en un círculo (el sistema no usa fotografía de perfil)
const iniciales = (nombre) => {
  if (!nombre) return 'U';
  const partes = nombre.trim().split(/\s+/);
  return (partes.length >= 2 ? partes[0][0] + partes[1][0] : nombre.slice(0, 2)).toUpperCase();
};

export default function AvatarUsuario({ nombre, tamano = 32, className = '' }) {
  return (
    <div
      className={`rounded-full flex items-center justify-center font-bold text-white flex-shrink-0 shadow-sm ${className}`}
      style={{ width: tamano, height: tamano, fontSize: Math.round(tamano * 0.34), background: 'linear-gradient(135deg, var(--ios-blue), var(--ios-blue-dark))' }}
      aria-hidden="true"
    >
      {iniciales(nombre)}
    </div>
  );
}
