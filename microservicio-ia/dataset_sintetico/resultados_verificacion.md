# Resultados de verificación — dataset sintético de riesgo académico (formato del registro oficial)

Semilla 2026 · 8000 estudiantes · 13 áreas · 3 trimestres. Archivo producido automáticamente por `verificar_dataset.py`.

## Primeras 10 filas

| id_estudiante | promedio_notas | porcentaje_asistencia | areas_reprobadas | nivel | trimestre | nivel_riesgo |
|---|---|---|---|---|---|---|
| E00001 | 80.85 | 98.08 | 0 | 6 | 1 | SIN_RIESGO |
| E00001 | 84.81 | 97.6 | 0 | 6 | 2 | SIN_RIESGO |
| E00001 | 86.03 | 98.08 | 0 | 6 | 3 | SIN_RIESGO |
| E00002 | 95.08 | 99.36 | 0 | 3 | 1 | SIN_RIESGO |
| E00002 | 94.92 | 99.36 | 0 | 3 | 2 | SIN_RIESGO |
| E00002 | 94.72 | 99.49 | 0 | 3 | 3 | SIN_RIESGO |
| E00003 | 77.38 | 95.83 | 0 | 4 | 1 | SIN_RIESGO |
| E00003 | 80.19 | 96.63 | 0 | 4 | 2 | SIN_RIESGO |
| E00003 | 81.38 | 97.18 | 0 | 4 | 3 | SIN_RIESGO |
| E00004 | 88.31 | 97.44 | 0 | 3 | 1 | SIN_RIESGO |

## 1. Estructura

**Dataset del modelo:** 24000 filas · 7 columnas · 8000 estudiantes · valores nulos: 0

|  | tipo | nulos | valores distintos |
|---|---|---|---|
| id_estudiante | str | 0 | 8000 |
| promedio_notas | float64 | 0 | 2680 |
| porcentaje_asistencia | float64 | 0 | 197 |
| areas_reprobadas | int64 | 0 | 14 |
| nivel | int64 | 0 | 6 |
| trimestre | int64 | 0 | 3 |
| nivel_riesgo | str | 0 | 3 |

**Centralizador (detalle):** 312000 filas = 8000 estudiantes × 13 áreas × 3 trimestres · 271 cursos ficticios.

Resultado: ✅

## 2. Rangos válidos y fórmulas del registro oficial

| variable | permitido | mínimo | máximo | media | desv. | válido |
|---|---|---|---|---|---|---|
| promedio_notas | 0–100 | 24.92 | 99.38 | 78.46 | 11.32 | ✅ |
| porcentaje_asistencia | 0–100 | 79.49 | 100 | 97.46 | 2.04 | ✅ |
| areas_reprobadas | 0–13 | 0 | 13 | 0.64 | 1.71 | ✅ |
| nivel | 1–6 | 1 | 6 | 3.47 | 1.7 | ✅ |
| trimestre | 1–3 | 1 | 3 | 2 | 0.82 | ✅ |
| Ser (área) | 0–10 | 3 | 10 | 8.45 | 1.12 | ✅ |
| Saber (área) | 0–45 | 0 | 45 | 33.95 | 8.8 | ✅ |
| Hacer (área) | 0–40 | 0 | 40 | 31.27 | 6.73 | ✅ |
| Autoevaluación (área) | 0–5 | 0 | 5 | 3.92 | 0.78 | ✅ |
| Puntos extra | 0–3 | 0 | 3 | 0.2 | 0.65 | ✅ |
| Calificación trimestral | 0–100 | 4 | 100 | 77.78 | 15.82 | ✅ |
| Nota de asistencia (Ser) | 0–10 | 5 | 10 | 9.78 | 0.46 | ✅ |
| Casillas de Ser | 2–4 | 2 | 4 | 3 | 0.82 | ✅ |
| Casillas de Saber | 2–6 | 2 | 6 | 3.99 | 1.42 | ✅ |
| Casillas de Hacer | 2–10 | 2 | 10 | 6.02 | 2.56 | ✅ |

| regla del registro oficial | cumple |
|---|---|
| P + F + A + L = días trabajados | ✅ |
| Nota asistencia = ROUND((P + L + A·2/3) × 10 / días) | ✅ |
| Calificación = Ser + Saber + Hacer + Autoevaluación + extras (máx. 100) | ✅ |
| Nota anual del área = ROUND(PROMEDIO(T1, T2, T3)) | ✅ |
| Áreas reprobadas = cantidad de notas anuales < 51 | ✅ |
| Etiqueta: 0 → SIN · 1–2 → MEDIO · ≥3 → ALTO | ✅ |
| Notas de dimensión y calificación son enteras | ✅ |

## 3. Balance de clases (sin duplicar ni eliminar filas)

| nivel_riesgo | estudiantes | filas | % | objetivo % | dentro |
|---|---|---|---|---|---|
| SIN_RIESGO | 6343 | 19029 | 79.3 | 75–85 | ✅ |
| RIESGO_MEDIO | 958 | 2874 | 12 | 8–16 | ✅ |
| RIESGO_ALTO | 699 | 2097 | 8.7 | 5–12 | ✅ |

**Distribución de áreas reprobadas al cierre**

| áreas reprobadas al cierre | estudiantes | % |
|---|---|---|
| 0 | 6343 | 79.3 |
| 1 | 653 | 8.2 |
| 2 | 305 | 3.8 |
| 3 | 180 | 2.2 |
| 4 | 125 | 1.6 |
| 5 | 85 | 1.1 |
| 6 | 78 | 1 |
| 7 | 51 | 0.6 |
| 8 | 39 | 0.5 |
| 9 | 45 | 0.6 |
| 10 | 32 | 0.4 |
| 11 | 25 | 0.3 |
| 12 | 18 | 0.2 |
| 13 | 21 | 0.3 |

Nota anual por área: media **77.8**, desviación **14.0**, reprobadas (< 51): **5.1 %** de todas las notas de área.

## 4. Distribución por trimestre, nivel y área

**Medias de las entradas por trimestre** (T3 = información a mitad del trimestre)

| trimestre | promedio_notas | porcentaje_asistencia | areas_reprobadas |
|---|---|---|---|
| 1 | 78.83 | 97.49 | 0.67 |
| 2 | 78.42 | 97.46 | 0.6 |
| 3 | 78.12 | 97.43 | 0.65 |

**Medias por dimensión (por área) y trimestre**

| trimestre | ser | saber | hacer | autoevaluacion | puntos_extra | calificacion |
|---|---|---|---|---|---|---|
| 1 | 8.52 | 34.43 | 31.73 | 3.95 | 0.2 | 78.83 |
| 2 | 8.47 | 34.07 | 31.36 | 3.92 | 0.2 | 78.02 |
| 3 | 8.37 | 33.34 | 30.71 | 3.88 | 0.2 | 76.51 |

**Por nivel (% de cada clase)**

| nivel | estudiantes | SIN_RIESGO | RIESGO_MEDIO | RIESGO_ALTO |
|---|---|---|---|---|
| 1 | 1381 | 83.9 | 9.6 | 6.5 |
| 2 | 1329 | 81.6 | 11.1 | 7.2 |
| 3 | 1326 | 79.3 | 12.4 | 8.4 |
| 4 | 1357 | 77.2 | 12.8 | 9.9 |
| 5 | 1342 | 76.3 | 13 | 10.7 |
| 6 | 1265 | 77.2 | 13 | 9.8 |

**Por área** (de la más exigente a la menos exigente)

| area | nota_anual_media | reprobados_pct |
|---|---|---|
| MATEMÁTICA | 73.7 | 8.5 |
| FÍSICA | 74.3 | 8 |
| QUÍMICA | 74.6 | 8.3 |
| LENGUA EXTRANJERA | 76.6 | 5.7 |
| CIENCIAS NATURALES (BIOLOGÍA-GEOGRAFÍA) | 77 | 5.8 |
| FILOSOFÍA - PSICOLOGÍA | 77.4 | 5.5 |
| COMUNICACIÓN Y LENGUAJE | 77.6 | 5.2 |
| CIENCIAS SOCIALES | 77.9 | 5 |
| TÉCNICA TECNOLÓGICA | 78.8 | 3.9 |
| VALORES, ESPIRITUALIDAD Y RELIGIONES | 80.4 | 2.9 |
| ARTES PLÁSTICAS Y VISUALES | 80.8 | 2.7 |
| EDUCACIÓN MUSICAL | 80.9 | 2.9 |
| EDUCACIÓN FÍSICA Y DEPORTES | 81.2 | 2.5 |

**Asistencia:** P 95.16 % · F 2.58 % · A 1.1 % · L 1.15 % de los días. Asistencia por área y trimestre entre 80 y 98 %: 40.6 %; bajo 70 %: 0.0 %.

## 5. Correlaciones entre variables de entrada

|  | promedio_notas | porcentaje_asistencia | areas_reprobadas | nivel | trimestre |
|---|---|---|---|---|---|
| promedio_notas | 1 | 0.385 | -0.755 | -0.088 | -0.025 |
| porcentaje_asistencia | 0.385 | 1 | -0.283 | 0.007 | -0.012 |
| areas_reprobadas | -0.755 | -0.283 | 1 | 0.066 | -0.003 |
| nivel | -0.088 | 0.007 | 0.066 | 1 | -0 |
| trimestre | -0.025 | -0.012 | -0.003 | -0 | 1 |

| trimestre | corr(promedio_notas, asistencia) |
|---|---|
| 1 | 0.353 |
| 2 | 0.391 |
| 3 | 0.411 |

Notas–asistencia por trimestre dentro de 0,3–0,6: ✅. La correlación fuerte y negativa entre `promedio_notas` y `areas_reprobadas` es esperable: ambas resumen el rendimiento, pero la segunda capta las debilidades en áreas puntuales.

## 6. Prueba anti-fuga (árbol de decisión, separación por estudiante)

| trimestre | filas de prueba | F1 macro (árbol) | F1 macro (regla 0/1–2/≥3 sobre áreas reprobadas observadas) |
|---|---|---|---|
| 1 | 1600 | 0.655 | 0.677 |
| 2 | 1600 | 0.796 | 0.807 |
| 3 | 1600 | 0.91 | 0.915 |
| global | 4800 | 0.793 | — |

Separación por estudiante: 6400 de entrenamiento y 1600 de prueba, sin estudiantes compartidos ✅

- F1 creciente T1 < T2 < T3: ✅
- F1 global entre 0,78 y 0,92: ✅
- F1 global < 0,97 (sin fuga): ✅
- Ningún trimestre alcanza F1 = 1 (la etiqueta no es una regla directa de la fila): ✅

## 6b. Estabilidad de la prueba anti-fuga (5 particiones distintas)

| trimestre | F1 medio | desv. |
|---|---|---|
| 1 | 0.652 | 0.017 |
| 2 | 0.789 | 0.009 |
| 3 | 0.896 | 0.002 |
| global | 0.786 | 0.007 |

En todas las particiones se cumplen las condiciones: ✅

## 7. Reproducibilidad

| Generación | Huella SHA-256 del dataset (16 primeros) |
|---|---|
| 1ª (semilla 2026) | `b73dd10e8fe7fd87` |
| 2ª (misma semilla) | `b73dd10e8fe7fd87` |

Idénticas (dataset y centralizador): ✅ · Con otra semilla el resultado cambia: ✅

## Resumen

| verificación | resultado |
|---|---|
| 1. Estructura | ✅ |
| 2. Rangos y fórmulas del registro | ✅ |
| 3. Balance | ✅ |
| 5. Correlaciones | ✅ |
| 6. Anti-fuga | ✅ |
| 6b. Anti-fuga (estabilidad) | ✅ |
| 7. Reproducibilidad | ✅ |
