// ════════════════════════════════════════════════════════════════════
// Prueba de integración de la cola de correos contra la base de datos REAL,
// dentro de UNA transacción que SIEMPRE se revierte: no guarda nada y no envía
// ningún correo (el envío es simulado). Comprueba:
//   · migración 011 (columnas, tablas, índice único de idempotencia)
//   · reserva con candado de PostgreSQL y límite (se usa un límite de 3)
//   · reprogramación cuando no hay cuota y conteo persistente en correo_envios
//   · comprobación antes de enviar (cancela lo que ya no corresponde)
//   · marca «NP» guardada con el servicio real de notas
//   · planificador (avisos del día) sin errores
//   · claves duplicadas rechazadas por la base de datos
// Uso (desde backend/):  node scripts/probarColaCorreos.js
// ════════════════════════════════════════════════════════════════════
require('dotenv').config({ quiet: true });
process.env.EMAIL_MODO = 'prueba';                              // solo en este proceso
process.env.EMAIL_DESTINATARIO_PRUEBA = 'destino.prueba@example.com';

const assert = require('node:assert/strict');
const prisma = require('../src/lib/prisma');
const cola = require('../src/services/correo/colaCorreos');
const { prepararEnvio, planificar } = require('../src/services/correo/notificacionesAcademicas');
const { escribirCalificaciones } = require('../src/services/guardadoNotasService');
const { periodoActivo } = require('../src/services/periodoService');

class Revertir extends Error {}
const resultados = [];
const ok = (texto) => { resultados.push(`✔ ${texto}`); console.log(`✔ ${texto}`); };

// Cliente que redirige todo a la transacción (y $transaction a la misma transacción)
const envolver = (tx) => new Proxy(tx, {
  get(objetivo, prop) {
    if (prop === '$transaction') {
      return async (arg) => (typeof arg === 'function' ? arg(envolver(tx)) : Promise.all(arg));
    }
    return objetivo[prop];
  },
});

async function main() {
  const antes = {
    notificaciones: await prisma.notificacion.count(),
    envios: await prisma.correoEnvio.count(),
    calificaciones: await prisma.calificacionCasilla.count(),
  };
  try {
    await prisma.$transaction(async (tx) => {
      const db = envolver(tx);
      const repo = cola.repositorioSql(db);
      const ahora = new Date();

      // 1. Cinco correos de prueba con un límite de 3
      for (let i = 0; i < 5; i += 1) {
        const r = await cola.encolar({ tipo: 'PRUEBA', emailDestino: 'destino.prueba@example.com', clave: `PRUEBA-INTEGRACION-${i}` }, db);
        assert.equal(r.creada, true);
      }
      ok('5 correos encolados (estado PENDIENTE, con asunto y clave)');

      const enviados = [];
      const enviar = async (m) => { enviados.push(m); return { messageId: 'simulado' }; };
      const res = await cola.procesarCola({
        repo, preparar: (n) => prepararEnvio(n, db), enviar, limite: 3, soloTipos: ['PRUEBA'],
        modoPrueba: true, destinatarioPrueba: 'destino.prueba@example.com',
      });
      assert.equal(res.enviados, 3);
      assert.equal(res.sinCuota, true);
      assert.equal(enviados.length, 3);
      const filas = await db.notificacion.findMany({ where: { clave: { startsWith: 'PRUEBA-INTEGRACION-' } }, orderBy: { clave: 'asc' } });
      assert.deepEqual(filas.map((f) => f.estadoEnvio), ['ENVIADO', 'ENVIADO', 'ENVIADO', 'REPROGRAMADO', 'REPROGRAMADO']);
      ok('límite 3: se enviaron 3 (los más antiguos) y 2 quedaron REPROGRAMADOS');
      assert.ok(filas.slice(3).every((f) => f.programadoPara > ahora && f.reprogramadoEn));
      ok(`reprogramados para cuando se libera la cuota (${filas[3].programadoPara.toISOString()})`);
      const uso = await repo.usoCuota(new Date());
      assert.equal(uso.enviados, antes.envios + 3);
      ok('contador persistente correo_envios: +3');
      assert.ok(filas.slice(0, 3).every((f) => f.enviadoEn && f.intentos === 1 && f.asunto));
      ok('ENVIADO con fecha de envío, intentos = 1 y asunto');

      // Sin cuota: un nuevo ciclo no envía nada más
      const res2 = await cola.procesarCola({ repo, preparar: (n) => prepararEnvio(n, db), enviar, limite: 3, soloTipos: ['PRUEBA'], modoPrueba: true, destinatarioPrueba: 'destino.prueba@example.com' });
      assert.equal(res2.enviados, 0);
      ok('sin cuota disponible no se envía nada más');

      // 2. Comprobación antes de enviar: una inasistencia sin faltas reales se cancela
      const estudiante = await db.estudiante.findFirst({
        where: { usuario: { activo: true }, emailTutor: { contains: '@' } },
        select: { id: true, emailTutor: true, cursoId: true, usuario: { select: { nombre: true } } },
      });
      assert.ok(estudiante, 'hay un estudiante activo con tutor');
      const r = await cola.encolar({ tipo: 'INASISTENCIA', estudianteId: estudiante.id, emailDestino: estudiante.emailTutor, clave: 'INTEGRACION-INASISTENCIA', datos: { fecha: '2026-05-10' } }, db);
      const preparado = await prepararEnvio(r.notificacion, db);
      assert.match(preparado.cancelar, /corregidas/);
      ok('inasistencia sin faltas registradas ese día → se cancela antes de enviar');

      // 3. Marca «NP» con el servicio real de notas (en el trimestre activo)
      const activo = await periodoActivo(db);
      const casilla = activo && await db.casilla.findFirst({
        where: { esAsistencia: false, trimestre: activo.trimestre, materiaProgramada: { cursoId: estudiante.cursoId, gestion: activo.gestion } },
        select: { id: true, materiaProgramadaId: true, materiaProgramada: { select: { cursoId: true, gestion: true } } },
      });
      if (casilla) {
        const usuario = await db.usuario.findFirst({ where: { rol: 'PROFESOR' }, select: { id: true } });
        await escribirCalificaciones(db, {
          materiaProgramadaId: casilla.materiaProgramadaId, trimestre: activo.trimestre,
          programacion: { id: casilla.materiaProgramadaId, ...casilla.materiaProgramada }, usuarioId: usuario.id,
          calificaciones: [{ estudianteId: estudiante.id, casillaId: casilla.id, valor: 'NP' }],
          autoPorEstudiante: new Map(), afectados: [estudiante.id],
        });
        const cal = await db.calificacionCasilla.findUnique({ where: { casillaId_estudianteId: { casillaId: casilla.id, estudianteId: estudiante.id } } });
        assert.equal(cal.valor, 0);
        assert.equal(cal.noPresentado, true);
        ok('«NP» guardada: valor 0 + noPresentado (cuenta como 0 en el cálculo)');
        const plan = await planificar({ db, ahora: new Date(), forzar: true });
        const np = await db.notificacion.findFirst({ where: { tipo: 'TAREA_NO_PRESENTADA', estudianteId: estudiante.id } });
        if (plan && plan.noPresentadas !== undefined) {
          assert.ok(np, 'se generó el aviso de actividad no presentada');
          ok(`planificador: aviso de actividad no presentada generado (${JSON.stringify(plan)})`);
          const prep = await prepararEnvio(np, db);
          assert.equal(prep.destino, estudiante.emailTutor.toLowerCase());
          assert.equal(prep.datos.actividades.length >= 1, true);
          ok('el aviso NP se valida contra la BD y va al tutor registrado del estudiante');
        } else {
          ok(`planificador ejecutado antes de la hora del resumen: ${JSON.stringify(plan)}`);
        }
      } else {
        ok('(sin casillas en el trimestre activo para probar «NP»: se omite)');
      }

      // 4. Idempotencia: la misma clave no se puede repetir (índice único)
      const dup = await cola.encolar({ tipo: 'PRUEBA', emailDestino: 'destino.prueba@example.com', clave: 'PRUEBA-INTEGRACION-0' }, db);
      assert.equal(dup.creada, false);
      assert.equal(dup.motivo, 'duplicada');
      ok('clave repetida rechazada por la base de datos (sin duplicados)');

      throw new Revertir();
    }, { timeout: 180000, maxWait: 30000 });
  } catch (error) {
    if (!(error instanceof Revertir)) throw error;
  }
  const despues = {
    notificaciones: await prisma.notificacion.count(),
    envios: await prisma.correoEnvio.count(),
    calificaciones: await prisma.calificacionCasilla.count(),
  };
  assert.deepEqual(despues, antes);
  ok(`transacción revertida: la base de datos quedó igual ${JSON.stringify(despues)}`);
}

main()
  .catch((error) => { console.error('✖ FALLÓ:', error.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
