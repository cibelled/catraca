# Contrato F05 — Cancelamento de evento

## Pré-requisitos

- Shell: `bash` no WSL, no Linux ou no macOS. Git Bash não serve (`xargs -P`, sinais e caminhos se comportam diferente).
- Produto no ar no commit avaliado, no modo padrão (`./scripts/up.sh`; num worktree, com o `CATRACA_PORTA`/`CATRACA_PROJETO` dele exportados **antes** de carregar as funções).
- Funções do PRD §12 carregadas e sessões abertas:
  `awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh && entrar_seed`
- Esta feature não depende da API de parceiros: todas as compras são pela vitrine (participante `p`).

## Itens

### F05-C01 — Cancelar tira o evento da vitrine
```bash
E=$(novo_evento a "Cancela F05 $$" 10 50); publicar a "$E"
cancelar a "$E"
campo a "$E" status
curl -s "$WEB/" | grep -c "Cancela F05 $$"
curl -s -o /dev/null -w '%{http_code}\n' "$WEB/eventos/$E"
```
Esperado: `303|`, `303|`, `Status: Cancelado`, `0` e `404`.

### F05-C02 — Confirmados viram estornados e pendentes viram cancelados em até 10 s
```bash
E2=$(novo_evento a "Status F05 $$" 10 50); publicar a "$E2" >/dev/null
comprar_vitrine p "$E2" 4000000000000001 >/dev/null; TC=$(ultimo_ingresso "$E2" | cut -d'|' -f1)
comprar_vitrine p "$E2" 4000000000000002 >/dev/null; TD=$(ultimo_ingresso "$E2" | cut -d'|' -f1)
esperar_status "$TC" confirmed 6; esperar_status "$TD" declined 6
comprar_vitrine p "$E2" 4000000000000003 >/dev/null; TP=$(ultimo_ingresso "$E2" | cut -d'|' -f1)
cancelar a "$E2"
esperar_status "$TC" refunded 10; esperar_status "$TP" cancelled 10; status_de "$TD"
sql "select max(extract(epoch from i.atualizado_em - e.cancelado_em))::numeric(6,2) from ingressos i join eventos e on e.id=i.evento_id where e.id='$E2' and i.status in ('refunded','cancelled')"
```
Esperado: `ok`, `ok`, `303|`, `ok`, `ok`, `declined` e um número ≤ 10.00.

### F05-C03 — Resposta atrasada do gateway não muda o cancelado
```bash
E3=$(novo_evento a "Atraso F05 $$" 10 50); publicar a "$E3" >/dev/null
comprar_vitrine p "$E3" 4000000000000003 >/dev/null; T3=$(ultimo_ingresso "$E3" | cut -d'|' -f1)
comprar_vitrine p "$E3" 4000000000000004 >/dev/null; T4=$(ultimo_ingresso "$E3" | cut -d'|' -f1); T0=$(date +%s)
cancelar a "$E3" >/dev/null
sleep $(( 46 - ($(date +%s) - T0) )); status_de "$T3"; status_de "$T4"
sql "select count(*) from respostas_gateway where ingresso_id in ('$T3','$T4') and processada_em is not null"
```
Esperado: `cancelled`, `cancelled` e `2` (o gateway respondeu e foi ignorado).

### F05-C04 — Evento cancelado não se edita, não se republica, não se recancela
```bash
gestao a "$E" | grep -cE '<form id="(editar|publicar|cancelar)"'
editar_evento a "$E" "Mudou $$" 99 1
campo a "$E" lotacao; gestao a "$E" | grep -c "Mudou $$"
publicar a "$E"; cancelar a "$E"
```
Esperado: `0`, `409 …|Evento cancelado não pode ser editado`, `Lotação: 10`, `0`, `409|Evento cancelado não pode ser publicado` e `409|Evento já cancelado`.

### F05-C05 — Evento cancelado não vende
```bash
comprar_vitrine p "$E" 4000000000000001
sql "select count(*) from ingressos where evento_id='$E'"
rodar_gates; teste_passou F05-AC05; teste_falhou F05-AC05
```
Esperado: `404 …|Evento não encontrado`, `0`, `exit=0`, `≥1` e `0`.

### F05-C06 — Cancelar a partir de uma página aberta antes das últimas compras
```bash
E6=$(novo_evento a "Aberta F05 $$" 10 50); publicar a "$E6" >/dev/null
gestao a "$E6" > "$J/pagina-aberta.html"
ACAO=$(grep -o '<form id="cancelar"[^>]*action="[^"]*"' "$J/pagina-aberta.html" | sed 's/.*action="//;s/"$//'); echo "$ACAO"
comprar_vitrine p "$E6" 4000000000000001 >/dev/null; N1=$(ultimo_ingresso "$E6" | cut -d'|' -f1)
comprar_vitrine p "$E6" 4000000000000003 >/dev/null; N2=$(ultimo_ingresso "$E6" | cut -d'|' -f1)
esperar_status "$N1" confirmed 6
como a -o /dev/null -w '%{http_code}\n' -d '' "$WEB$ACAO"
campo a "$E6" status; status_de "$N1"; status_de "$N2"
```
Esperado: `/organizador/eventos/<E6>/cancelar`, `ok`, `303`, `Status: Cancelado`, `refunded` e `cancelled`.

### F05-C07 — Rascunho não se cancela
```bash
ER=$(novo_evento a "Rascunho F05 $$" 5 10)
gestao a "$ER" | grep -c '<form id="cancelar"'
cancelar a "$ER"; campo a "$ER" status
```
Esperado: `0`, `409|Só evento publicado pode ser cancelado` e `Status: Rascunho`.

### F05-C08 — Cancelamento no meio de uma rajada
```bash
for r in 1 2 3; do X=$(novo_evento a "RajadaCancel F05 $r $$" 30 10); publicar a "$X" >/dev/null
  rajada_vitrine p "$X" 30 > "$J/rajada.txt" & R=$!; sleep 0.1; cancelar a "$X"; wait $R
  cat "$J/rajada.txt"; sleep 5
  sql "select count(*) from ingressos where evento_id='$X' and status in ('pending','confirmed')"; done
docker compose -p "$P" logs app | grep -ciE '40P01|deadlock'
rodar_gates; teste_passou F05-AC08; teste_falhou F05-AC08
```
Esperado: em cada rodada `303|`, a rajada só com `303` e `404` (nenhum `500`), e a contagem `0`; depois `0`, `exit=0`, `≥1` e `0`.

### F05-C09 — Outro organizador não cancela
```bash
E9=$(novo_evento a "Alheio F05 $$" 5 10); publicar a "$E9" >/dev/null
cancelar b "$E9"; campo a "$E9" status
```
Esperado: `404|Evento não encontrado` e `Status: Publicado`.

### F05-C10 — Cancelamento pela página de gestão (cross F02→F05)
```bash
E10=$(novo_evento a "Gestao F05 $$" 5 10); publicar a "$E10" >/dev/null
gestao a "$E10" | grep -c '<form id="cancelar"'
cancelar a "$E10"; campo a "$E10" status
gestao a "$E10" | grep -c '<form id="editar"'; curl -s "$WEB/" | grep -c "Gestao F05 $$"
```
Esperado: `1`, `303|`, `Status: Cancelado`, `0` e `0`.

### F05-C11 — O participante vê estornado e cancelado (cross F03→F05)
```bash
E11=$(novo_evento a "Meus F05 $$" 5 10); publicar a "$E11" >/dev/null
comprar_vitrine p "$E11" 4000000000000001 >/dev/null; A1=$(ultimo_ingresso "$E11" | cut -d'|' -f1); esperar_status "$A1" confirmed 6
comprar_vitrine p "$E11" 4000000000000003 >/dev/null; A3=$(ultimo_ingresso "$E11" | cut -d'|' -f1); T0=$(date +%s)
cancelar a "$E11" >/dev/null; sleep 10
meus p | grep -E "^($A1|$A3)\|" | cut -d'|' -f1,3
sleep $(( 46 - ($(date +%s) - T0) )); meus p | grep -E "^($A1|$A3)\|" | cut -d'|' -f1,3
```
Esperado: `ok`, depois `A1|estornado` e `A3|cancelado` (ordem livre), e de novo `A1|estornado` e `A3|cancelado` aos 46 s.

### F05-C12 — Corrida entre aprovação do gateway e cancelamento (cross F03→F05)
```bash
for r in $(seq 5); do X=$(novo_evento a "Corrida F05 $r $$" 5 10); publicar a "$X" >/dev/null
  comprar_vitrine p "$X" 4000000000000001 >/dev/null; T=$(ultimo_ingresso "$X" | cut -d'|' -f1)
  sleep "$(node -p '(1.8+Math.random()*2.4).toFixed(2)')"; cancelar a "$X" >/dev/null; sleep 5; status_de "$T"; done | sort | uniq -c
rodar_gates; teste_passou X-F03-F05-02; teste_falhou X-F03-F05-02
```
Esperado: só linhas `refunded` e/ou `cancelled`, somando 5, sem `confirmed` nem `pending`; depois `exit=0`, `≥1` e `0`. As 20 rodadas do critério são as do teste `X-F03-F05-02` nos gates. O cancelamento sai sorteado entre 1,8 e 4,2 s depois da compra, na mesma faixa da aprovação (2 a 4 s), para que as duas se cruzem.

### F05-C13 — Testes da F05 nos gates
```bash
rodar_gates; for n in 01 02 03 04 05 06 07 08 09; do echo "F05-AC$n $(teste_passou F05-AC$n) $(teste_falhou F05-AC$n)"; done
```
Esperado: `exit=0`, e cada linha com o primeiro número ≥ 1 e o segundo `0`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F05-AC01 | F05-C01, F05-C13 |
| F05-AC02 | F05-C02, F05-C13 |
| F05-AC03 | F05-C03, F05-C13 |
| F05-AC04 | F05-C04, F05-C13 |
| F05-AC05 | F05-C05 |
| F05-AC06 | F05-C06, F05-C13 |
| F05-AC07 | F05-C07, F05-C13 |
| F05-AC08 | F05-C08 |
| F05-AC09 | F05-C09, F05-C13 |
| X-F02-F05-01 | F05-C10 |
| X-F03-F05-01 | F05-C11 |
| X-F03-F05-02 | F05-C12 |
