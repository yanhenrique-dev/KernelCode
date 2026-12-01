# Log de auditoria de bugs

Rubrica, regras e ondas em `docs/QUALITY-PLAN.md`. Este arquivo é o registro
de triagem: cada achado recebe um destino explícito (correção, confirmação ou
backlog) e o commit correspondente quando fechado.

## Status

| Status | Significado |
| --- | --- |
| `corrigindo` | agente de correção em execução, com teste de regressão |
| `confirmado` | reproduzido por leitura do caminho completo; aguarda correção |
| `hipótese` | gatilho plausível, falta teste que prove |
| `backlog` | P3; registrado, não entra nesta leva |
| `corrigido` | commit publicado |

## R2 — processos, PTY e watchers

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| R2-01 | P1 | confirmado | **corrigido** (`17db380`) | `pty/model.rs:112-130`, `pty/signals.rs:25-41` | Job em foreground que ignora HUP/TERM sobrevive ao quit; SIGKILL numa thread que morre com o app |
| R2-02 | P2 | hipótese | hipótese | `pty/commands.rs:28-36`, `pty/spawn.rs:104` | Spawn/kill concorrente pode deixar shell antigo vivo e fd vazado |
| R2-03 | P2 | confirmado | **corrigido** (`3b55295`) | `harness/supervise.rs:130-152` | Linha de stdout sem limite de bytes pode esgotar a RAM |
| R2-04 | P2 | confirmado | **corrigido** (`5870e5b`) | `fs_watch.rs:74-81`, `useFileTreeWatcher.ts:116-119` | `stop` de uma janela derruba o watcher compartilhado da outra |
| R2-05 | P2 | hipótese | **corrigido** (`5870e5b`) | `fs_watch.rs:74-108`, `lib.rs:578-594` | Watcher/pump sobrevive ao fechamento da janela |
| R2-06 | P2 | confirmado | confirmado (cluster) | `fs_watch.rs:76-98` | Watcher não se re-arma após `rm -rf` e recriação do root |
| R2-07 | P2 | hipótese | hipótese | `harness/http.rs:258-282`, `384-400` | Frames SSE antigos drenados no stream novo |
| R2-08 | P2 | hipótese | hipótese | `opencodeLifecycle.ts:22,52-64` | Teardown não owner-scoped pode fechar o SSE recém-criado |
| R2-09 | P2 | hipótese | hipótese | `power.rs:191-215,229-271` | Bus logind travado prende o worker de power sem timeout |
| R2-10 | P2 | hipótese | hipótese | `harness/supervise.rs:119-152`, `harness/host.rs:93-128` | Stdout do filho antigo entra no parser do filho novo (sem epoch/pid) |
| R2-11 | P2 | confirmado | **corrigido** (`d93abef`) | `harness/supervise.rs:154-174`, `harness/process.rs:208-239` | Descendentes do CLI sobrevivem ao exit/crash da sessão |
| R2-12 | P3 | hipótese | backlog | `harness/supervise.rs:206-211` | Filho TERM-resistant sobrevive ao quit se o app sair durante a escalada |
| R2-13 | P3 | confirmado | backlog | `pasteboard.rs:101-113` | Nome de arquivo não-UTF8 vira U+FFFD e não é anexado |
| R2-14 | P3 | confirmado | backlog | `pasteboard.rs:221-237` | Paste bloqueia worker async por até 5 s |
| R2-15 | P3 | hipótese | backlog | `pty/io.rs:28-34`, `pty/spawn.rs:127-151` | Último chunk do PTY pode sumir antes do EXIT |

## F1 — assincronia e ciclo de vida no frontend

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| F1-01 | P2 | confirmado | **corrigido** (`acc9883`) | `overlays/useSessionMenuActions.ts:97-136` | Clique em A e B pode ativar A por último e criar duas abas |
| F1-02 | P2 | confirmado | **corrigido** (`c892b34`) | `hooks/useDiffOpenHandlers.ts:59-103` | Diff abre na aba capturada antes do await, não na aba atual |
| F1-03 | P2 | confirmado | **corrigido** (`e8d5819`) | `submission/queue.ts:400-449` | Mensagem sai da fila e vira bloco fantasma quando o steer rejeita |
| F1-04 | P2 | confirmado | **corrigido** (`17b9941`) | `hooks/useUsageLimitRecovery.ts:81-82` | Card de limite some antes de saber se o envio foi aceito |
| F1-05 | P2 | confirmado | **corrigido** (`e8d5819`) | `hooks/useSessionQueue.ts:176-210` | Fila não-Mono ficava ativa e parada após `accepted === false` |
| F1-06 | P3 | confirmado | backlog | `TasksPaneOutput.tsx:32-42` | Resposta antiga de output sobrescreve a atual |
| F1-07 | P3 | confirmado | backlog | `useHistorySessionMutations.ts:51-73` | Pin otimista não reverte quando o IPC falha |
| F1-08 | P3 | confirmado | backlog | `useAttachmentImage.ts:42-52` | Blob URL criado após cleanup vaza |
| F1-09 | P3 | confirmado | backlog | `useSessionCardDrag.ts:68-174` | Overlay/listeners de drag sobrevivem ao unmount |
| F1-10 | P3 | confirmado | backlog | `useMonoHabits.ts:172-269` | Run de hábito continua e publica após o hook ser desligado |
| F1-11 | P3 | confirmado | backlog | `useWorkspacePersistence.tsx:80-103` | Listagem antiga do sidebar vence a nova |
| F1-12 | P3 | confirmado | backlog | `useWorkspaceUsage.tsx:153-172` | `upsertSession` sem catch: unhandled rejection e estado divergente |

## R1 — IPC, estado e persistência (Rust)

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| R1-01 | P1 | confirmado | **corrigido** (`3c9f2b9`) | `control/permissions.rs:86-101` | Symlink pendente no write scope escapa do checkout |
| R1-02 | P2 | confirmado | **corrigido** (`8d5f00a`) | `session_store/upsert.rs:153-163` | Autosave de uma janela reverte metadados salvos em outra |
| R1-03 | P2 | confirmado | **corrigido** (`8d5f00a`) | `session_store/records.rs:124-162` | Sessão apagada reaparece pelo autosave de outra janela |
| R1-04 | P2 | confirmado | **corrigido** (`aa94366`) | `session_store/workspace.rs:24-39,192-214` | `in_flight` global: duas janelas apagam os refs uma da outra |
| R1-05 | P2 | confirmado | **corrigido** (`462e1b0`) | `autostart.rs:74-85,133-146` | `Hidden=true` é reescrito sem `Hidden` e volta a ligar |
| R1-06 | P2 | confirmado | **corrigido** (`5434215`) | `app_paths.rs:63-82` | Token/config escrito direto: truncado ou parcial em corrida |
| R1-07 | P2 | confirmado | confirmado | `control/commands.rs:108-112` | Falha ao publicar credencial de controle é engolida |
| R1-08 | P2 | confirmado | **corrigido** (`cbc9d56`) | `session_store/records.rs`, `fs/files/assets.rs:193-211` | Delete de sessão apaga imagem de outra sessão |
| R1-09 | P2 | confirmado | **corrigido** (`aa94366`) | `session_store/records.rs:36-38,203-207` | `git` roda sob o mutex do store e prende os autosaves |
| R1-10 | P3 | confirmado | backlog | `control/transport.rs:47-56` | Backpressure descarta conexões sem resposta |
| R1-11 | P3 | confirmado | backlog | `session_store/workspace.rs:99-108,147-160` | Scope de anexos não é revogado ao fechar a janela |
| R1-12 | P3 | confirmado | backlog | `settings_file.rs:16-35` | JSON corrompido vira default e é sobrescrito sem aviso |

## R3 — rede, forjas e segredos (Rust)

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| R3-01 | **P0** | confirmado | **corrigido** (`185165e`) | `worktrees/model.rs:33-51` | `git status` honra `core.fsmonitor` do repo: comando arbitrário ao abrir worktrees |
| R3-02 | P1 | confirmado | **corrigido** (`dda1b46`) | `gitlab/remote.rs:21-27` | PAT do GitLab trafega em HTTP claro |
| R3-03 | P1 | confirmado | **corrigido** (`e068deb`) | `gitlab/remote.rs:128-133`, `azure_devops/remote.rs:160-165` | PATH relativo executa o `git` plantado no repositório |
| R3-04 | P2 | hipótese | hipótese | `azure_devops/http.rs:60-103` | Config “conectada” com PAT inválido/anônimo; 203 vira JSON inválido |
| R3-05 | P2 | confirmado | **corrigido** (`b002a46`) | `work_item_http.rs:73,84-114` | Corpo HTTP sem limite pode esgotar a RAM |
| R3-06 | P2 | hipótese | hipótese | `jira/issues.rs:59-87` | Paginação pode não terminar |
| R3-07 | P2 | confirmado | **corrigido** (`9501511`) | `azure_devops/pull_requests.rs:38-46,97-126` | Diff de PR vazio com `truncated=false` |
| R3-08 | P2 | confirmado | **corrigido** (`7da36b6`) | `mcp/config.rs:87-101`, `config_edit.rs:261-322` | Symlink `.opencode` grava config global fora do projeto |
| R3-09 | P2 | confirmado | **corrigido** (`3ab73b8`) | `fs/github/pulls.rs:74-82` | PR grande (406) falha sem fallback |
| R3-10 | P3 | confirmado | backlog | `gitlab/merge_requests.rs:167-180` | Contagem de diff ignora linhas `++`/`--` dentro do hunk |
| R3-11 | P3 | confirmado | backlog | `gitlab/commands.rs:29-37` e pares | Status “conectado” só pela presença do token |
| R3-12 | P3 | confirmado | backlog | `gitlab/config.rs:46-53` e pares | Token escrito sem temp+rename; leitura concorrente vê vazio |
| R3-13 | P3 | confirmado | backlog | `mcp/discovery.rs:73-82,172-177` | Config MCP inválida some da lista sem erro |
| R3-14 | P3 | confirmado | backlog | `remote/transport.rs:47-63` | 502/504 HTML vira “Invalid host response” sem status |

## F2 — parsing, persistência e entrada não confiável (frontend)

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| F2-01 | P1 | confirmado | **corrigido** (`6ca421b`) | `HtmlFilePreview.tsx:94-118`, `htmlPreview.ts:37-75` | HTML não confiável abre URL externa sozinho via `postMessage` |
| F2-02 | P2 | confirmado | **corrigido** (`bfd813c`) | `chatBackground/config.ts:346-372` | Reset/quantidade 0 do tint volta ao reabrir |
| F2-03 | P2 | confirmado | **corrigido** (`bfd813c`) | `chatBackground/profiles.ts:170-200` | Criar/renomear perfil “funciona” mas não persiste |
| F2-04 | P2 | confirmado | **corrigido** (`25a216a`) | `chatBackground/legacy.ts:15-41` | Migração apaga chaves antigas sem converter imagem/efeito |
| F2-05 | P2 | confirmado | **corrigido** (`bfd813c`) | `chatBackground/config.ts:334-343` | Falha de `localStorage` é ignorada; config some no restart |
| F2-06 | P2 | confirmado | confirmado | `HtmlFilePreview.tsx:55-80` | Preview HTML re-prepara a cada tecla mesmo invisível |
| F2-07 | P2 | confirmado | **corrigido** (`64bd9b4`) | `sessions/data/linkPreview.ts:31-35,116-137` | `trimUrlPunctuation` é O(n²) e congela o render |
| F2-08 | P2 | confirmado | **corrigido** (`18c2602`) | `workspace/model/tabKeys.ts:64-124` | `Ctrl+1…8` falha em layouts que exigem Shift (AZERTY) |
| F2-09 | P3 | confirmado | backlog | `monos/model/monoRotation.ts:169-231` | Rotação com `earlier` corrompido lança `TypeError` |
| F2-10 | P3 | confirmado | backlog | `settings/model/keybindings.ts:309-351` | Default antigo de comando rebindado gera conflito fantasma |

## Commits de correção

| Achado | Commit | Gate |
| --- | --- | --- |
| F1-01 | `acc9883` | 64 testes vizinhos, ESLint, boundaries |
| F1-02 | `c892b34` | 18 testes, ESLint, boundaries |
| F1-04 | `17b9941` | 6 testes, 82 vizinhos, ESLint, boundaries |
| F1-03, F1-05 | `e8d5819` | 19 testes, 117 vizinhos, ESLint, boundaries |
| R2-01 | `17db380` | cargo test pty 31, fmt, clippy |
| R3-01 | `185165e` | cargo test worktrees 11, fmt, clippy |
| F2-01 | `6ca421b` | 333 testes files/artifacts, cargo html_frame 4, tsc test, clippy |
| R1-01 | `3c9f2b9` | cargo test control 15, rustfmt, clippy |
| R2-04, R2-05 | `5870e5b` | cargo test fs_watch 5, cargo test --lib 798, fmt, clippy |
| R3-03 | `e068deb` | cargo test gitlab 13 + azure 27, cargo test 804, fmt, clippy |
| R2-03 | `3b55295` | cargo test harness 77, fmt, clippy |
| R3-02 | `dda1b46` | cargo test gitlab 16, cargo test 807, fmt, clippy |
| F2-07 | `64bd9b4` | 17 testes focados, sessions/ui 612, eslint, boundaries |
| R1-08 | `cbc9d56` | cargo test session_store 80 + files 48, fmt, clippy |
| R2-11 | `d93abef` | cargo test harness 78, fmt, clippy |
| F2-08 | `18c2602` | 44 testes focados, 443 model, eslint, boundaries |
| R1-05 | `462e1b0` | cargo test autostart 14, fmt, clippy |
| R3-08 | `7da36b6` | cargo test mcp 29, fmt, clippy |
| R1-06 | `5434215` | cargo test app_paths 8, forges, fmt, clippy |
| F2-04 | `25a216a` | 104 testes chatBackground, 324 settings, eslint, boundaries |
| R3-07 | `9501511` | cargo test azure_devops 32, fmt, clippy |
| F2-02, F2-03, F2-05 | `bfd813c` | 196 testes settings, 200 ampliados, eslint, boundaries |
| R3-09 | `3ab73b8` | cargo test github 47, fmt, clippy |
| R1-02, R1-03 | `8d5f00a` | cargo test session_store 87, cargo test 850, fmt, clippy |
| R1-04, R1-09 | `aa94366` | cargo test session_store 95, cargo test 858, fmt, clippy |
| R3-05 | `b002a46` | cargo test work_item_http 8, cargo test 831, fmt, clippy |

## Fila P2 confirmada

Ordem prevista depois dos P0/P1: linha limitada do harness (R2-03, em
execução), re-arme do watcher após `rm -rf` (R2-06), descendentes do CLI
(R2-11), escrita atômica de configurações (R1-06/R3-12), tombstone/revisão do
`session_store` (R1-02/03/04), preview HTML (F2-06), `linkPreview` O(n²)
(F2-07), atalhos por layout (F2-08), reset de tint e persistência de perfis
(F2-02/03/04/05), MCP symlink (R3-08) e limites HTTP (R3-05).
