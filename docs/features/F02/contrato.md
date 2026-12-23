# Contrato F02 — Eventos, vitrine e página de gestão

## Pré-requisitos

- Shell: `bash` no WSL, no Linux ou no macOS. Git Bash não serve (`xargs -P`, sinais e caminhos se comportam diferente).
- O ambiente do contrato da F01, com o produto no ar no commit avaliado (`./scripts/up.sh`).
- Funções do PRD §12 carregadas e sessões abertas:
  `awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh && entrar_seed`

## Itens

### F02-C01 — Criar evento
```bash
E=$(novo_evento a "Show F02 $$" 2 100,00); echo "$E" | grep -cE '^evt_[a-z0-9]{12}$'
campo a "$E" status; campo a "$E" lotacao; campo a "$E" preco
gestao a "$E" | grep -c "Show F02 $$"; gestao a "$E" | grep -c 'Bar do Teste'
```
Esperado: `1`, `Status: Rascunho`, `Lotação: 2`, `Preço: R$ 100,00`, `≥1` e `≥1`.

### F02-C02 — Data no passado (criar e editar)
```bash
N0=$(sql "select count(*) from eventos")
form_evento a "$WEB/organizador/eventos" "Passado" "$(data_em_dias -1)" "Bar" 2 100
sql "select count(*) from eventos" | grep -c "^$N0$"
D0=$(sql "select inicia_em from eventos where id='$E'")
editar_evento a "$E" "Show F02 $$" 2 100,00 -1
[ "$(sql "select inicia_em from eventos where id='$E'")" = "$D0" ] && echo data-mantida
```
Esperado: uma linha começando com `422 ` e terminando em `|Data de início deve estar no futuro`, depois `1`, outra linha `422 …|Data de início deve estar no futuro` e `data-mantida`.

### F02-C03 — Validação de lotação, preço e campos
```bash
for l in 0 1,5 ""; do form_evento a "$WEB/organizador/eventos" "X" "$(data_em_dias 30)" "Bar" "$l" 100; done
for p in 0 -1 ""; do form_evento a "$WEB/organizador/eventos" "X" "$(data_em_dias 30)" "Bar" 2 "$p"; done
form_evento a "$WEB/organizador/eventos" "" "$(data_em_dias 30)" "Bar" 2 100
form_evento a "$WEB/organizador/eventos" "X" "$(data_em_dias 30)" "" 2 100
for p in 100 100,00 100.00; do I=$(novo_evento a "Preco $p" 2 "$p"); sql "select preco_centavos from eventos where id='$I'"; done
```
Esperado: 3 linhas `422 …|Lotação deve ser um número inteiro maior ou igual a 1`, 3 linhas `422 …|Preço deve ser maior que zero`, 2 linhas `422 …|Preencha todos os campos` e `10000` três vezes.

### F02-C04 — Rascunho fora da vitrine; publicado dentro
```bash
curl -s "$WEB/" | grep -c "Show F02 $$"
curl -s -o "$J/r.html" -w '%{http_code}\n' "$WEB/eventos/$E"; grep -c 'Evento não encontrado' "$J/r.html"
publicar a "$E"
curl -s "$WEB/" | grep -c "Show F02 $$"
curl -s "$WEB/" | grep "data-evento=\"$E\"" | grep -c 'R\$ 100,00'
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$E"
```
Esperado: `0`, `404`, `≥1`, `303|`, `1`, `1` e `200`.

### F02-C05 — Publicar muda o status
```bash
campo a "$E" status
publicar a "$E"
```
Esperado: `Status: Publicado` e `409|Evento já publicado`.

### F02-C06 — Edição: lotação e preço
```bash
editar_evento a "$E" "Show F02 $$" 3 100,00 | cut -c1-3
editar_evento a "$E" "Show F02 $$" 3 150,00 | cut -c1-3
campo a "$E" lotacao; campo a "$E" preco
rodar_gates; teste_passou F02-AC06; teste_falhou F02-AC06
```
Esperado: `303`, `303`, `Lotação: 3`, `Preço: R$ 150,00`, `exit=0`, `≥1` e `0`. A rejeição abaixo das vagas ocupadas com ingressos reais é verificada em X-F02-F03-02, no contrato da F03.

### F02-C07 — Página de gestão
```bash
R=$(novo_evento a "Rascunho C07 $$" 2 50)
como a -o "$J/r.html" -w '%{http_code}\n' "$WEB/organizador/eventos/$R"
grep -c "<form id=\"editar\"[^>]*action=\"/organizador/eventos/$R\"" "$J/r.html"
grep -c '<form id="publicar"' "$J/r.html"
gestao a "$E" | grep -c '<form id="publicar"'
```
Esperado: `200`, `1`, `1` e `0` (o evento publicado não tem botão Publicar).

### F02-C08 — Lista do organizador só com os próprios eventos
```bash
EB=$(novo_evento b "Evento de B $$" 1 20)
como a "$WEB/organizador/eventos" | grep -c "Show F02 $$"
como a "$WEB/organizador/eventos" | grep -c "Evento de B $$"
como b "$WEB/organizador/eventos" | grep -c "Evento de B $$"
como b "$WEB/organizador/eventos" | grep -c "Show F02 $$"
```
Esperado: `≥1`, `0`, `≥1` e `0`.

### F02-C09 — Outro organizador e ids estranhos recebem 404 sem dados
```bash
como b -o "$J/r.html" -w '%{http_code}\n' "$WEB/organizador/eventos/$E"
grep -c 'Evento não encontrado' "$J/r.html"; grep -cE "Show F02 $$|Bar do Teste|Lotação: |R\\$ 150,00" "$J/r.html"
editar_evento b "$E" "Hackeado" 99 1 | cut -c1-3; publicar b "$R" | cut -c1-3
campo a "$E" lotacao; campo a "$R" status; gestao a "$E" | grep -c Hackeado
for id in evt_naoexiste000 123 "abc'--" %20 ..%2F.. "$(printf 'x%.0s' $(seq 300))" %ZZ; do
  como a -o /dev/null -w '%{http_code} ' "$WEB/organizador/eventos/$id"; done; echo
```
Esperado: `404`, `≥1`, `0`, `404`, `404`, `Lotação: 3`, `Status: Rascunho`, `0` e `404` sete vezes, sem nenhum `500`.

### F02-C10 — Participante e visitante na URL de gestão
```bash
como p -o "$J/r.html" -w '%{http_code}\n' "$WEB/organizador/eventos/$E"; aviso_de "$J/r.html"; grep -c "Show F02 $$" "$J/r.html"
curl -s -o "$J/r.html" -w '%{http_code} %{redirect_url}\n' "$WEB/organizador/eventos/$E"; grep -c "Show F02 $$" "$J/r.html"
```
Esperado: `403`, `Acesso restrito a organizadores`, `0`, `303 http://localhost:3000/entrar` e `0`.

### F02-C11 — Evento cancelado (fixture) fora da vitrine
```bash
EC=$(novo_evento a "Cancelado F02 $$" 2 10); publicar a "$EC" >/dev/null
sql "update eventos set status='cancelado', cancelado_em=now() where id='$EC'"
curl -s "$WEB/" | grep -c "Cancelado F02 $$"
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$EC"
curl -s "$WEB/" | grep "data-evento=\"$E\"" | grep -cE '[0-9]{2}/[0-9]{2}/[0-9]{4} 20:00'
```
Esperado: `0`, `404` e `1` (data no formato `dd/mm/aaaa HH:mm`).

### F02-C12 — Testes da F02 nos gates
```bash
rodar_gates; for n in 01 02 03 04 05 06 07 08 09 10 11; do echo "F02-AC$n $(teste_passou F02-AC$n) $(teste_falhou F02-AC$n)"; done
```
Esperado: `exit=0`, e cada linha com o primeiro número ≥ 1 e o segundo `0`.

### F02-C13 — Contas da seed entre organizadores (cross F01→F02)
```bash
entrar_seed >/dev/null
EA=$(novo_evento a "Seed A $$" 1 10)
como a "$WEB/organizador/eventos" | grep -c "Seed A $$"; como b "$WEB/organizador/eventos" | grep -c "Seed A $$"
```
Esperado: `1` e `0`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F02-AC01 | F02-C01, F02-C12 |
| F02-AC02 | F02-C02, F02-C12 |
| F02-AC03 | F02-C03, F02-C12 |
| F02-AC04 | F02-C04, F02-C12 |
| F02-AC05 | F02-C04, F02-C05, F02-C12 |
| F02-AC06 | F02-C06, F02-C12 |
| F02-AC07 | F02-C07, F02-C12 |
| F02-AC08 | F02-C08, F02-C12 |
| F02-AC09 | F02-C09, F02-C12 |
| F02-AC10 | F02-C10, F02-C12 |
| F02-AC11 | F02-C11, F02-C12 |
| X-F01-F02-01 | F02-C13, F02-C08 |
| X-F01-F02-02 | F02-C10 |
