import { useState, useEffect } from 'react';
import { BrainCircuit, BookOpen, Activity, Loader2, Lightbulb, Info, CalendarRange } from 'lucide-react';
import estudianteService from '../../services/estudiante.service';
import PrediccionNoDisponible from '../../components/PrediccionNoDisponible';
import Anillo from '../../components/panel/Anillo';
import { prediccionNoDisponible } from '../../constants/ia';
import { NIVELES_RIESGO } from '../../constants/riesgo';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// Mensaje de cada categoría: qué significa, sin alarmar (la predicción es orientativa)
const MENSAJE = {
  RIESGO_ALTO: 'El modelo estima que podrías terminar el año con 3 o más áreas reprobadas. Todavía estás a tiempo: con apoyo de tus profesores y más constancia puedes cambiarlo.',
  RIESGO_MEDIO: 'El modelo estima que podrías terminar el año con 1 o 2 áreas reprobadas. Presta atención a las materias más bajas y a tu asistencia.',
  SIN_RIESGO: 'El modelo estima que terminarás el año sin áreas reprobadas. ¡Buen trabajo! Continúa con este nivel de dedicación.',
  SIN_EVALUAR: 'El modelo aún no tiene suficientes datos para generar una predicción en este trimestre.',
};

const RECOMENDACIONES = {
  RIESGO_ALTO: [
    'Habla con tus profesores para identificar las áreas exactas donde necesitas reforzar.',
    'No faltes a más clases: la asistencia es uno de los factores que más pesan.',
    'Se avisará a tu tutor por correo para buscar apoyo en conjunto.',
  ],
  RIESGO_MEDIO: [
    'Organiza un horario de estudio extra en casa.',
    'Si tienes dudas, consulta al profesor durante la clase.',
  ],
  SIN_RIESGO: [
    'Sigue participando activamente en todas las materias.',
    'Si tienes compañeros con dificultades, considera apoyarlos en grupos de estudio.',
  ],
};

const Prediccion = () => {
  const [prediccion, setPrediccion] = useState(null);
  const [loading, setLoading]       = useState(true);

  useEffect(() => {
    const cargarPrediccion = async () => {
      try {
        setPrediccion(await estudianteService.getMiPrediccion());
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    cargarPrediccion();
  }, []);

  const encabezado = (
    <div className="ios-card p-5 flex items-start gap-3">
      <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: tinte('#8B5CF6'), color: '#8B5CF6' }}>
        <BrainCircuit size={20} />
      </span>
      <div>
        <h2 className="text-[18px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Mi predicción de rendimiento</h2>
        <p className="text-[12px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
          Una estimación orientativa a partir de tus notas y tu asistencia
        </p>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Loader2 size={30} className="animate-spin" style={{ color: 'var(--ios-blue)' }} />
        <p className="text-[13px] font-medium" style={{ color: 'var(--ios-secondary)' }}>Cargando tu predicción...</p>
      </div>
    );
  }

  if (prediccionNoDisponible(prediccion)) {
    return (
      <div className="space-y-4">
        {encabezado}
        <PrediccionNoDisponible />
      </div>
    );
  }

  const nivel = prediccion?.nivelRiesgo || 'SIN_EVALUAR';
  const cfg = NIVELES_RIESGO[nivel];
  const sinEvaluar = !prediccion || !cfg;
  const color = cfg?.color || 'var(--ios-secondary)';
  const Icono = cfg?.icon || BrainCircuit;
  const confianza = sinEvaluar ? null : Math.round((prediccion.probabilidad ?? 0) * 100);
  const promedio = sinEvaluar || prediccion.promedioNotas === null || prediccion.promedioNotas === undefined ? null : Math.round(prediccion.promedioNotas);
  const asistencia = sinEvaluar || prediccion.porcentajeAsistencia === null || prediccion.porcentajeAsistencia === undefined ? null : Math.round(prediccion.porcentajeAsistencia);

  return (
    <div className="space-y-4">
      {encabezado}

      {/* Resultado + confianza: ocupan todo el ancho (2/3 y 1/3 en pantallas grandes) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`ios-card overflow-hidden ${confianza !== null ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <div className="h-1.5" style={{ backgroundColor: color }} />
          <div className="p-5 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-5 items-start sm:items-center">
            <span className="w-14 h-14 rounded-3xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color, 14) }}>
              <Icono size={28} />
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest mb-1" style={{ color: 'var(--ios-secondary)' }}>
                Mi nivel de riesgo · orientativo
              </div>
              <h3 className="text-[24px] sm:text-[26px] font-extrabold mb-2 leading-none" style={{ color }}>
                {cfg?.label || 'Aún no evaluado'}
              </h3>
              <p className="text-[13px] leading-relaxed" style={{ color: 'var(--ios-label)' }}>
                {MENSAJE[nivel] || MENSAJE.SIN_EVALUAR}
              </p>
            </div>
          </div>
        </div>

        {confianza !== null && (
          <div className="ios-card p-5 flex items-center gap-4">
            <div className="relative flex-shrink-0">
              <Anillo valor={confianza} color={color} tamano={72} />
              <span className="absolute inset-0 flex items-center justify-center text-[14px] font-extrabold" style={{ color: 'var(--ios-label)' }}>
                {confianza}%
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-bold" style={{ color: 'var(--ios-label)' }}>Confianza del modelo</div>
              <div className="text-[11.5px] leading-snug mt-0.5" style={{ color: 'var(--ios-tertiary)' }}>
                Qué tan seguro está de esta categoría (no es la probabilidad de reprobar).
              </div>
              {prediccion.trimestre && (
                <div className="flex items-center gap-1.5 text-[11.5px] mt-2" style={{ color: 'var(--ios-secondary)' }}>
                  <CalendarRange size={13} /> Trimestre analizado: <strong style={{ color: 'var(--ios-label)' }}>{prediccion.trimestre}</strong>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {!sinEvaluar && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Factores */}
          <div className="ios-card p-5">
            <h4 className="text-[14px] font-bold mb-4 flex items-center gap-2" style={{ color: 'var(--ios-label)' }}>
              <BrainCircuit size={16} style={{ color: '#8B5CF6' }} /> Datos que usó el modelo
            </h4>
            <div className="space-y-5">
              {[
                { icon: BookOpen, texto: 'Promedio de todas tus materias', valor: promedio, sufijo: ' pts', barra: promedio, colorBarra: promedio !== null && promedio < 51 ? 'var(--ios-red)' : 'var(--ios-blue)' },
                { icon: Activity, texto: 'Asistencia general', valor: asistencia, sufijo: '%', barra: asistencia, colorBarra: asistencia !== null && asistencia < 80 ? 'var(--ios-orange)' : 'var(--ios-green)' },
              ].map(({ icon: I, texto, valor, sufijo, barra, colorBarra }) => (
                <div key={texto}>
                  <div className="flex justify-between items-end mb-2">
                    <div className="flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ios-label)' }}>
                      <I size={14} style={{ color: 'var(--ios-secondary)' }} /> {texto}
                    </div>
                    <div className="text-[14px] font-extrabold" style={{ color: 'var(--ios-label)' }}>{valor === null ? '—' : `${valor}${sufijo}`}</div>
                  </div>
                  <div className="h-2 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--ios-separator-2)' }}>
                    {barra !== null && <div className="h-full rounded-full" style={{ width: `${Math.min(barra, 100)}%`, backgroundColor: colorBarra }} />}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-5 p-3 rounded-xl text-[11px] leading-relaxed flex gap-2" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-label)' }}>
              <Info size={14} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--ios-blue)' }} />
              <span>
                Se calcula con un modelo de aprendizaje automático (Random Forest) a partir de tu promedio y asistencia en todas tus materias,
                las áreas que hoy repruebas, tu curso y el trimestre. Es una orientación: tus profesores y el director toman las decisiones.
              </span>
            </div>
          </div>

          {/* Recomendaciones */}
          <div className="ios-card p-5">
            <h4 className="text-[14px] font-bold mb-4 flex items-center gap-2" style={{ color: 'var(--ios-label)' }}>
              <Lightbulb size={16} style={{ color: 'var(--ios-orange)' }} /> Recomendaciones
            </h4>
            <ul className="space-y-2.5">
              {(RECOMENDACIONES[nivel] || []).map((rec) => (
                <li key={rec} className="flex gap-3 p-3 rounded-xl text-[12.5px] leading-relaxed" style={{ backgroundColor: 'var(--ios-bg)', color: 'var(--ios-label)' }}>
                  <span className="w-1.5 h-1.5 rounded-full mt-2 flex-shrink-0" style={{ backgroundColor: color }} />
                  {rec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

export default Prediccion;
