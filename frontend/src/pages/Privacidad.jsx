import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import escudo from '../assets/escudo.png';

// Política de privacidad (página PÚBLICA: no requiere iniciar sesión).
// Describe solo lo que el sistema hace realmente. Google la exige para publicar
// la app que envía los correos con la API de Gmail (la sección de Gmail y el
// enlace a la política de Google son obligatorios: no quitarlos).
// Paleta institucional azul y blanco: variables --ta-* de .pagina-privacidad (index.css).
// Si cambia el tratamiento de datos, actualizar el texto y la fecha.

const ACTUALIZADA = '14 de diciembre de 2026';

const c = {
  marino: 'var(--ta-marino)',
  azul: 'var(--ta-institucional)',
  texto: 'var(--ta-texto-2)',
  borde: 'var(--ta-borde)',
  fondo: 'var(--ta-fondo)',
  claro: 'var(--ta-claro)',
};

const Fuerte = ({ children }) => <strong style={{ color: c.marino }}>{children}</strong>;

function Seccion({ numero, titulo, children }) {
  return (
    <section className="py-6" style={{ borderTop: `1px solid ${c.borde}` }}>
      <h2 className="flex items-baseline gap-3 text-[15.5px] font-bold mb-2.5" style={{ color: c.marino }}>
        <span className="text-[12px] font-bold tabular-nums" style={{ color: c.azul }}>{String(numero).padStart(2, '0')}</span>
        {titulo}
      </h2>
      <div className="space-y-2.5 text-[13.5px] leading-relaxed pl-0 sm:pl-8" style={{ color: c.texto }}>
        {children}
      </div>
    </section>
  );
}

const Lista = ({ items }) => (
  <ul className="space-y-1.5">
    {items.map((t, i) => (
      <li key={i} className="flex gap-2.5">
        <span className="mt-[8px] w-1 h-1 rounded-full flex-shrink-0" style={{ backgroundColor: c.azul }} />
        <span>{t}</span>
      </li>
    ))}
  </ul>
);

export default function Privacidad() {
  return (
    <div className="pagina-privacidad min-h-screen" style={{ backgroundColor: c.claro }}>
      <header className="sticky top-0 z-10" style={{ backgroundColor: c.fondo, borderBottom: `3px solid ${c.marino}` }}>
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
          <img src={escudo} alt='Escudo de la U.E. La Paz "A"' className="h-9 w-auto flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-extrabold leading-tight truncate" style={{ color: c.marino }}>U.E. La Paz &quot;A&quot;</div>
            <div className="text-[11px] font-semibold truncate" style={{ color: c.texto }}>Gestión Académica</div>
          </div>
          <ThemeToggle showLabel={false} />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold mb-5" style={{ color: c.azul }}>
          <ArrowLeft size={14} /> Volver al inicio de sesión
        </Link>

        <article className="rounded-2xl px-5 sm:px-9 pt-7 pb-2" style={{ backgroundColor: c.fondo, border: `1px solid ${c.borde}` }}>
          <h1 className="text-[24px] sm:text-[27px] font-extrabold leading-tight" style={{ color: c.marino }}>Política de privacidad</h1>
          <p className="text-[12px] mt-1.5 mb-4" style={{ color: c.texto }}>Última actualización: {ACTUALIZADA}</p>
          <p className="text-[13.5px] leading-relaxed pb-6" style={{ color: c.texto }}>
            El sistema académico de la <Fuerte>Unidad Educativa La Paz &quot;A&quot;</Fuerte> (La Paz, Bolivia) usa solo los
            datos necesarios para la gestión académica. Como incluye información de <Fuerte>menores de edad</Fuerte>, se
            protege con especial cuidado.
          </p>

          <Seccion numero={1} titulo="Datos que se usan">
            <Lista items={[
              'Cuentas: nombre, correo electrónico y rol. Las contraseñas y claves de verificación se guardan cifradas.',
              'Estudiantes: curso, calificaciones, asistencia y el correo del padre, madre o tutor.',
              'Nivel de riesgo académico estimado y registro de los correos enviados y de los cambios en notas y asistencia.',
            ]} />
            <p>No se piden documentos de identidad, domicilio, teléfono ni datos de salud. La cámara solo lee el código QR de asistencia; no se guardan imágenes.</p>
          </Seccion>

          <Seccion numero={2} titulo="Para qué se usan">
            <p>
              Para registrar notas y asistencia, mostrar a cada persona lo que le corresponde, elaborar reportes e informar a los
              tutores. Los datos <Fuerte>no se venden ni se usan para publicidad</Fuerte>.
            </p>
          </Seccion>

          <Seccion numero={3} titulo="Quién puede verlos">
            <Lista items={[
              <><Fuerte>Dirección:</Fuerte> toda la información académica.</>,
              <><Fuerte>Docentes:</Fuerte> solo los estudiantes de sus materias.</>,
              <><Fuerte>Administrativos:</Fuerte> materias, cursos y horarios; no ven notas.</>,
              <><Fuerte>Estudiantes:</Fuerte> solo sus propios datos.</>,
              <><Fuerte>Tutores:</Fuerte> no tienen cuenta; solo reciben correos.</>,
            ]} />
          </Seccion>

          <Seccion numero={4} titulo="Predicción de riesgo">
            <p>
              Un modelo de inteligencia artificial estima el riesgo académico a partir de notas y asistencia. Es{' '}
              <Fuerte>solo orientativo</Fuerte>: ninguna decisión se toma de forma automática; la decide el docente o la Dirección.
            </p>
          </Seccion>

          <Seccion numero={5} titulo="Correos y Gmail">
            <p>
              Los avisos a los tutores (faltas, notas, riesgo y seguimiento) se envían desde la cuenta de Gmail de la institución.
              El sistema solo pide a Google <Fuerte>enviar correos</Fuerte> y <Fuerte>conocer la dirección</Fuerte> de esa cuenta:
              no lee, guarda ni elimina correos, y no comparte esa información con terceros ni la usa para entrenar modelos de IA.
            </p>
            <p>
              El uso de la información recibida de las API de Google se ajusta a la{' '}
              <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" className="font-semibold underline" style={{ color: c.azul }}>
                Política de Datos del Usuario de los Servicios de API de Google
              </a>
              , incluidos los requisitos de Uso Limitado.
            </p>
          </Seccion>

          <Seccion numero={6} titulo="Protección y conservación">
            <p>
              Conexiones cifradas (HTTPS), verificación en dos pasos obligatoria y permisos validados en el servidor. El sistema
              se aloja en Supabase, Railway, Vercel y Render, que pueden tener servidores fuera de Bolivia. El historial académico
              se conserva mientras la institución lo necesite.
            </p>
          </Seccion>

          <Seccion numero={7} titulo="Sus derechos y contacto">
            <p>
              Usuarios y tutores pueden pedir a la <Fuerte>Dirección de la Unidad Educativa La Paz &quot;A&quot;</Fuerte> conocer,
              corregir sus datos o dejar de recibir correos, conforme a la Constitución Política del Estado y la Ley N.º 548.
              Si esta política cambia, se actualizará la fecha indicada arriba.
            </p>
          </Seccion>
        </article>
      </main>
    </div>
  );
}
