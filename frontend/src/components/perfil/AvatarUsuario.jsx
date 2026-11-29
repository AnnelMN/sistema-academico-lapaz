import { useEffect, useState } from 'react';
import perfilService from '../../services/perfil.service';

// Foto de perfil del usuario con sesión (o sus iniciales si no tiene foto).
// La foto se pide al servidor con la sesión (GET /api/perfil/foto): solo la propia.
const iniciales = (nombre) => {
  if (!nombre) return 'U';
  const partes = nombre.trim().split(/\s+/);
  return (partes.length >= 2 ? partes[0][0] + partes[1][0] : nombre.slice(0, 2)).toUpperCase();
};

export default function AvatarUsuario({ nombre, tieneFoto, version, tamano = 32, className = '' }) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!tieneFoto) return undefined;
    let vigente = true;
    let creada = null;
    perfilService.obtenerFoto()
      .then((blob) => {
        if (!vigente || !blob) return;
        creada = URL.createObjectURL(blob);
        setUrl(creada);
      })
      .catch(() => {});
    return () => {
      vigente = false;
      if (creada) URL.revokeObjectURL(creada);
    };
  }, [tieneFoto, version]);

  const estilo = { width: tamano, height: tamano };
  if (tieneFoto && url) {
    return <img src={url} alt={`Foto de ${nombre || 'usuario'}`} className={`rounded-full object-cover flex-shrink-0 ${className}`} style={estilo} />;
  }
  return (
    <div
      className={`rounded-full flex items-center justify-center font-bold text-white flex-shrink-0 shadow-sm ${className}`}
      style={{ ...estilo, fontSize: Math.round(tamano * 0.34), background: 'linear-gradient(135deg, var(--ios-blue), var(--ios-blue-dark))' }}
      aria-hidden="true"
    >
      {iniciales(nombre)}
    </div>
  );
}
