ALTER TABLE "auditoria_vencimiento_oferta"
ADD COLUMN IF NOT EXISTS "unidades_sin_vender" INTEGER;

ALTER TABLE "pedido"
ADD COLUMN IF NOT EXISTS "fecha_cancelacion" TIMESTAMP(0);

UPDATE "pedido"
SET "fecha_cancelacion" = "updatedAt"
WHERE "estado" = 'CANCELADO_POR_FALTA_RETIRO'
  AND "fecha_cancelacion" IS NULL;

CREATE INDEX IF NOT EXISTS "pedido_comercio_fecha_entrega_idx"
ON "pedido"("id_comercio", "fecha_entrega");

CREATE INDEX IF NOT EXISTS "pedido_comercio_fecha_cancelacion_idx"
ON "pedido"("id_comercio", "fecha_cancelacion");

CREATE INDEX IF NOT EXISTS "pagos_estado_payment_date_idx"
ON "pagos"("estado", "payment_date");
