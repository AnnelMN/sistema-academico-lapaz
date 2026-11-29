// Límite de importaciones de Excel por docente (auditoría de cambios C-01). Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { limiteImportacion } = require('../src/middleware/limites');

// App mínima: simula el usuario autenticado (como authMiddleware) y aplica el límite
function crearApp() {
  const app = express();
  app.use((req, _res, next) => { req.user = { id: req.get('x-usuario') }; next(); });
  app.post('/importar', limiteImportacion, (_req, res) => res.json({ ok: true }));
  return app;
}

test('a partir de la solicitud 31 en 5 minutos responde 429, y solo a ese docente', async () => {
  const servidor = crearApp().listen(0);
  const url = `http://127.0.0.1:${servidor.address().port}/importar`;
  const enviar = (usuario) => fetch(url, { method: 'POST', headers: { 'x-usuario': usuario } });
  try {
    for (let i = 1; i <= 30; i += 1) assert.equal((await enviar('docente-a')).status, 200, `solicitud ${i}`);
    const bloqueada = await enviar('docente-a');
    assert.equal(bloqueada.status, 429);
    assert.match((await bloqueada.json()).error, /importaciones de Excel/);
    // Otro docente (aunque comparta la red del colegio) no queda bloqueado
    assert.equal((await enviar('docente-b')).status, 200);
  } finally {
    servidor.close();
  }
});
