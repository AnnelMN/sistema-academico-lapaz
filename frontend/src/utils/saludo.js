// Saludo según la hora de La Paz (no depende de la zona horaria del equipo)
export const saludoSegunHora = () => {
  const hora = Number(new Intl.DateTimeFormat('es-BO', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone: 'America/La_Paz',
  }).format(new Date()));
  if (hora >= 5 && hora < 12) return 'Buenos días';
  if (hora >= 12 && hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
};
