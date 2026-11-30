import { AlertTriangle, AlertCircle, CheckCircle2, CircleDashed } from 'lucide-react';

// Las tres categorías de riesgo del sistema (regla de negocio 4) y su presentación.
export const NIVELES_RIESGO = {
  RIESGO_ALTO:  { label: 'Riesgo alto',  color: 'var(--ios-red)',    icon: AlertTriangle, orden: 0 },
  RIESGO_MEDIO: { label: 'Riesgo medio', color: 'var(--ios-orange)', icon: AlertCircle,   orden: 1 },
  SIN_RIESGO:   { label: 'Sin riesgo',   color: 'var(--ios-green)',  icon: CheckCircle2,  orden: 2 },
};

export const SIN_PREDICCION = { label: 'Sin predicción aún', color: 'var(--ios-tertiary)', icon: CircleDashed, orden: 3 };

// La «probabilidad» que devuelve el modelo es la de la categoría que predice
// (proporción de árboles del Random Forest que coinciden): indica la CONFIANZA del
// modelo en su respuesta, no la probabilidad de reprobar.
export const TEXTO_CONFIANZA = 'Confianza del modelo: qué proporción de los árboles del Random Forest coincide con esta categoría. No es la probabilidad de reprobar.';
