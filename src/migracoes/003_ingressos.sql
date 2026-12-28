CREATE TABLE ingressos (
  id text PRIMARY KEY,
  evento_id text NOT NULL REFERENCES eventos(id),
  codigo char(8) NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending','confirmed','declined','cancelled','refunded')),
  canal text NOT NULL CHECK (canal IN ('vitrine','api')),
  comprador_id text REFERENCES usuarios(id),
  comprador_email text NOT NULL,
  preco_centavos integer NOT NULL CHECK (preco_centavos > 0),
  cartao_final char(4) NOT NULL,       -- só os 4 últimos dígitos; o número completo nunca é gravado
  check_in_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ingressos_evento_status ON ingressos (evento_id, status);
CREATE INDEX ingressos_comprador ON ingressos (comprador_id);

CREATE TABLE respostas_gateway (
  ingresso_id text PRIMARY KEY REFERENCES ingressos(id),
  aprovado boolean NOT NULL,
  responder_em timestamptz NOT NULL,
  processada_em timestamptz
);
CREATE INDEX respostas_pendentes ON respostas_gateway (responder_em) WHERE processada_em IS NULL;
