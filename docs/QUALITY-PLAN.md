# Plano de qualidade — caça a bugs e segunda passada de clean code

## Contexto

As 22 ondas de refatoração eliminaram os god modules: nenhum arquivo de
produção TypeScript passa de 600 linhas e o maior módulo Rust funcional tem
562. A base está estável: 5.046 testes TS, 789 Rust, browser 6/6, boundaries
24/24.

O gargalo agora não é mais tamanho de arquivo. É **defeito silencioso**:
caminhos de erro engolidos, corridas de ciclo de vida, parsing de entrada não
confiável e estados que sobrevivem a operações assíncronas. Em paralelo, ainda
há 72 arquivos entre 400 e 600 linhas que concentram responsabilidade demais
para revisão.

Este plano separa as duas coisas. Primeiro bugs; depois legibilidade. Nunca no
mesmo commit.

## Princípios

1. **Bug real antes de estilo.** Um achado só entra se tiver gatilho concreto,
   impacto descrito e caminho de código identificado.
2. **Teste primeiro.** Todo P0/P1/P2 corrigido ganha um teste de regressão que
   falha no código atual e passa no corrigido.
3. **Fix e refactor não se misturam.** O commit de correção é mínimo; o split
   vem depois, em commit próprio.
4. **Auditoria é read-only.** Os agentes de auditoria não editam a árvore.
5. **Escopo por arquivo.** Um agente de correção toca apenas o cluster do
   achado e seus testes.
6. **Gate por onda.** `check:all`, browser quando houver UI, boundaries e
   auditoria de escopo.

## Rubrica de severidade

| Nível | Critério | Ação |
| --- | --- | --- |
| **P0** | Crash, perda de dados, execução de comando/URL não confiável, vazamento de segredo | Corrigir imediatamente, com teste |
| **P1** | Fluxo principal quebrado, corrupção silenciosa, processo órfão, estado preso | Corrigir na onda |
| **P2** | Edge case reproduzível com impacto real (arquivo grande, input estranho, concorrência) | Corrigir na onda |
| **P3** | Cosmético, teórico, melhoria de mensagem | Registrar no backlog, não corrigir agora |

Achados sem reprodução ficam marcados como **hipótese** e não viram commit até
serem confirmados.

## Ondas

### Onda 23 — Auditoria Rust (read-only, 3 agentes)

| Agente | Escopo | Foco |
| --- | --- | --- |
| R1 | `commands/`, `control/`, `session_store/`, `settings_file.rs`, `app_paths.rs`, `autostart.rs`, `desktop_integration.rs`, `error.rs` | Validação de IPC, path traversal, erro engolido, escrita não atômica, lock em async |
| R2 | `pty*`, `harness/**`, `fs_watch*`, `worktree_lifecycle.rs`, `power.rs`, `pasteboard.rs`, `background_work.rs` | Órfãos, double-kill, kill antes do spawn, timeout, watcher duplicado, output após exit |
| R3 | `gitlab/`, `azure_devops/`, `jira/`, `linear/`, `worktrees/`, `remote/`, `link_preview/`, `work_item_http.rs`, `fs/github.rs`, `mcp/`, `opencode_account.rs`, `ssh_askpass.rs` | HTTP sem timeout/status, paginação, token em log/erro, URL/path injection, parsing |

### Onda 24 — Auditoria frontend (read-only, 2 agentes)

| Agente | Escopo | Foco |
| --- | --- | --- |
| F1 | `app/hooks/`, `app/shell/`, `features/workspace/`, `features/orchestration/`, `features/connections/`, `shared/hooks/`, `integrations/harness/core/` | Corrida de efeito, closure velha, timer/listener sem cleanup, double-submit, update após unmount, rollback otimista |
| F2 | `features/settings/model/`, `features/automations/model/`, `features/monos/model/`, `features/sessions/model/{userQuestion,handoff,catalog}`, `features/files/`, markdown/link preview, `shared/lib/` | JSON/localStorage sem guarda, migração de schema, dado corrompido, XSS/URL perigosa, path, perda de dado |

### Onda 25 — Correção dos bugs confirmados

- Triagem dos relatórios: P0/P1/P2 confirmados entram; hipóteses vão para o
  backlog com o teste que as provaria.
- Um agente por cluster de arquivo, com teste de regressão antes do fix.
- Commits `fix(<área>): ...`, um achado por commit.
- Gate completo ao final da onda.

### Onda 26 — Clean code 500–600 (28 arquivos)

Quatro lotes, agrupados por feature para evitar conflito:

| Lote | Arquivos |
| --- | --- |
| A | `orchestrationControl.ts`, `SearchableProjectPicker.tsx`, `ProfilesTab.tsx`, `Popover.tsx` |
| B | `TabGroupMenu.tsx`, `McpSettings.tsx`, `BinaryFileView.tsx`, `TranscriptToolCall.tsx` |
| C | `SkillsPage.tsx`, `MonoChangesView.tsx`, `ProjectBackgroundDialog.tsx`, `child.ts` |
| D | `useWorkspaceTabLifecycle.ts`, `PerformanceSection.tsx`, `userQuestion.ts`, `BranchPicker.tsx` |
| E | `keybindings.ts`, `mono.ts`, `registry.ts`, `workspaceTabGroups.ts` |
| F | `snakeArcade.ts`, `AgentTranscript.tsx`, `CheckRepairProgress.tsx`, `ComposerRunner.tsx` |
| G | `profiles.ts`, `useWorkspaceOrchestration.tsx`, `OpenCodeSettings.tsx`, `InboxPage.tsx` |
| H | `MonoComposer.tsx`, `automations.ts`, `handoff.ts`, `SurfaceTabs.tsx` |

Meta: nenhum arquivo acima de 400 linhas ao final da onda. Mesmos invariantes
das ondas 1–22 (fachada, exports, DOM/aria, comparação diferencial quando
couber).

### Onda 27 — Clean code 400–500 (44 arquivos)

Seis lotes por feature. Mesma regra: extrair responsabilidade, não criar
camadas cerimoniais. Arquivos com forte acoplamento a modelo podem permanecer
acima de 400 se o split não reduzir custo real — decisão registrada.

### Onda 28 — Endurecimento e fechamento

- Revisar os 23 `catch` silenciosos: cada um vira log, propagação ou comentário
  justificando o descarte.
- Cobrir com teste os fluxos corrigidos que ainda não tinham cobertura.
- Atualizar `docs/ARCHITECTURE.md` e este plano com o registro final.
- Gate completo e CI verde.

## Formato do relatório de auditoria

Cada agente entrega, em português:

| Campo | Conteúdo |
| --- | --- |
| ID | `R1-01`, `F2-03`... |
| Severidade | P0–P3 |
| Confiança | confirmado / hipótese |
| Local | `arquivo:linha` |
| Sintoma | o que o usuário vê ou perde |
| Gatilho | passos concretos que levam ao defeito |
| Causa | por que o código atual falha |
| Correção sugerida | mudança mínima, sem refactor |
| Teste | como provar (arquivo/cenário) |

Regras do relatório: máximo 15 achados por agente, ordenados por severidade;
sem itens de estilo, nomenclatura ou "seria bom"; `unwrap` só conta se estiver
em caminho de produção alcançável por input; avisos de lint já aceitos pelo CI
não são bugs.

## Gate de cada onda

```bash
pnpm run check:all
pnpm exec playwright test tests/browser/app.spec.ts --project=chromium
node --test scripts/audit-scope.test.cjs
```

Rust: `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings`,
`cargo test`. Browser só quando a mudança tocar UI.

## Registro

| Onda | Status | Commits | Gate |
| --- | --- | --- | --- |
| 23 — auditoria Rust | concluída | — | 3 relatórios (R1/R2/R3) |
| 24 — auditoria frontend | concluída | — | 2 relatórios (F1/F2) |
| 25 — correções | concluída (2 P2 em backlog) | 26 fixes | check:all + browser |
| 26 — clean code 500–600 | concluída (28/28) | 28 commits | 5.291 testes + browser |
| 27 — clean code 400–500 | em execução (8/44 + queue) | 9 commits | 5.411 testes + browser |
| 28 — endurecimento | pendente | — | — |

### Onda 25 — resultado

- 5 auditorias, 63 achados triados; 32 corrigidos (1 P0, 5 P1, 26 P2 confirmados).
- 26 commits de correção, todos com teste de regressão.
- Backlog confirmado: R1-07 (credencial de controle com falha silenciosa) e
  R2-06 (watcher não se re-arma após `rm -rf`).
- Hipóteses P2/P3 permanecem registradas em `docs/BUG-AUDIT.md`.

### Onda 26 — concluída (28/28)

| Arquivo | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `orchestrationControl.ts` | 598 | **114** + 5 módulos | `e9f13b8` |
| `Popover.tsx` | 588 | **22** + 6 módulos | `0c3c2d4` |
| `SearchableProjectPicker.tsx` | 597 | **115** + 5 módulos | `78b00c2` |
| `ProfilesTab.tsx` | 595 | **118** + 4 módulos | `db5ca1a` |
| `TabGroupMenu.tsx` | 584 | **159** + 6 módulos | `18cfa5e` |
| `McpSettings.tsx` | 584 | **147** + 6 módulos | `95e77f5` |
| `BinaryFileView.tsx` | 575 | **129** + 4 módulos | `c04c028` |
| `TranscriptToolCall.tsx` | 573 | **9** + 5 módulos | `69ebda1` |
| `SkillsPage.tsx` | 570 | **71** + 6 módulos | `7af7f0d` |
| `MonoChangesView.tsx` | 562 | **151** + 3 módulos | `4964952` |
| `ProjectBackgroundDialog.tsx` | 557 | **91** + 5 módulos | `e7f0f40` |
| `child.ts` | 555 | **227** + 4 módulos | `dc2d391` |
| `useWorkspaceTabLifecycle.ts` | 544 | **41** + 5 módulos | `0b9689e` |
| `BranchPicker.tsx` | 530 | **212** + 5 módulos | `ca6efcf` |
| `PerformanceSection.tsx` | 533 | **216** + 4 módulos | `ed4dc03` |
| `userQuestion.ts` | 532 | **36** + 6 módulos | `751fd86` |
| `keybindings.ts` | 530 | **39** + 5 módulos | `9b6cd9f` |
| `workspaceTabGroups.ts` | 525 | **39** + 4 módulos | `bab8cc6` |
| `mono.ts` | 528 | **43** + 8 módulos | `f289dba` |
| `registry.ts` | 526 | **72** + 4 módulos | `a0a67e5` |
| `CheckRepairProgress.tsx` | 519 | **44** + 3 módulos | `8978326` |
| `ComposerRunner.tsx` | 513 | **96** + 4 módulos | `e47e359` |
| `snakeArcade.ts` | 521 | **79** + 6 módulos | `2c3ddce` |
| `AgentTranscript.tsx` | 519 | **308** + 9 módulos | `e741585` |
| `profiles.ts` | 521 | **45** + 7 módulos | `11729ad` |
| `useWorkspaceOrchestration.tsx` | 507 | **46** + 7 hooks | `a829bef` |
| `OpenCodeSettings.tsx` | 502 | **66** + 6 módulos | `3ac5efd` |
| `InboxPage.tsx` | 498 | **36** + 5 módulos | `0df7526` |

Gate: **666 arquivos / 5.291 testes**; Rust **858**; browser **6/6**;
boundaries **24/24**. Nenhum desses 28 arquivos passa de 400 linhas.

### Onda 27 — parcial (8/44 + queue)

| Arquivo | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `queue.ts` (>500) | 532 | **20** + 6 módulos | `0403a16` |
| `MonoComposer.tsx` | 498 | **179** + 5 módulos | `6b4d009` |
| `automations.ts` | 497 | **56** + 5 módulos | `3907913` |
| `pixels.ts` | 490 | **69** + 4 módulos | `43e7309` |
| `TerminalView.tsx` | 480 | **141** + 5 módulos | `1b400a3` |
| `handoff.ts` | 480 | **40** + 6 módulos | `c3142e9` |
| `SurfaceTabs.tsx` | 479 | **60** + 7 módulos | `177c1da` |
| `monoPanelParts.tsx` | 477 | **17** + 3 módulos | `9c5edba` |
| `FilePicker.tsx` | 476 | **107** + 3 módulos | `e87e20b` |

Gate: **675 arquivos / 5.411 testes**; Rust **858**; browser **6/6**;
boundaries **24/24**.

Também estabilizei o teste de backpressure do PTY, que falhava sob carga por
usar uma espera fixa de 30 ms (`86f15a0`).

Estado dos arquivos de produção: nenhum funcional acima de 500; o único acima
de 500 é o dicionário `ptBR/shell.ts` (509). Restam 36 arquivos entre 400 e 500
para completar a Onda 27, além da Onda 28 (revisão dos `catch` silenciosos e
fechamento).
