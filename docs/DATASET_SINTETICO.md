# Dataset sintético para la predicción de riesgo académico
### Unidad Educativa La Paz "A" — Proyecto de grado, 2026

---

## 1. Propósito y justificación

El módulo de predicción del sistema clasifica a cada estudiante en una de tres categorías de riesgo (`SIN_RIESGO`, `RIESGO_MEDIO`, `RIESGO_ALTO`) a partir de su rendimiento parcial del año. Para entrenar un modelo de aprendizaje supervisado se necesitan ejemplos históricos etiquetados. Sin embargo, la Unidad Educativa La Paz "A" **no dispone de registros históricos digitales** de calificaciones y asistencia. Además, la Dirección **no puede entregar datos personales de estudiantes** por tratarse de menores de edad.

Por estas razones se construyó un **dataset sintético** mediante simulación estocástica. Reproduce dos fuentes:

1. **La rúbrica de calificación confirmada por el Director de la institución:** Ser 10, Saber 45, Hacer 40 y Autoevaluación 5, con aprobación desde 51 puntos.
2. **La estructura del registro pedagógico oficial de secundaria:** casillas por dimensión calificadas en la escala de cada dimensión, asistencia diaria con los códigos P/F/A/L, puntos extra y un centralizador con 13 áreas, notas por trimestre, nota anual y áreas reprobadas.

El dataset es reproducible (semilla fija), parametrizable (todos los supuestos están en una sola estructura) y **completamente ficticio**: ningún valor proviene de una persona real. Su propósito es **validar el pipeline de entrenamiento y el funcionamiento integral del sistema**. No estima el desempeño real del modelo (ver §9).

## 2. Reglas del registro oficial que se reproducen

| Elemento | Regla aplicada |
|---|---|
| **Casillas** | Cada dimensión tiene varias casillas, calificadas **en la escala de la dimensión**. La cantidad la define el docente en cada área y trimestre: Ser de 2 a 4 (incluida la asistencia), Saber de 2 a 6 y Hacer de 2 a 10, según lo observado en registros reales (§10.1). |
| **Nota de una dimensión** | `ROUND(PROMEDIO(casillas))`, redondeando hacia arriba desde 0,5. |
| **Asistencia diaria** | Cada día de clase de cada área recibe un código: **P** (presente), **F** (falta), **A** (atraso) o **L** (licencia). |
| **Nota de asistencia** | `ROUND((P + L + A·2/3) × 10 / días trabajados)`. El atraso vale 2/3 de asistencia y la licencia cuenta como asistencia. Esta nota es **la primera casilla de Ser** ("Asistencia y Puntualidad"). |
| **Autoevaluación** | Entero de 0 a 5. |
| **Puntos extra** | De 0 a 3, sumados a la calificación trimestral. |
| **Calificación trimestral** | Ser + Saber + Hacer + Autoevaluación + puntos extra, con un **máximo de 100**. |
| **Nota anual del área** | `ROUND(PROMEDIO(T1, T2, T3))`. |
| **Área reprobada** | Nota anual del área menor a 51. |

Las 13 áreas del centralizador son: Comunicación y Lenguaje; Lengua Extranjera; Ciencias Sociales; Educación Musical; Artes Plásticas y Visuales; Educación Física y Deportes; Matemática; Técnica Tecnológica; Física; Química; Ciencias Naturales (Biología-Geografía); Filosofía - Psicología; y Valores, Espiritualidad y Religiones.

## 3. Definición de la etiqueta

La etiqueta depende de la **cantidad de áreas reprobadas al cierre del año**. Es el criterio que determina la promoción del estudiante en el sistema educativo:

| Áreas reprobadas al cierre | Etiqueta |
|---|---|
| 0 | `SIN_RIESGO` |
| 1 o 2 | `RIESGO_MEDIO` |
| 3 o más | `RIESGO_ALTO` |

Los umbrales se pueden cambiar con `areas_riesgo_medio` y `areas_riesgo_alto` para adecuarlos al reglamento de promoción vigente. Las tres filas de un mismo estudiante comparten la misma etiqueta.

## 4. Principio central: predecir, no copiar una regla

Cada fila contiene **solo la información disponible en el momento de la predicción**. La etiqueta se define con el **cierre anual**, que incluye información posterior. Si la etiqueta pudiera obtenerse con una regla directa sobre las columnas de la misma fila, el modelo aprendería esa regla (*fuga de datos*) y sus métricas no tendrían valor.

**La fila del tercer trimestre.** Si esa fila usara las notas finales de T3, sus áreas reprobadas serían exactamente la etiqueta. Por eso representa la predicción **a mitad del tercer trimestre**, que es como opera el sistema: la predicción se recalcula cada vez que el docente registra notas o asistencia, antes del cierre.

- En ese momento solo se conocen las primeras casillas de cada dimensión y los primeros días de clase (parámetro `avance_t3 = 0,5`).
- La autoevaluación de T3 todavía no se registró, así que se usa la de T2.
- Durante la segunda mitad del trimestre el estudiante puede mejorar o empeorar (`variacion_segunda_mitad_t3`), como ocurre en la realidad.

## 5. Modelo de generación

Cada paso es una función de `microservicio-ia/dataset_sintetico/generar_dataset.py`. Todos comparten un único generador pseudoaleatorio (`numpy.random.default_rng`) inicializado con la semilla.

| Paso | Función | Descripción |
|---|---|---|
| 1 | `paso1_estudiantes` | Cada estudiante tiene dos **rasgos latentes** que no aparecen en el dataset: *aptitud* (capacidad teórica) y *compromiso* (constancia y responsabilidad). Ambos siguen una distribución Normal(0, 1) con correlación 0,30. Recibe además un nivel de 1.º a 6.º, un curso ficticio de unos 30 estudiantes, una **afinidad por área** (fortalezas y debilidades propias) y un **factor externo** de inasistencia (salud, transporte, trabajo familiar). |
| 2 | `paso2_evolucion` | Los rasgos cambian de un trimestre a otro mediante un paseo aleatorio. El 13 % de los estudiantes sufre un **cambio brusco** en T2 o T3 (70 % caídas, 30 % recuperaciones). |
| 3 | `paso3_asistencia` | Para cada área y trimestre se simulan 24 días de clase con los códigos P/F/A/L, usando un modelo logístico multinomial. La probabilidad de faltar y de llegar tarde depende del compromiso y del factor externo. |
| 4 | `paso4_notas` | Se simula **cada casilla**. Ser depende del compromiso. Saber depende de la aptitud, sobre todo en las áreas teóricas, y del compromiso. Hacer depende del compromiso y de la aptitud práctica. A todas se suman la afinidad, la dificultad del área y del nivel, y el ruido del período y de cada casilla. Algunos trabajos no se entregan o algunos exámenes no se rinden (casilla en 0). Las notas se calculan con las fórmulas del §2. |
| 5 | `paso5_etiqueta` | Nota anual por área, cantidad de áreas reprobadas y etiqueta (§3). |
| 5b | `paso5b_parcial_t3` | Información disponible a mitad del tercer trimestre (§4). |
| 6 | `paso6_filas` | Tres filas por estudiante. Por cada área se calcula la nota acumulada; luego, por estudiante, el promedio de las áreas, la asistencia acumulada y las áreas reprobadas hasta ese momento. |

**Dificultad por área.** Las áreas difieren en exigencia (parámetro `dificultad`) y en cuánto pesa la aptitud teórica frente a la práctica (parámetro `teorica`). Por ejemplo, Matemática, Física y Química son más exigentes y teóricas, mientras que Educación Física, Artes y Música son más prácticas.

## 6. Parámetros principales y su justificación

Todos están en la clase `Parametros` y en el diccionario `AREAS` del generador.

| Parámetro | Valor | Justificación |
|---|---|---|
| `semilla` | 2026 | Reproducibilidad exacta. |
| `n_estudiantes` | 8.000 | Equivale a unos 271 cursos de 30 estudiantes (varias gestiones de un colegio grande). Genera 24.000 filas para el modelo y 312.000 registros de área. |
| `correlacion_aptitud_compromiso` | 0,30 | Quien rinde en lo teórico tiende a ser constante, pero no siempre. |
| `afinidad_por_area` | 0,60 | Cada estudiante tiene áreas fuertes y débiles. Es lo que permite que haya estudiantes con 1 o 2 áreas reprobadas y no solo con "todo bien" o "todo mal". |
| `exigencia_por_nivel` | 0,05 | Los niveles superiores son levemente más exigentes. |
| `variacion_trimestral` | 0,35 | El rendimiento cambia entre trimestres sin perder la identidad del estudiante. |
| `proporcion_cambio_brusco` | 0,13 | Dentro del 10–15 %. Representa casos de abandono o recuperación. |
| `clases_por_trimestre` | 24 | Días de clase de cada área por trimestre. |
| `falta_base`, `atraso_base`, `prob_licencia` | −3,9 / −4,6 / 1,2 % | Calibrados con un registro real (§10.1): 97,6 % de asistencia y 2,2 % de faltas. En la muestra: 95,2 % de días P, 2,6 % F, 1,1 % A y 1,2 % L. |
| `factor_externo_asistencia` | 0,60 | Causas de inasistencia ajenas al rendimiento. Mantiene la correlación entre notas y asistencia en un nivel moderado. |
| `casillas_ser / saber / hacer` | 2–4 / 2–6 / 2–10 | Calibrados con dos registros reales, en los que los docentes usan de 2 a 9 casillas por dimensión (§10.1). |
| `saber_base`, `hacer_base` | 1,75 / 1,90 | Calibrados para que ~20 % de los estudiantes repruebe al menos un área al año, dato aportado por la institución (§10.1). |
| `ruido_periodo`, `ruido_casilla` | 0,40 / 0,55 | Variación del estudiante en un área y trimestre, y variación entre exámenes o trabajos. |
| `prob_puntos_extra` | 0,10 | Uso ocasional de los puntos extra (1 a 3). |
| `avance_t3`, `variacion_segunda_mitad_t3` | 0,5 / 0,6 | Predicción a mitad del T3 y posible cambio posterior (§4). |
| `areas_riesgo_medio / alto` | 1 / 3 | Definición de la etiqueta (§3). |

## 7. Columnas de los archivos

**Dataset del modelo:** `microservicio-ia/data/dataset_riesgo_sintetico.csv` (24.000 filas × 7 columnas)

| Columna | Tipo | Descripción | ¿Entrada del modelo? |
|---|---|---|---|
| `id_estudiante` | texto (`E00001`…) | Identificador ficticio. Solo sirve para agrupar las filas del mismo estudiante. | **No** |
| `promedio_notas` | decimal 0–100 | Promedio de las 13 áreas de la nota acumulada hasta el trimestre. | Sí |
| `porcentaje_asistencia` | decimal 0–100 | (P + A + L) / días × 100, acumulado en todas las áreas. | Sí |
| `areas_reprobadas` | entero 0–13 | Áreas cuya nota acumulada, redondeada, es menor a 51. | Sí |
| `nivel` | entero 1–6 | Curso (1.º a 6.º de secundaria). | Sí |
| `trimestre` | entero 1–3 | Momento de la predicción (en T3, a mitad del trimestre). | Sí |
| `nivel_riesgo` | categoría | Etiqueta del cierre anual (§3). | Variable objetivo |

**Detalle con formato de centralizador:** `microservicio-ia/data/centralizador_sintetico.csv` (312.000 filas: estudiante × área × trimestre). Incluye:

- curso, nivel y área;
- cantidad de casillas por dimensión;
- notas de Ser, Saber, Hacer y Autoevaluación, puntos extra y calificación;
- conteos P/F/A/L, días trabajados y nota de asistencia;
- calificación parcial a mitad del T3;
- nota anual del área, áreas reprobadas, tipo de cambio brusco y etiqueta.

Este archivo sirve para verificar y documentar. **No** contiene los rasgos ocultos.

## 8. Resultados de las verificaciones

Las tablas completas se generan automáticamente en `microservicio-ia/dataset_sintetico/resultados_verificacion.md`.

### 8.1 Estructura
El dataset tiene 24.000 filas, 7 columnas, 8.000 estudiantes y **0 valores nulos**. El centralizador tiene 312.000 filas (8.000 × 13 áreas × 3 trimestres), distribuidas en 271 cursos ficticios.

### 8.2 Rangos y fórmulas del registro oficial
Todas las variables están dentro de sus rangos: Ser 0–10, Saber 0–45, Hacer 0–40, Autoevaluación 0–5, puntos extra 0–3, calificación 0–100 y casillas dentro de los rangos configurados. Además, se comprobó **fila por fila** que se cumplen todas las reglas del §2 y la definición de la etiqueta:

- P + F + A + L = días trabajados ✅
- La nota de asistencia coincide con su fórmula ✅
- La calificación es la suma de las dimensiones, con máximo 100 ✅
- La nota anual de cada área es el promedio redondeado de los tres trimestres ✅
- Las áreas reprobadas y la etiqueta son consistentes ✅
- Todas las notas son enteras ✅

### 8.3 Balance de clases (sin duplicar ni eliminar filas)

| Clase | Estudiantes | % | Objetivo |
|---|---|---|---|
| SIN_RIESGO | 6.343 | 79,3 % | 75–85 % ✅ |
| RIESGO_MEDIO | 958 | 12,0 % | 8–16 % ✅ |
| RIESGO_ALTO | 699 | 8,7 % | 5–12 % ✅ |

Los objetivos parten del dato de la institución: cerca del **20 %** de los estudiantes reprueba al menos un área al año (§10.1). El resultado es 20,7 %.

La nota anual por área tiene media 77,8 y desviación 14,0, y el 5,1 % de las notas de área están reprobadas. Entre los estudiantes con alguna área reprobada, 1 área es el caso más frecuente (8,2 %) y la frecuencia baja a medida que aumentan las áreas reprobadas.

El desbalance (la clase Sin riesgo es la mayoritaria) refleja la realidad de la institución. No se corrige duplicando ni eliminando filas; por eso la métrica principal es el **F1 macro**, que pesa igual las tres clases.

### 8.4 Distribución por nivel y por área
El riesgo alto crece con el nivel: 6,5 % en 1.º y entre 9,8 % y 10,7 % en 4.º a 6.º. Las áreas más exigentes son Matemática (8,5 % de reprobados), Química (8,3 %) y Física (8,0 %). Las menos exigentes son Educación Física (2,5 %), Artes Plásticas (2,7 %) y Música (2,9 %). La asistencia se reparte así: 95,2 % de los días P, 2,6 % F, 1,1 % A y 1,2 % L.

### 8.5 Correlaciones entre las entradas

| | promedio_notas | porcentaje_asistencia | areas_reprobadas | nivel | trimestre |
|---|---|---|---|---|---|
| promedio_notas | 1 | 0,385 | −0,755 | −0,088 | −0,025 |
| porcentaje_asistencia | 0,385 | 1 | −0,283 | 0,007 | −0,012 |
| areas_reprobadas | −0,755 | −0,283 | 1 | 0,066 | −0,003 |
| nivel | −0,088 | 0,007 | 0,066 | 1 | 0,000 |
| trimestre | −0,025 | −0,012 | −0,003 | 0,000 | 1 |

La correlación entre notas y asistencia es moderada (0,35 en T1, 0,39 en T2 y 0,41 en T3), dentro del rango esperado de 0,3–0,6. La correlación fuerte y negativa entre `promedio_notas` y `areas_reprobadas` es esperable, porque ambas resumen el rendimiento. Aun así, la segunda aporta información propia: un estudiante con buen promedio puede tener un área débil.

### 8.6 Prueba anti-fuga
Se entrenó un árbol de decisión simple (entropía, profundidad 6) con una partición 80/20 **por estudiante**: las tres filas de cada estudiante quedan siempre del mismo lado. Este clasificador sirve **solo para probar el dataset** y no es el modelo del sistema.

| Trimestre | F1 macro (árbol) | F1 macro (regla 0 / 1–2 / ≥3 sobre las áreas reprobadas observadas) |
|---|---|---|
| 1 | 0,655 | 0,677 |
| 2 | 0,796 | 0,807 |
| 3 | 0,910 | 0,915 |
| **Global** | **0,793** | — |

- El F1 crece con el trimestre (T1 < T2 < T3) ✅
- El F1 global está entre 0,78 y 0,92 ✅
- No hay fuga: ningún trimestre alcanza F1 = 1 ✅
- **Estabilidad:** con 5 particiones distintas, el F1 global es 0,786 ± 0,007, y las condiciones se cumplen en todas.

### 8.7 Reproducibilidad
Dos generaciones con la semilla 2026 producen el mismo dataset y el mismo centralizador (huella SHA-256 `b73dd10e8fe7fd87…`). Con otra semilla el resultado cambia ✅

## 9. Limitaciones

1. **Los datos son ficticios.** Reflejan los supuestos del generador, no el comportamiento real de los estudiantes de la institución.
2. **Las métricas no representan el desempeño real.** El F1 mide la coherencia del pipeline con los supuestos de la simulación, no la capacidad de predecir el riesgo en la U.E. La Paz "A".
3. **Variables limitadas.** El modelo usa notas, asistencia, áreas reprobadas, nivel y trimestre. No representa factores como el contexto familiar, la salud o el apoyo escolar.
4. **Supuestos de reglamento.** Los umbrales de la etiqueta (1 y 3 áreas) siguen el registro oficial y deben confirmarse con la normativa de evaluación vigente.
5. **Calibración con una muestra pequeña.** La calibración (§10.1) usa dos cursos reales (50 estudiantes, una o pocas áreas, solo T1 y T2) y un porcentaje de reprobación aproximado indicado por la institución. Acerca la simulación a la realidad, pero no la reemplaza.
6. **Reentrenamiento obligatorio.** El modelo debe reentrenarse con los datos reales que el propio sistema acumule (al menos una gestión completa). Las predicciones deben presentarse siempre como orientativas: la decisión pedagógica final es del docente o del director.

## 10. Recalibración con datos reales anonimizados

Cuando se disponga de un **centralizador anual anonimizado** (sin nombres, CI ni RUDE), los parámetros pueden ajustarse sin cambiar la lógica:

| Estadístico real a medir | Parámetros que ajusta |
|---|---|
| Media y desviación de Ser, Saber, Hacer y Autoevaluación | `*_base` y `*_peso_*` de cada dimensión |
| Proporción de días P, F, A y L | `falta_base`, `atraso_base`, `prob_licencia` |
| Porcentaje de reprobados por área | `dificultad` y `teorica` de cada área |
| Distribución de áreas reprobadas por estudiante | `afinidad_por_area` y los pesos de los rasgos |
| Diferencia entre niveles | `exigencia_por_nivel` |
| Uso de puntos extra | `prob_puntos_extra` |
| Cantidad de casillas que usan los docentes | `casillas_ser`, `casillas_saber`, `casillas_hacer` |

**Procedimiento:**
1. Calcular los estadísticos reales.
2. Ajustar los parámetros.
3. Regenerar el dataset.
4. Ejecutar `verificar_dataset.py`.
5. Comparar las tablas del dataset con las reales y repetir hasta que las diferencias sean pequeñas.

### 10.1 Calibración realizada (26/11/2026)

Se aplicó el procedimiento anterior con **dos registros pedagógicos reales** entregados por docentes y con **un dato aportado por la institución**:

- **Registro A:** un curso de 6.º de secundaria, área Ciencias Sociales, 1.er trimestre (29 estudiantes).
- **Registro B:** un curso de 5.º de secundaria, un área, 1.er y 2.º trimestre (21 estudiantes).
- **Dato institucional:** aproximadamente el **20 %** de los estudiantes reprueba al menos un área al año.

Los registros reales **no forman parte del dataset**: solo se midieron sus estadísticos agregados (medias, dispersión, cantidad de casillas y proporción de faltas). Contienen datos personales de menores, por lo que se guardan fuera del repositorio y no se publican.

| Estadístico | Registro A (real) | Registro B (real) | Antes de calibrar | **Después de calibrar** |
|---|---|---|---|---|
| Calificación trimestral media | 82 | 72 (T1) · 64 (T2) | 71 | **78** |
| Trimestres reprobados (< 51) | 0 % | 10 % (T1) · 21 % (T2) | 12 % | **6 %** |
| Asistencia media | 97,6 % | — | 84 % | **97,5 %** |
| Días con falta | 2,2 % | — | 11,7 % | **2,6 %** |
| Casillas por dimensión (Ser / Saber / Hacer) | 2 / 5 / 9 | 2 / 2 / 2–3 | 3–6 / 10–15 / 10–15 | **2–4 / 2–6 / 2–10** |
| Estudiantes con ≥ 1 área reprobada al año | — | — | 37,5 % | **20,7 %** (dato institucional: ~20 %) |

**Decisiones:**

1. **Asistencia:** era lo más alejado de la realidad (cinco veces más faltas). Se ajustaron `falta_base`, `atraso_base` y `factor_externo_asistencia`.
2. **Casillas:** los docentes usan menos casillas que el máximo de la planilla. Se redujeron los rangos.
3. **Notas:** los dos cursos reales son muy distintos entre sí (medias de 82 y de 64–72), y la simulación quedaba entre ambos. Por eso **no se calibraron las notas con un solo curso**: solo se subieron `saber_base` y `hacer_base` lo necesario para alcanzar el 20 % de reprobación anual indicado por la institución.

**Efecto en el modelo:** el Random Forest reentrenado obtiene F1 macro 0,798 en el 20 % de prueba (antes 0,820) y accuracy 0,906 (antes 0,877). La baja del F1 se concentra en Riesgo alto (0,862 → 0,778), porque esa clase pasó de 20,3 % a 8,7 % de los estudiantes y es más difícil de reconocer. Se acepta esta baja a cambio de entrenar con datos más parecidos a los de la institución. Las métricas completas están en `microservicio-ia/model/metricas_modelo.json`.

### 10.2 Ausentismo y reglas de seguridad (12/12/2026)

**Problema detectado en las pruebas de caja negra:** el modelo casi no usaba la asistencia ni el promedio. Con 0 áreas reprobadas respondía «Sin riesgo» aunque la asistencia fuera de 0 % o el promedio de 10; con 1 área reprobada respondía «Riesgo medio» con cualquier asistencia. La causa: en el dataset casi todos asistían (~97 %) y faltar no tenía ningún efecto sobre las notas, así que el modelo nunca vio que faltar mucho sea una señal de riesgo.

**Cambios en el generador** (`dataset_sintetico/generar_dataset.py`):

1. **Ausentismo persistente:** el 4 % de los estudiantes empieza a faltar mucho desde un trimestre (T1 50 %, T2 30 %, T3 20 %) y sigue así (`proporcion_ausentismo`, `inicio_ausentismo`, `intensidad_ausentismo`).
2. **Faltar hace perder evaluaciones:** la probabilidad de una casilla en 0 aumenta con la proporción de faltas del área (`perdida_por_falta = 0,9`): quien falta el día del examen o de la entrega la pierde.
3. **Recalibración:** `saber_base` 1,75 → 1,95 y `hacer_base` 1,90 → 2,10, para mantener el dato institucional de ~20 % de estudiantes que reprueban al menos un área.

| Estadístico | Antes (26/11) | **Ahora (12/12)** |
|---|---|---|
| Estudiantes con ≥ 1 área reprobada al año | 20,7 % | **19,9 %** |
| Asistencia media | 97,5 % | **96,7 %** |
| Filas T3 con asistencia < 70 % | 0 | **108** (la mayoría termina en Riesgo alto) |
| Random Forest: F1 macro en prueba | 0,798 | **0,794** |
| Importancia de la asistencia en el modelo | ≈ 0 | **0,037** |

El modelo anterior quedó respaldado en `model/respaldo_2026-12-12/` y el dataset anterior en `data/*_v2026-11-26.csv`.

**Reglas de seguridad** (`microservicio-ia/main.py`, después del modelo). Aun reentrenado, el modelo aprende de datos sintéticos y en zonas sin ejemplos (por ejemplo, promedio 0) puede equivocarse. Por eso, tras la predicción se aplican reglas basadas en los criterios de los docentes, que **solo pueden subir el nivel, nunca bajarlo**:

| Condición | Nivel mínimo |
|---|---|
| Asistencia menor a 70 % (`REGLA_ASISTENCIA_ALTO`) | Riesgo alto |
| Asistencia menor a 85 % (`REGLA_ASISTENCIA_MEDIO`) | Riesgo medio |
| Promedio menor a 51 (`REGLA_PROMEDIO_MINIMO`) | Riesgo medio |
| Va reprobando al menos un área | Riesgo medio |

La respuesta incluye `nivel_modelo` (lo que dijo el modelo) y `regla_aplicada` (qué regla lo subió, o `null`). Cuando una regla sube el nivel, `probabilidad` es la probabilidad, según el modelo, de que el riesgo sea **al menos** ese nivel. Resultado: de 72 combinaciones con promedio menor a 51, el modelo solo respondía «Sin riesgo» en 24; con las reglas, en ninguna. Es un enfoque **híbrido (modelo + reglas expertas)**, habitual cuando los datos de entrenamiento no cubren todos los casos.

## 11. Cómo reproducirlo

Desde la carpeta `microservicio-ia/`:

```bash
venv/Scripts/python.exe dataset_sintetico/generar_dataset.py    # genera los CSV en data/
venv/Scripts/python.exe dataset_sintetico/verificar_dataset.py  # ejecuta las verificaciones
```

Los CSV se guardan en `microservicio-ia/data/`, que no se sube a Git, porque se regeneran idénticos con la misma semilla.

### Excel de ejemplo de un curso

`dataset_sintetico/ejemplo_registro_sintetico.xlsx` muestra **un curso ficticio de 5.º (30 estudiantes)** del dataset con el aspecto del registro pedagógico oficial:

- **LEEME** y **CARATULA**, con la configuración editable.
- **ASISTENCIA** y **REGISTRO** de Matemática por trimestre.
- **CENTRALIZADOR** de las 13 áreas.

Las notas de asistencia, los promedios por dimensión, la calificación trimestral, la nota anual, las áreas reprobadas y el nivel de riesgo se calculan con **fórmulas de Excel**, como en el registro original. La columna «¿Coincide?» confirma que el riesgo calculado por las fórmulas es igual a la etiqueta del dataset.

Para regenerarlo se necesita `openpyxl`, que el microservicio no usa:

```bash
venv/Scripts/python.exe -m pip install openpyxl==3.1.5
venv/Scripts/python.exe dataset_sintetico/generar_excel_ejemplo.py
```
