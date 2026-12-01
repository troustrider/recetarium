-- Cola de peticiones al chef. Cualquier miembro pide una receta en texto libre;
-- el chef la procesa fuera de la app y deja la propuesta ya validada. Nada entra
-- en `recetas` hasta que alguien del hogar la aprueba desde la app.
CREATE TABLE IF NOT EXISTS peticiones (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hogar_id      UUID NOT NULL REFERENCES hogares(id) ON DELETE CASCADE,
  usuario_id    UUID REFERENCES usuarios(id) ON DELETE SET NULL,
  texto         TEXT NOT NULL CHECK (length(btrim(texto)) BETWEEN 3 AND 1000),
  estado        TEXT NOT NULL DEFAULT 'pendiente'
                CHECK (estado IN ('pendiente', 'propuesta', 'aprobada', 'descartada')),
  propuesta     JSONB,
  nota          TEXT,
  receta_ids    UUID[],
  creada_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (estado <> 'propuesta' OR jsonb_typeof(propuesta) = 'array')
);

CREATE INDEX IF NOT EXISTS peticiones_hogar_idx ON peticiones (hogar_id, creada_en DESC);
CREATE INDEX IF NOT EXISTS peticiones_pendientes_idx ON peticiones (creada_en) WHERE estado = 'pendiente';
