CREATE TABLE eventos (
  id text PRIMARY KEY,
  organizador_id text NOT NULL REFERENCES usuarios(id),
  nome text NOT NULL,
  inicia_em timestamptz NOT NULL,
  local text NOT NULL,
  lotacao integer NOT NULL CHECK (lotacao >= 1),
  preco_centavos integer NOT NULL CHECK (preco_centavos > 0),
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','publicado','cancelado')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  publicado_em timestamptz,
  cancelado_em timestamptz
);
CREATE INDEX eventos_organizador ON eventos (organizador_id);
CREATE INDEX eventos_vitrine ON eventos (status, inicia_em);
