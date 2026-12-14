const path = require('path');
const fs = require('fs');

// ════════════════════════════════════════════════════════════════════
// Plantillas de los correos a los tutores. Una sola estructura para todos:
// escudo, franja tricolor, título, saludo, motivo, datos estrictamente
// necesarios, despedida institucional y aviso de correo automático.
// HTML con tablas y estilos en línea (lo que mejor muestran Gmail, Outlook y
// los celulares) + versión de texto plano. Todo dato se escapa.
// ════════════════════════════════════════════════════════════════════

const INSTITUCION = 'Unidad Educativa La Paz "A"';
const CID_ESCUDO = 'escudo@uela';
const RUTA_ESCUDO = path.join(__dirname, '..', '..', '..', 'plantillas', 'correo', 'escudo.png');

const COLORES = {
  azul: '#1E3A8A',
  rojo: '#B91C1C',
  naranja: '#C2410C',
  ambar: '#B45309',
  verde: '#15803D',
  violeta: '#6D28D9',
  gris: '#475569',
};

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// Texto para el asunto: sin saltos de línea (evita inyección de cabeceras) y corto
const textoPlano = (value, max = 120) => String(value ?? '')
  .replace(/[\r\n\t]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
// "2026-05-14" → "jueves 14 de mayo de 2026" (fechas de día, sin hora)
function fechaLarga(dia) {
  const [a, m, d] = String(dia).slice(0, 10).split('-').map(Number);
  if (!a || !m || !d) return String(dia);
  const fecha = new Date(Date.UTC(a, m - 1, d));
  return `${DIAS[fecha.getUTCDay()]} ${d} de ${MESES[m - 1]} de ${a}`;
}
const TRIMESTRE = { 1: 'primer trimestre', 2: 'segundo trimestre', 3: 'tercer trimestre' };
const nombreTrimestre = (t) => TRIMESTRE[t] || `trimestre ${t}`;

// ── Piezas de HTML ───────────────────────────────────────────────────
const parrafo = (html) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1F2937;">${html}</p>`;

// Tabla de datos clave → valor (todo se escapa aquí)
function tablaDatos(filas) {
  const celdas = filas.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `
    <tr>
      <td style="padding:9px 12px;font-size:13px;color:#64748B;border-bottom:1px solid #E2E8F0;width:42%;vertical-align:top;">${escapeHtml(k)}</td>
      <td style="padding:9px 12px;font-size:14px;color:#0F172A;font-weight:600;border-bottom:1px solid #E2E8F0;vertical-align:top;">${escapeHtml(v)}</td>
    </tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#F8FAFC;border-radius:10px;margin:4px 0 18px;">${celdas}</table>`;
}

// Tabla con encabezados (seguimiento trimestral, varias faltas o actividades)
function tablaLista(encabezados, filas) {
  const th = encabezados.map((e) => `<th align="left" style="padding:8px 10px;font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:.4px;border-bottom:2px solid #CBD5E1;">${escapeHtml(e)}</th>`).join('');
  const tr = filas.map((f) => `<tr>${f.map((c, i) => `<td style="padding:9px 10px;font-size:14px;color:#0F172A;border-bottom:1px solid #E2E8F0;${i ? '' : 'font-weight:600;'}">${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 18px;"><tr>${th}</tr>${tr}</table>`;
}

const nota = (html, color = COLORES.gris) => `
  <div style="margin:0 0 16px;padding:12px 14px;border-left:4px solid ${color};background:#F8FAFC;border-radius:6px;font-size:13.5px;line-height:1.55;color:#334155;">${html}</div>`;

function documento({ titulo, color, cuerpo }) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(titulo)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F7;padding:24px 10px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:14px;overflow:hidden;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
      <tr><td style="padding:22px 26px 16px;" align="left">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="padding-right:14px;vertical-align:middle;"><img src="cid:${CID_ESCUDO}" width="40" height="57" alt="Escudo de la U.E. La Paz A" style="display:block;border:0;"></td>
          <td style="vertical-align:middle;">
            <div style="font-size:16px;font-weight:800;color:#0F172A;">${escapeHtml(INSTITUCION)}</div>
            <div style="font-size:12px;color:#64748B;margin-top:2px;">Gestión Académica</div>
          </td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td height="4" style="background:#D52B1E;font-size:0;line-height:0;">&nbsp;</td>
        <td height="4" style="background:#F9E300;font-size:0;line-height:0;">&nbsp;</td>
        <td height="4" style="background:#007934;font-size:0;line-height:0;">&nbsp;</td>
      </tr></table></td></tr>
      <tr><td style="padding:26px 26px 6px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${color}14;color:${color};font-size:12px;font-weight:700;letter-spacing:.3px;margin-bottom:12px;">Notificación académica</div>
        <h1 style="margin:0 0 18px;font-size:21px;line-height:1.3;color:#0F172A;">${escapeHtml(titulo)}</h1>
        ${cuerpo}
        ${parrafo('Atentamente,<br><strong>Dirección – Gestión Académica</strong><br>' + escapeHtml(INSTITUCION))}
      </td></tr>
      <tr><td style="padding:16px 26px 22px;background:#F8FAFC;border-top:1px solid #E2E8F0;">
        <p style="margin:0;font-size:12px;line-height:1.55;color:#64748B;">
          Este es un correo <strong>automático</strong> generado por el sistema académico de la unidad educativa; por favor, no responda a este mensaje.
          Para cualquier consulta, comuníquese directamente con el docente o con la Dirección.
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;
}

// Texto plano equivalente (clientes sin HTML)
function textoPlanoDe({ titulo, lineas }) {
  return [
    INSTITUCION, 'Gestión Académica', '',
    titulo.toUpperCase(), '',
    ...lineas, '',
    'Atentamente,', 'Dirección – Gestión Académica', INSTITUCION, '',
    'Correo automático generado por el sistema académico; no responda a este mensaje.',
  ].join('\n');
}

const saludo = (estudiante) => parrafo(`Estimado/a padre, madre o tutor/a de <strong>${escapeHtml(estudiante)}</strong>:`);
const saludoTexto = (estudiante) => `Estimado/a padre, madre o tutor/a de ${estudiante}:`;

// ── Contenido por tipo ───────────────────────────────────────────────
// Cada función recibe { estudiante, datos } y devuelve { asunto, titulo, color, cuerpo, lineas }
const CONTENIDOS = {
  INASISTENCIA: ({ estudiante, datos }) => {
    const materias = datos.materias || [];
    const uno = materias.length === 1;
    // Complemento: faltas registradas DESPUÉS de enviar el aviso de ese día
    if (datos.complemento) {
      const todas = datos.todas || [];
      return {
        asunto: `Complemento de inasistencia – ${textoPlano(estudiante)} – ${fechaLarga(datos.fecha)}`,
        titulo: 'Complemento del aviso de inasistencia',
        color: COLORES.naranja,
        cuerpo: saludo(estudiante)
          + parrafo(`Además de lo informado sobre el ${escapeHtml(fechaLarga(datos.fecha))}, también se registró una <strong>falta</strong> (inasistencia sin licencia) en ${uno ? 'la siguiente materia' : `las siguientes ${materias.length} materias`}:`)
          + tablaLista(['Materia'], materias.map((m) => [m]))
          + (todas.length > materias.length ? parrafo(`En total, ese día figuran como falta: <strong>${escapeHtml(todas.join(', '))}</strong>.`) : '')
          + nota('Si la inasistencia tiene justificación, le pedimos comunicarse con el docente o la Dirección para regularizarla como licencia.', COLORES.naranja),
        lineas: [saludoTexto(estudiante), '', `Además de lo informado sobre el ${fechaLarga(datos.fecha)}, también se registró una falta en: ${materias.join(', ')}.`,
          ...(todas.length > materias.length ? [`En total, ese día figuran como falta: ${todas.join(', ')}.`] : []),
          'Si la inasistencia tiene justificación, comuníquese con el docente o la Dirección.'],
      };
    }
    return {
      asunto: `Inasistencia registrada – ${textoPlano(estudiante)} – ${fechaLarga(datos.fecha)}`,
      titulo: 'Inasistencia registrada',
      color: COLORES.naranja,
      cuerpo: saludo(estudiante)
        + parrafo(`Le informamos que el ${escapeHtml(fechaLarga(datos.fecha))} se registró una <strong>falta</strong> (inasistencia sin licencia) en ${uno ? 'la siguiente materia' : `las siguientes ${materias.length} materias`}:`)
        + tablaLista(['Materia'], materias.map((m) => [m]))
        + nota('Si la inasistencia tiene justificación, le pedimos comunicarse con el docente o la Dirección para regularizarla como licencia.', COLORES.naranja),
      lineas: [saludoTexto(estudiante), '', `El ${fechaLarga(datos.fecha)} se registró una falta en: ${materias.join(', ')}.`,
        'Si la inasistencia tiene justificación, comuníquese con el docente o la Dirección.'],
    };
  },

  CORRECCION_ASISTENCIA: ({ estudiante, datos }) => ({
    asunto: `Corrección de asistencia – ${textoPlano(estudiante)} – ${fechaLarga(datos.fecha)}`,
    titulo: 'Corrección de un aviso de inasistencia',
    color: COLORES.verde,
    cuerpo: saludo(estudiante)
      + parrafo(`Le enviamos una corrección del aviso de inasistencia del ${escapeHtml(fechaLarga(datos.fecha))}. Tras la revisión del docente, las siguientes materias <strong>ya no figuran como falta</strong>:`)
      + tablaLista(['Materia'], (datos.corregidas || []).map((m) => [m]))
      + ((datos.vigentes || []).length
        ? parrafo(`Siguen registradas como falta ese día: <strong>${escapeHtml(datos.vigentes.join(', '))}</strong>.`)
        : parrafo('Ese día ya no tiene faltas registradas.'))
      + parrafo('Disculpe las molestias.'),
    lineas: [saludoTexto(estudiante), '', `Corrección del aviso de inasistencia del ${fechaLarga(datos.fecha)}.`,
      `Ya no figuran como falta: ${(datos.corregidas || []).join(', ')}.`,
      (datos.vigentes || []).length ? `Siguen como falta: ${datos.vigentes.join(', ')}.` : 'Ese día ya no tiene faltas registradas.'],
  }),

  TAREA_NO_PRESENTADA: ({ estudiante, datos }) => {
    const actividades = datos.actividades || [];
    return {
      asunto: `Actividad no presentada – ${textoPlano(estudiante)}`,
      titulo: actividades.length === 1 ? 'Actividad no presentada' : 'Actividades no presentadas',
      color: COLORES.ambar,
      cuerpo: saludo(estudiante)
        + parrafo(`Le informamos que el docente registró como <strong>no presentada</strong> ${actividades.length === 1 ? 'la siguiente actividad' : 'las siguientes actividades'} (${escapeHtml(nombreTrimestre(datos.trimestre))}):`)
        + tablaLista(['Actividad', 'Materia', 'Registrada'], actividades.map((a) => [a.actividad, a.materia, fechaLarga(a.fecha)]))
        + nota('Una actividad no presentada se califica con 0 puntos. Le sugerimos conversar con el estudiante y, si corresponde, con el docente de la materia.', COLORES.ambar),
      lineas: [saludoTexto(estudiante), '', 'El docente registró como no presentada:',
        ...actividades.map((a) => `- ${a.actividad} (${a.materia}), ${fechaLarga(a.fecha)}`),
        'Una actividad no presentada se califica con 0 puntos.'],
    };
  },

  BAJO_RENDIMIENTO: ({ estudiante, datos }) => ({
    asunto: `Bajo rendimiento en ${textoPlano(datos.materia)} – ${textoPlano(estudiante)}`,
    titulo: 'Aviso de bajo rendimiento',
    color: COLORES.rojo,
    cuerpo: saludo(estudiante)
      + parrafo(`Le informamos que la nota del <strong>${escapeHtml(nombreTrimestre(datos.trimestre))}</strong> en la materia indicada está por debajo de la nota mínima de aprobación.`)
      + tablaDatos([
        ['Materia', datos.materia],
        ['Período', `${nombreTrimestre(datos.trimestre)} ${datos.gestion || ''}`.trim()],
        ['Nota del trimestre', `${datos.total} de 100`],
        ['Nota mínima de aprobación', `${datos.umbral} de 100`],
      ])
      + nota('Le sugerimos conversar con el docente de la materia para acordar acciones de apoyo. La valoración final corresponde al docente y a la Dirección.', COLORES.rojo),
    lineas: [saludoTexto(estudiante), '', `Nota del ${nombreTrimestre(datos.trimestre)} en ${datos.materia}: ${datos.total} de 100 (mínimo de aprobación: ${datos.umbral}).`,
      'Le sugerimos conversar con el docente de la materia.'],
  }),

  RIESGO_ALTO: ({ estudiante, datos }) => ({
    asunto: `Seguimiento académico preventivo – ${textoPlano(estudiante)}`,
    titulo: 'Seguimiento académico preventivo',
    color: COLORES.violeta,
    cuerpo: saludo(estudiante)
      + parrafo(`El sistema de análisis predictivo de la unidad educativa estimó un <strong>riesgo académico alto</strong> para el estudiante en el ${escapeHtml(nombreTrimestre(datos.trimestre))}, a partir de las notas y la asistencia registradas hasta hoy.`)
      + nota('<strong>Importante:</strong> este resultado es una <strong>estimación predictiva y orientativa</strong>. No es una calificación, no es un diagnóstico y no garantiza ningún resultado. Todavía hay tiempo para mejorar; la valoración final corresponde al docente y a la Dirección.', COLORES.violeta)
      + parrafo('Le sugerimos comunicarse con los docentes o con la Dirección para conversar sobre estrategias de apoyo.'),
    lineas: [saludoTexto(estudiante), '', `El sistema de análisis predictivo estimó un riesgo académico alto en el ${nombreTrimestre(datos.trimestre)}.`,
      'Es una estimación orientativa: no es una calificación ni un diagnóstico. La valoración final es del docente y de la Dirección.'],
  }),

  EXCESO_FALTAS: ({ estudiante, datos }) => ({
    asunto: `Límite de faltas superado en ${textoPlano(datos.materia)} – ${textoPlano(estudiante)}`,
    titulo: 'Límite de faltas superado',
    color: COLORES.naranja,
    cuerpo: saludo(estudiante)
      + parrafo('Le informamos que el estudiante superó el límite de faltas establecido por la unidad educativa en la siguiente materia:')
      + tablaDatos([
        ['Materia', datos.materia],
        ['Faltas registradas (sin licencia)', datos.faltas],
        ['Límite establecido', datos.limite],
      ])
      + parrafo('Le sugerimos conversar con el estudiante y comunicarse con el docente o la Dirección.'),
    lineas: [saludoTexto(estudiante), '', `En ${datos.materia} tiene ${datos.faltas} faltas sin licencia (límite: ${datos.limite}).`],
  }),

  SEGUIMIENTO_MITAD: (args) => seguimiento(args, 'mitad'),
  SEGUIMIENTO_FIN: (args) => seguimiento(args, 'fin'),

  // Aviso escrito por el Director (se guarda con tipo RIESGO_ALTO o EXCESO_FALTAS y datos.manual)
  MANUAL: ({ estudiante, datos }) => ({
    asunto: `Comunicado académico – ${textoPlano(estudiante)}`,
    titulo: 'Comunicado de la Dirección',
    color: COLORES.azul,
    cuerpo: saludo(estudiante)
      + (datos.motivo ? parrafo(`<strong>Motivo:</strong> ${escapeHtml(datos.motivo)}`) : '')
      + `<div style="margin:0 0 18px;padding:14px 16px;background:#F8FAFC;border-radius:10px;font-size:15px;line-height:1.6;color:#1F2937;">${escapeHtml(datos.mensaje).replace(/\n/g, '<br>')}</div>`,
    lineas: [saludoTexto(estudiante), '', datos.motivo ? `Motivo: ${datos.motivo}` : '', datos.mensaje],
  }),

  // Correos al propio usuario (código de verificación y avisos de seguridad)
  CUENTA: ({ datos }) => {
    const hola = parrafo(`Hola, <strong>${escapeHtml(datos.nombre || '')}</strong>:`);
    if (datos.subtipo === 'CODIGO_CORREO') {
      return {
        asunto: 'Código para verificar su correo – Gestión Académica',
        titulo: 'Verificación de correo electrónico',
        color: COLORES.azul,
        cuerpo: hola
          + parrafo('Para usar este correo como su correo de inicio de sesión en el sistema académico, escriba este código en su perfil:')
          + `<div style="margin:6px 0 20px;text-align:center;"><span style="display:inline-block;padding:14px 26px;border-radius:12px;background:#EEF2FF;color:#1E3A8A;font-size:30px;font-weight:800;letter-spacing:8px;font-family:Consolas,monospace;">${escapeHtml(datos.codigo || '')}</span></div>`
          + parrafo(`El código vence en <strong>${escapeHtml(datos.minutos || 15)} minutos</strong> y sirve una sola vez.`)
          + nota('Si usted no solicitó este cambio, ignore este correo: su cuenta no se modificará. Nunca comparta este código.', COLORES.gris),
        lineas: [`Hola, ${datos.nombre || ''}:`, '', `Código para verificar su correo: ${datos.codigo || ''}`, `Vence en ${datos.minutos || 15} minutos. Si no lo solicitó, ignore este correo.`],
      };
    }
    if (datos.subtipo === 'INVITACION') {
      const ROL = { DIRECTOR: 'Dirección', PROFESOR: 'Docente', ADMINISTRATIVO: 'Personal administrativo', ESTUDIANTE: 'Estudiante' };
      return {
        asunto: 'Invitación al sistema académico – U.E. La Paz "A"',
        titulo: 'Bienvenido/a al sistema académico',
        color: COLORES.azul,
        cuerpo: hola
          + parrafo(`La Dirección de la unidad educativa creó su cuenta en el sistema académico con el perfil de <strong>${escapeHtml(ROL[datos.rol] || '')}</strong>. Su correo de inicio de sesión es <strong>${escapeHtml(datos.email || '')}</strong>.`)
          + parrafo('Para activarla, cree su contraseña personal con el siguiente botón:')
          + `<div style="margin:8px 0 22px;text-align:center;"><a href="${escapeHtml(datos.enlace || '#')}" style="display:inline-block;padding:13px 26px;border-radius:10px;background:#1E3A8A;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;">Crear mi contraseña</a></div>`
          + parrafo(`El enlace <strong>vence en ${escapeHtml(datos.horas || 72)} horas</strong> y sirve una sola vez. Nadie más conocerá su contraseña, ni siquiera la Dirección.`)
          + nota('Al ingresar por primera vez el sistema le pedirá activar la verificación en dos pasos con una aplicación como Google Authenticator. Si usted no esperaba este correo, ignórelo.', COLORES.gris),
        lineas: [`Hola, ${datos.nombre || ''}:`, '', `La Dirección creó su cuenta en el sistema académico (${ROL[datos.rol] || ''}). Correo de inicio de sesión: ${datos.email || ''}.`,
          `Cree su contraseña en este enlace (vence en ${datos.horas || 72} horas, un solo uso):`, datos.enlace || ''],
      };
    }
    if (datos.subtipo === 'CAMBIO_CORREO') {
      return {
        asunto: 'Se cambió el correo de su cuenta – Gestión Académica',
        titulo: 'Cambio del correo de inicio de sesión',
        color: COLORES.naranja,
        cuerpo: hola
          + parrafo(`El correo de inicio de sesión de su cuenta se cambió a <strong>${escapeHtml(datos.nuevoOculto || '')}</strong>. Desde ahora debe ingresar con ese correo.`)
          + nota('Si usted no hizo este cambio, comuníquese de inmediato con la Dirección de la unidad educativa.', COLORES.rojo),
        lineas: [`Hola, ${datos.nombre || ''}:`, '', `El correo de inicio de sesión de su cuenta se cambió a ${datos.nuevoOculto || ''}.`, 'Si no hizo este cambio, comuníquese de inmediato con la Dirección.'],
      };
    }
    return {
      asunto: 'Su contraseña fue cambiada – Gestión Académica',
      titulo: 'Cambio de contraseña',
      color: COLORES.naranja,
      cuerpo: hola
        + parrafo('La contraseña de su cuenta del sistema académico se cambió correctamente. Por seguridad, se cerraron las sesiones abiertas en otros dispositivos.')
        + nota('Si usted no hizo este cambio, comuníquese de inmediato con la Dirección de la unidad educativa.', COLORES.rojo),
      lineas: [`Hola, ${datos.nombre || ''}:`, '', 'La contraseña de su cuenta se cambió correctamente.', 'Si no hizo este cambio, comuníquese de inmediato con la Dirección.'],
    };
  },

  PRUEBA: () => ({
    asunto: 'Correo de prueba – Gestión Académica',
    titulo: 'Correo de prueba',
    color: COLORES.azul,
    cuerpo: parrafo('Este es un <strong>correo de prueba</strong> enviado desde el sistema académico para comprobar la conexión con Gmail.')
      + parrafo('Si lo está leyendo, la configuración del correo funciona correctamente. No contiene información de ningún estudiante.'),
    lineas: ['Correo de prueba del sistema académico para comprobar la conexión con Gmail.', 'No contiene información de ningún estudiante.'],
  }),
};

function seguimiento({ estudiante, datos }, momento) {
  const materias = datos.materias || [];
  const titulo = momento === 'mitad' ? 'Seguimiento de mitad de trimestre' : 'Resumen de fin de trimestre';
  const bajas = materias.filter((m) => Number.isInteger(m.nota) && m.nota < datos.umbral);
  const filas = materias.map((m) => [
    m.materia,
    Number.isInteger(m.nota) ? `${m.nota}/100${m.nota < datos.umbral ? ' (bajo 51)' : ''}` : 'Calificación pendiente',
    m.asistencia === null || m.asistencia === undefined ? '—' : `${m.asistencia}%`,
    String(m.faltas ?? 0),
  ]);
  return {
    asunto: `${titulo} (${nombreTrimestre(datos.trimestre)}) – ${textoPlano(estudiante)}`,
    titulo,
    color: COLORES.azul,
    cuerpo: saludo(estudiante)
      + parrafo(momento === 'mitad'
        ? `Le compartimos el avance académico del estudiante a mitad del <strong>${escapeHtml(nombreTrimestre(datos.trimestre))}</strong>.`
        : `Le compartimos el resumen académico del estudiante al cierre del <strong>${escapeHtml(nombreTrimestre(datos.trimestre))}</strong>.`)
      + tablaLista(['Materia', 'Nota', 'Asistencia', 'Faltas'], filas)
      + nota(`La nota se muestra solo cuando la materia tiene todas sus calificaciones del trimestre; si falta alguna figura como «Calificación pendiente». Se aprueba con ${escapeHtml(datos.umbral)} de 100.`
        + (bajas.length ? ` Materias por debajo de ${escapeHtml(datos.umbral)}: <strong>${escapeHtml(bajas.map((b) => b.materia).join(', '))}</strong>.` : ''), COLORES.azul),
    lineas: [saludoTexto(estudiante), '', `${titulo} (${nombreTrimestre(datos.trimestre)}):`,
      ...materias.map((m) => `- ${m.materia}: ${Number.isInteger(m.nota) ? `${m.nota}/100` : 'calificación pendiente'}, asistencia ${m.asistencia ?? '—'}%, faltas ${m.faltas ?? 0}`)],
  };
}

// Resumen corto para el historial (sin datos innecesarios)
function resumenHistorial(tipo, datos = {}) {
  if (datos.manual) return String(datos.mensaje || '').slice(0, 2000);
  switch (tipo) {
    case 'INASISTENCIA': return `${datos.complemento ? 'Complemento: también faltas' : 'Faltas'} del ${datos.fecha}: ${(datos.materias || []).join(', ')}`;
    case 'CORRECCION_ASISTENCIA': return `Corrección del ${datos.fecha}: ya no son falta ${(datos.corregidas || []).join(', ')}`;
    case 'TAREA_NO_PRESENTADA': return `No presentadas: ${(datos.actividades || []).map((a) => `${a.actividad} (${a.materia})`).join(', ')}`;
    case 'BAJO_RENDIMIENTO': return `${datos.materia}: ${datos.total}/100 en el trimestre ${datos.trimestre}`;
    case 'SEGUIMIENTO_MITAD': return `Seguimiento de mitad del trimestre ${datos.trimestre}`;
    case 'SEGUIMIENTO_FIN': return `Resumen de fin del trimestre ${datos.trimestre}`;
    case 'PRUEBA': return 'Correo de prueba de la configuración';
    case 'CUENTA': return ({ INVITACION: 'Invitación para crear la contraseña', CODIGO_CORREO: 'Código para verificar un correo nuevo', CAMBIO_CORREO: 'Aviso: cambio del correo de inicio de sesión', CAMBIO_CONTRASENA: 'Aviso: cambio de contraseña' })[datos.subtipo] || 'Correo de la cuenta';
    default:
      if (tipo === 'RIESGO_ALTO') return `Riesgo alto estimado (orientativo) en el trimestre ${datos.trimestre}`;
      if (tipo === 'EXCESO_FALTAS') return `Exceso de faltas en ${datos.materia}: ${datos.faltas}/${datos.limite}`;
      return '';
  }
}

let escudoEnMemoria;
function adjuntoEscudo() {
  if (escudoEnMemoria === undefined) {
    try { escudoEnMemoria = fs.readFileSync(RUTA_ESCUDO); } catch { escudoEnMemoria = null; }
  }
  return escudoEnMemoria ? [{ filename: 'escudo.png', content: escudoEnMemoria, cid: CID_ESCUDO, contentType: 'image/png' }] : [];
}

/**
 * Arma el correo de una notificación: { asunto, html, texto, adjuntos }.
 * prueba: true agrega «[PRUEBA]» al asunto y aclara a quién iba dirigido.
 */
function armarCorreo({ tipo, estudiante = '', datos = {}, prueba = false, destinoOriginal = null }) {
  const generar = datos.manual ? CONTENIDOS.MANUAL : (CONTENIDOS[tipo] || CONTENIDOS.MANUAL);
  const contenido = generar({ estudiante, datos });
  let cuerpo = contenido.cuerpo;
  let lineas = contenido.lineas;
  if (prueba && tipo !== 'PRUEBA') {
    const aviso = `MODO PRUEBA: este correo no se envió al tutor. Destinatario real: ${destinoOriginal || '—'}.`;
    cuerpo = nota(`<strong>${escapeHtml(aviso)}</strong>`, COLORES.gris) + cuerpo;
    lineas = [aviso, '', ...lineas];
  }
  const asunto = textoPlano(`${prueba ? '[PRUEBA] ' : ''}${contenido.asunto}`, 180);
  return {
    asunto,
    html: documento({ titulo: contenido.titulo, color: contenido.color, cuerpo }),
    texto: textoPlanoDe({ titulo: contenido.titulo, lineas: lineas.filter((l) => l !== undefined) }),
    adjuntos: adjuntoEscudo(),
  };
}

module.exports = { armarCorreo, resumenHistorial, fechaLarga, _internos: { escapeHtml, textoPlano } };
