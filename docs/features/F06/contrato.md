# Contrato F06 — Check-in e painel

## Pré-requisitos

- Shell: `bash` no WSL, no Linux ou no macOS. Git Bash não serve (`xargs -P`, sinais e caminhos se comportam diferente).
- Produto no ar no commit avaliado, no modo padrão (`./scripts/up.sh`), com F01 a F05 já integradas.
- Funções do PRD §12 carregadas e sessões abertas:
  `awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh && entrar_seed`
- Função local deste contrato, para pegar `ticketId` e `code` da última compra pela API:
  `ult_api() { node -p "const r=require('$J/api.json'); r.ticketId+' '+r.code"; }`

## Itens

### F06-C01 — Código inexistente ou de outro evento
```bash
E=$(novo_evento a "Checkin F06 $$" 10 100); publicar a "$E" >/dev/null
O=$(novo_evento a "Outro F06 $$" 10 10); publicar a "$O" >/dev/null
comprar_api "$O" 4000000000000001 >/dev/null; read TO CO <<< "$(ult_api)"
checkin a "$E" ZZZZZZZZ; checkin a "$E" "$CO"
```
Esperado: `200|Ingresso inválido para este evento` duas vezes.

### F06-C02 — Evento cancelado
```bash
EC=$(novo_evento a "Cancel F06 $$" 10 10); publicar a "$EC" >/dev/null
comprar_api "$EC" 4000000000000001 >/dev/null; read TR CR <<< "$(ult_api)"; esperar_status "$TR" confirmed 6
comprar_api "$EC" 4000000000000003 >/dev/null; read TP CP <<< "$(ult_api)"
cancelar a "$EC" >/dev/null
gestao a "$EC" | grep -c '<form id="checkin"'
checkin a "$EC" "$CR"; checkin a "$EC" "$CP"
```
Esperado: `ok`, `1`, `200|Evento cancelado` duas vezes.

### F06-C03 — Ingresso não confirmado
```bash
comprar_api "$E" 4000000000000003 >/dev/null; read TP CP <<< "$(ult_api)"
comprar_api "$E" 4000000000000002 >/dev/null; read TD CD <<< "$(ult_api)"; esperar_status "$TD" declined 6
checkin a "$E" "$CP"; checkin a "$E" "$CD"
sql "select count(*) from ingressos where id in ('$TP','$TD') and check_in_em is not null"
```
Esperado: `ok`, `200|Ingresso não confirmado` duas vezes e `0`.

### F06-C04 — Já utilizado
```bash
comprar_api "$E" 4000000000000001 >/dev/null; read T1 C1 <<< "$(ult_api)"; esperar_status "$T1" confirmed 6
checkin a "$E" "$C1"; checkin a "$E" "$C1"
```
Esperado: `ok`, `200|Entrada liberada` e `200|Ingresso já utilizado`.

### F06-C05 — Entrada liberada marca checkedIn
```bash
comprar_api "$E" 4000000000000001 >/dev/null; read T5 C5 <<< "$(ult_api)"; esperar_status "$T5" confirmed 6
ticket "$T5" | grep -o '"checkedIn":[a-z]*'
checkin a "$E" "$C5"; ticket "$T5" | grep -o '"checkedIn":[a-z]*'
```
Esperado: `ok`, `"checkedIn":false`, `200|Entrada liberada` e `"checkedIn":true`.

### F06-C06 — Precedência e normalização
```bash
checkin a "$EC" "$CO"
comprar_api "$E" 4000000000000001 >/dev/null; read T6 C6 <<< "$(ult_api)"; esperar_status "$T6" confirmed 6
checkin a "$E" "  $(echo "$C6" | tr 'A-Z' 'a-z')  "
```
Esperado: `200|Ingresso inválido para este evento` (código de outro evento num evento cancelado), `ok` e `200|Entrada liberada`.

### F06-C07 — Painel: rótulos e valores iguais ao banco
```bash
for i in $(seq 45); do [ "$(sql "select count(*) from ingressos where evento_id='$E' and status='pending'")" = 0 ] && break; sleep 1; done
sql "select count(*) from ingressos where evento_id='$E' and status='pending'"
gestao a "$E" | grep -oE '<dt>(Confirmados|Pendentes|Check-ins|Vagas disponíveis|Receita|Estornados)</dt>' | sed 's/<[^>]*>//g' | paste -sd',' -
painel a "$E"
sql "select 'confirmados='||count(*) filter (where status='confirmed')||' pendentes='||count(*) filter (where status='pending')||' checkins='||count(*) filter (where status='confirmed' and check_in_em is not null)||' estornados='||count(*) filter (where status='refunded') from ingressos where evento_id='$E'"
sql "select coalesce(sum(preco_centavos) filter (where status='confirmed'),0) from ingressos where evento_id='$E'"
sql "select lotacao - (select count(*) from ingressos where evento_id='$E' and status in ('pending','confirmed')) from eventos where id='$E'"
```
Esperado: `0` (o laço espera até 45 s os pendentes do evento, como o `0003` do C03, terminarem; assim nenhum status muda entre o painel e as consultas), depois `Confirmados,Pendentes,Check-ins,Vagas disponíveis,Receita,Estornados`. Na linha do `painel`, os valores de `confirmados`, `pendentes`, `checkins` e `estornados` são iguais aos da consulta SQL, `vagas` igual à última consulta, e `receita` igual ao total em centavos formatado como `R$ X,YY`.

### F06-C08 — Receita com preço de cada compra: cenário do passo 9
```bash
E9=$(novo_evento a "Passo9 F06 $$" 2 100,00); publicar a "$E9" >/dev/null
comprar_vitrine p "$E9" 4000000000000001 >/dev/null; C1T=$(ultimo_ingresso "$E9" | cut -d'|' -f1); esperar_status "$C1T" confirmed 6
comprar_api "$E9" 4000000000000004 >/dev/null; read T2 C2 <<< "$(ult_api)"
esperar_status "$T2" declined 45
comprar_api "$E9" 4000000000000001 >/dev/null; read T3 C3 <<< "$(ult_api)"; esperar_status "$T3" confirmed 6
editar_evento a "$E9" "Passo9 F06 $$" 1 100,00 | cut -d'|' -f2
editar_evento a "$E9" "Passo9 F06 $$" 3 150,00 | cut -c1-3
comprar_api "$E9" 4000000000000001 >/dev/null; read T4 C4 <<< "$(ult_api)"; esperar_status "$T4" confirmed 6
painel a "$E9"
```
Esperado: `ok`, `ok`, `ok`, `Lotação não pode ser menor que as vagas ocupadas`, `303`, `ok` e `confirmados=3 pendentes=0 checkins=0 vagas=0 receita=R$ 350,00 estornados=0`.

### F06-C09 — Painel soma vitrine e API
```bash
EM=$(novo_evento a "Misto F06 $$" 10 10); publicar a "$EM" >/dev/null
comprar_vitrine p "$EM" 4000000000000001 >/dev/null; comprar_api "$EM" 4000000000000001 >/dev/null
comprar_vitrine p "$EM" 4000000000000003 >/dev/null; comprar_api "$EM" 4000000000000003 >/dev/null
sleep 6; painel a "$EM"
```
Esperado: `confirmados=2 pendentes=2 checkins=0 vagas=6 receita=R$ 20,00 estornados=0`.

### F06-C10 — Outro organizador não faz check-in nem vê painel
```bash
como b -o "$J/r.html" -w '%{http_code}\n' --data-urlencode "codigo=$C6" "$WEB/organizador/eventos/$E/checkin"
grep -c "Checkin F06 $$" "$J/r.html"; grep -c 'data-painel' "$J/r.html"
comprar_api "$E" 4000000000000001 >/dev/null; read TB CB <<< "$(ult_api)"; esperar_status "$TB" confirmed 6
como b -o /dev/null -w '%{http_code}\n' --data-urlencode "codigo=$CB" "$WEB/organizador/eventos/$E/checkin"
sql "select check_in_em is null from ingressos where id='$TB'"
```
Esperado: `404`, `0`, `0`, `ok`, `404` e `t`.

### F06-C11 — Check-ins simultâneos do mesmo código
```bash
EK=$(novo_evento a "Simult F06 $$" 20 10); publicar a "$EK" >/dev/null
for r in $(seq 20); do comprar_api "$EK" 4000000000000001 >/dev/null; done; sleep 6
for c in $(sql "select codigo from ingressos where evento_id='$EK' and status='confirmed'"); do
  seq 20 | xargs -P 20 -I{} sh -c "curl -s -b '$J/a.jar' --data-urlencode 'codigo=$c' '$WEB/organizador/eventos/$EK/checkin' | grep -o '<p id=\"aviso\">[^<]*' | sed 's/<p id=\"aviso\">//'" | sort | uniq -c | paste -sd';' -; done | sort | uniq -c
rodar_gates; teste_passou F06-AC11; teste_falhou F06-AC11
```
Esperado: uma única linha agregada `20       1 Entrada liberada;     19 Ingresso já utilizado` (20 rodadas, cada uma com 1 liberada e 19 já utilizado; os espaços podem variar), depois `exit=0`, `≥1` e `0`.

### F06-C12 — Check-in e painel na página de gestão; código de B em evento de A (cross F02→F06)
```bash
gestao a "$E" | grep -oE '<form id="checkin"|data-painel="confirmados"' | wc -l
EB=$(novo_evento b "DeB F06 $$" 1 20); publicar b "$EB" >/dev/null
comprar_api "$EB" 4000000000000001 >/dev/null; read T3B C3B <<< "$(ult_api)"; esperar_status "$T3B" confirmed 6
checkin a "$E" "$C3B"
```
Esperado: `2`, `ok` e `200|Ingresso inválido para este evento`.

### F06-C13 — B não vê números do painel de A (cross F02→F06)
```bash
como b -o "$J/r.html" -w '%{http_code}\n' "$WEB/organizador/eventos/$E"; grep -c 'data-painel' "$J/r.html"; grep -c "Checkin F06 $$" "$J/r.html"
```
Esperado: `404`, `0` e `0`.

### F06-C14 — Código de Meus ingressos no check-in (cross F03→F06)
```bash
EV=$(novo_evento a "Meus F06 $$" 5 10); publicar a "$EV" >/dev/null
comprar_vitrine p "$EV" 4000000000000001 >/dev/null; comprar_vitrine p "$EV" 4000000000000002 >/dev/null; sleep 6
CC=$(meus p | grep "|Meus F06 $$|confirmado|" | head -1 | cut -d'|' -f4); CR=$(meus p | grep "|Meus F06 $$|recusado|" | head -1 | cut -d'|' -f4)
checkin a "$EV" "$CC"; checkin a "$EV" "$CR"
```
Esperado: `200|Entrada liberada` e `200|Ingresso não confirmado`.

### F06-C15 — Código da API no check-in (cross F04→F06)
```bash
comprar_api "$EV" 4000000000000001 >/dev/null; read TA CA <<< "$(ult_api)"; esperar_status "$TA" confirmed 6
checkin a "$EV" "$CA"; ticket "$TA" | grep -o '"checkedIn":[a-z]*'
```
Esperado: `ok`, `200|Entrada liberada` e `"checkedIn":true`.

### F06-C16 — Rajada do passo 15 aparece no painel (cross F04→F06)
```bash
for r in 1 2; do X=$(novo_evento a "Passo15 F06 $r $$" 5 10,00); publicar a "$X" >/dev/null; rajada_api "$X"; sleep 10; painel a "$X"; done
```
Esperado: em cada rodada, `5 202`, `25 409` e `confirmados=5 pendentes=0 checkins=0 vagas=0 receita=R$ 50,00 estornados=0`.

### F06-C17 — Cenário dos passos 12 a 14 (cross F05→F06)
```bash
E3=$(novo_evento a "Passo12 F06 $$" 5 50,00); publicar a "$E3" >/dev/null
gestao a "$E3" > "$J/e3-aberta.html"; ACAO=$(grep -o '<form id="cancelar"[^>]*action="[^"]*"' "$J/e3-aberta.html" | sed 's/.*action="//;s/"$//')
comprar_api "$E3" 4000000000000003 >/dev/null; read T5 C5 <<< "$(ult_api)"; T0=$(date +%s)
comprar_api "$E3" 4000000000000001 >/dev/null; read T6 C6 <<< "$(ult_api)"; esperar_status "$T6" confirmed 6
como a -o /dev/null -w '%{http_code}\n' -d '' "$WEB$ACAO"
esperar_status "$T6" refunded 10; esperar_status "$T5" cancelled 10
sleep $(( 46 - ($(date +%s) - T0) )); status_de "$T5"
checkin a "$E3" "$C6"; painel a "$E3"
```
Esperado: `ok`, `303`, `ok`, `ok`, `cancelled`, `200|Evento cancelado` e `confirmados=0 pendentes=0 checkins=0 vagas=0 receita=R$ 0,00 estornados=1`.

### F06-C18 — Check-in feito e depois cancelamento (cross F05→F06)
```bash
EX=$(novo_evento a "CheckCancel F06 $$" 5 10); publicar a "$EX" >/dev/null
comprar_api "$EX" 4000000000000001 >/dev/null; read TX CX <<< "$(ult_api)"; esperar_status "$TX" confirmed 6
checkin a "$EX" "$CX" >/dev/null; painel a "$EX"
cancelar a "$EX" >/dev/null; painel a "$EX"
```
Esperado: `ok`, uma linha com `checkins=1`, e depois `confirmados=0 pendentes=0 checkins=0 vagas=0 receita=R$ 0,00 estornados=1`.

### F06-C19 — Cancelamento real chega na API (X-F04-F05-01)
```bash
EY=$(novo_evento a "CancelAPI F06 $$" 5 10); publicar a "$EY" >/dev/null
comprar_api "$EY" 4000000000000001 >/dev/null; read TY CY <<< "$(ult_api)"; esperar_status "$TY" confirmed 6
comprar_api "$EY" 4000000000000003 >/dev/null; read TZ CZ <<< "$(ult_api)"
assentos "$EY"; cancelar a "$EY" >/dev/null; sleep 1
assentos "$EY"; comprar_api "$EY" 4000000000000001
ticket "$TY" | grep -o '"status":"[a-z]*"'; ticket "$TZ" | grep -o '"status":"[a-z]*"'
```
Esperado: `ok`, `3`, `ausente`, `404 <s> {"error":"event_not_available"}`, `"status":"refunded"` e `"status":"cancelled"`.

### F06-C20 — Testes da F06 nos gates
```bash
rodar_gates; for t in F06-AC01 F06-AC02 F06-AC03 F06-AC04 F06-AC05 F06-AC06 F06-AC07 F06-AC08 F06-AC09 F06-AC10 F06-AC11 X-F04-F05-01; do echo "$t $(teste_passou $t) $(teste_falhou $t)"; done
```
Esperado: `exit=0`, e cada linha com o primeiro número ≥ 1 e o segundo `0`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F06-AC01 | F06-C01, F06-C20 |
| F06-AC02 | F06-C02, F06-C20 |
| F06-AC03 | F06-C03, F06-C20 |
| F06-AC04 | F06-C04, F06-C20 |
| F06-AC05 | F06-C05, F06-C03, F06-C20 |
| F06-AC06 | F06-C06, F06-C20 |
| F06-AC07 | F06-C07, F06-C20 |
| F06-AC08 | F06-C08, F06-C20 |
| F06-AC09 | F06-C09, F06-C20 |
| F06-AC10 | F06-C10, F06-C20 |
| F06-AC11 | F06-C11 |
| X-F02-F06-01 | F06-C12 |
| X-F02-F06-02 | F06-C13 |
| X-F03-F06-01 | F06-C08 |
| X-F03-F06-02 | F06-C14 |
| X-F04-F06-01 | F06-C15 |
| X-F04-F06-02 | F06-C16 |
| X-F05-F06-01 | F06-C17 |
| X-F05-F06-02 | F06-C18 |
| X-F04-F05-01 | F06-C19, F06-C20 |
