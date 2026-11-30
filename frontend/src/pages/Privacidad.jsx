import { Link } from 'react-router-dom';
import {
  ArrowLeft, ShieldCheck, Users, Database, Target, BrainCircuit, Mail, Server, Lock, Clock, Scale, RefreshCw, Building2, Ban,
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import escudo from '../assets/escudo.png';

// Política de privacidad (página PÚBLICA: no requiere iniciar sesión).
// Describe solo lo que el sistema hace realmente. Google la exige para publicar
// la app que envía los correos con la API de Gmail.
// Si cambia el tratamiento de datos, actualizar el texto y la fecha.

const ACTUALIZADA = '29 de noviembre de 2026';

const tinte = (color, pct = 12) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function Seccion({ id, numero, titulo, icon: Icono, color = 'var(--ios-blue)', children }) {
  return (
    <section id={id} className="ios-card p-5 sm:p-6 scroll-mt-6">
      <div className="flex items-start gap-3 mb-3">
        <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ color, backgroundColor: tinte(color) }}>
          <Icono size={17} />
        </span>
        <h2 className="text-[16px] sm:text-[17px] font-extrabold leading-snug pt-1.5" style={{ color: 'var(--ios-label)' }}>
          <span style={{ color: 'var(--ios-tertiary)' }}>{numero}.</span> {titulo}
        </h2>
      </div>
      <div className="space-y-3 text-[13.5px] leading-relaxed" style={{ color: 'var(--ios-secondary)' }}>
        {children}
      </div>
    </section>
  );
}

const Lista = ({ items }) => (
  <ul className="space-y-1.5 pl-1">
    {items.map((t, i) => (
      <li key={i} className="flex gap-2">
        <span className="mt-[7px] w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue)' }} />
        <span>{t}</span>
      </li>
    ))}
  </ul>
);

const Fuerte = ({ children }) => <strong style={{ color: 'var(--ios-label)' }}>{children}</strong>;

const ACCESOS = [
  ['Dirección', 'Información académica de toda la unidad educativa, predicciones de riesgo, reportes, historial de correos enviados y registro de cambios (auditoría).'],
  ['Docentes', 'Solo las notas, la asistencia y el nivel de riesgo de los estudiantes de las materias y cursos que tienen asignados.'],
  ['Personal administrativo', 'Materias, cursos, horarios y listas de estudiantes por curso. No ve notas ni predicciones.'],
  ['Estudiantes', 'Solo sus propias notas, asistencia, horario y su propio nivel de riesgo (orientativo).'],
  ['Padres, madres o tutores', 'No tienen cuenta en el sistema: solo reciben correos sobre su estudiante.'],
];

const PROVEEDORES = [
  ['Supabase', 'Base de datos (PostgreSQL) donde se guarda la información.'],
  ['Railway', 'Servidor que ejecuta el sistema (backend).'],
  ['Vercel', 'Publicación de la página web que usan los usuarios.'],
  ['Render', 'Servicio que calcula la predicción de riesgo académico.'],
  ['Google (Gmail)', 'Envío de los correos a los tutores desde la cuenta de la institución.'],
];

export default function Privacidad() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--ios-bg)' }}>
      {/* Encabezado */}
      <header className="sticky top-0 z-10 border-b" style={{ backgroundColor: 'var(--ios-surface)', borderColor: 'var(--ios-separator-2)' }}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
          <img src={escudo} alt='Escudo de la U.E. La Paz "A"' className="h-10 w-auto flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-extrabold leading-tight truncate" style={{ color: 'var(--ios-label)' }}>U.E. La Paz &quot;A&quot;</div>
            <div className="text-[11px] font-semibold truncate" style={{ color: 'var(--ios-secondary)' }}>Gestión Académica</div>
          </div>
          <ThemeToggle showLabel={false} />
        </div>
        <div className="flex h-[3px]" aria-hidden="true">
          <span className="flex-1" style={{ backgroundColor: '#D52B1E' }} />
          <span className="flex-1" style={{ backgroundColor: '#F9E300' }} />
          <span className="flex-1" style={{ backgroundColor: '#007934' }} />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold" style={{ color: 'var(--ios-blue)' }}>
          <ArrowLeft size={14} /> Volver al inicio de sesión
        </Link>

        <div className="ios-card p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'var(--ios-blue-light)', color: 'var(--ios-blue)' }}>
              <ShieldCheck size={21} />
            </span>
            <div>
              <h1 className="text-[22px] sm:text-[24px] font-extrabold leading-tight" style={{ color: 'var(--ios-label)' }}>Política de privacidad</h1>
              <p className="text-[12.5px] font-medium mt-1" style={{ color: 'var(--ios-secondary)' }}>
                Sistema Web de Gestión Académica · Unidad Educativa La Paz &quot;A&quot; · La Paz, Bolivia
              </p>
              <p className="text-[11.5px] mt-1" style={{ color: 'var(--ios-tertiary)' }}>Última actualización: {ACTUALIZADA}</p>
            </div>
          </div>
          <p className="text-[13.5px] leading-relaxed mt-4" style={{ color: 'var(--ios-secondary)' }}>
            Esta política explica qué datos personales utiliza el sistema académico de la Unidad Educativa La Paz &quot;A&quot;,
            para qué se usan, quién puede verlos y cómo se protegen. Como el sistema contiene información de{' '}
            <Fuerte>estudiantes menores de edad</Fuerte>, su tratamiento se guía por el interés superior del niño, niña y
            adolescente y se limita a lo necesario para la gestión académica.
          </p>
        </div>

        <Seccion numero={1} titulo="Responsable del sistema" icon={Building2}>
          <p>
            El responsable de la información es la <Fuerte>Unidad Educativa La Paz &quot;A&quot;</Fuerte> (La Paz, Bolivia), a
            través de su Dirección. El sistema se utiliza exclusivamente para la gestión académica de la institución.
          </p>
        </Seccion>

        <Seccion numero={2} titulo="Qué datos se utilizan" icon={Database}>
          <Lista items={[
            <><Fuerte>Cuentas de usuario</Fuerte> (Dirección, docentes, personal administrativo y estudiantes): nombre, correo electrónico, rol y estado de la cuenta. La contraseña se guarda solo de forma cifrada (nunca se puede ver) y la clave de la verificación en dos pasos se guarda cifrada.</>,
            <><Fuerte>Estudiantes</Fuerte>: curso, gestión y el correo electrónico del padre, madre o tutor registrado por la institución.</>,
            <><Fuerte>Calificaciones</Fuerte>: notas de cada actividad (Ser, Saber, Hacer), actividades no presentadas, autoevaluación y notas de cada trimestre.</>,
            <><Fuerte>Asistencia</Fuerte>: registro por materia y fecha (presente, falta, atraso o licencia).</>,
            <><Fuerte>Predicción de riesgo académico</Fuerte>: nivel estimado (sin riesgo, riesgo medio o riesgo alto) calculado a partir de las notas y la asistencia.</>,
            <><Fuerte>Correos enviados</Fuerte> a los tutores: tipo, destinatario, fecha y estado del envío.</>,
            <><Fuerte>Registro de cambios</Fuerte> (auditoría): quién modificó una nota o una asistencia, cuándo, y el valor anterior y el nuevo.</>,
          ]} />
          <p>
            El sistema <Fuerte>no solicita</Fuerte> documentos de identidad, domicilio, teléfono, ubicación ni datos de salud.
            En el navegador solo se guarda la sesión iniciada y la preferencia de apariencia (tema claro u oscuro). Para el
            registro de asistencia con código QR, la cámara del docente se usa solo para leer el código: no se guardan fotos ni videos.
          </p>
        </Seccion>

        <Seccion numero={3} titulo="Para qué se utilizan" icon={Target}>
          <Lista items={[
            'Registrar y calcular las calificaciones y la asistencia según la escala de la institución.',
            'Que cada estudiante consulte sus notas, asistencia y horario.',
            'Elaborar reportes académicos para la Dirección y los docentes.',
            'Identificar a tiempo a estudiantes que podrían necesitar apoyo académico.',
            'Informar a los padres, madres o tutores sobre la situación académica de su estudiante.',
            'Proteger el sistema y dejar constancia de los cambios realizados en notas y asistencia.',
          ]} />
          <p>Los datos <Fuerte>no se venden, no se usan con fines publicitarios</Fuerte> y no se comparten para fines ajenos a la gestión académica.</p>
        </Seccion>

        <Seccion numero={4} titulo="Predicción de riesgo con inteligencia artificial" icon={BrainCircuit} color="#8B5CF6">
          <p>
            El sistema usa un modelo de aprendizaje automático que estima el riesgo académico de cada estudiante a partir de su
            promedio de notas, su porcentaje de asistencia, las áreas con nota por debajo de 51, su nivel y el trimestre.
          </p>
          <Lista items={[
            <>El resultado es una <Fuerte>estimación orientativa</Fuerte>: no es una calificación, no es un diagnóstico y no garantiza ningún resultado.</>,
            <><Fuerte>Ninguna decisión se toma automáticamente</Fuerte>: la valoración pedagógica final corresponde siempre al docente y a la Dirección.</>,
            'Cada estudiante solo puede ver su propio nivel de riesgo; los docentes, solo el de sus estudiantes.',
          ]} />
        </Seccion>

        <Seccion numero={5} titulo="Correos a padres, madres o tutores" icon={Mail} color="var(--ios-orange)">
          <p>
            La institución envía correos automáticos al correo del tutor registrado para informar sobre faltas, correcciones de
            asistencia, actividades no presentadas, bajo rendimiento, riesgo académico estimado, exceso de faltas y el seguimiento
            de mitad y fin de trimestre. También la Dirección puede enviar comunicados.
          </p>
          <Lista items={[
            'Cada correo contiene solo la información necesaria sobre el estudiante (por ejemplo, la fecha y la materia de una falta).',
            'Se envían únicamente al correo del tutor que la institución tiene registrado para ese estudiante.',
            'Nunca se envían contraseñas ni datos de otros estudiantes.',
            'Los padres no tienen cuenta en el sistema: si desean corregir su correo o dejar de recibir avisos, pueden solicitarlo a la Dirección.',
          ]} />
        </Seccion>

        <Seccion numero={6} titulo="Uso de los servicios de Google (Gmail)" icon={Mail} color="var(--ios-red)">
          <p>
            Los correos se envían desde la cuenta de Gmail de la institución mediante la API de Gmail. El sistema solicita a Google
            únicamente dos permisos sobre <Fuerte>esa cuenta institucional</Fuerte>: <Fuerte>enviar correos</Fuerte> en su nombre
            y <Fuerte>conocer la dirección de correo</Fuerte> de la cuenta, para comprobar que es la correcta.
          </p>
          <Lista items={[
            'El sistema no lee, no guarda, no analiza y no elimina los correos de esa cuenta ni de ninguna otra.',
            'Ningún usuario del sistema (docentes, estudiantes ni padres) inicia sesión con Google ni entrega acceso a su cuenta de Google.',
            'La información obtenida de las API de Google no se transfiere a terceros ni se usa para publicidad o para entrenar modelos de inteligencia artificial.',
          ]} />
          <p>
            El uso y la transferencia a cualquier otra aplicación de la información recibida de las API de Google se ajustan a la{' '}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" className="font-semibold underline" style={{ color: 'var(--ios-blue)' }}>
              Política de Datos del Usuario de los Servicios de API de Google
            </a>
            , incluidos los requisitos de Uso Limitado.
          </p>
        </Seccion>

        <Seccion numero={7} titulo="Quién puede ver la información" icon={Users}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <tbody>
                {ACCESOS.map(([rol, detalle]) => (
                  <tr key={rol} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <td className="py-2.5 pr-3 font-bold align-top whitespace-nowrap" style={{ color: 'var(--ios-label)' }}>{rol}</td>
                    <td className="py-2.5 align-top">{detalle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Estos permisos se verifican en el servidor en cada solicitud, no solo en la pantalla.</p>
        </Seccion>

        <Seccion numero={8} titulo="Servicios que alojan el sistema" icon={Server}>
          <p>Para funcionar, el sistema utiliza los siguientes proveedores, que procesan los datos solo para prestar su servicio:</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <tbody>
                {PROVEEDORES.map(([nombre, uso]) => (
                  <tr key={nombre} style={{ borderTop: '1px solid var(--ios-separator-2)' }}>
                    <td className="py-2.5 pr-3 font-bold align-top whitespace-nowrap" style={{ color: 'var(--ios-label)' }}>{nombre}</td>
                    <td className="py-2.5 align-top">{uso}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Algunos de estos servicios pueden almacenar la información en servidores ubicados fuera de Bolivia.</p>
        </Seccion>

        <Seccion numero={9} titulo="Cómo se protegen los datos" icon={Lock} color="var(--ios-green)">
          <Lista items={[
            'Conexiones cifradas (HTTPS) entre el navegador, el servidor y la base de datos.',
            'Inicio de sesión con contraseña y verificación en dos pasos obligatoria para todos los usuarios.',
            'Contraseñas guardadas con cifrado irreversible y claves de verificación cifradas.',
            'Cada persona accede solo a la información que le corresponde según su rol.',
            'Límite de intentos de inicio de sesión y registro de los cambios en notas y asistencia.',
            'La base de datos no es accesible públicamente y se realizan copias de seguridad.',
          ]} />
        </Seccion>

        <Seccion numero={10} titulo="Cuánto tiempo se conservan" icon={Clock}>
          <p>
            La información académica se conserva mientras sea necesaria para la gestión académica y para cumplir las obligaciones
            de la institución. Cuando un estudiante es dado de baja, su cuenta se desactiva (ya no puede ingresar) y su historial
            académico se conserva. Los códigos temporales de verificación se eliminan automáticamente.
          </p>
        </Seccion>

        <Seccion numero={11} titulo="Derechos de las personas" icon={Scale}>
          <p>
            Los usuarios, y los padres, madres o tutores en representación de los estudiantes menores de edad, pueden solicitar a la
            Dirección <Fuerte>conocer</Fuerte> los datos que el sistema tiene sobre ellos, <Fuerte>corregirlos o actualizarlos</Fuerte>,
            y dejar de recibir correos. Estos derechos se reconocen en la Constitución Política del Estado Plurinacional de Bolivia
            (derecho a la privacidad y acción de protección de privacidad) y en el Código Niña, Niño y Adolescente (Ley N.º 548).
          </p>
        </Seccion>

        <Seccion numero={12} titulo="Contacto" icon={Building2}>
          <p>
            Para cualquier consulta o solicitud sobre esta política o sobre sus datos, puede dirigirse a la{' '}
            <Fuerte>Dirección de la Unidad Educativa La Paz &quot;A&quot;</Fuerte>, en La Paz, Bolivia.
          </p>
        </Seccion>

        <Seccion numero={13} titulo="Cambios en esta política" icon={RefreshCw}>
          <p>
            Si el sistema cambia la forma de usar los datos, esta política se actualizará y se indicará la nueva fecha al inicio
            de la página.
          </p>
        </Seccion>

        <div className="flex items-center justify-center gap-2 text-[11.5px] py-4" style={{ color: 'var(--ios-tertiary)' }}>
          <Ban size={12} /> Este sistema no vende datos personales ni muestra publicidad.
        </div>
      </main>
    </div>
  );
}
