-- ════════════════════════════════════════════════════════════════════
-- 017 — Carga horaria docente
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA tablas y amplía una regla; no borra ni modifica datos):
--   parametros_carga:     por gestión, horas reglamentarias (72) y máximas (160)
--                         al mes, semanas por mes (4, de lunes a viernes) y la
--                         norma de referencia. Son CONFIGURABLES: los valores
--                         iniciales salen del DS 23968 y deben verificarse.
--   cargas_curriculares:  períodos por semana que recibe CADA PARALELO de un
--                         grado en una materia, por gestión. Se inicializa para
--                         2026 copiando materias.cargaHoraria en cada nivel
--                         habilitado (materias.cargaHoraria no cambia).
--   cargas_docentes:      designaciones del docente por gestión (ítem, interino,
--                         contrato u otro) con sus horas al mes autorizadas.
--                         Un cambio cierra la fila anterior (vigenteHasta), no la
--                         borra: queda el historial.
--   excepciones_carga:    máximo de horas autorizado por el Director para un
--                         docente, con motivo, documento y vigencia. Se anula
--                         (anuladaEn), nunca se borra.
--   auditoria_cambios:    la regla de entidades admite CARGA_HORARIA.
-- Un exceso de carga NO bloquea la asignación: el sistema solo avisa.
-- RLS activo y sin permisos para la API pública (igual que el resto de tablas).
-- Reversible con 017_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/017_carga_horaria.sql --schema prisma/schema.prisma
BEGIN;

CREATE TABLE IF NOT EXISTS "parametros_carga" (
  "gestion"             INTEGER NOT NULL,
  "horasReglamentarias" INTEGER NOT NULL DEFAULT 72 CHECK ("horasReglamentarias" BETWEEN 1 AND 400),
  "horasMaximas"        INTEGER NOT NULL DEFAULT 160 CHECK ("horasMaximas" BETWEEN 1 AND 400),
  "semanasPorMes"       INTEGER NOT NULL DEFAULT 4 CHECK ("semanasPorMes" BETWEEN 1 AND 5),
  "normaReferencia"     TEXT,
  "vigenciaVerificada"  BOOLEAN NOT NULL DEFAULT false,
  "observacion"         TEXT,
  "actualizadoPorId"    TEXT,
  "actualizadoEn"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "parametros_carga_pkey" PRIMARY KEY ("gestion"),
  CONSTRAINT "parametros_carga_maximo_check" CHECK ("horasMaximas" >= "horasReglamentarias")
);

CREATE TABLE IF NOT EXISTS "cargas_curriculares" (
  "id"              TEXT NOT NULL,
  "materiaId"       TEXT NOT NULL REFERENCES "materias"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "nivel"           INTEGER NOT NULL CHECK ("nivel" BETWEEN 1 AND 6),
  "gestion"         INTEGER NOT NULL,
  "periodosSemana"  INTEGER NOT NULL CHECK ("periodosSemana" BETWEEN 0 AND 40),
  "normaReferencia" TEXT,
  "actualizadoEn"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cargas_curriculares_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cargas_curriculares_materiaId_nivel_gestion_key"
  ON "cargas_curriculares"("materiaId", "nivel", "gestion");
CREATE INDEX IF NOT EXISTS "cargas_curriculares_gestion_idx" ON "cargas_curriculares"("gestion");

CREATE TABLE IF NOT EXISTS "cargas_docentes" (
  "id"           TEXT NOT NULL,
  "docenteId"    TEXT NOT NULL REFERENCES "docentes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "gestion"      INTEGER NOT NULL,
  "tipo"         TEXT NOT NULL CHECK ("tipo" IN ('ITEM', 'INTERINO', 'CONTRATO', 'OTRO')),
  "horasMes"     INTEGER NOT NULL CHECK ("horasMes" BETWEEN 1 AND 400),
  "numeroItem"   TEXT,
  "observacion"  TEXT,
  "vigenteDesde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "vigenteHasta" TIMESTAMP(3),
  "creadoPorId"  TEXT,
  CONSTRAINT "cargas_docentes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "cargas_docentes_docenteId_gestion_idx" ON "cargas_docentes"("docenteId", "gestion");

CREATE TABLE IF NOT EXISTS "excepciones_carga" (
  "id"              TEXT NOT NULL,
  "docenteId"       TEXT NOT NULL REFERENCES "docentes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "gestion"         INTEGER NOT NULL,
  "horasMaximas"    INTEGER NOT NULL CHECK ("horasMaximas" BETWEEN 1 AND 400),
  "motivo"          TEXT NOT NULL,
  "documento"       TEXT,
  "desde"           DATE NOT NULL,
  "hasta"           DATE NOT NULL,
  "autorizadoPorId" TEXT NOT NULL,
  "creadoEn"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "anuladaEn"       TIMESTAMP(3),
  "anuladaPorId"    TEXT,
  CONSTRAINT "excepciones_carga_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "excepciones_carga_fechas_check" CHECK ("hasta" >= "desde")
);
CREATE INDEX IF NOT EXISTS "excepciones_carga_docenteId_gestion_idx" ON "excepciones_carga"("docenteId", "gestion");

-- Valores iniciales 2026 (configurables en Ajustes → Carga horaria)
INSERT INTO "parametros_carga" ("gestion", "horasReglamentarias", "horasMaximas", "semanasPorMes", "normaReferencia", "vigenciaVerificada", "observacion")
VALUES (2026, 72, 160, 4, 'DS 23968 (72 h/mes reglamentarias, hasta 160 h/mes)', false,
        'Valores iniciales: confirmar su vigencia y aplicabilidad. 1 período (40 o 35 min) = 1 hora pedagógica; mes = 4 semanas de lunes a viernes.')
ON CONFLICT ("gestion") DO NOTHING;

INSERT INTO "cargas_curriculares" ("id", "materiaId", "nivel", "gestion", "periodosSemana", "normaReferencia")
SELECT gen_random_uuid()::text, m."id", n.nivel, 2026, m."cargaHoraria", 'Carga horaria de Materias (valor inicial)'
FROM "materias" m
CROSS JOIN LATERAL unnest(CASE WHEN cardinality(m."niveles") > 0 THEN m."niveles" ELSE ARRAY[m."nivel"] END) AS n(nivel)
WHERE n.nivel BETWEEN 1 AND 6
ON CONFLICT ("materiaId", "nivel", "gestion") DO NOTHING;

ALTER TABLE "auditoria_cambios" DROP CONSTRAINT IF EXISTS "auditoria_cambios_entidad_check";
ALTER TABLE "auditoria_cambios" ADD CONSTRAINT "auditoria_cambios_entidad_check"
  CHECK ("entidad" IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION', 'CASILLA', 'ASISTENCIA', 'PERIODO_TRIMESTRAL', 'CUENTA_USUARIO', 'CARGA_HORARIA'));

ALTER TABLE public."parametros_carga" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."cargas_curriculares" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."cargas_docentes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."excepciones_carga" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."parametros_carga" FROM anon, authenticated;
REVOKE ALL ON public."cargas_curriculares" FROM anon, authenticated;
REVOKE ALL ON public."cargas_docentes" FROM anon, authenticated;
REVOKE ALL ON public."excepciones_carga" FROM anon, authenticated;

COMMIT;
