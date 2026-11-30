# Pruebas de calidad del sistema — ISO/IEC 25010

**Sistema:** Sistema Web con Machine Learning para Gestión Académica — U.E. La Paz "A"
**Fecha de ejecución:** 21/11/2026 (batería completa) · **29/11/2026** (nueva ejecución de caja blanca y caja negra, §7)
**Entorno:** PC local (Windows 11, Node.js 24.14, Python 3.14) con el backend, el frontend y el microservicio IA en local, conectados a la base de datos real en Supabase (plan gratuito, a través del pooler).

> Todos los resultados de este documento provienen de pruebas **ejecutadas realmente**. Lo que no se pudo medir se marca como **pendiente**, sin inventar valores.

---

## 1. Metodología

Se evaluaron las 8 características del modelo de calidad de producto **ISO/IEC 25010**. Para cada una se definieron métricas y se aplicaron dos enfoques de prueba:

- **Caja blanca (estructurales):** se diseñan **mirando el código**: sus caminos, condiciones y valores límite internos. Se mide qué parte del código ejecutan (cobertura de líneas, ramas y funciones).
- **Caja negra (funcionales):** se diseñan **solo con la especificación** (reglas de negocio y permisos de `AGENTS.md`). Envían una entrada y comparan la salida con la esperada, sin mirar cómo está programado.

| Enfoque | Tipo de prueba | Herramienta | 21/11/2026 | 29/11/2026 (§7) |
|---|---|---|---|---|
| Caja blanca | Pruebas unitarias con cobertura | `node --test --experimental-test-coverage` | 53 pruebas | **167 pruebas** |
| Caja blanca | Análisis estático | ESLint, `vite build`, `npm audit`, `py_compile` | Frontend, backend y microservicio | Repetido |
| Caja negra | Funcionales sobre controladores y BD real (transacción revertida) | Scripts en Node.js | 48 casos | No repetida |
| Caja negra | Funcionales por HTTP contra los servidores en ejecución | Scripts en Node.js | 55 casos | **155 casos** |
| Caja negra | Rendimiento y carga | Cliente HTTP concurrente en Node.js | Latencia; 10, 25 y 50 usuarios; IA con 10 y 50 solicitudes | No repetida |

**Cuidado de los datos reales:**
- Las pruebas que escriben (notas, asistencia, QR, predicciones) se ejecutaron **dentro de una transacción que se revierte al final**.
- El caso CP-X01 comprueba que la base de datos quedó idéntica: mismas cantidades en notas, asistencias, casillas, calificaciones, predicciones, notificaciones y auditoría.
- Los correos a tutores se **simularon** y no se envió ninguno.
- Las pruebas por HTTP solo hicieron lecturas, o escrituras que el sistema debía rechazar antes de llegar a la base de datos.

**Fecha simulada:** el 21/11/2026 fue sábado y el sistema (correctamente) no permite registrar asistencia en fin de semana. En las pruebas de asistencia se simuló el viernes 20/11/2026, un día hábil del 3.er trimestre.

---

## 2. Resumen de resultados

| Característica ISO/IEC 25010 | Resultado | Evaluación |
|---|---|---|
| Adecuación funcional | Todos los casos funcionales pasan; los 2 que fallan son de rendimiento | **Satisfactoria** |
| Eficiencia de desempeño | Funciona sin errores con 10 usuarios; con 25 o más aparecen errores 500 por conexiones agotadas; ciclo nota → predicción ≈ 10 s en local (meta < 5 s) | **No satisfactoria en el entorno local** (ver §4.2) |
| Compatibilidad | Contrato backend ↔ IA validado (5 variables, rangos, sin campos extra); CORS correcto | **Satisfactoria** |
| Usabilidad | Mensajes de error claros en español; falta medirla con usuarios reales | **Pendiente** (cuestionario SUS, §4.4) |
| Fiabilidad | Con la IA caída el sistema sigue funcionando; ningún error sin controlar | **Satisfactoria** |
| Seguridad | 2FA, permisos por rol (48/48 combinaciones), tokens, QR firmado, auditoría, encabezados y CORS | **Satisfactoria** |
| Mantenibilidad | 29/11: 167/167 pruebas unitarias, 74,2 % de cobertura de líneas en los 37 módulos probados, 0 avisos de lint (el 21/11 eran 53/53, 79,5 % en 14 módulos y 60 avisos) | **Aceptable con mejoras** |
| Portabilidad | Compila en 3,8 s; despliegue en 4 plataformas configurado por variables de entorno | **Satisfactoria** |

**Casos ejecutados el 21/11/2026:**

| Enfoque | Batería | Casos | Pasan | Fallan |
|---|---|---|---|---|
| Caja blanca | Pruebas unitarias (`npm test`) | 53 | 53 | 0 |
| Caja negra | Pruebas funcionales sobre controladores y BD | 48 | 47 | 1 (CP-P04, tiempo) |
| Caja negra | Pruebas por HTTP (autenticación, permisos, seguridad, IA, carga) | 55 | 54 | 1 (CP-D01, carga) |
| | **Total** | **156** | **154** | **2** |

**Casos ejecutados el 29/11/2026** (detalle en §7):

| Enfoque | Batería | Casos | Pasan | Fallan |
|---|---|---|---|---|
| Caja blanca | Pruebas unitarias con cobertura (21 archivos) | 167 | 167 | 0 |
| Caja negra | Pruebas por HTTP (autenticación, permisos, aislamiento, validación, encabezados, IA) | 155 | 155 | 0 |
| | **Total** | **322** | **322** | **0** |

La ejecución del 29/11 no repitió las pruebas de rendimiento y carga ni la batería sobre los controladores con escritura en la BD: los resultados de §4.2 (incluidas las 2 fallas de tiempo y carga) siguen siendo los del 21/11.

---

## 3. Calidad del modelo de IA (Adecuación funcional del componente ML)

Métricas sobre el 20 % de prueba, separado por estudiante. Las calcula `train_model.py` y están guardadas en `microservicio-ia/model/metricas_modelo.json`.

| Métrica | Árbol de decisión (entropía) | **Random Forest** (elegido) |
|---|---|---|
| Exactitud (accuracy) | 0,905 | **0,906** |
| Precisión macro | 0,828 | **0,820** |
| Recall macro | 0,770 | **0,779** |
| **F1 macro** (métrica principal) | 0,796 | **0,798** |
| F1 en el 1.er trimestre | 0,637 | 0,659 |
| F1 en el 2.º trimestre | 0,809 | 0,809 |
| F1 en el 3.er trimestre | 0,913 | 0,910 |

Modelo reentrenado el 26/11/2026 con el dataset **calibrado** con registros reales y el porcentaje de reprobación de la institución (ver `docs/DATASET_SINTETICO.md` §10.1). El modelo anterior (21/11) tenía F1 macro 0,820; la baja se explica porque Riesgo alto pasó de 20,3 % a 8,7 % de los estudiantes, como en la institución.

**F1 por clase (Random Forest):**

| Clase | F1 |
|---|---|
| SIN_RIESGO | 0,958 |
| RIESGO_MEDIO | 0,660 |
| RIESGO_ALTO | 0,778 |

**Pruebas del modelo (CP-I02 a CP-I05), repetidas con el modelo del 26/11 cargando directamente el `.pkl`:**
- Un perfil destacado (promedio 92, asistencia 99 %, 0 áreas reprobadas) se clasifica como SIN_RIESGO (99,4 %).
- Un perfil con 6 áreas reprobadas (promedio 45, asistencia 85 %) se clasifica como RIESGO_ALTO (97,7 %).
- Al aumentar las áreas reprobadas de 0 a 8 con el resto igual (promedio 65, asistencia 92 %, T2), el riesgo **nunca baja**: SIN → MEDIO (1–4 áreas) → ALTO (5–8 áreas). Con ese promedio, el modelo espera más áreas reprobadas que la regla del cierre (≥ 3) para marcar Riesgo alto, porque a mitad de año todavía puede haber recuperación.

**Limitación declarada:** el modelo se entrenó con datos **sintéticos calibrados** (ver `docs/DATASET_SINTETICO.md`). Las métricas miden la coherencia del proceso, no el desempeño con estudiantes reales. RIESGO_MEDIO es la clase más difícil (F1 0,660), y el 1.er trimestre es el menos preciso porque todavía hay poca información.

---

## 4. Resultados por característica

### 4.1 Adecuación funcional

**Métricas:**
- Completitud funcional: funciones probadas / funciones requeridas.
- Corrección funcional: casos que dan el resultado esperado / casos ejecutados.

#### Módulo de notas (escala SER 10 + SABER 45 + HACER 40 + AUTOEVALUACIÓN 5)

| ID | Caso de prueba | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CP-N01 | Configurar casillas: SER 2 (+asistencia), SABER 2, HACER 3 | 200, 8 casillas | 200, 8 casillas | PASA |
| CP-N02 | La casilla de asistencia se crea sola y es la primera de SER | esAsistencia = true | true | PASA |
| CP-N03 | Total = SER + SABER + HACER + AUTO, cada dimensión redondeada (oráculo independiente) | 9 + 30 + 33 + 4 = 76 | 9 + 30 + 33 + 4 = 76 | PASA |
| CP-N04 | Indicador de aprobado con 51 o más | aprobado | aprobado | PASA |
| CP-N05 | Una casilla calificada cuenta con 0 para quien no tiene nota | SABER 0 | No aplicable: el curso de prueba tiene 1 estudiante activo | PASA (no aplicable) |
| CP-N06 | El resumen se guarda en la tabla `notas`, calculado por el servidor | 76 | 76 | PASA |
| CP-N07 | Cada cambio queda en la auditoría | > 0 | 16 registros | PASA |
| CP-N08 | Rechaza una casilla con 101 | 400 | 400 | PASA |
| CP-N09 | Rechaza el decimal 50,5 | 400 | 400 | PASA |
| CP-N10 | Rechaza el texto "80" | 400 | 400 | PASA |
| CP-N11 | Rechaza una autoevaluación de 6 (máximo 5) | 400 | 400 | PASA |
| CP-N12 | Rechaza editar a mano la casilla de asistencia | 400 | 400 | PASA |
| CP-N13 | Rechaza calificar a un estudiante de otro curso | 403 | 403 | PASA |
| CP-N14 | Rechaza que el profesor escriba en una materia ajena | 403 | 403 | PASA |
| CP-N15 | Rechaza más de 20 casillas por dimensión | 400 | 400 | PASA |
| CP-N16 | Eliminar casillas con notas pide confirmación | 409 | 409 | PASA |
| CP-N17 | El Director ve la planilla en solo lectura | editable = false | false | PASA |
| CP-N18 | Guardar notas dispara la predicción de riesgo | evaluación sin error | 1 evaluación, sin error | PASA |

#### Módulo de asistencia

| ID | Caso de prueba | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CP-A01 | Registrar la lista de un día hábil del trimestre activo | 200 | 200 | PASA |
| CP-A02 | Un registro por estudiante y fecha | 1 | 1 | PASA |
| CP-A03 | Guardar de nuevo la misma fecha no duplica | 1 | 1 | PASA |
| CP-A04 | Rechaza una fecha futura | 400 | 400 | PASA |
| CP-A05 | Rechaza un sábado | 400 | 400 | PASA |
| CP-A06 | Rechaza una fecha de otro trimestre | 400/403 | 403 | PASA |
| CP-A07 | Rechaza un formato de fecha inválido | 400 | 400 | PASA |
| CP-A08 | Rechaza un estado distinto de PRESENTE/AUSENTE/JUSTIFICADO | 400 | 400 | PASA |
| CP-A09 | Rechaza a un estudiante de otro curso | 4xx | 403 | PASA |
| CP-A10 | Rechaza al profesor en una materia ajena | 403 | 403 | PASA |
| CP-A11 | Casilla de asistencia = (PRESENTE + JUSTIFICADO) / clases × 100 | 100 | 100 | PASA |
| CP-A12 | El estudiante consulta su propio historial | 200 | 200 | PASA |
| CP-A13 | El estudiante no ve el historial de otro | 403 | 403 | PASA |

#### Asistencia por QR dinámico

| ID | Caso de prueba | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CP-Q01 | El estudiante obtiene su QR (imagen PNG, sin datos personales, cambia cada 30 s) | 200 | 200 | PASA |
| CP-Q02 | Un QR válido registra PRESENTE de hoy | PRESENTE | PRESENTE | PASA |
| CP-Q03 | Si ya tenía registro ese día, el QR no lo modifica | sigue JUSTIFICADO | JUSTIFICADO | PASA |
| CP-Q04 | Rechaza un QR alterado (firma inválida) | 400 | 400 | PASA |
| CP-Q05 | Rechaza un QR que no es del sistema | 400 | 400 | PASA |
| CP-Q06 | Rechaza el QR en una materia ajena al docente | 403 | 403 | PASA |
| CP-Q07 | Rechaza un QR vencido (captura de hace 5 minutos) | 400 | 400 | PASA |

#### Predicción de riesgo (backend + microservicio real)

| ID | Caso de prueba | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CP-P01 | El backend obtiene una predicción del microservicio | una de las 3 categorías | SIN_RIESGO (98,1 %) | PASA |
| CP-P02 | La predicción se guarda en `PrediccionRiesgo` | igual a la devuelta | igual | PASA |
| CP-P03 | Si el nivel no cambia, se actualiza la fila (sin duplicar) | 1 fila | 1 fila | PASA |
| CP-P04 | Ciclo completo nota → predicción → guardado en menos de 5 s | < 5000 ms | promedio 9874 ms, máximo 10 550 ms | **FALLA** (ver §4.2) |
| CP-P05 | Con notas muy bajas, el modelo devuelve riesgo | MEDIO o ALTO | RIESGO_ALTO | PASA |
| CP-P06 | Máximo 1 correo de Riesgo Alto por estudiante y trimestre | ≤ 1 | 1 (simulado) | PASA |
| CP-P07 | El profesor ve el riesgo solo de los estudiantes de sus cursos | 200 | 200 | PASA |
| CP-P08 | El estudiante ve su propio nivel de riesgo | 200 | 200 (RIESGO_ALTO) | PASA |

**Resultado:**
- **Completitud funcional:** los 8 módulos del sistema tienen al menos un caso probado, excepto dos funciones del Módulo 8 que aún no existen (edición de `Configuracion` y panel de sprints; ver "Pendientes" en `AGENTS.md`).
- **Corrección funcional:** 100 % de los casos funcionales; la única falla de esta batería es de tiempo.

### 4.2 Eficiencia de desempeño

#### Comportamiento temporal

Cada endpoint se llamó 10 veces seguidas, con un solo usuario.

| Endpoint | p50 (ms) | p95 (ms) | Errores |
|---|---|---|---|
| GET /auth/me | 803 | 2094 | 0 |
| GET /estudiante/qr | 850 | 2118 | 0 |
| GET /notas/mis-materias | 1867 | 3083 | 0 |
| GET /academico/director/dashboard | 2663 | 3840 | 0 |
| GET /estudiante/notas | 3469 | 3745 | 0 |
| GET /reportes/consolidado | 3586 | 4687 | 0 |
| GET /notas/planilla | 4573 | 7552 | 0 |
| GET /predicciones/profesor | 4583 | 6707 | 0 |

**Operaciones de escritura:** se midieron dentro de la transacción de prueba, con el número de consultas a la BD.

| Operación | Consultas a la BD | Tiempo (ms) |
|---|---|---|
| Configurar casillas | 28 | 6436 |
| Guardar calificaciones | 42 | 8802 |
| Registrar asistencia de la lista | 24 | 5568 |
| Registrar asistencia por QR | 29 | 6566 |
| Calcular variables y predecir riesgo | 9 | 1583 |
| **Ciclo nota → predicción → guardado** | **41** | **≈ 9874 (promedio de 10)** |

**Microservicio IA (`POST /predecir`):**
- 50 solicitudes seguidas: p50 103 ms, p95 108 ms. **Cumple** la meta de menos de 500 ms (CP-D02).

**Causa de los tiempos altos:**

| Latencia medida desde esta PC hasta Supabase (`SELECT 1`) | p50 |
|---|---|
| Consulta suelta, a través del pooler | 343 ms |
| Dentro de una transacción | 135 ms |

- **Casi todo el tiempo es espera de red.** El ciclo nota → predicción hace 41 consultas seguidas: con 135–240 ms cada una, suma 6–10 s. El cálculo y el modelo de IA tardan menos de 0,2 s.
- **En producción la distancia debería ser mucho menor.** Si Railway y Supabase están en la misma región, la latencia típica es de 1–5 ms por consulta, y el ciclo bajaría a menos de 1 s.
- **La meta de 5 s queda sin verificar.** Esta estimación hay que **comprobarla después del despliegue**, repitiendo la medición contra el servidor de Railway.

#### Capacidad (pruebas de carga)

Cada usuario virtual recorre 5 pantallas de lectura típicas.

| Usuarios simultáneos | Solicitudes | Solicitudes/s | p50 (ms) | p95 (ms) | Errores |
|---|---|---|---|---|---|
| 10 | 100 | 1,4 | 5151 | 13 060 | **0 %** |
| 25 | 250 | 1,5 | 14 646 | 32 106 | 10,4 % (26 × 500) |
| 50 | 250 | 2,3 | 19 007 | 46 625 | 38 % (45 × 500 + 50 × 401*) |

\* Los 50 errores 401 son un **defecto de la prueba**, no del sistema: el token de prueba del Director duraba 10 minutos y venció durante la ejecución. Sin ellos, la tasa de errores 500 con 50 usuarios es de 45/250 = **18 %**.

**Causa de los errores 500, confirmada con una prueba adicional de 30 solicitudes simultáneas** (12 de ellas fallaron):
- El error fue `P2024 — Timed out fetching a new connection from the connection pool`.
- Prisma abre por defecto 9 conexiones en esta PC (núcleos × 2 + 1) y espera 10 s por una libre.
- Con consultas de 135–340 ms, las 9 conexiones se ocupan y las demás solicitudes vencen.
- El error se controla (se responde 500 con un mensaje genérico y el servidor sigue funcionando), pero el usuario ve un fallo.

**Microservicio IA bajo carga** (0 errores en los dos casos):

| Solicitudes simultáneas | Solicitudes/s | p50 (ms) | p95 (ms) |
|---|---|---|---|
| 10 | 11,0 | 822 | 1332 |
| 50 | 8,7 | 5263 | 8955 |

El microservicio procesa las solicitudes de una en una (un solo proceso de uvicorn). Esto es suficiente porque el backend nunca le envía más de 4 predicciones a la vez (cola de `riesgoService`).

**Recomendaciones** (no aplicadas; requieren autorización):
1. Desplegar Railway en la **misma región** que el proyecto de Supabase y repetir esta medición en producción.
2. Ajustar el pool en `DATABASE_URL` con `connection_limit` y `pool_timeout` según el plan del pooler de Supabase.
3. Reducir las consultas seguidas en las operaciones más pesadas: agruparlas con `Promise.all` o `include` donde sean independientes, sobre todo en `guardarCalificaciones` (42 consultas) y en la planilla.

### 4.3 Compatibilidad

| ID | Caso | Resultado |
|---|---|---|
| CP-I11 | El microservicio rechaza campos que no son del modelo (`total_score`) → 422 | PASA |
| CP-I12 | El microservicio rechaza una solicitud con un campo faltante → 422 | PASA |
| Unitaria | El backend envía **exactamente** las 5 variables del modelo con la clave | PASA |
| CP-H03 / CP-H04 | CORS: el frontend configurado recibe permiso y un sitio ajeno no | PASA |

**Interoperabilidad:** frontend ↔ backend (JSON + JWT), backend ↔ IA (JSON + `X-API-Key`) y backend ↔ PostgreSQL (Prisma con TLS) funcionan juntos en las pruebas de extremo a extremo.

### 4.4 Usabilidad

**Verificado:**
- **Protección contra errores del usuario:** todas las entradas inválidas probadas (≈ 30 casos) se rechazan con un mensaje claro en español. Por ejemplo: "Cada casilla debe ser un número entero entre 0 y 100" o "Solo se registra asistencia de lunes a viernes". Nunca se muestran errores técnicos (CP-H05).
- **Vista previa del cálculo:** la planilla del navegador (`utils/calculoNotas.js`) usa la misma regla que el servidor. La paridad se comprobó en una etapa anterior del desarrollo.

**Pendiente (no se inventan resultados):**
- La facilidad de aprendizaje, la operabilidad y la satisfacción **solo se pueden medir con usuarios reales**.
- Se recomienda aplicar el **System Usability Scale (SUS)** después de que el Director, 2–3 docentes y 3–5 estudiantes usen el sistema en tareas guiadas.

| Rol | Tarea guiada para el cuestionario SUS |
|---|---|
| Docente | Configurar casillas, registrar notas y tomar asistencia (lista y QR) |
| Estudiante | Ver sus notas y mostrar su QR |
| Director | Revisar el dashboard y el reporte |

**Instrumento SUS:** 10 afirmaciones con escala de 1 a 5.
- Fórmula: ((suma de los ítems impares − 5) + (25 − suma de los ítems pares)) × 2,5.
- Un puntaje de **68 o más** se considera aceptable.

### 4.5 Fiabilidad

| ID | Caso | Resultado |
|---|---|---|
| CP-F01 | Con el microservicio IA **apagado**, guardar notas responde 200; la predicción se omite y se registra un aviso | PASA |
| Unitaria (R-06) | Si la IA falla, la cola se pausa 30 s y no reintenta sin control | PASA |
| CP-F02 | Durante todas las pruebas, el servidor no tuvo ningún error sin controlar ("Error no manejado") | PASA |
| CP-X01 | Atomicidad: tras revertir, la BD queda idéntica (7 tablas comparadas) | PASA |

**Recuperabilidad:** existe el script de copia de seguridad `scripts/respaldarBD.js`, y cada cambio de estructura de la BD tiene su script de reversión (`prisma/sql/*_revertir.sql`).

**Observación:** bajo carga alta aparecen errores 500 por conexiones agotadas (§4.2). Se controlan, pero afectan la **disponibilidad** en ese escenario.

### 4.6 Seguridad

| Subcaracterística | Casos | Resultado |
|---|---|---|
| **Autenticidad** | Inicio de sesión real con contraseña + 2FA para PROFESOR, ADMINISTRATIVO y ESTUDIANTE (12 casos: CP-L01 a CP-L04 por rol). Rechazo de contraseña incorrecta, correo inexistente (con el mismo mensaje, para no revelar qué cuentas existen) y login sin datos (CP-L05 a CP-L07). | 15/15 PASA |
| **Autenticidad** (tokens) | Rechazo de token ausente, mal formado, firmado con otra clave, con algoritmo "none", vencido o de una sesión cerrada (CP-S01 a CP-S06). Un token que dice ser DIRECTOR no sirve: el rol se lee de la BD (CP-S07). | 7/7 PASA |
| **Confidencialidad** (permisos por rol) | Matriz de 12 rutas × 4 roles = **48 combinaciones**, todas con el código correcto (200 o 403) (CP-R00). Además, 7 escrituras prohibidas por rol, todas rechazadas con 403 (CP-R50 a CP-R56). | 8/8 PASA |
| **Confidencialidad** (por objeto) | Profesor en una materia ajena, estudiante de otro curso, historial de otro estudiante, QR en una materia ajena (CP-N13, N14, A09, A10, A13, Q06) | PASA |
| **Integridad** | Validación de rangos y tipos (CP-N08 a N12, A04 a A08); QR firmado con HMAC y vencimiento (CP-Q04, Q05, Q07); clave entre el backend y la IA (CP-I06, I07) | PASA |
| **No repudio / responsabilidad** | Cada cambio de notas, asistencia y QR queda en `auditoria_cambios` con usuario, fecha, valor anterior y valor nuevo (CP-N07) | PASA |
| **Protección de la API** | Encabezados de helmet: nosniff, HSTS, CSP y sin X-Powered-By (CP-H01); límite de solicitudes (CP-H02); JSON mal formado → 400 (CP-H05); cuerpo de más de 1 MB → 413 (CP-H06); inyección SQL → 404 sin error 500 (CP-H07) | PASA |

**Dependencias (`npm audit`):**

| Componente | Dependencias de producción | Incluyendo las de desarrollo |
|---|---|---|
| Backend | **0 vulnerabilidades** | 3 (2 moderadas, 1 alta), en herramientas de desarrollo (prisma CLI, nodemon) |
| Frontend | 8 (4 moderadas, 4 altas) | 15 |

En el frontend, los avisos están en `postcss`, `browserslist`, `nanoid` y `baseline-browser-mapping`. Son herramientas de compilación (Tailwind, Autoprefixer) que **no llegan al navegador**. Es el pendiente residual ya conocido.

**Repetido el 29/11/2026:** mismas cantidades. Backend: 0 en producción; 3 en desarrollo (`nodemon`, `minimatch`, `brace-expansion`). Frontend: 8 en producción y 15 en total, sin críticas. Entre las 8 de producción ahora aparecen `react-router` y `react-router-dom`: es el aviso residual de React Router v6, que solo se corrige pasando a v7 (cambio mayor, ver `AGENTS.md`).

Por esta característica también se ejecutaron auditorías con la Skill `web-security-audit`. Sus hallazgos abiertos están en su línea base.

### 4.7 Mantenibilidad

**Tamaño del código:**

| Componente | Archivos | Líneas |
|---|---|---|
| Backend (`src/`) | 41 | 4827 |
| Pruebas del backend | 7 | 728 |
| Frontend (`src/`) | 53 | 8218 |
| Microservicio IA | 5 | 1482 |

**Pruebas unitarias (capacidad de ser probado):** 53/53 pasan en 1,9 s.

| Métrica | Valor |
|---|---|
| Cobertura de líneas | 79,5 % |
| Cobertura de ramas | 77,5 % |
| Cobertura de funciones | 81,8 % |

- **Alcance de la cobertura:** el porcentaje corresponde a los **14 módulos que cargan las pruebas unitarias** (servicios y librerías).
- **Módulos con cobertura completa:** `secretos.js`, `qrAsistenciaService.js` y `prediccionesService.js` (100 %).
- **Módulos con cobertura parcial:** `calificacionService.js` (51 %), `periodoService.js` (59 %) y `variablesRiesgoService.js` (61 %).
- **Controladores:** no tienen pruebas unitarias. Se cubrieron con las pruebas funcionales de este documento, que no miden cobertura.

**Modularidad:** arquitectura por capas (rutas → controladores → servicios → Prisma). La lógica de negocio está centralizada:
- cálculo de notas en `calificacionService`;
- periodos en `periodoService`;
- riesgo en `riesgoService` y `variablesRiesgoService`;
- QR en `qrAsistenciaService`.

**Análisis estático:**

| Herramienta | Resultado |
|---|---|
| ESLint (frontend) | **60 avisos** en 22 de 57 archivos: 45 de variables sin usar, 13 de reglas de hooks de React (`set-state-in-effect`, `immutability`) y 2 de `react-refresh`. Ninguno impide compilar. |
| `vite build` | Compila sin errores en 3,8 s. Un solo archivo JS de 619 kB (180 kB comprimido), sobre el límite recomendado de 500 kB. |
| Python (`py_compile`) | Los 4 scripts del microservicio compilan sin errores |

**Código muerto detectado:**
- `backend/src/controllers/auth.controller.js:134-157`: bloque inalcanzable después de un `return`.
- `backend/src/controllers/otp.controller.js`: 328 líneas no conectadas a ninguna ruta.

**Recomendaciones:**
1. Corregir los 60 avisos de ESLint.
2. Eliminar el código muerto.
3. Dividir el frontend por rutas con `import()` dinámico.
4. Agregar pruebas a `calificacionService` (cálculo con BD) y a los controladores.

**Estado al 29/11/2026** (detalle en §7.1):

| Medida | 21/11/2026 | 29/11/2026 |
|---|---|---|
| Backend (`src/`) | 41 archivos, 4827 líneas | 64 archivos, 9350 líneas |
| Pruebas del backend | 7 archivos, 728 líneas | 21 archivos, 2621 líneas |
| Frontend (`src/`) | 53 archivos, 8218 líneas | 86 archivos, 13 571 líneas |
| Microservicio IA | 5 archivos, 1482 líneas | 5 archivos, 1490 líneas |
| Pruebas unitarias | 53/53 | **167/167** (9,6 s) |
| Módulos que cargan las pruebas | 14 | 37 |
| Cobertura de líneas / ramas / funciones | 79,5 % / 77,5 % / 81,8 % | **74,2 % / 82,2 % / 80,9 %** |
| ESLint (frontend) | 60 avisos | **0 errores y 0 avisos** (90 archivos) |
| `vite build` | Un solo archivo JS de 619 kB | 3,7 s; dividido en 6 archivos JS, el mayor de 428 kB (91 kB comprimido): **ya no supera** los 500 kB |
| `py_compile` | Sin errores | Sin errores (`main.py`, `train_model.py`) |

Recomendaciones 1 y 3 **cumplidas**; la 2 se cumplió en parte (`chore: retirar código sin uso`). Sigue pendiente la 4. La cobertura de líneas bajó porque las pruebas ahora cargan 23 módulos más, varios de ellos con partes que dependen de la BD o de Gmail.

### 4.8 Portabilidad

| Subcaracterística | Evidencia |
|---|---|
| **Adaptabilidad** | Toda la configuración (BD, claves, URLs, IA activa o pausada) está en variables de entorno. En producción, el servidor se niega a arrancar si falta una o si es insegura (`config/entorno.js`, cubierto por pruebas unitarias). |
| **Facilidad de instalación** | `iniciar.bat` levanta los 3 servicios en local. El backend arranca en 4,3 s, el frontend compila en 3,8 s y las versiones de Python están fijadas en `requirements.txt`. |
| **Despliegue** | Configurado para 4 plataformas independientes: Vercel (frontend), Railway (backend), Render (IA) y Supabase (BD). La CSP de `vercel.json` y la URL del backend se ajustan por variable. |

---

## 5. Conclusiones

1. **Adecuación funcional, seguridad, fiabilidad, compatibilidad y portabilidad cumplen** lo que se probó. Los casos de negocio dan el resultado esperado, entre ellos:
   - la escala de notas del colegio;
   - la asistencia con JUSTIFICADO como asistencia;
   - el QR dinámico;
   - los permisos por rol;
   - la predicción automática;
   - el aviso único de Riesgo Alto.
2. **La eficiencia de desempeño no cumple en el entorno local.**
   - Las causas son la latencia de red hacia Supabase (135–340 ms por consulta) y el límite de 9 conexiones.
   - El ciclo nota → predicción tardó ≈ 10 s (meta < 5 s), y con 25 o más usuarios simultáneos hubo un 10–18 % de errores 500.
   - **Hay que repetir estas mediciones en producción**, con Railway en la misma región que Supabase, y aplicar las recomendaciones de §4.2.
3. **La usabilidad queda pendiente** de una evaluación SUS con usuarios reales del colegio.
4. **El modelo de IA** (Random Forest, F1 macro 0,798, reentrenado el 26/11/2026 con el dataset calibrado) se comporta de forma coherente. Sus métricas valen para datos sintéticos y deberán revalidarse con datos reales.
5. **La mantenibilidad es aceptable.** Mejoras: más pruebas en los controladores, limpiar los avisos de lint y el código muerto, y dividir el paquete del frontend. Al 29/11 el lint está limpio y el paquete dividido; faltan pruebas en los controladores y en los servicios que escriben en la BD.
6. **Nueva ejecución del 29/11/2026 (§7):** las 167 pruebas de caja blanca y los 155 casos de caja negra pasan. Los permisos, el aislamiento entre usuarios, la validación de entradas y el contrato con la IA siguen cumpliéndose después de los cambios del 22 al 28/11 (cola de correos, atraso, registro Excel, invitaciones, perfil y horarios por períodos).

---

## 6. Reproducibilidad

| Prueba | Cómo repetirla |
|---|---|
| Pruebas unitarias y cobertura | `cd backend && node --test --experimental-test-coverage "test/**/*.test.js"` |
| Lint y compilación | `cd frontend && npx eslint . && npm run build` |
| Dependencias | `npm audit --omit=dev` en `backend/` y `frontend/` |
| Funcionales, HTTP y carga | Se ejecutaron con scripts de prueba en Node.js. Para pasarlos de nuevo hay que agregarlos al repositorio; están en la carpeta temporal de la sesión. Requieren el microservicio IA en `:8000` y las cuentas demo del `.env`. |
| Caja negra por HTTP (29/11) | `cd backend && node scripts/pruebasCajaNegra.js` (agregar `--json` para el detalle en JSON). Requiere el backend en `:3000` y el microservicio IA en `:8000`. Solo hace lecturas y escrituras que el sistema debe rechazar, y no se ejecuta con `NODE_ENV=production`. |

---

## 7. Nueva ejecución: caja blanca y caja negra (29/11/2026)

Entre el 22 y el 28/11 se agregaron funciones importantes: cola persistente de correos, estado ATRASO en asistencia, registro oficial en Excel, invitaciones y contraseñas temporales, perfil para los cuatro roles y horarios por períodos. Por eso se repitieron las pruebas automáticas, separadas en caja blanca y caja negra.

**Entorno:** el mismo de §1: PC local (Windows 11, Node.js 24.14), backend en `:3000` y microservicio IA en `:8000`, conectados a la BD real de Supabase. Rama `feat/asistencia-atraso`, commit `2c031b7`.

**Cuidado de los datos reales:** las pruebas de caja blanca no usan la BD (Prisma se reemplaza por un doble de prueba). Las de caja negra solo hacen **lecturas** y **escrituras que el sistema debe rechazar** (por rol o por validación) antes de llegar a la BD. No se envió ningún correo. Al terminar, `git status` siguió limpio.

### 7.1 Caja blanca

**Técnica:** pruebas unitarias escritas mirando el código de cada servicio. Cubren sus caminos, sus condiciones y los valores límite de cada regla (por ejemplo, el redondeo de 0,5 o la casilla vacía frente a la casilla con 0). La cobertura la mide el propio Node.js.

**Resultado:** **167/167 pruebas pasan**, en 9,6 s.

| Archivo de prueba | Pruebas | Qué cubre |
|---|---|---|
| `calificacion.test.js` | 19 | Escala SER 10 / SABER 45 / HACER 40 / AUTO 5, redondeo por dimensión, casilla de asistencia, calificación pendiente (casilla vacía ≠ 0), aprobado con 51, nota anual |
| `importacionExcel.test.js` | 17 | Importación del registro oficial: valores fuera de escala, nombres ambiguos, carátula, archivos antiguos, límite contra bombas ZIP |
| `colaCorreos.test.js` | 15 | Cola de correos: estados, sin duplicados, límite de 450 en 24 h, reintentos, suspensión |
| `riesgoService.test.js` | 14 | Predicción automática, un aviso de Riesgo Alto por trimestre, cola con la IA caída |
| `horario.periodos.test.js` | 13 | Bloques por período, jornada, choques de docente y curso |
| `plantillasCorreo.test.js` | 10 | Plantillas de correo (datos escapados, aviso orientativo de Riesgo Alto, modo prueba) y clasificación de errores de Gmail |
| `curso.test.js` | 9 | Niveles 1–6, paralelos A–F, duplicados (409), edición sin romper relaciones |
| `variablesRiesgo.test.js` | 8 | Las 5 variables del modelo (promedio, asistencia, áreas reprobadas, nivel, trimestre) |
| `materia.test.js` | 7 | Registro y edición de materias |
| `qrAsistencia.test.js` | 7 | QR firmado con HMAC, vencimiento, alteración |
| `cifrado.test.js` | 6 | Cifrado AES-256-GCM del secreto 2FA |
| `registroExcel.test.js` | 6 | Exportación del registro oficial .xlsm |
| `periodosAdmin.test.js` | 5 | Fechas de trimestres |
| `acceso.test.js`, `perfil.test.js`, `fechasLectivas.test.js`, `secretos.test.js`, `seguridad.test.js` | 4 c/u | Invitaciones y contraseñas temporales; perfil; días lectivos; claves de ejemplo que detienen el arranque en producción; validación de correo, política de contraseñas y escape en correos |
| `horario.test.js`, `especialidad.test.js` | 3 c/u | Horario y especialidad del docente |
| `limiteImportacion.test.js` | 1 | Límite de importaciones por docente |

(El ejecutor cuenta 167 pruebas porque algunas tienen subpruebas.)

**Cobertura** sobre los 37 módulos que cargan las pruebas:

| Métrica | Valor |
|---|---|
| Cobertura de líneas | **74,2 %** |
| Cobertura de ramas | **82,2 %** |
| Cobertura de funciones | **80,9 %** |

| Nivel | Módulos |
|---|---|
| **Completa (100 % de líneas)** | `cifrado.js`, `horario.js`, `periodos.js`, `secretos.js`, `validaciones.js`, `zip.js`, `limites.js`, `especialidadService.js`, `materiaService.js`, `prediccionesService.js`, `qrAsistenciaService.js` |
| **Alta (≥ 90 %)** | `riesgoService.js` (98 %), `auditoriaService.js` (98 %), `hojaXlsx.js` (99 %), `accesoService.js` (97 %), `horarioService.js` (96 %), `cursoService.js` (95 %), `fechasLectivas.js` (94 %), `plantillas.js` (93 %) |
| **Parcial** | `iaService.js` (88 %), `importacionExcelService.js` (77 %), `entorno.js` (78 %), `registroExcelService.js` (72 %), `periodosAdminService.js` (70 %), `perfilService.js` (68 %), `periodoService.js` (65 %), `variablesRiesgoService.js` (60 %), `correo.js` (56 %), `calificacionService.js` (52 %), `transporte.js` (48 %), `colaCorreos.js` (45 %) |
| **Baja (< 25 %)** | `notificacionesAcademicas.js` (23 %), `guardadoNotasService.js` (22 %) |

- En `calificacionService.js`, las funciones de **cálculo** (la escala, el redondeo y la calificación pendiente) están cubiertas. Lo que queda sin cubrir es el recálculo que lee y escribe en la BD (líneas 130–299).
- Los módulos con cobertura baja (`guardadoNotasService`, `notificacionesAcademicas`, partes de `colaCorreos` y `transporte`) dependen de la BD o de Gmail. Se cubren en parte con las pruebas de integración (`scripts/probarColaCorreos.js`) y de caja negra, que no miden cobertura.
- Los **controladores** siguen sin pruebas unitarias.

**Análisis estático:**

| Herramienta | Resultado |
|---|---|
| ESLint (frontend, 90 archivos) | **0 errores y 0 avisos** |
| `vite build` | Compila sin errores en 3,7 s; paquete dividido en 6 archivos JS (el mayor, 428 kB / 91 kB comprimido) |
| `py_compile` | `main.py` y `train_model.py` sin errores |
| `npm audit` | Ver §4.6 (sin cambios respecto al 21/11) |

### 7.2 Caja negra

**Técnica:** casos diseñados **solo a partir de la especificación** (tabla de roles y permisos y reglas de negocio de `AGENTS.md`), sin mirar el código. Se aplicaron:
- **partición de equivalencia:** entradas válidas e inválidas, roles permitidos y no permitidos;
- **análisis de valores límite:** 0 y 100, nivel 1 y 6, trimestre 1 y 3, 13 y 14 áreas reprobadas;
- **tabla de decisión:** la matriz de rutas × roles.

Cada caso envía una solicitud HTTP real y compara el código de respuesta con el esperado.

**Sesiones de prueba:** el script toma un usuario **activo** de cada rol y firma su token con la clave del servidor, igual que lo hace el login. Así se prueban los permisos de los cuatro roles sin pasar por el 2FA. **El login real con contraseña + 2FA no se repitió** (sus resultados son los del 21/11, §4.6).

**Resultado: 155/155 casos pasan.**

| Grupo | Casos | Pasan |
|---|---|---|
| A. Autenticación | 24 | 24 |
| B. Permisos por rol (tabla de decisión) | 95 | 95 |
| C. Aislamiento de datos entre usuarios | 7 | 7 |
| D. Validación de entradas | 7 | 7 |
| E. Encabezados de seguridad y CORS | 6 | 6 |
| F. Microservicio IA (contrato y valores límite) | 16 | 16 |
| **Total** | **155** | **155** |

#### A. Autenticación

| ID | Caso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CN-A01 a A12 | 12 rutas protegidas (`/auth/me`, `/usuarios`, `/academico`, `/notas`, `/asistencia`, `/estudiante`, `/predicciones`, `/notificaciones`, `/reportes`, `/auditoria`, `/configuracion`, `/perfil`) sin token | 401 | 401 en las 12 | PASA |
| CN-A13 | Token firmado con otra clave | 401 | 401 | PASA |
| CN-A14 | Token vencido | 401 | 401 | PASA |
| CN-A15 | Token con algoritmo "none" | 401 | 401 | PASA |
| CN-A16 | Token temporal del 2FA usado como sesión | 401 | 401 | PASA |
| CN-A17 | Token de una sesión cerrada (`tokenVersion` antigua) | 401 | 401 | PASA |
| CN-A18 | Token de un usuario desactivado | 401 | 401 | PASA |
| CN-A19 | Estudiante con un token que dice ser DIRECTOR | 403 | 403 | PASA |
| CN-A20 | Login con una cuenta inexistente | 401, sin token | 401, sin token | PASA |
| CN-A21 | Login sin datos | 400 o 401 | 400 | PASA |
| CN-A22 | Login con inyección SQL en el correo (`' OR 1=1 --`) | 400 o 401 | 401 | PASA |
| CN-A23 | Login con objetos en lugar de texto (inyección de operadores) | 400 o 401 | 401 | PASA |
| CN-A24 | `/auth/me` no devuelve la contraseña ni el secreto 2FA | 200, sin esos campos | 200, sin esos campos | PASA |

#### B. Permisos por rol

18 rutas de lectura × 4 roles (72 casos) más 8 escrituras enviadas con cada rol **no** autorizado (23 casos). A los roles autorizados nunca se les envió una escritura.

| Ruta | DIRECTOR | ADMINISTRATIVO | PROFESOR | ESTUDIANTE |
|---|---|---|---|---|
| GET `/usuarios` | 200 | 403 | 403 | 403 |
| GET `/academico/materias`, `/cursos`, `/programaciones` | 200 | 200 | 403 | 403 |
| GET `/academico/director/dashboard` | 200 | 403 | 403 | 403 |
| GET `/notas/mis-materias`, `/notas/periodo-actual` | 200 | 403 | 200 | 403 |
| GET `/estudiante/notas`, `/horario`, `/asistencia`, `/prediccion` | 403 | 403 | 403 | 200 |
| GET `/predicciones/estudiantes` | 200 | 403 | 403 | 403 |
| GET `/predicciones/profesor` | 403 | 403 | 200 | 403 |
| GET `/notificaciones`, `/reportes/consolidado`, `/auditoria`, `/configuracion/periodos` | 200 | 403 | 403 | 403 |
| GET `/perfil` | 200 | 200 | 200 | 200 |
| PUT `/notas/calificaciones`, PUT `/notas/casillas`, POST `/asistencia`, POST `/asistencia/qr` | 403 | 403 | — | 403 |
| POST `/usuarios`, POST `/notificaciones/manual`, PUT `/configuracion/periodos` | — | 403 | 403 | 403 |
| POST `/academico/materias` | — | — | 403 | 403 |

En las 95 combinaciones, el código obtenido fue igual al esperado. Se confirma, por ejemplo, que el ADMINISTRATIVO no ve notas ni predicciones y que el ESTUDIANTE no puede registrar notas.

#### C. Aislamiento de datos

| ID | Caso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CN-C01 | El docente pide la planilla de una materia que no dicta | 403 o 404 | 403 | PASA |
| CN-C02 | El docente guarda notas en una materia que no dicta | 403 o 404 | 403 | PASA |
| CN-C03 | El docente descarga el registro Excel de una materia que no dicta | 403 o 404 | 403 | PASA |
| CN-C04 | El docente pide la lista de asistencia de una materia que no dicta | 403 o 404 | 403 | PASA |
| CN-C05 | El docente pide las predicciones de una materia que no dicta | 403 o 404 | 403 | PASA |
| CN-C06 | El estudiante pide el historial de asistencia de otro estudiante | 403 | 403 | PASA |
| CN-C07 | El estudiante recibe solo su propia predicción (no una lista) | 200, un solo registro | 200, un solo registro | PASA |

#### D. Validación de entradas

| ID | Caso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CN-D01 | JSON mal formado | 400 | 400 | PASA |
| CN-D02 | Cuerpo de más de 1 MB | 413 | 413 | PASA |
| CN-D03 | Planilla sin `materiaProgramadaId` | 400 | 400 | PASA |
| CN-D04 | Planilla con un id inválido (con inyección SQL) | 400 o 404 | 404, sin error 500 | PASA |
| CN-D05 | Historial de asistencia sin parámetros | 400 | 400 | PASA |
| CN-D06 | Asistencia con un código QR falso | 400, 403 o 404 | 400 | PASA |
| CN-D07 | Ruta inexistente | 404 | 404 | PASA |

#### E. Encabezados de seguridad y CORS

| ID | Caso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CN-E01 | Sin `X-Powered-By` | ausente | ausente | PASA |
| CN-E02 | `X-Content-Type-Options` | nosniff | nosniff | PASA |
| CN-E03 | `Content-Security-Policy` | presente | presente | PASA |
| CN-E04 | `X-Frame-Options` | SAMEORIGIN o DENY | SAMEORIGIN | PASA |
| CN-E05 | CORS con un origen desconocido | sin permiso | sin permiso | PASA |
| CN-E06 | CORS con el origen del frontend | permitido | permitido | PASA |

#### F. Microservicio IA

| ID | Caso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| CN-F01 | `GET /health` | 200 | 200 | PASA |
| CN-F02 | `/predecir` sin clave | 401 | 401 | PASA |
| CN-F03 | `/predecir` con una clave incorrecta | 401 | 401 | PASA |
| CN-F04 | Datos válidos (promedio 62, asistencia 95 %, 1 área reprobada, 3.º, T2) | 200 y una de las 3 categorías | 200, RIESGO_MEDIO | PASA |
| CN-F05 | promedio_notas = 150 | 422 | 422 | PASA |
| CN-F06 | porcentaje_asistencia = −5 | 422 | 422 | PASA |
| CN-F07 | nivel = 7 | 422 | 422 | PASA |
| CN-F08 | trimestre = 0 | 422 | 422 | PASA |
| CN-F09 | areas_reprobadas = 14 | 422 | 422 | PASA |
| CN-F10 | Falta una variable | 422 | 422 | PASA |
| CN-F11 | Campo adicional | 422 | 422 | PASA |
| CN-F12 | Texto en lugar de número | 422 | 422 | PASA |
| CN-F13 | Límite inferior: promedio 0, asistencia 0, 0 reprobadas, 1.º, T1 | 200 y categoría válida | 200, SIN_RIESGO | PASA* |
| CN-F14 | Límite superior: promedio 100, asistencia 100, 13 reprobadas, 6.º, T3 | 200 y categoría válida | 200, RIESGO_MEDIO | PASA* |
| CN-F15 | Umbral de aprobación: promedio 51, asistencia 97,5, 0 reprobadas, 6.º, T3 | 200 y categoría válida | 200, SIN_RIESGO | PASA |
| CN-F16 | Perfil bajo: promedio 30, asistencia 60, 8 reprobadas, 1.º, T1 | 200 y categoría válida | 200, RIESGO_ALTO | PASA |

\* **Observación sobre el modelo:** CN-F13 y CN-F14 pasan porque el servicio respeta su contrato (responde 200 con una categoría permitida). Sin embargo, la **categoría** no es razonable en esos extremos:
- Promedio 0 con asistencia 0 debería dar Riesgo Alto, y el modelo da SIN_RIESGO.
- Promedio 100 con 13 áreas reprobadas es una combinación imposible.

Son entradas **fuera de la distribución** del dataset sintético, que no contiene estudiantes con esos valores, y el Random Forest no extrapola. **Recomendación:** que el backend no pida predicciones sin datos suficientes (por ejemplo, sin ninguna nota ni clase registrada) y que se declare esta limitación en la tesis. Con perfiles realistas (CN-F04, F15 y F16, y CP-I02 a I05 en §3), el modelo se comporta de forma coherente.

### 7.3 Lo que no se repitió

| Prueba | Motivo | Resultado vigente |
|---|---|---|
| Funcionales con escritura sobre los controladores (CP-N, CP-A, CP-Q, CP-P) | Necesitan escribir en la BD real dentro de una transacción; sus scripts no están en el repositorio | 21/11 (§4.1) |
| Login real con contraseña + 2FA | Necesita los códigos de la app autenticadora de cada cuenta | 21/11 (§4.6) |
| Rendimiento y carga | Las mediciones deben repetirse en producción (§4.2) | 21/11 (§4.2) |
| Usabilidad (SUS) | Requiere usuarios reales | Pendiente (§4.4) |
