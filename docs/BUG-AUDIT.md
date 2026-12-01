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
| `corrigido` | commit publicado e gate verde |

## R2 — processos, PTY e watchers

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| R2-01 | P1 | confirmado | **corrigindo** | `pty/model.rs:112-130`, `pty/signals.rs:25-41` | Job em foreground que ignora HUP/TERM sobrevive ao quit; SIGKILL numa thread que morre com o app |
| R2-02 | P2 | hipótese | backlog | `pty/commands.rs:28-36`, `pty/spawn.rs:104` | Spawn/kill concorrente pode deixar shell antigo vivo e fd vazado |
| R2-03 | P2 | confirmado | confirmado | `harness/supervise.rs:130-152` | Linha de stdout sem limite de bytes pode esgotar a RAM |
| R2-04 | P2 | confirmado | confirmado | `fs_watch.rs:74-81`, `useFileTreeWatcher.ts:116-119` | `stop` de uma janela derruba o watcher compartilhado da outra |
| R2-05 | P2 | hipótese | confirmado (cluster) | `fs_watch.rs:74-108`, `lib.rs:578-594` | Watcher/pump sobrevive ao fechamento da janela |
| R2-06 | P2 | confirmado | confirmado (cluster) | `fs_watch.rs:76-98` | Watcher não se re-arma após `rm -rf` e recriação do root |
| R2-07 | P2 | hipótese | hipótese | `harness/http.rs:258-282`, `384-400` | Frames SSE antigos drenados no stream novo |
| R2-08 | P2 | hipótese | hipótese | `opencodeLifecycle.ts:22,52-64` | Teardown não owner-scoped pode fechar o SSE recém-criado |
| R2-09 | P2 | hipótese | hipótese | `power.rs:191-215,229-271` | Bus logind travado prende o worker de power sem timeout |
| R2-10 | P2 | hipótese | hipótese | `harness/supervise.rs:119-152`, `harness/host.rs:93-128` | Stdout do filho antigo entra no parser do filho novo (sem epoch/pid) |
| R2-11 | P2 | confirmado | confirmado | `harness/supervise.rs:154-174`, `harness/process.rs:208-239` | Descendentes do CLI sobrevivem ao exit/crash da sessão |
| R2-12 | P3 | hipótese | backlog | `harness/supervise.rs:206-211` | Filho TERM-resistant sobrevive ao quit se o app sair durante a escalada |
| R2-13 | P3 | confirmado | backlog | `pasteboard.rs:101-113` | Nome de arquivo não-UTF8 vira U+FFFD e não é anexado |
| R2-14 | P3 | confirmado | backlog | `pasteboard.rs:221-237` | Paste bloqueia worker async por até 5 s |
| R2-15 | P3 | hipótese | backlog | `pty/io.rs:28-34`, `pty/spawn.rs:127-151` | Último chunk do PTY pode sumir antes do EXIT |

## F1 — assincronia e ciclo de vida no frontend

| ID | Sev. | Confiança | Status | Local | Defeito |
| --- | --- | --- | --- | --- | --- |
| F1-01 | P2 | confirmado | **corrigindo** | `overlays/useSessionMenuActions.ts:97-136` | Clique em A e B pode ativar A por último e criar duas abas |
| F1-02 | P2 | confirmado | **corrigindo** | `hooks/useDiffOpenHandlers.ts:59-103` | Diff abre na aba capturada antes do await, não na aba atual |
| F1-03 | P2 | confirmado | **corrigindo** | `submission/queue.ts:400-449` | Mensagem sai da fila e vira bloco fantasma quando o steer rejeita |
| F1-04 | P2 | confirmado | **corrigindo** | `hooks/useUsageLimitRecovery.ts:81-82` | Card de limite some antes de saber se o envio foi aceito |
| F1-05 | P2 | hipótese | **confirmando** | `hooks/useSessionQueue.ts:176-210` | Fila não-Mono pode ficar ativa e parada após `accepted === false` |
| F1-06 | P3 | confirmado | backlog | `TasksPaneOutput.tsx:32-42` | Resposta antiga de output sobrescreve a atual |
| F1-07 | P3 | confirmado | backlog | `useHistorySessionMutations.ts:51-73` | Pin otimista não reverte quando o IPC falha |
| F1-08 | P3 | confirmado | backlog | `useAttachmentImage.ts:42-52` | Blob URL criado após cleanup vaza |
| F1-09 | P3 | confirmado | backlog | `useSessionCardDrag.ts:68-174` | Overlay/listeners de drag sobrevivem ao unmount |
| F1-10 | P3 | confirmado | backlog | `useMonoHabits.ts:172-269` | Run de hábito continua e publica após o hook ser desligado |
| F1-11 | P3 | confirmado | backlog | `useWorkspacePersistence.tsx:80-103` | Listagem antiga do sidebar vence a nova |
| F1-12 | P3 | confirmado | backlog | `useWorkspaceUsage.tsx:153-172` | `upsertSession` sem catch: unhandled rejection e estado divergente |

## R1 — IPC, estado e persistência (Rust)

Aguardando relatório.

## R3 — rede, forjas e segredos (Rust)

Aguardando relatório.

## F2 — parsing, persistência e entrada não confiável (frontend)

Aguardando relatório.

## Commits de correção

| Achado | Commit | Gate |
| --- | --- | --- |
| — | — | — |
