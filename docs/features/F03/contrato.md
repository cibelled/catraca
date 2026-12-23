# Contrato F03 — Compra, gateway simulado e Meus ingressos

## Pré-requisitos

- Shell: `bash` no WSL, no Linux ou no macOS. Git Bash não serve (`xargs -P`, sinais e caminhos se comportam diferente).
- Produto no ar no commit avaliado (`./scripts/up.sh`), **no modo padrão**: sem `CATRACA_GATEWAY_ESCALA` e sem `.env`.
- Funções do PRD §12 carregadas e sessões abertas:
  `awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh && entrar_seed`
- Os itens com espera (C03, C05, C13 e C17) levam até 50 s cada. Podem rodar em terminais paralelos.

## Itens

### F03-C01 — Compra responde sem esperar o gateway
```bash
E=$(novo_evento a "Compra F03 $$" 30 100); publicar a "$E"
comprar_vitrine p "$E" 4000000000000003
T=$(ultimo_ingresso "$E" | cut -d'|' -f1); meus p | grep "^$T|"
```
Esperado: `303|`, depois `303 <segundos>|` com segundos < 1.0, e uma linha `tkt_…|Compra F03 …|pendente|<código>`.

### F03-C02 — Cartão 0001 confirma em até 5 s e aparece em Meus ingressos
```bash
comprar_vitrine p "$E" 4000000000000001; T1=$(ultimo_ingresso "$E" | cut -d'|' -f1)
esperar_status "$T1" confirmed 6; tempo_status "$T1"
meus p | grep "^$T1|"
```
Esperado: `303 …|`, `ok`, um número ≤ 5.00 e `tkt_…|Compra F03 …|confirmado|<código de 8 caracteres>`.

### F03-C03 — Recusas e cartões lentos
```bash
comprar_vitrine p "$E" 4000000000000002; R2=$(ultimo_ingresso "$E" | cut -d'|' -f1)
comprar_vitrine p "$E" 4000000000000009; R9=$(ultimo_ingresso "$E" | cut -d'|' -f1)
T0=$(date +%s)
comprar_vitrine p "$E" 4000000000000004; L4=$(ultimo_ingresso "$E" | cut -d'|' -f1)
comprar_vitrine p "$E" 4000000000000003; L3=$(ultimo_ingresso "$E" | cut -d'|' -f1)
sleep 6; status_de "$R2"; status_de "$R9"; tempo_status "$R2"; tempo_status "$R9"
sleep $(( 29 - ($(date +%s) - T0) )); status_de "$L4"; status_de "$L3"
sleep $(( 46 - ($(date +%s) - T0) )); status_de "$L4"; status_de "$L3"; tempo_status "$L4"; tempo_status "$L3"
```
Esperado: quatro linhas `303 …|`; depois `declined`, `declined` e dois números ≤ 5.00; antes de 30 s da compra, `pending` e `pending`; passados 45 s, `declined` e `confirmed`, e dois números entre 31.00 e 38.30. As esperas contam a partir de `T0`, tirado antes das compras lentas, porque cada `status_de` leva uma fração de segundo.

### F03-C04 — Faixas de atraso
```bash
for i in $(seq 10); do comprar_vitrine p "$E" 4000000000000001 >/dev/null; done; sleep 6
sql "select min(extract(epoch from atualizado_em-criado_em))::numeric(5,2), max(extract(epoch from atualizado_em-criado_em))::numeric(5,2) from ingressos where evento_id='$E' and cartao_final='0001'"
rodar_gates; teste_passou F03-AC04; teste_falhou F03-AC04
```
Esperado: mínimo ≥ 2.00 e máximo ≤ 4.30, `exit=0`, `≥1` e `0`.

### F03-C05 — Pendente ocupa a vaga; a recusa libera
```bash
E1=$(novo_evento a "Lot1 F03 $$" 1 50); publicar a "$E1" >/dev/null
comprar_vitrine p "$E1" 4000000000000004; T=$(ultimo_ingresso "$E1" | cut -d'|' -f1)
curl -s "$WEB/eventos/$E1" | grep -c 'Ingressos esgotados'
esperar_status "$T" declined 45
curl -s "$WEB/eventos/$E1" | grep -c '<form id="comprar"'
comprar_vitrine p "$E1" 4000000000000001
```
Esperado: `303 …|`, `1`, `ok`, `1` e `303 …|`.

### F03-C06 — Esgotado na vitrine, na página do evento e na tentativa
```bash
E2=$(novo_evento a "Esgota F03 $$" 1 50); publicar a "$E2" >/dev/null
comprar_vitrine p "$E2" 4000000000000001 >/dev/null
N0=$(sql "select count(*) from ingressos")
curl -s "$WEB/eventos/$E2" | grep -c '<p class="esgotado">Ingressos esgotados</p>'; curl -s "$WEB/eventos/$E2" | grep -c '<form id="comprar"'
curl -s "$WEB/" | grep "data-evento=\"$E2\"" | grep -c 'Ingressos esgotados'
comprar_vitrine p "$E2" 4000000000000001
[ "$(sql "select count(*) from ingressos")" = "$N0" ] && echo contagem-igual
```
Esperado: `1`, `0`, `1`, `409 …|Ingressos esgotados` e `contagem-igual`.

### F03-C07 — Rajadas concorrentes no produto
```bash
for r in $(seq 5); do X=$(novo_evento a "Rajada F03 $r $$" 5 10); publicar a "$X" >/dev/null
  echo "rodada $r:"; rajada_vitrine p "$X" 30
  sql "select count(*) from ingressos where evento_id='$X' and status in ('pending','confirmed')"; done
rodar_gates; teste_passou F03-AC07; teste_falhou F03-AC07
```
Esperado: em cada uma das 5 rodadas, exatamente `5 303` e `25 409` e a contagem `5`; depois `exit=0`, `≥1` e `0`.

### F03-C08 — Cartão inválido
```bash
N0=$(sql "select count(*) from ingressos")
for c in 123 400000000000001 40000000000000011 4000abcd00000001; do comprar_vitrine p "$E" "$c"; done
[ "$(sql "select count(*) from ingressos")" = "$N0" ] && echo contagem-igual
```
Esperado: 4 linhas `422 …|Cartão deve ter 16 dígitos` e `contagem-igual`.

### F03-C09 — Meus ingressos é de cada participante
```bash
cadastrar q "Outra Pessoa" "outra$(date +%s)@example.com" segredo123
meus p | wc -l; meus q | wc -l
meus p | head -1 | grep -cE '^tkt_[a-z0-9]{12}\|[^|]+\|(pendente|confirmado|recusado|cancelado|estornado)\|[A-HJ-NP-Y2-9]{8}$'
```
Esperado: `303`, um número ≥ 1, `0` e `1`.

### F03-C10 — Código: formato e unicidade
```bash
sql "select count(*) from ingressos where codigo !~ '^[A-HJ-NP-Y2-9]{8}$'"
sql "select count(*) from pg_indexes where tablename='ingressos' and indexdef ilike '%unique%(codigo)%'"
rodar_gates; teste_passou F03-AC10; teste_falhou F03-AC10
```
Esperado: `0`, `1`, `exit=0`, `≥1` e `0`.

### F03-C11 — Preço gravado no momento da compra
```bash
EP=$(novo_evento a "Preco F03 $$" 5 100,00); publicar a "$EP" >/dev/null
comprar_vitrine p "$EP" 4000000000000001 >/dev/null
editar_evento a "$EP" "Preco F03 $$" 5 150,00 | cut -c1-3
comprar_vitrine p "$EP" 4000000000000001 >/dev/null
sql "select preco_centavos from ingressos where evento_id='$EP' order by criado_em"
```
Esperado: `303`, `10000` e `15000`, nessa ordem.

### F03-C12 — Cartão nunca salvo nem logado
```bash
docker compose -p "$P" exec -T db pg_dump -U catraca catraca | grep -c 4000000000000001
docker compose -p "$P" logs app | grep -c 4000000000000001
sql "select distinct length(cartao_final) from ingressos"
```
Esperado: `0`, `0` e `4`.

### F03-C13 — Resposta atrasada não muda ingresso que já saiu de pending
```bash
comprar_vitrine p "$E" 4000000000000003 >/dev/null; T=$(ultimo_ingresso "$E" | cut -d'|' -f1)
sql "update ingressos set status='cancelled', atualizado_em=now() where id='$T'"
sleep 45; status_de "$T"; sql "select processada_em is not null from respostas_gateway where ingresso_id='$T'"
rodar_gates; teste_passou F03-AC13; teste_falhou F03-AC13
```
Esperado: `cancelled`, `t`, `exit=0`, `≥1` e `0`.

### F03-C14 — Quem pode comprar, e o quê
```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' --data-urlencode numeroCartao=4000000000000001 "$WEB/eventos/$E/comprar"
comprar_vitrine a "$E" 4000000000000001
ER=$(novo_evento a "Rascunho F03 $$" 5 10)
comprar_vitrine p "$ER" 4000000000000001; comprar_vitrine p evt_naoexiste000 4000000000000001
publicar a "$ER" >/dev/null; comprar_vitrine p "$ER" 4000000000000003; ultimo_ingresso "$ER" | cut -d'|' -f3
```
Esperado: `303 http://localhost:3000/entrar`, `403 …|Acesso restrito a participantes`, `404 …|Evento não encontrado` duas vezes, `303 …|` e `pending`.

### F03-C15 — Sem deadlock nem 500 sob carga
```bash
X=$(novo_evento a "Carga F03 $$" 5 10); publicar a "$X" >/dev/null
rajada_vitrine p "$X" 30 | grep -c ' 500$'
docker compose -p "$P" logs app | grep -ciE '40P01|deadlock'
rodar_gates; teste_passou F03-AC15; teste_falhou F03-AC15
```
Esperado: `0`, `0`, `exit=0`, `≥1` e `0`.

### F03-C16 — Venda sem chave de pagamento
```bash
docker compose -p "$P" config | grep -ciE 'payment|pagamento|gateway_key|gateway_secret|CATRACA_GATEWAY_ESCALA'
EK=$(novo_evento a "SemChave F03 $$" 2 10); publicar a "$EK" >/dev/null
comprar_vitrine p "$EK" 4000000000000001 >/dev/null; T=$(ultimo_ingresso "$EK" | cut -d'|' -f1); esperar_status "$T" confirmed 6
```
Esperado: `0` e `ok`.

### F03-C17 — Reiniciar o app não deixa ingresso preso
```bash
EW=$(novo_evento a "Restart F03 $$" 5 10); publicar a "$EW" >/dev/null
comprar_vitrine p "$EW" 4000000000000003 >/dev/null; TL=$(ultimo_ingresso "$EW" | cut -d'|' -f1)
comprar_vitrine p "$EW" 4000000000000001 >/dev/null; TR=$(ultimo_ingresso "$EW" | cut -d'|' -f1)
sql "select count(*) from ingressos where id in ('$TL','$TR') and status='pending'"
docker compose -p "$P" restart app >/dev/null
until curl -s -o /dev/null "$WEB/saude"; do sleep 0.5; done
esperar_status "$TR" confirmed 10; esperar_status "$TL" confirmed 45; tempo_status "$TL"
sql "select count(*) from respostas_gateway where ingresso_id in ('$TL','$TR') and processada_em is not null"
```
Esperado: `2` (as duas ainda pendentes quando o reinício começa), `ok`, `ok`, um número ≤ 45.00 e `2`.

### F03-C18 — Conta nova compra e vê o ingresso; sair fecha (cross F01→F03)
```bash
EM="comprador$(date +%s)@example.com"; cadastrar n "Comprador Novo" "$EM" segredo123
comprar_vitrine n "$E" 4000000000000001; meus n | grep -c "|Compra F03 $$|"
como n -o /dev/null -w '%{http_code}\n' -d '' "$WEB/sair"
como n -o /dev/null -w '%{http_code} %{redirect_url}\n' "$WEB/meus-ingressos"
```
Esperado: `303`, `303 …|`, `1`, `303` e `303 http://localhost:3000/entrar`.

### F03-C19 — Gates da F03 não tocam no produto (cross F01→F03)
```bash
EV0=$(sql "select count(*) from eventos"); IN0=$(sql "select count(*) from ingressos")
rodar_gates; teste_passou F03-AC07; teste_passou F03-AC15
[ "$(sql "select count(*) from eventos")" = "$EV0" ] && [ "$(sql "select count(*) from ingressos")" = "$IN0" ] && echo contagens-iguais
```
Esperado: `exit=0`, `≥1`, `≥1` e `contagens-iguais`.

### F03-C20 — Lotação contra vagas ocupadas reais (cross F02→F03)
```bash
EL=$(novo_evento a "Lotacao F03 $$" 2 10); publicar a "$EL" >/dev/null
comprar_vitrine p "$EL" 4000000000000001 >/dev/null; T=$(ultimo_ingresso "$EL" | cut -d'|' -f1); esperar_status "$T" confirmed 6
comprar_vitrine p "$EL" 4000000000000004 >/dev/null
editar_evento a "$EL" "Lotacao F03 $$" 1 10; campo a "$EL" lotacao
curl -s "$WEB/eventos/$EL" | grep -c '<form id="comprar"'
editar_evento a "$EL" "Lotacao F03 $$" 3 10 | cut -c1-3
curl -s "$WEB/eventos/$EL" | grep -c '<form id="comprar"'
```
Esperado: `ok`, `422 …|Lotação não pode ser menor que as vagas ocupadas`, `Lotação: 2`, `0`, `303` e `1`.

### F03-C21 — Edição concorrente com compras (cross F02→F03)
```bash
for r in $(seq 5); do X=$(novo_evento a "EdicaoConc F03 $r $$" 5 10); publicar a "$X" >/dev/null
  rajada_vitrine p "$X" 30 > "$J/rajada.txt" & R=$!
  for i in 1 2 3; do editar_evento a "$X" "EdicaoConc F03 $r $$" 3 10 | cut -c1-3; editar_evento a "$X" "EdicaoConc F03 $r $$" 5 10 | cut -c1-3; done > "$J/edicoes.txt"
  wait $R
  echo "rodada $r: edicoes=$(sort -u "$J/edicoes.txt" | paste -sd, -) rajada=$(awk '{print $2}' "$J/rajada.txt" | sort -u | paste -sd, -) dentro=$(sql "select (select count(*) from ingressos where evento_id=e.id and status in ('pending','confirmed')) <= e.lotacao from eventos e where id='$X'")"
done
docker compose -p "$P" logs app | grep -ciE '40P01|deadlock'
rodar_gates; teste_passou X-F02-F03-04; teste_falhou X-F02-F03-04
```
Esperado: 5 linhas `rodada N: …`, cada uma com `edicoes` contendo só `303` e/ou `422`, `rajada` contendo só `303` e/ou `409` e `dentro=t`; depois `0`, `exit=0`, `≥1` e `0`. As 20 rodadas do critério são as do teste `X-F02-F03-04` nos gates; as 5 daqui provam o mesmo no produto, no modo padrão.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F03-AC01 | F03-C01 |
| F03-AC02 | F03-C02 |
| F03-AC03 | F03-C03 |
| F03-AC04 | F03-C04 |
| F03-AC05 | F03-C05 |
| F03-AC06 | F03-C06 |
| F03-AC07 | F03-C07 |
| F03-AC08 | F03-C08 |
| F03-AC09 | F03-C09, F03-C02 |
| F03-AC10 | F03-C10 |
| F03-AC11 | F03-C11 |
| F03-AC12 | F03-C12 |
| F03-AC13 | F03-C13 |
| F03-AC14 | F03-C14 |
| F03-AC15 | F03-C15 |
| F03-AC16 | F03-C16 |
| F03-AC17 | F03-C17 |
| X-F01-F03-01 | F03-C18 |
| X-F01-F03-02 | F03-C19 |
| X-F02-F03-01 | F03-C14 |
| X-F02-F03-02 | F03-C20 |
| X-F02-F03-03 | F03-C11 |
| X-F02-F03-04 | F03-C21 |
