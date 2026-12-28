# Contrato F04 — API de parceiros

## Pré-requisitos

- Shell: `bash` no WSL, no Linux ou no macOS. Git Bash não serve (`xargs -P`, sinais e caminhos se comportam diferente).
- Produto no ar no commit avaliado, no modo padrão (`./scripts/up.sh`; num worktree, com o `CATRACA_PORTA`/`CATRACA_PROJETO` dele exportados **antes** de carregar as funções).
- Funções do PRD §12 carregadas e sessões abertas:
  `awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh && entrar_seed`
- Evento de apoio: `E=$(novo_evento a "API F04 $$" 30 100,00); publicar a "$E"`.

## Itens

### F04-C01 — Listagem: campos e filtro
```bash
api "$API/api/partner/events" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const a=JSON.parse(s);const ok=Array.isArray(a)&&a.length>0&&a.every(e=>JSON.stringify(Object.keys(e).sort())===JSON.stringify(["availableSeats","id","name","priceCents","startsAt"])&&Number.isInteger(e.priceCents)&&Number.isInteger(e.availableSeats)&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d-03:00$/.test(e.startsAt));console.log(ok?"ok "+a.length:"falha")})'
assentos "$E"
api -s -o /dev/null -w '%{http_code} %{content_type}\n' "$API/api/partner/events"
ER=$(novo_evento a "Rascunho F04 $$" 2 10); assentos "$ER"
```
Esperado: `ok N`, `30`, `200 application/json; charset=utf-8` e `ausente`.

### F04-C02 — 401 antes de tudo
```bash
for u in "/api/partner/events" "/api/partner/tickets/tkt_naoexiste000"; do
  curl -s -w ' %{http_code}\n' "$API$u"; curl -s -w ' %{http_code}\n' -H 'X-Api-Key: errada' "$API$u"; done
curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' "$API/api/partner/events/$E/purchases"
curl -s -w ' %{http_code}\n' -X POST -H 'X-Api-Key: errada' -H 'Content-Type: application/json' -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' "$API/api/partner/events/$E/purchases"
curl -s -w ' %{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{' "$API/api/partner/events/evt_naoexiste000/purchases"
```
Esperado: 7 linhas `{"error":"unauthorized"} 401`.

### F04-C03 — Compra 202 sem esperar o gateway
```bash
comprar_api "$E" 4000000000000003
node -e 'const r=require(process.argv[1]);console.log(JSON.stringify(Object.keys(r).sort()), /^tkt_[a-z0-9]{12}$/.test(r.ticketId), /^[A-HJ-NP-Y2-9]{8}$/.test(r.code), r.status)' "$J/api.json"
```
Esperado: `202 <segundos> {…}` com segundos < 1.0, depois `["code","status","ticketId"] true true pending`.

### F04-C04 — 422 para todo corpo inválido, nunca 400 ou 415
```bash
U="$API/api/partner/events/evt_naoexiste000/purchases"; H='Content-Type: application/json'
api -w ' %{http_code}\n' -X POST "$U"
api -w ' %{http_code}\n' -X POST -H "$H" "$U"
api -w ' %{http_code}\n' -X POST -H "$H" -d '{' "$U"
api -w ' %{http_code}\n' -X POST -H 'Content-Type: text/plain' -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' "$U"
for b in '[]' 'null' '{"cardNumber":"4000000000000001"}' '{"buyerEmail":"x","cardNumber":"4000000000000001"}' '{"buyerEmail":"a@example.com"}' '{"buyerEmail":"a@example.com","cardNumber":"123"}' '{"buyerEmail":"a@example.com","cardNumber":"40000000000000011"}' '{"buyerEmail":"a@example.com","cardNumber":"4000abcd00000001"}' '{"buyerEmail":"a@example.com","cardNumber":4000000000000001}'; do
  api -w ' %{http_code}\n' -X POST -H "$H" -d "$b" "$U"; done
```
Esperado: 13 linhas `{"error":"invalid_request"} 422`.

### F04-C05 — 404 event_not_available
```bash
B='{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}'; H='Content-Type: application/json'
EC=$(novo_evento a "Cancelado F04 $$" 2 10); publicar a "$EC" >/dev/null; sql "update eventos set status='cancelado', cancelado_em=now() where id='$EC'"
for id in evt_naoexiste000 "$ER" "$EC" 123 "abc'--" %20 ..%2F.. "$(printf 'x%.0s' $(seq 300))" %ZZ; do
  api -w ' %{http_code}\n' -X POST -H "$H" -d "$B" "$API/api/partner/events/$id/purchases"; done
```
Esperado: 9 linhas `{"error":"event_not_available"} 404`.

### F04-C06 — 409 sold_out sem criar ingresso
```bash
E1=$(novo_evento a "Lot1 F04 $$" 1 10); publicar a "$E1" >/dev/null; comprar_api "$E1" 4000000000000001 >/dev/null
N0=$(sql "select count(*) from ingressos")
comprar_api "$E1" 4000000000000001
[ "$(sql "select count(*) from ingressos")" = "$N0" ] && echo contagem-igual
```
Esperado: `409 <s> {"error":"sold_out"}` e `contagem-igual`.

### F04-C07 — Consulta de ingresso
```bash
comprar_api "$E" 4000000000000001 >/dev/null; T=$(node -p 'require(process.argv[1]).ticketId' "$J/api.json")
ticket "$T"; sleep 5; ticket "$T"
```
Esperado: `{"ticketId":"<T>","code":"<8>","eventId":"<E>","status":"pending","checkedIn":false}` e depois o mesmo com `"status":"confirmed"`, nessa ordem de chaves.

### F04-C08 — 404 ticket_not_found
```bash
for id in tkt_naoexiste000 123 "abc'--" %20 ..%2F.. "$(printf 'x%.0s' $(seq 300))" %ZZ; do api -w ' %{http_code}\n' "$API/api/partner/tickets/$id"; done
```
Esperado: 7 linhas `{"error":"ticket_not_found"} 404`.

### F04-C09 — Rajada do passo 15, 10 vezes
```bash
for r in $(seq 10); do X=$(novo_evento a "Rajada F04 $r $$" 5 10); publicar a "$X" >/dev/null; echo "rodada $r:"; rajada_api "$X"; done
rodar_gates; teste_passou F04-AC09; teste_falhou F04-AC09
```
Esperado: cada rodada com exatamente `5 202` e `25 409`; depois `exit=0`, `≥1` e `0`.

### F04-C10 — Cartão nunca salvo nem logado
```bash
docker compose -p "$P" exec -T db pg_dump -U catraca catraca | grep -c 4000000000000001
docker compose -p "$P" logs app | grep -c 4000000000000001
```
Esperado: `0` e `0`.

### F04-C11 — Compra pela API não entra em Meus ingressos
```bash
comprar_api "$E" 4000000000000001 participante@example.com >/dev/null; T=$(node -p 'require(process.argv[1]).ticketId' "$J/api.json")
meus p | grep -c "^$T|"
sql "select comprador_id is null from ingressos where id='$T'"
```
Esperado: `0` e `t`.

### F04-C12 — Publicação e preço chegam na API (cross F02→F04)
```bash
EX=$(novo_evento a "Pub F04 $$" 2 100,00); assentos "$EX"
publicar a "$EX" >/dev/null
api "$API/api/partner/events" | grep -o "{[^}]*\"id\":\"$EX\"[^}]*}"
editar_evento a "$EX" "Pub F04 $$" 2 150,00 | cut -c1-3
api "$API/api/partner/events" | grep -o "{[^}]*\"id\":\"$EX\"[^}]*}" | grep -o '"priceCents":[0-9]*'
```
Esperado: `ausente`, um objeto com `"priceCents":10000` e `"availableSeats":2`, `303` e `"priceCents":15000`.

### F04-C13 — Rascunho não vende pela API (cross F02→F04)
```bash
comprar_api "$ER" 4000000000000001
```
Esperado: `404 <s> {"error":"event_not_available"}`.

### F04-C14 — Vitrine e API dividem a lotação (cross F03→F04)
```bash
E2=$(novo_evento a "Divide F04 $$" 2 10); publicar a "$E2" >/dev/null
comprar_vitrine p "$E2" 4000000000000001 >/dev/null
comprar_api "$E2" 4000000000000004; T2=$(node -p 'require(process.argv[1]).ticketId' "$J/api.json"); T2_EM=$(date +%s)
assentos "$E2"; curl -s "$WEB/eventos/$E2" | grep -c 'Ingressos esgotados'
comprar_api "$E2" 4000000000000001
```
Esperado: `202 …`, `0`, `1` e `409 <s> {"error":"sold_out"}`.

### F04-C15 — O gateway responde para ingresso da API (cross F03→F04)
Rode logo depois de C14 (usa `T2` e `T2_EM`).
```bash
sleep $(( 29 - ($(date +%s) - T2_EM) )); ticket "$T2" | grep -o '"status":"[a-z]*"'
sleep $(( 46 - ($(date +%s) - T2_EM) )); ticket "$T2" | grep -o '"status":"[a-z]*"'; assentos "$E2"
```
Esperado: `"status":"pending"` antes de 30 s da compra, depois `"status":"declined"` passados 45 s, e `1`.

### F04-C16 — Ingresso da vitrine consultado pela API (cross F03→F04)
```bash
L=$(meus p | head -1); T=$(echo "$L" | cut -d'|' -f1); C=$(echo "$L" | cut -d'|' -f4); R=$(echo "$L" | cut -d'|' -f3)
ticket "$T" | grep -c "\"code\":\"$C\""; echo "$R"; ticket "$T" | grep -o '"status":"[a-z]*"'
```
Esperado: `1`, e um rótulo e um status que se correspondem (pendente→pending, confirmado→confirmed, recusado→declined, cancelado→cancelled, estornado→refunded).

### F04-C17 — Vitrine e API simultâneas na mesma lotação (cross F03→F04)
```bash
for r in 1 2 3; do X=$(novo_evento a "Misto F04 $r $$" 5 10); publicar a "$X" >/dev/null
  rajada_api "$X" 15 > "$J/a.txt" & A=$!; rajada_vitrine p "$X" 15 > "$J/v.txt"; wait $A
  cat "$J/a.txt" "$J/v.txt"; sql "select count(*) from ingressos where evento_id='$X' and status in ('pending','confirmed')"; done
rodar_gates; teste_passou X-F03-F04-04; teste_falhou X-F03-F04-04
```
Esperado: em cada rodada, a soma de `202` e `303` é 5, a de `409` é 25, e a contagem é `5`; depois `exit=0`, `≥1` e `0`.

### F04-C18 — Testes da F04 nos gates
```bash
rodar_gates; for n in 01 02 03 04 05 06 07 08 09 10 11; do echo "F04-AC$n $(teste_passou F04-AC$n) $(teste_falhou F04-AC$n)"; done
```
Esperado: `exit=0`, e cada linha com o primeiro número ≥ 1 e o segundo `0`.

### F04-C19 — ID longo não chega ao 414 do framework
```bash
B='{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}'; H='Content-Type: application/json'
for n in 2049 15000; do L=$(printf 'x%.0s' $(seq $n))
  curl -s -w ' %{http_code}\n' "$API/api/partner/tickets/$L"
  curl -s -w ' %{http_code}\n' -X POST -H "$H" -d "$B" "$API/api/partner/events/$L/purchases"
  api -w ' %{http_code}\n' "$API/api/partner/tickets/$L"
  api -w ' %{http_code}\n' -X POST -H "$H" -d "$B" "$API/api/partner/events/$L/purchases"; done
```
Esperado: para cada tamanho, 2 linhas `{"error":"unauthorized"} 401`, depois `{"error":"ticket_not_found"} 404` e `{"error":"event_not_available"} 404`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F04-AC01 | F04-C01, F04-C18 |
| F04-AC02 | F04-C02, F04-C18, F04-C19 |
| F04-AC03 | F04-C03, F04-C18 |
| F04-AC04 | F04-C04, F04-C18 |
| F04-AC05 | F04-C05, F04-C18, F04-C19 |
| F04-AC06 | F04-C06, F04-C18 |
| F04-AC07 | F04-C07, F04-C18 |
| F04-AC08 | F04-C08, F04-C18, F04-C19 |
| F04-AC09 | F04-C09 |
| F04-AC10 | F04-C10, F04-C18 |
| F04-AC11 | F04-C11, F04-C18 |
| X-F02-F04-01 | F04-C12 |
| X-F02-F04-02 | F04-C13 |
| X-F03-F04-01 | F04-C14 |
| X-F03-F04-02 | F04-C15 |
| X-F03-F04-03 | F04-C16 |
| X-F03-F04-04 | F04-C17 |
