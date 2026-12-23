CREATE TABLE usuarios (
  id text PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL UNIQUE,          -- sempre minúsculo
  senha_hash text NOT NULL,
  papel text NOT NULL CHECK (papel IN ('organizador','participante')),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessoes (
  id text PRIMARY KEY,                 -- ses_ + 12 chars; valor do cookie
  usuario_id text NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criada_em timestamptz NOT NULL DEFAULT now()
);
