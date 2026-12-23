# Contrato F01 — Harness, seed, contas e acesso

## Pré-requisitos

- Shell: `bash` no WSL, no Linux ou no macOS. Git Bash não serve (`xargs -P`, sinais e caminhos se comportam diferente).
- Docker com Compose ≥ 2.17, Git e Node LTS.
- Nenhum outro processo usando as portas 3000 e 3101.
- Para o item C01, apague o volume de execuções anteriores (`docker compose -p catraca down -v`). Isso descarta dados locais do produto.
- Os itens a partir de C02 rodam no clone criado em C01 (`/tmp/catraca-limpo`), com as funções do PRD §12 carregadas:
  `cd /tmp/catraca-limpo && awk '/^```bash apoio-contratos$/{f=1;next} /^```$/{f=0} f' docs/PRD.md > /tmp/catraca-apoio.sh && . /tmp/catraca-apoio.sh`

## Itens

### F01-C01 — Subida em clone limpo, sem .env
```bash
git clone "$(git rev-parse --show-toplevel)" /tmp/catraca-limpo && cd /tmp/catraca-limpo
git checkout <commit avaliado>
ls -a | grep -c '^\.env'          # esperado: 0
./scripts/up.sh; echo "exit=$?"
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
```
Esperado: `0`, `exit=0` e `200`, sem nenhum outro passo.

### F01-C02 — Credenciais da seed
```bash
entrar_seed
como a "$WEB/organizador/eventos" | grep -c 'Olá, Organizador A'
como b "$WEB/organizador/eventos" | grep -c 'Olá, Organizador B'
como p "$WEB/" | grep -c 'Olá, Participante Seed'
```
Esperado: `303`, `303` e `303`, depois `1`, `1` e `1`.

### F01-C03 — Seed roda de novo sem erro
```bash
./scripts/up.sh; echo "exit=$?"
sql "select count(*) from usuarios where email in ('org.a@example.com','org.b@example.com','participante@example.com')"
```
Esperado: `exit=0` e `3`.

### F01-C04 — Cadastro de participante
```bash
EM="novo$(date +%s)@example.com"
cadastrar n "Nova Pessoa" "$EM" segredo123
sql "select papel from usuarios where email='$EM'"
cadastrar x "Outra" "$EM" segredo123; aviso_de "$J/ultima.html"
cadastrar x "" "vazio@example.com" segredo123; aviso_de "$J/ultima.html"
como x -o /dev/null -w '%{http_code}\n' --data-urlencode nome=Org --data-urlencode "email=org$(date +%s)@example.com" --data-urlencode senha=segredo123 --data-urlencode papel=organizador "$WEB/cadastro"
sql "select count(*) from usuarios where papel='organizador'"
```
Esperado: `303`, `participante`, `422`, `E-mail já cadastrado`, `422`, `Preencha nome, e-mail e senha`, `303` e `2`. O campo `papel` é ignorado, então só A e B continuam organizadores.

### F01-C05 — Entrar, sair e hash de senha
```bash
curl -s -o "$J/r.html" -w '%{http_code}\n' --data-urlencode email=org.a@example.com --data-urlencode senha=errada "$WEB/entrar"; aviso_de "$J/r.html"
como n -o /dev/null -w '%{http_code}\n' -d '' "$WEB/sair"
como n -o /dev/null -w '%{http_code} %{redirect_url}\n' "$WEB/meus-ingressos"
sql "select left(senha_hash,2) from usuarios where email='participante@example.com'"
sql "select count(*) from usuarios where senha_hash like '%catraca-participante%'"
```
Esperado: `401`, `E-mail ou senha inválidos`, `303`, `303 http://localhost:3000/entrar`, `$2` e `0`.

### F01-C06 — Barreira da área de organizador
```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "$WEB/organizador/eventos"
como p -o "$J/r.html" -w '%{http_code}\n' "$WEB/organizador/eventos"; aviso_de "$J/r.html"
como a -o /dev/null -w '%{http_code}\n' "$WEB/organizador/eventos"
```
Esperado: `303 http://localhost:3000/entrar`, `403`, `Acesso restrito a organizadores` e `200`.

### F01-C07 — Derrubar
```bash
./scripts/down.sh; echo "exit=$?"
docker ps -q --filter label=com.docker.compose.project=catraca | wc -l
curl -s http://localhost:3000/ >/dev/null; echo "curl=$?"
docker volume ls -q | grep -c '^catraca_pgdata$'
```
Esperado: `exit=0`, `0`, `curl=7` e `1`.

### F01-C08 — Subir de novo preserva dados
Rode depois de C04 e C07.
```bash
./scripts/up.sh; echo "exit=$?"
entrar n2 "$EM" segredo123
entrar_seed
```
Esperado: `exit=0`, depois `303` e `303 303 303` (uma linha cada).

### F01-C09 — Gates passam e falham quando devem
```bash
rodar_gates; grep -E 'Tests +[0-9]+ passed' "$J/gates.log"; grep -c 'tsc --noEmit' "$J/gates.log"; grep -c 'eslint' "$J/gates.log"
printf "import { it, expect } from 'vitest'\nit('falha proposital', () => expect(1).toBe(2))\n" > test/falha-proposital.test.ts
rodar_gates; rm test/falha-proposital.test.ts
```
Esperado: `exit=0`, uma linha `Tests  N passed` com N > 0, os dois `grep -c` ≥ 1, e depois `exit=` diferente de 0.

### F01-C10 — Gates isolados do produto
```bash
./scripts/up.sh >/dev/null
U0=$(sql "select count(*) from usuarios")
( while sleep 1; do curl -s -o /dev/null -w '%{http_code}\n' "$WEB/"; done ) > "$J/saude.log" & S=$!
rodar_gates; kill $S
sort "$J/saude.log" | uniq -c
[ "$(sql "select count(*) from usuarios")" = "$U0" ] && echo usuarios-iguais
docker ps -aq --filter label=com.docker.compose.project=catraca-gates | wc -l
./scripts/down.sh >/dev/null; rodar_gates
docker ps -aq --filter label=com.docker.compose.project=catraca-gates | wc -l
docker ps -q --filter label=com.docker.compose.project=catraca | wc -l
```
Esperado: `exit=0`, só linhas `200` no log de saúde, `usuarios-iguais`, `0`, de novo `exit=0`, `0` e `0`.

### F01-C11 — Sem chave de pagamento
```bash
./scripts/up.sh >/dev/null
docker compose -p catraca config | grep -ciE 'payment|pagamento|stripe|gateway_key|gateway_secret'
ls -a | grep -c '^\.env'
```
Esperado: `0` e `0` (e C01 já mostrou a subida sem `.env`).

### F01-C12 — AGENTS.md e CLAUDE.md
```bash
grep -cE '\./scripts/(up|down|gates)\.sh' AGENTS.md
grep -c 'docs/PRD.md' AGENTS.md; grep -c 'docs/estado.json' AGENTS.md; grep -c 'avaliacoes' AGENTS.md
cat CLAUDE.md
```
Esperado: ≥ 3, ≥ 1, ≥ 1, ≥ 1 e `@AGENTS.md`.

### F01-C13 — Dois worktrees sem colisão
```bash
git worktree add /tmp/catraca-wt2 HEAD
(cd /tmp/catraca-wt2 && CATRACA_PORTA=3101 CATRACA_PROJETO=catraca-wt2 ./scripts/up.sh; echo "exit=$?")
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/; curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3101/
U0=$(sql "select count(*) from usuarios")
./scripts/gates.sh > "$J/g1.log" 2>&1 & G1=$!
(cd /tmp/catraca-wt2 && CATRACA_PROJETO=catraca-wt2 ./scripts/gates.sh > "$J/g2.log" 2>&1) & G2=$!
wait $G1; echo "g1=$?"; wait $G2; echo "g2=$?"
(cd /tmp/catraca-wt2 && CATRACA_PROJETO=catraca-wt2 ./scripts/down.sh; echo "exit=$?")
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/; curl -s http://localhost:3101/ >/dev/null; echo "curl3101=$?"
[ "$(sql "select count(*) from usuarios")" = "$U0" ] && echo usuarios-iguais
docker compose -p catraca-wt2 down -v >/dev/null 2>&1; git worktree remove --force /tmp/catraca-wt2
```
Esperado: `exit=0`, `200`, `200`, `g1=0`, `g2=0`, `exit=0`, `200`, `curl3101=7` e `usuarios-iguais`.

### F01-C14 — Testes da F01 nos gates
```bash
rodar_gates; for t in F01-AC02 F01-AC08 F01-AC09 F01-AC10; do echo "$t $(teste_passou $t) $(teste_falhou $t)"; done
```
Esperado: `exit=0`, e para cada ID o primeiro número ≥ 1 e o segundo `0`.

### F01-C15 — Scripts versionados como executáveis
```bash
git ls-files -s scripts/ | awk '{print $1, $4}'
```
Esperado: exatamente três linhas, `100755 scripts/down.sh`, `100755 scripts/gates.sh` e `100755 scripts/up.sh`.

## Mapeamento critério → itens

| Critério | Itens |
|---|---|
| F01-AC01 | F01-C01, F01-C15 |
| F01-AC02 | F01-C02, F01-C03, F01-C14 |
| F01-AC03 | F01-C07 |
| F01-AC04 | F01-C08 |
| F01-AC05 | F01-C09 |
| F01-AC06 | F01-C10 |
| F01-AC07 | F01-C01, F01-C11 |
| F01-AC08 | F01-C04, F01-C14 |
| F01-AC09 | F01-C05, F01-C14 |
| F01-AC10 | F01-C06, F01-C14 |
| F01-AC11 | F01-C12 |
| F01-AC12 | F01-C13 |
