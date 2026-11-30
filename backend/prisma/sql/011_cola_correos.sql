-- ════════════════════════════════════════════════════════════════════
-- 011 — Cola persistente de correos, límite diario y marca «NP»
-- ════════════════════════════════════════════════════════════════════
-- Qué hace (SOLO AGREGA; no borra ni modifica datos existentes):
--   1. Nuevos tipos de notificación: inasistencia (resumen diario), corrección
--      de asistencia, actividad no presentada, bajo rendimiento, seguimiento de
--      mitad y de fin de trimestre, y correo de prueba.
--   2. notificaciones: columnas para la cola (asunto, clave de idempotencia,
--      datos, fecha de creación, de programación y de reprogramación, intentos,
--      último error, cancelación, destino real en modo prueba).
--      «estudianteId» y «enviadoEn» pasan a aceptar vacío (el correo de prueba no
--      tiene estudiante y un correo en cola aún no se envió). Las filas antiguas
--      conservan sus valores; «creadoEn» se completa con su «enviadoEn».
--   3. correo_envios: cada correo aceptado por Gmail (contador persistente del
--      límite diario en ventana móvil de 24 h).
--   4. correo_estado: una fila con la suspensión temporal de envíos (cuando
--      Gmail rechaza por límite o credenciales).
--   5. calificaciones_casilla.noPresentado: marca «NP» (cuenta como 0).
--   RLS activo y sin permisos para anon/authenticated en las tablas nuevas.
--
-- Reversible con 011_revertir.sql.
-- Aplicar (NUNCA con `prisma migrate dev`: la BD se creó con db push):
--   npx prisma db execute --file prisma/sql/011_cola_correos.sql --schema prisma/schema.prisma

-- Los valores nuevos de un ENUM se agregan fuera de la transacción
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'INASISTENCIA';
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'CORRECCION_ASISTENCIA';
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'TAREA_NO_PRESENTADA';
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'BAJO_RENDIMIENTO';
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'SEGUIMIENTO_MITAD';
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'SEGUIMIENTO_FIN';
ALTER TYPE "TipoNotificacion" ADD VALUE IF NOT EXISTS 'PRUEBA';

BEGIN;

ALTER TABLE "notificaciones" ALTER COLUMN "estudianteId" DROP NOT NULL;
ALTER TABLE "notificaciones" ALTER COLUMN "enviadoEn" DROP NOT NULL;
ALTER TABLE "notificaciones" ALTER COLUMN "enviadoEn" DROP DEFAULT;
ALTER TABLE "notificaciones"
  ADD COLUMN IF NOT EXISTS "asunto"          TEXT,
  ADD COLUMN IF NOT EXISTS "clave"           TEXT,
  ADD COLUMN IF NOT EXISTS "datos"           JSONB,
  ADD COLUMN IF NOT EXISTS "creadoEn"        TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "programadoPara"  TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "reprogramadoEn"  TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "procesandoDesde" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "intentos"        INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "ultimoError"     TEXT,
  ADD COLUMN IF NOT EXISTS "canceladoEn"     TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "destinoReal"     TEXT;
-- Filas existentes: se crearon cuando se enviaron (o fallaron)
UPDATE "notificaciones" SET "creadoEn" = "enviadoEn" WHERE "creadoEn" IS NULL;
UPDATE "notificaciones" SET "programadoPara" = "enviadoEn" WHERE "programadoPara" IS NULL;
ALTER TABLE "notificaciones" ALTER COLUMN "creadoEn" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "notificaciones" ALTER COLUMN "creadoEn" SET NOT NULL;
ALTER TABLE "notificaciones" ALTER COLUMN "programadoPara" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "notificaciones" ALTER COLUMN "programadoPara" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "notificaciones_clave_key" ON "notificaciones"("clave");
CREATE INDEX IF NOT EXISTS "notificaciones_cola_idx" ON "notificaciones"("estadoEnvio", "programadoPara");
CREATE INDEX IF NOT EXISTS "notificaciones_estudiante_tipo_idx" ON "notificaciones"("estudianteId", "tipo");

CREATE TABLE IF NOT EXISTS "correo_envios" (
  "id"             BIGSERIAL PRIMARY KEY,
  "enviadoEn"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notificacionId" TEXT,
  "incierto"       BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS "correo_envios_enviadoEn_idx" ON "correo_envios"("enviadoEn");

CREATE TABLE IF NOT EXISTS "correo_estado" (
  "id"              INTEGER PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  "suspendidoHasta" TIMESTAMP(3),
  "motivo"          TEXT,
  "actualizadoEn"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "correo_estado" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "calificaciones_casilla" ADD COLUMN IF NOT EXISTS "noPresentado" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public."correo_envios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."correo_estado" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."correo_envios" FROM anon, authenticated;
REVOKE ALL ON public."correo_estado" FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public."correo_envios_id_seq" FROM anon, authenticated;

COMMIT;
