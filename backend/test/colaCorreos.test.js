// Cola de correos con límite diario: pruebas de volumen, concurrencia, errores,
// reintentos, reprogramación, modo prueba y recuperación tras un reinicio.
// Usa un repositorio EN MEMORIA con el mismo contrato que el de PostgreSQL y un
// reloj simulado: no se envía ningún correo real. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { procesarCola, VENTANA_MS, MAX_INTENTOS } = require('../src/services/correo/colaCorreos');
const { ErrorCorreo } = require('../src/services/correo/transporte');

const LIMITE = 450;
const MIN = 60 * 1000;

// ── Repositorio en memoria (mismo contrato que repositorioSql) ───────
function repoMemoria() {
  const r = {
    notifs: [],
    envios: [],
    susp: { suspendidoHasta: null, motivo: null },
    candado: Promise.resolve(),
    async estadoSuspension() { return { ...r.susp }; },
    async suspender(hasta, motivo) { r.susp = { suspendidoHasta: hasta, motivo }; },
    async quitarSuspension() { r.susp = { suspendidoHasta: null, motivo: null }; },
    async recuperarAtascados(ahora) {
      const atascados = r.notifs.filter((n) => n.estadoEnvio === 'PROCESANDO' && n.procesandoDesde < new Date(ahora - 10 * MIN));
      for (const n of atascados) {
        r.envios.push({ enviadoEn: n.procesandoDesde, incierto: true });
        Object.assign(n, { estadoEnvio: 'REPROGRAMADO', procesandoDesde: null, programadoPara: ahora });
      }
      return atascados.length;
    },
    uso(ahora) {
      const desde = ahora.getTime() - VENTANA_MS;
      const ventana = r.envios.filter((e) => e.enviadoEn.getTime() > desde);
      return {
        enviados: ventana.length,
        procesando: r.notifs.filter((n) => n.estadoEnvio === 'PROCESANDO').length,
        masAntiguo: ventana.reduce((m, e) => (!m || e.enviadoEn < m ? e.enviadoEn : m), null),
      };
    },
    // Igual que en SQL: todo dentro de un candado; una pausa intermedia haría
    // visible cualquier carrera si el candado no funcionara
    async reservarSiguiente(ahora, limite, soloTipos) {
      const anterior = r.candado;
      let liberar;
      r.candado = new Promise((ok) => { liberar = ok; });
      await anterior;
      try {
        const uso = r.uso(ahora);
        await new Promise((ok) => setImmediate(ok));
        if (uso.enviados + uso.procesando >= limite) {
          return { sinCuota: true, liberaEn: uso.masAntiguo ? new Date(uso.masAntiguo.getTime() + VENTANA_MS + 1000) : new Date(ahora.getTime() + 5 * MIN) };
        }
        const siguiente = r.notifs
          .filter((n) => ['PENDIENTE', 'REPROGRAMADO'].includes(n.estadoEnvio) && n.programadoPara <= ahora && (!soloTipos || soloTipos.includes(n.tipo)))
          .sort((a, b) => a.creadoEn - b.creadoEn || a.id - b.id)[0];
        if (!siguiente) return null;
        Object.assign(siguiente, { estadoEnvio: 'PROCESANDO', procesandoDesde: ahora, intentos: siguiente.intentos + 1 });
        return { ...siguiente };
      } finally {
        liberar();
      }
    },
    async reprogramarVencidos(ahora, liberaEn, soloTipos) {
      const vencidos = r.notifs.filter((n) => ['PENDIENTE', 'REPROGRAMADO'].includes(n.estadoEnvio) && n.programadoPara <= ahora && (!soloTipos || soloTipos.includes(n.tipo)));
      vencidos.forEach((n) => Object.assign(n, { estadoEnvio: 'REPROGRAMADO', programadoPara: liberaEn, reprogramadoEn: ahora }));
      return vencidos.length;
    },
    async marcarEnviado(id, { ahora, destinoReal, asunto }) {
      r.envios.push({ enviadoEn: ahora, notificacionId: id });
      Object.assign(r.get(id), { estadoEnvio: 'ENVIADO', enviadoEn: ahora, procesandoDesde: null, destinoReal, asunto });
    },
    async reprogramar(id, { programadoPara, ahora, error }) { Object.assign(r.get(id), { estadoEnvio: 'REPROGRAMADO', procesandoDesde: null, programadoPara, reprogramadoEn: ahora, ultimoError: error }); },
    async devolver(id, { programadoPara, ahora, error }) { const n = r.get(id); Object.assign(n, { estadoEnvio: 'REPROGRAMADO', procesandoDesde: null, programadoPara, reprogramadoEn: ahora, ultimoError: error, intentos: n.intentos - 1 }); },
    async marcarFallido(id, error) { Object.assign(r.get(id), { estadoEnvio: 'FALLIDO', procesandoDesde: null, ultimoError: error }); },
    async cancelar(id, motivo) { const n = r.get(id); Object.assign(n, { estadoEnvio: 'CANCELADO', ultimoError: motivo, intentos: n.intentos - 1 }); },
    get: (id) => r.notifs.find((n) => n.id === id),
    agregar(cantidad, creadoEn, extra = {}) {
      for (let i = 0; i < cantidad; i += 1) {
        const id = r.notifs.length + 1;
        r.notifs.push({ id, tipo: 'INASISTENCIA', estadoEnvio: 'PENDIENTE', creadoEn: new Date(creadoEn.getTime() + i), programadoPara: creadoEn, intentos: 0, ...extra });
      }
    },
    contar: (estado) => r.notifs.filter((n) => n.estadoEnvio === estado).length,
  };
  return r;
}

// Reloj simulado que avanza 1 s por cada correo enviado
function reloj(inicio) {
  const r = { t: inicio.getTime(), ahora: () => new Date(r.t), avanzar: (ms) => { r.t += ms; } };
  return r;
}
const preparar = async () => ({ destino: 'tutor.ficticio@example.com', estudiante: 'Estudiante ficticio', datos: { fecha: '2026-11-27', materias: ['Matemáticas'] } });
const remitente = { name: 'Prueba', address: 'remitente@example.com' };
const opciones = (repo, r, enviar, extra = {}) => ({
  repo, preparar, enviar, reloj: r.ahora, limite: LIMITE, maxPorTanda: 100000, soloTipos: null,
  modoPrueba: false, marcarPrueba: true, destinatarioPrueba: null, remitente, ...extra,
});

// Envío simulado que comprueba EN CADA ENVÍO que no se supera el límite en 24 h
function enviarSimulado(repo, r, registro) {
  return async (mensaje) => {
    const t = r.ahora().getTime();
    registro.push({ t, para: mensaje.to, asunto: mensaje.subject });
    const enVentana = registro.filter((x) => x.t > t - VENTANA_MS).length;
    assert.ok(enVentana <= LIMITE, `se superó el límite: ${enVentana} correos en 24 h`);
    r.avanzar(1000);
    return { messageId: `sim-${registro.length}` };
  };
}

// Simula días de funcionamiento: el trabajador revisa la cola cada minuto
async function simularDias(repo, r, enviar, dias, alMinuto = null) {
  const fin = r.t + dias * VENTANA_MS;
  while (r.t < fin) {
    if (alMinuto) alMinuto(r);
    await procesarCola(opciones(repo, r, enviar));
    r.avanzar(MIN);
  }
}

const T0 = new Date('2026-11-27T18:00:00Z'); // 14:00 en La Paz

for (const total of [449, 450, 451, 600, 1000]) {
  test(`volumen ${total} correos: nunca más de ${LIMITE} en 24 h y el resto se reprograma`, async () => {
    const repo = repoMemoria();
    const r = reloj(T0);
    const registro = [];
    const enviar = enviarSimulado(repo, r, registro);
    repo.agregar(total, T0);

    // Primer ciclo (día 1)
    const res = await procesarCola(opciones(repo, r, enviar));
    const primerDia = Math.min(total, LIMITE);
    assert.equal(res.enviados, primerDia, 'el primer día se envían como máximo 450');
    assert.equal(repo.contar('ENVIADO'), primerDia);
    const restantes = total - primerDia;
    assert.equal(repo.contar('REPROGRAMADO'), restantes, 'los demás quedan REPROGRAMADOS');
    assert.equal(res.sinCuota, total >= LIMITE, 'avisa que no hay cuota si se llegó al límite');
    if (restantes) {
      // Se reprograman para cuando se libera la cuota (24 h después del primer envío)
      const programados = repo.notifs.filter((n) => n.estadoEnvio === 'REPROGRAMADO').map((n) => n.programadoPara.getTime());
      assert.ok(programados.every((p) => p > T0.getTime() + VENTANA_MS - MIN && p < T0.getTime() + VENTANA_MS + 10 * MIN));
    }

    // Días siguientes sin intervención: se envía todo, siempre dentro del límite
    await simularDias(repo, r, enviar, Math.ceil(total / LIMITE) + 1);
    assert.equal(repo.contar('ENVIADO'), total, 'al final se envían todos');
    assert.equal(registro.length, total, 'ningún correo se envió dos veces');
    assert.equal(new Set(repo.envios.map((e) => e.notificacionId)).size, total);
    // Prioridad: se envían en orden de antigüedad
    const orden = repo.notifs.slice().sort((a, b) => a.enviadoEn - b.enviadoEn).map((n) => n.id);
    assert.deepEqual(orden, repo.notifs.map((n) => n.id));
  });
}

test('600 correos el día 1 y 300 nuevos el día 2: los antiguos salen primero y se respeta el límite', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  const registro = [];
  const enviar = enviarSimulado(repo, r, registro);
  repo.agregar(600, T0);
  let agregados = false;
  await simularDias(repo, r, enviar, 4, (rel) => {
    if (!agregados && rel.t >= T0.getTime() + VENTANA_MS - 2 * 60 * MIN) { repo.agregar(300, rel.ahora()); agregados = true; }
  });
  assert.equal(repo.contar('ENVIADO'), 900);
  const enviadoDe = (id) => repo.get(id).enviadoEn.getTime();
  // Los 150 antiguos (ids 451–600) salen antes que cualquiera de los 300 nuevos
  const ultimoAntiguo = Math.max(...repo.notifs.slice(450, 600).map((n) => enviadoDe(n.id)));
  const primeroNuevo = Math.min(...repo.notifs.slice(600).map((n) => enviadoDe(n.id)));
  assert.ok(ultimoAntiguo < primeroNuevo, 'prioridad a los más antiguos');
});

test('concurrencia: 3 procesos a la vez con 600 correos no superan los 450', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  const registro = [];
  repo.agregar(600, T0);
  const enviar = async (m) => { registro.push({ t: r.ahora().getTime(), para: m.to }); await new Promise((ok) => setImmediate(ok)); return {}; };
  await Promise.all([1, 2, 3].map(() => procesarCola(opciones(repo, r, enviar))));
  assert.equal(registro.length, LIMITE);
  assert.equal(repo.contar('ENVIADO'), LIMITE);
  assert.equal(repo.contar('REPROGRAMADO'), 150);
  assert.equal(repo.contar('PROCESANDO'), 0);
});

test('error temporal: se reintenta con espera creciente y tras 5 intentos queda FALLIDO', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(1, T0);
  let llamadas = 0;
  const enviar = async () => { llamadas += 1; throw new ErrorCorreo('temporal', 'Sin conexión con Gmail (ETIMEDOUT)'); };
  await procesarCola(opciones(repo, r, enviar));
  assert.equal(repo.get(1).estadoEnvio, 'REPROGRAMADO');
  assert.equal(repo.get(1).programadoPara.getTime(), T0.getTime() + 5 * MIN, 'primer reintento a los 5 min');
  for (let i = 0; i < 10 && repo.get(1).estadoEnvio !== 'FALLIDO'; i += 1) {
    r.t = repo.get(1).programadoPara.getTime();
    await procesarCola(opciones(repo, r, enviar));
  }
  assert.equal(llamadas, MAX_INTENTOS);
  assert.equal(repo.get(1).estadoEnvio, 'FALLIDO');
  assert.equal(repo.get(1).intentos, MAX_INTENTOS);
});

test('un fallo temporal que luego se recupera: el correo sale en el reintento', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(1, T0);
  let llamadas = 0;
  const enviar = async () => { llamadas += 1; if (llamadas === 1) throw new ErrorCorreo('temporal', 'ECONNRESET'); return {}; };
  await procesarCola(opciones(repo, r, enviar));
  r.avanzar(6 * MIN);
  await procesarCola(opciones(repo, r, enviar));
  assert.equal(repo.get(1).estadoEnvio, 'ENVIADO');
  assert.equal(repo.get(1).intentos, 2);
});

test('error permanente: ese correo queda FALLIDO y no bloquea a los demás', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(3, T0);
  const enviar = async (m) => { if (m.subject && repo.notifs[0].estadoEnvio === 'PROCESANDO') throw new ErrorCorreo('permanente', 'Gmail rechazó el correo (550)'); return {}; };
  const res = await procesarCola(opciones(repo, r, enviar));
  assert.equal(repo.get(1).estadoEnvio, 'FALLIDO');
  assert.equal(repo.get(2).estadoEnvio, 'ENVIADO');
  assert.equal(repo.get(3).estadoEnvio, 'ENVIADO');
  assert.equal(res.fallidos, 1);
});

test('Gmail aplica un límite menor: se suspenden TODOS los envíos 24 h y se reanudan solos', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(10, T0);
  let permitidos = 3; // Gmail solo acepta 3
  const registro = [];
  const enviar = async () => {
    if (permitidos <= 0) throw new ErrorCorreo('limite', 'Gmail limitó temporalmente los envíos de la cuenta', 550);
    permitidos -= 1; registro.push(r.ahora()); r.avanzar(1000); return {};
  };
  const res = await procesarCola(opciones(repo, r, enviar));
  assert.equal(registro.length, 3);
  assert.ok(res.suspendido, 'queda suspendido');
  assert.equal(repo.contar('ENVIADO'), 3);
  assert.equal(repo.get(4).intentos, 0, 'el intento rechazado por el límite no cuenta');
  // Durante la suspensión no se intenta nada
  r.avanzar(60 * MIN);
  const durante = await procesarCola(opciones(repo, r, enviar));
  assert.equal(durante.enviados, 0);
  // Pasadas 24 h, Gmail vuelve a aceptar y se reanuda sin intervención
  permitidos = 100;
  r.avanzar(VENTANA_MS);
  await procesarCola(opciones(repo, r, enviar));
  assert.equal(repo.contar('ENVIADO'), 10);
});

test('credenciales incorrectas: se suspende el envío y el correo vuelve a la cola sin perderse', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(2, T0);
  const enviar = async () => { throw new ErrorCorreo('credenciales', 'Gmail rechazó el usuario o la contraseña de aplicación', 535); };
  const res = await procesarCola(opciones(repo, r, enviar));
  assert.match(res.suspendido.motivo, /contraseña de aplicación/);
  assert.equal(repo.contar('REPROGRAMADO'), 1);
  assert.equal(repo.contar('PENDIENTE'), 1);
  assert.equal(repo.contar('FALLIDO'), 0);
});

test('reinicio del servidor a mitad de un envío: se recupera, cuenta para el límite y se reintenta', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(2, T0);
  // Simula que el servidor se cayó con el correo 1 en PROCESANDO
  Object.assign(repo.get(1), { estadoEnvio: 'PROCESANDO', procesandoDesde: new Date(T0.getTime()), intentos: 1 });
  r.avanzar(15 * MIN);
  const registro = [];
  await procesarCola(opciones(repo, r, async (m) => { registro.push(m.to); return {}; }));
  assert.equal(repo.contar('ENVIADO'), 2, 'ambos se envían tras el reinicio');
  assert.equal(repo.envios.filter((e) => e.incierto).length, 1, 'el envío interrumpido cuenta para el límite');
});

test('notificación que ya no corresponde (falta corregida): se CANCELA y no se envía', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(2, T0);
  const registro = [];
  await procesarCola(opciones(repo, r, async (m) => { registro.push(m); return {}; }, {
    preparar: async (n) => (n.id === 1 ? { cancelar: 'Las faltas de ese día fueron corregidas antes del envío' } : preparar()),
  }));
  assert.equal(repo.get(1).estadoEnvio, 'CANCELADO');
  assert.equal(repo.get(1).intentos, 0);
  assert.equal(repo.get(2).estadoEnvio, 'ENVIADO');
  assert.equal(registro.length, 1);
});

test('modo prueba: ningún correo llega al tutor, todos van al destinatario de prueba con [PRUEBA]', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(5, T0);
  const registro = [];
  await procesarCola(opciones(repo, r, async (m) => { registro.push(m); return {}; }, { modoPrueba: true, destinatarioPrueba: 'prueba.autorizada@example.com' }));
  assert.equal(registro.length, 5);
  assert.ok(registro.every((m) => m.to === 'prueba.autorizada@example.com'));
  assert.ok(registro.every((m) => m.subject.startsWith('[PRUEBA]')));
  assert.ok(registro.every((m) => m.html.includes('tutor.ficticio@example.com')), 'el correo indica a quién iba dirigido');
  assert.ok(repo.notifs.every((n) => n.destinoReal === 'prueba.autorizada@example.com'));
});

test('modo redirigido: todo va a la cuenta fija, sin [PRUEBA] ni aviso de modo prueba', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(5, T0);
  const registro = [];
  await procesarCola(opciones(repo, r, async (m) => { registro.push(m); return {}; }, { modoPrueba: true, marcarPrueba: false, destinatarioPrueba: 'cuenta.fija@example.com' }));
  assert.equal(registro.length, 5);
  assert.ok(registro.every((m) => m.to === 'cuenta.fija@example.com'), 'ningún correo llega al tutor');
  assert.ok(registro.every((m) => !m.subject.includes('[PRUEBA]')));
  assert.ok(registro.every((m) => !m.html.includes('MODO PRUEBA') && !m.text.includes('MODO PRUEBA')));
  assert.ok(repo.notifs.every((n) => n.destinoReal === 'cuenta.fija@example.com'), 'el historial guarda a dónde fue realmente');
});

test('modo prueba sin destinatario de prueba válido: se cancela (nunca se envía al tutor)', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(1, T0);
  const registro = [];
  await procesarCola(opciones(repo, r, async (m) => { registro.push(m); return {}; }, { modoPrueba: true, destinatarioPrueba: null }));
  assert.equal(registro.length, 0);
  assert.equal(repo.get(1).estadoEnvio, 'CANCELADO');
});

test('modo desactivado: solo se procesa el correo de prueba', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(2, T0);
  repo.agregar(1, T0, { tipo: 'PRUEBA' });
  const registro = [];
  await procesarCola(opciones(repo, r, async (m) => { registro.push(m); return {}; }, {
    soloTipos: ['PRUEBA'], destinatarioPrueba: 'prueba.autorizada@example.com',
    preparar: async (n) => (n.tipo === 'PRUEBA' ? { destino: 'prueba.autorizada@example.com', estudiante: '', datos: {} } : preparar()),
  }));
  assert.equal(registro.length, 1);
  assert.equal(registro[0].to, 'prueba.autorizada@example.com');
  assert.equal(repo.contar('PENDIENTE'), 2, 'los avisos a tutores no se tocan');
});

test('el límite nunca supera 500 aunque la variable de entorno diga más', async () => {
  const repo = repoMemoria();
  const r = reloj(T0);
  repo.agregar(700, T0);
  const res = await procesarCola({ ...opciones(repo, r, async () => ({})), limite: 10000 });
  assert.equal(res.enviados, 500);
});

test('C-06: al cancelar no se conserva el código ni el enlace cifrado', () => {
  const { sinSecretos, tieneSecretos } = require('../src/services/correo/colaCorreos');
  const datos = { subtipo: 'INVITACION', nombre: 'X', tokenCifrado: 'abc', codigoCifrado: 'def' };
  assert.equal(tieneSecretos(datos), true);
  assert.deepEqual(sinSecretos(datos), { subtipo: 'INVITACION', nombre: 'X' });
  assert.equal(tieneSecretos({ fecha: '2026-11-27' }), false);
});
