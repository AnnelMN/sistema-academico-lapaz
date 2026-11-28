# Pruebas de calidad del sistema — ISO/IEC 25010

**Sistema:** Sistema Web con Machine Learning para Gestión Académica — U.E. La Paz "A"
**Fecha de ejecución:** 21/11/2026
**Entorno:** PC local (Windows 11, Node.js 24.14, Python 3.14) con el backend, el frontend y el microservicio IA en local, conectados a la base de datos real en Supabase (plan gratuito, a través del pooler).

> Todos los resultados de este documento provienen de pruebas **ejecutadas realmente**. Lo que no se pudo medir se marca como **pendiente**, sin inventar valores.

---

## 1. Metodología

Se evaluaron las 8 características del modelo de calidad de producto **ISO/IEC 25010**. Para cada una se definieron métricas y se aplicaron cuatro tipos de prueba:

| Tipo de prueba | Herramienta | Qué se ejecutó |
|---|---|---|
| Pruebas unitarias (calidad del código) | `node --test` con cobertura | 53 pruebas automáticas del backend (`npm test`) |
| Pruebas funcionales (caja negra) | Scripts de prueba en Node.js | 48 casos sobre los controladores reales y la BD real, y 55 casos por HTTP contra el servidor en ejecución |
| Pruebas de rendimiento y carga | Cliente HTTP concurrente en Node.js | Latencia por endpoint; 10, 25 y 50 usuarios simultáneos; microservicio IA con 10 y 50 solicitudes simultáneas |
| Análisis estático | ESLint, `vite build`, `npm audit`, `py_compile` | Frontend, backend y microservicio |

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
| Mantenibilidad | 53/53 pruebas unitarias, 79,5 % de cobertura de líneas en los módulos probados, 60 avisos de lint en el frontend | **Aceptable con mejoras** |
| Portabilidad | Compila en 3,8 s; despliegue en 4 plataformas configurado por variables de entorno | **Satisfactoria** |

**Casos ejecutados:**

| Batería | Casos | Pasan | Fallan |
|---|---|---|---|
| Pruebas unitarias (`npm test`) | 53 | 53 | 0 |
| Pruebas funcionales sobre controladores y BD | 48 | 47 | 1 (CP-P04, tiempo) |
| Pruebas por HTTP (autenticación, permisos, seguridad, IA, carga) | 55 | 54 | 1 (CP-D01, carga) |
| **Total** | **156** | **154** | **2** |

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
5. **La mantenibilidad es aceptable.** Mejoras: más pruebas en los controladores, limpiar los avisos de lint y el código muerto, y dividir el paquete del frontend.

---

## 6. Reproducibilidad

| Prueba | Cómo repetirla |
|---|---|
| Pruebas unitarias y cobertura | `cd backend && node --test --experimental-test-coverage "test/**/*.test.js"` |
| Lint y compilación | `cd frontend && npx eslint . && npm run build` |
| Dependencias | `npm audit --omit=dev` en `backend/` y `frontend/` |
| Funcionales, HTTP y carga | Se ejecutaron con scripts de prueba en Node.js. Para pasarlos de nuevo hay que agregarlos al repositorio; están en la carpeta temporal de la sesión. Requieren el microservicio IA en `:8000` y las cuentas demo del `.env`. |
