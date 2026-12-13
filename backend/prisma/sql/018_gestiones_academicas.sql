-- ════════════════════════════════════════════════════════════════════
-- 018 — Gestiones académicas anuales e inscripciones por gestión
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; no borra ni modifica notas, casillas, asistencias,
-- predicciones, notificaciones ni cuentas):
--   gestiones_academicas: una fila por año escolar con su estado
--                         (PLANIFICADA → ACTIVA → FINALIZADA). Solo puede haber
--                         UNA gestión ACTIVA (índice único parcial). Una gestión
--                         FINALIZADA queda en solo lectura (lo controla el backend).
--                         Se registra 2026 como ACTIVA (la única gestión con datos).
--   inscripciones:        curso del estudiante EN CADA gestión y su resultado al
--                         cierre (CURSANDO, PROMOVIDO, REPROBADO, EGRESADO,
--                         RETIRADO). Así, al promocionar a 2027, las listas de 2026
--                         siguen mostrando a los estudiantes que cursaron 2026.
--                         Se inscribe a TODOS los estudiantes actuales en 2026 con
--                         su curso actual (estudiantes.gestion = 2026 en todos).
--                         Un trigger mantiene la inscripción al dar de alta a un
--                         estudiante o cambiarle el curso (cualquier origen).
--   predicciones_riesgo.gestion y notificaciones.gestion: gestión a la que
--                         pertenece cada registro (se completa con el año de su
--                         fecha: hoy todos son de 2026).
--   periodos_trimestrales, materias_programadas y jornadas_curso: clave foránea a
--                         la gestión (todas sus filas son de 2026).
--   auditoria_cambios:    la regla de entidades admite GESTION_ACADEMICA.
-- RLS activo y sin permisos para la API pública (igual que el resto de tablas).
-- Reversible con 018_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/018_gestiones_academicas.sql --schema prisma/schema.prisma
BEGIN;

CREATE TABLE IF NOT EXISTS "gestiones_academicas" (
  "anio"            INTEGER NOT NULL CHECK ("anio" BETWEEN 2000 AND 2100),
  "estado"          TEXT NOT NULL CHECK ("estado" IN ('PLANIFICADA', 'ACTIVA', 'FINALIZADA')),
  "gestionOrigen"   INTEGER,
  "creadoEn"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "creadaPorId"     TEXT,
  "activadaEn"      TIMESTAMP(3),
  "activadaPorId"   TEXT,
  "finalizadaEn"    TIMESTAMP(3),
  "finalizadaPorId" TEXT,
  CONSTRAINT "gestiones_academicas_pkey" PRIMARY KEY ("anio")
);
-- Una sola gestión ACTIVA a la vez
CREATE UNIQUE INDEX IF NOT EXISTS "gestiones_academicas_una_activa"
  ON "gestiones_academicas" ((true)) WHERE "estado" = 'ACTIVA';

INSERT INTO "gestiones_academicas" ("anio", "estado", "activadaEn")
VALUES (2026, 'ACTIVA', CURRENT_TIMESTAMP)
ON CONFLICT ("anio") DO NOTHING;

-- Por seguridad: toda gestión ya usada en el sistema debe existir (hoy solo 2026)
INSERT INTO "gestiones_academicas" ("anio", "estado")
SELECT DISTINCT g, 'FINALIZADA' FROM (
  SELECT "gestion" AS g FROM "materias_programadas"
  UNION SELECT "gestion" FROM "periodos_trimestrales"
  UNION SELECT "gestion" FROM "jornadas_curso"
  UNION SELECT "gestion" FROM "estudiantes"
) t
WHERE g IS NOT NULL
ON CONFLICT ("anio") DO NOTHING;

CREATE TABLE IF NOT EXISTS "inscripciones" (
  "id"              TEXT NOT NULL,
  "estudianteId"    TEXT NOT NULL,
  "gestion"         INTEGER NOT NULL,
  "cursoId"         TEXT NOT NULL,
  "estado"          TEXT NOT NULL DEFAULT 'CURSANDO'
                    CHECK ("estado" IN ('CURSANDO', 'PROMOVIDO', 'REPROBADO', 'EGRESADO', 'RETIRADO')),
  "origen"          TEXT NOT NULL DEFAULT 'INICIAL'
                    CHECK ("origen" IN ('INICIAL', 'REGISTRO', 'PROMOCION', 'REINSCRIPCION')),
  "areasReprobadas" INTEGER,
  "observacion"     TEXT,
  "creadoEn"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actualizadoEn"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inscripciones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inscripciones_estudianteId_fkey" FOREIGN KEY ("estudianteId") REFERENCES "estudiantes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "inscripciones_gestion_fkey" FOREIGN KEY ("gestion") REFERENCES "gestiones_academicas"("anio") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "inscripciones_cursoId_fkey" FOREIGN KEY ("cursoId") REFERENCES "cursos"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "inscripciones_estudianteId_gestion_key" ON "inscripciones"("estudianteId", "gestion");
CREATE INDEX IF NOT EXISTS "inscripciones_gestion_cursoId_idx" ON "inscripciones"("gestion", "cursoId");

-- Inscripción de cada estudiante actual en su gestión y curso actuales
INSERT INTO "inscripciones" ("id", "estudianteId", "gestion", "cursoId", "estado", "origen")
SELECT gen_random_uuid()::text, e."id", e."gestion", e."cursoId", 'CURSANDO', 'INICIAL'
FROM "estudiantes" e
ON CONFLICT ("estudianteId", "gestion") DO NOTHING;

-- Toda alta de estudiante (pantalla de Usuarios, importación, seeds o scripts) y
-- todo cambio de su curso dentro de la gestión crea o actualiza su inscripción en
-- esa gestión. Nunca modifica una inscripción ya cerrada (estado distinto de CURSANDO).
CREATE OR REPLACE FUNCTION "sincronizar_inscripcion_estudiante"() RETURNS trigger AS $$
BEGIN
  INSERT INTO "inscripciones" ("id", "estudianteId", "gestion", "cursoId", "estado", "origen")
  VALUES (gen_random_uuid()::text, NEW."id", NEW."gestion", NEW."cursoId", 'CURSANDO', 'REGISTRO')
  ON CONFLICT ("estudianteId", "gestion") DO UPDATE
    SET "cursoId" = EXCLUDED."cursoId", "actualizadoEn" = CURRENT_TIMESTAMP
    WHERE "inscripciones"."estado" = 'CURSANDO' AND "inscripciones"."cursoId" <> EXCLUDED."cursoId";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "estudiantes_sincronizar_inscripcion" ON "estudiantes";
CREATE TRIGGER "estudiantes_sincronizar_inscripcion"
  AFTER INSERT OR UPDATE OF "cursoId", "gestion" ON "estudiantes"
  FOR EACH ROW EXECUTE FUNCTION "sincronizar_inscripcion_estudiante"();

-- Gestión de cada predicción y de cada notificación (por el año de su fecha)
ALTER TABLE "predicciones_riesgo" ADD COLUMN IF NOT EXISTS "gestion" INTEGER;
UPDATE "predicciones_riesgo" SET "gestion" = EXTRACT(YEAR FROM "generadoEn")::int WHERE "gestion" IS NULL;
ALTER TABLE "predicciones_riesgo" ALTER COLUMN "gestion" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "predicciones_riesgo_gestion_estudianteId_idx" ON "predicciones_riesgo"("gestion", "estudianteId");

ALTER TABLE "notificaciones" ADD COLUMN IF NOT EXISTS "gestion" INTEGER;
UPDATE "notificaciones" SET "gestion" = EXTRACT(YEAR FROM "creadoEn")::int WHERE "gestion" IS NULL;
CREATE INDEX IF NOT EXISTS "notificaciones_gestion_idx" ON "notificaciones"("gestion");

-- Claves foráneas a la gestión (no cambian datos; impiden gestiones inexistentes)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'periodos_trimestrales_gestion_fkey') THEN
    ALTER TABLE "periodos_trimestrales" ADD CONSTRAINT "periodos_trimestrales_gestion_fkey"
      FOREIGN KEY ("gestion") REFERENCES "gestiones_academicas"("anio") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'materias_programadas_gestion_fkey') THEN
    ALTER TABLE "materias_programadas" ADD CONSTRAINT "materias_programadas_gestion_fkey"
      FOREIGN KEY ("gestion") REFERENCES "gestiones_academicas"("anio") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'jornadas_curso_gestion_fkey') THEN
    ALTER TABLE "jornadas_curso" ADD CONSTRAINT "jornadas_curso_gestion_fkey"
      FOREIGN KEY ("gestion") REFERENCES "gestiones_academicas"("anio") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "auditoria_cambios" DROP CONSTRAINT IF EXISTS "auditoria_cambios_entidad_check";
ALTER TABLE "auditoria_cambios" ADD CONSTRAINT "auditoria_cambios_entidad_check"
  CHECK ("entidad" IN ('CALIFICACION_CASILLA', 'AUTOEVALUACION', 'CASILLA', 'ASISTENCIA', 'PERIODO_TRIMESTRAL', 'CUENTA_USUARIO', 'CARGA_HORARIA', 'GESTION_ACADEMICA'));

ALTER TABLE public."gestiones_academicas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."inscripciones" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."gestiones_academicas" FROM anon, authenticated;
REVOKE ALL ON public."inscripciones" FROM anon, authenticated;

COMMIT;
