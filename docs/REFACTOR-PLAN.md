# Plano de auditoria e refatoração

## Objetivo

Reduzir o custo de manutenção sem mudar comportamento: quebrar god modules e
funções gigantes em unidades com uma responsabilidade, cobrir o comportamento
com testes de caracterização antes de mover código, e manter cada passo
revisável e reversível.

Não é uma reescrita. É uma sequência de extrações pequenas, com o app sempre
verde (`pnpm check:all`, `cargo test`, browser quando o layout muda).

## Diagnóstico (medições de 2026-11-30)

| Métrica | Valor |
| --- | --- |
| TypeScript/TSX (cloc) | 298.635 linhas de código |
| Rust | 46.834 linhas |
| CSS | 5.002 linhas |
| Funções TS/TSX com 80+ linhas | **756** |
| Duplicação exata (jscpd, 20 linhas/120 tokens) | 30 clones, 975 linhas (0,29%) |
| Cobertura global | 84,2% statements · 81,2% branches · 84,1% functions |
| Testes | 589 arquivos / 4.763 testes |
| Rust | 786 testes |

A duplicação não é o problema. O problema é **concentração de responsabilidade**:
poucas funções concentram milhares de linhas e centenas de ramos.

### Top 20 funções por tamanho

| Linhas | Ramos | Local | Função |
| ---: | ---: | --- | --- |
| 7.787 | 1.171 | `src/app/App.tsx:712-8498` | `Workspace` |
| 1.627 | 195 | `src/app/shell/Sidebar.tsx:326-1952` | `SidebarComponent` |
| 1.622 | 415 | `src/app/hooks/useSessionSubmission.ts:133-1754` | `useSessionSubmit` |
| 1.253 | 171 | `src/features/sessions/ui/Composer.tsx:246-1498` | `Composer` |
| 1.138 | 275 | `src/features/connections/ui/RemoteSession.tsx:186-1323` | `ConnectedRemoteSession` |
| 975 | 163 | `src/features/sessions/ui/ModelPicker.tsx:192-1166` | `ModelPicker` |
| 945 | 184 | `src/features/files/ui/FileTree.tsx:226-1170` | `FileTree` |
| 899 | 164 | `src/features/sessions/ui/SessionCard.tsx:78-976` | `SessionCard` |
| 889 | 225 | `src/features/terminal/arcade/pacmanArcade.ts:264-1152` | `createPacmanArcade` |
| 824 | 138 | `src/features/workspace/ui/PaneTree.tsx:208-1031` | `PaneTreeComponent` |
| 752 | 86 | `src/features/inbox/ui/InboxView.tsx:170-921` | `InboxView` |
| 726 | 67 | `src/features/automations/ui/AutomationsView.tsx:645-1370` | `AutomationEditor` |
| 698 | 182 | `src/features/sessions/ui/TranscriptTurn.tsx:98-795` | `TranscriptTurnContent` |
| 646 | 132 | `src/app/shell/TitleBar.tsx:419-1064` | `TitleBarComponent` |
| 646 | 70 | `src/features/connections/ui/ConnectionsSettings.tsx:31-676` | `ConnectionsSettings` |
| 626 | 43 | `src/features/settings/ui/AppearancePage.tsx:487-1112` | `ChatBackgroundCard` |
| 621 | 131 | `src/features/source-control/ui/GitChangesPanel.tsx:358-978` | `ChangedFiles` |
| 617 | 127 | `src/features/source-control/ui/SidebarWorktreeSwitcher.tsx:64-680` | `SidebarWorktreeSwitcher` |
| 599 | 98 | `src/features/sessions/ui/SessionBody.tsx:257-855` | `SessionBody` |
| 590 | 84 | `src/features/notifications/ui/ResourcePressureNotice.tsx:58-647` | `ResourcePressureNotice` |

### God modules Rust

`azure_devops.rs` (1.698), `gitlab.rs` (1.396), `notes.rs` (1.379),
`fs/github.rs` (1.369), `control.rs` (1.349), `checkpoint.rs` (1.336),
`automations.rs` (1.323), `mcp.rs` (1.315), `discord_presence.rs` (1.290),
`worktrees.rs` (1.221), `jira.rs` (1.221), `fs/files.rs` (1.133),
`pty.rs` (1.051).

### Cobertura dos hotspots

`useSessionSubmission.ts` tem 36% de statements e 21% de funções; `child.ts`
24%; `registry.ts` 35%. Esses arquivos não entram em refatoração estrutural
antes de testes de caracterização.

## Princípios

1. **Comportamento primeiro.** Nenhuma extração muda texto, foco, ordem de
   render, contrato de props ou payload de IPC.
2. **Testes antes do movimento.** Um arquivo com cobertura baixa ganha testes
   de caracterização; um arquivo com testes existentes roda a suíte antes e
   depois.
3. **Uma responsabilidade por unidade.** Componente renderiza; hook coordena
   estado/efeito; `model/` é puro; `data/` fala com a bridge; `ui/` não conhece
   IPC.
4. **Sem “big bang”.** Cada PR/commit extrai um bloco coeso e atualiza os
   imports. O app compila em cada passo.
5. **Metas, não vaidade.** O alvo é legibilidade e testabilidade; um arquivo de
   400 linhas com uma responsabilidade é melhor que dois de 200 mal separados.
6. **Sem duplicação nova.** Se duas extrações compartilham estado, o estado
   sobe para um hook pai; não se copia lógica.

## Metas por módulo

| Módulo | Hoje | Meta | Estratégia |
| --- | ---: | ---: | --- |
| `App.tsx` | 8.498 | < 800 | Extrair `Workspace` em shell + hooks de ciclo de vida + views por superfície; CLI handler vira `useCliLaunch`; overlays e paines saem para `app/ui`. |
| `useSessionSubmission` | 1.622 | < 300 | Separar submit gerenciado, submit local, fila, otimista, efeitos e resultado; um hook por responsabilidade. |
| `Sidebar` | 1.954 | < 500 | `SidebarHeader`, `SidebarSessions`, `SidebarProjects`, `SidebarFooter`, `useSidebar*`. |
| `Composer` | 1.498 | < 400 | Campo, toolbar, anexos, pickers, runner e overlays em componentes próprios. |
| `RemoteSession` | 1.323 | < 400 | Header, transcript, composer, conexão e hooks. |
| `ModelPicker` | 1.340 | < 400 | Trigger, lista, detalhe, flyout de settings e hook de catálogo. |
| `FileTree` | 1.200 | < 450 | Árvore, linhas, toolbar e hook de expansão. |
| `SessionCard` | 1.021 | < 350 | Header, meta, preview, ações e menu. |
| `PaneTree` | 1.328 | < 500 | Layout, split, tab, drag e hook de resize. |
| `TranscriptTurn` | ~800 | < 350 | Blocos por tipo, chrome, status e seleção. |
| Rust `fs/github.rs` | 1.369 | < 400 | `process`, `graphql`, `comments`, `auth` (já existem módulos irmãos). |
| Rust `mcp.rs` | 1.315 | < 450 | `config`, `discover`, `transport`, `commands`. |
| Rust `automations.rs` | 1.323 | < 450 | `model`, `store`, `runner`, `triggers`, `commands`. |
| Rust `checkpoint.rs` | 1.336 | < 450 | `state`, `turn`, `commands`, `store`. |

## Ondas

### Onda 0 — medição e plano (concluída)

Ferramentas: `cloc`, `jscpd`, script de funções com a API do TypeScript,
`vitest --coverage`, `check:boundaries`, `cargo test`.

### Onda 1 — auditoria de decomposição (read-only)

Cinco agentes, um por área, com as skills `clean-architecture`,
`kent-beck-style`, `typescript-clean-code`, `tauri-architecture`,
`rust-best-practices`, `code-review-and-quality`, `performance-optimization`:

1. `App.tsx` / `Workspace` / hooks de ciclo de vida.
2. Sessões: `useSessionSubmission`, `Composer`, `RemoteSession`, `ModelPicker`,
   `SessionCard`, `TranscriptTurn`, `SessionBody`, `SessionPane`.
3. Chrome: `Sidebar`, `TitleBar`, `ProjectRail`, `PaneTree`, `FileTree`,
   `InboxView`, `AutomationsView`, `AppearancePage`, `GitChangesPanel`.
4. Rust: os god modules listados.
5. Testes: arquivos gigantes, cobertura baixa e testes de caracterização
   necessários.

Cada relatório entrega: fronteiras, novos arquivos, ordem de extração,
dependências, testes, riscos e critério de aceite.

### Onda 2 — refatoração de baixo risco

Ordem: `ModelPicker` → `SessionCard` → `FileTree` → `Composer` → `Sidebar`.
Cada um começa com a suíte do arquivo verde, extrai um bloco, roda
`tsc`, ESLint e os testes do diretório. Commits separados por extração.

### Onda 3 — sessões e transporte

`useSessionSubmission` (com testes de caracterização primeiro), `RemoteSession`,
`TranscriptTurn`, `SessionBody`, `SessionPane`.

### Onda 4 — `App.tsx`

Fase 4a: handler de CLI → `useCliLaunch`.
Fase 4b: efeitos de layout/medição → hooks nomeados.
Fase 4c: paines e overlays → `app/ui`.
Fase 4d: views por superfície → componentes.
Fase 4e: o que sobrar é o shell; meta < 800 linhas.

### Onda 5 — Rust

Separar `fs/github.rs`, `mcp.rs`, `automations.rs`, `checkpoint.rs`,
`control.rs`, `notes.rs` em módulos por responsabilidade. `cargo test` e
`clippy -D warnings` em cada passo.

### Onda 6 — testes

Dividir `transcriptActivity.test.ts` (2.019 linhas) e
`orchestration.test.ts` (1.457) por comportamento; manter um arquivo de
fixtures compartilhado.

## Definition of Done

- `tsc --noEmit`, `check:tests`, ESLint sem erros novos.
- `vitest` completo verde; `cargo fmt/clippy/test` verdes.
- `check:boundaries` sem aumento de budget.
- Nenhum arquivo de produção acima da meta da onda, ou exceção documentada.
- Nenhuma mudança de comportamento observável (texto, foco, ordem, IPC).

## Riscos

| Risco | Mitigação |
| --- | --- |
| Extração muda closure/estado | Testes de caracterização antes; comparar snapshot de render quando houver. |
| `App.tsx` tem dependências cruzadas | Extrair de fora para dentro: CLI → overlays → paines → views → shell. |
| Cobertura baixa esconde regressão | Não mover arquivo com cobertura < 60% sem testes novos. |
| Refatoração e feature no mesmo commit | Commits separados; qualquer feature espera a onda. |
| Rust com `unsafe`/FFI | Preservar blocos `SAFETY`; revisão dedicada por módulo. |

## Status de execução

Atualizado em 2026-11-30.

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `control_cli.rs` | 864 | **16** (fachada) + 8 módulos | `332b49c` |
| `transcriptActivity.test.ts` / `orchestration.test.ts` | 2.019 / 1.457 | 5 + 5 arquivos, 166 testes preservados | `91a1d1d` |
| `App.tsx` (CLI) | 8.498 | **7.988** | `9f96abc` |
| `FileTree.tsx` | 1.200 | **229** | `8a2a863` |
| `useSessionSubmission` (cobertura) | 36% st / 21% fn | **74% st / 91% fn** | `990b2a8` |
| `ModelPicker.tsx` | 1.340 | **238** | `e9308c0` + `601944d` |
| FileTree bridge / worktree host | — | budgets 24/24 e 112/114 | `3177b76` + `a808127` |

Gate após a onda: `check:all` verde, Rust 789 testes, browser `app.spec` 6/6.

### Onda 3

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `SessionCard.tsx` | 1.021 | **166** | `9f8ba7b` |
| `TranscriptTurn.tsx` | 867 | **148** | `150c497` |
| `TranscriptActivity.tsx` | 1.334 | **19** (barrel) + 7 módulos | `29b0004` |
| `Composer.tsx` | 1.498 | **1.201** (1ª passada) | `1e4cb89` |
| `linear.rs` | 915 | **31** + 7 módulos | `01fd377` |

Gate: `check:all` verde; 40 testes no SessionCard, 131 no TranscriptTurn, 246 no Activity, 16 no Composer, 11 no Linear.

Próxima fila: `SessionBody`/`SessionPane` → `RemoteSession` → `useSessionSubmission` (10 módulos); segunda passada do `Composer` (meta < 900). Rust: `jira` → `gitlab` → `azure_devops` → `fs/github`. App: overlays → layout/paines → views → shell.

### Onda 4

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `SessionBody.tsx` | 855 | **76** | `4b76464` |
| `SessionPane.tsx` | 869 | **236** | `4b76464` |
| `Composer.tsx` (2ª passada) | 1.201 | **853** | `1861ee1` |
| `useSessionSubmission.ts` (1ª metade) | 1.754 | **878** | `13a5514` |
| `RemoteSession.tsx` | 1.323 | **190** | `3bfa264` |
| `jira.rs` | 1.221 | **30** + 7 módulos | `704c817` |

Gate: `check:all` verde; 50 testes em Body/Pane, 26 no Composer, 58 no submission, 100 no RemoteSession, 15 no Jira; `ui-to-bridge` caiu para 111/114.

Próxima fila: segunda metade do `useSessionSubmission` (`events`/`runner`/`result`, meta < 300) → `RemoteSession` ainda tem `useRemoteTurnDispatch` (623) para uma segunda passada → `transcriptTurnView` (481) e `SessionTranscriptSurface` (326). Rust: `gitlab` → `azure_devops` → `fs/github`. App: overlays → layout/paines → views → shell.

### Onda 5

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `useSessionSubmission.ts` | 878 | **89** + `events`/`runner`/`result` | `1c32c56` |
| `useRemoteTurnDispatch.ts` | 623 | **206** | `c02f3fa` |
| `transcriptTurnView.ts` | 481 | **300** + timing/fold/cards | `4cb7a18` |
| `SessionTranscriptSurface.tsx` | 326 | **144** | `5807ea7` |
| `gitlab.rs` | 1.396 | **32** + 7 módulos | `a9004eb` |
| `TitleBar.tsx` | 1.096 | **217** | `45e8708` |

Bridges: `connections.ts` caiu de 27 para 19 importadores; `worktrees.ts` voltou a 24/24. Gate: `check:all` verde, Rust 789, browser 6/6.

Próxima fila: segunda passada de `submission/runner.ts` (858) e `useRemoteTurnCommands` (340) → `TitleTabStrip` (432). Chrome: `ProjectRail` (1.308) → `PaneTree` (1.328) → `Sidebar` (1.954). App: overlays → layout/paines → views → shell. Rust: `azure_devops` → `fs/github`.

### Onda 6

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `submission/runner.ts` | 858 | **198** + `turn`/`turnSetup`/`agentPrompt`/`turnSend` | `6f03ac8` |
| `useRemoteTurnCommands.ts` | 340 | **127** + `remoteTurnMessages`/`remoteTurnRunner`/`remoteTurnHostActions` | `988d201` |
| `TitleTabStrip.tsx` | 432 | **94** + item/slot/overflow/harnesses | `43374fb` |
| `ProjectRail.tsx` | 1.308 | **211** + body/chrome/sections/group/item/meta/model | `dc7212b` |
| `PaneTree.tsx` | 1.328 | **107** + 9 módulos de pane/slide/sash | `83c9f3f` |
| `azure_devops.rs` | 1.698 | **34** + 9 módulos | `228096e` |

Gate: `check:all` verde (622 arquivos / 4.995 testes; Rust 789; browser 6/6; boundaries 24/24). `worktrees.ts` segue em 17 importadores diretos no PaneTree e `connections.ts` sem crescimento.

Próxima fila — Onda 7: `Sidebar` (1.954) → primeira passada do `App` (overlays; 7.990) → `fs/github.rs` (1.369). Depois: `Composer` (853), `orchestrationEngine` (1.932), `transcriptActivity` (1.403), `harness/mod.rs` (1.457) e `notes.rs` (1.379).

### Onda 7

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `Sidebar.tsx` | 1.954 | **237** + 13 módulos | `a917e02` |
| `App.tsx` (overlays) | 7.990 | **6.446** + 21 módulos em `overlays/` | `38d9bdb` |
| `fs/github.rs` | 1.369 | **36** + 7 módulos | `1d1ff05` |

Gate: `check:all` verde (625 arquivos / 5.005 testes; Rust 789; browser 6/6; boundaries 24/24). O plano de auditoria passou a atribuir `src/app/overlays/**` à onda S3.

Próxima fila — Onda 8: segunda passada do `App` (layout/painéis/views/shell; 6.446 → meta < 800), `Composer` (853), `orchestrationEngine` (1.932), `transcriptActivity` (1.403), `harness/mod.rs` (1.457) e `notes.rs` (1.379). Segunda passada curta: `useNavigationMenuActions` (358) e `LinkedWorkItemPanels` (324).

### Onda 8

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `App.tsx` (2ª passada) | 6.446 | **11** + 36 módulos em `shell/` | `f9fbb7e` |
| `Composer.tsx` | 853 | **16** + 5 módulos | `994c0a2` |
| `orchestrationEngine.ts` | 1.932 | **146** + 8 módulos e 12 testes | `3f9edca` |
| `transcriptActivity.ts` | 1.403 | **84** + 10 módulos | `bd62196` |
| `harness/mod.rs` | 1.457 | **57** + 5 módulos | `cb2acd1` |
| `notes.rs` | 1.379 | **41** + 7 módulos | `45b0d14` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24). Meta histórica do `App.tsx` (< 800) batida com folga; `workspaceModelBridge.ts` manteve `connections`/`checkpoint` em 24/24.

Próxima fila — Onda 9: `opencode.ts` (2.799), `opencodeClient.ts` (1.742), `apply.ts` (1.703), `appearance.ts` (1.492), `layout.ts` (1.488) e `control.rs` (1.349). Segunda passada: `useWorkspaceOrchestration` (507), `useNavigationMenuActions` (358) e `LinkedWorkItemPanels` (324).

### Onda 9

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `opencode.ts` | 2.799 | **55** + 18 módulos | `82bc56a` |
| `opencodeClient.ts` | 1.742 | **296** + 10 módulos | `669a8e4` |
| `apply.ts` | 1.703 | **12** + 8 módulos | `0bbcd41` |
| `appearance.ts` | 1.492 | **364** + 7 módulos | `a61cd34` |
| `layout.ts` | 1.488 | **123** + 9 módulos | `a167ac2` |
| `control.rs` | 1.349 | **35** + 8 módulos | `c024848` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24). `integrations-to-features` voltou a 23/23.

Próxima fila — Onda 10: `githubTasks.ts` (1.431), `editorGit.ts` (1.396), `AutomationsView.tsx` (1.388), `sessionStore.ts` (1.367), `FileEditor.tsx` (1.362) e `checkpoint.rs` (1.336).

### Onda 10

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `githubTasks.ts` | 1.431 | **105** + 10 módulos | `2691d04` |
| `editorGit.ts` | 1.396 | **97** + 7 módulos | `ee181ad` |
| `AutomationsView.tsx` | 1.388 | **67** + 10 módulos | `ec8166d` |
| `sessionStore.ts` | 1.367 | **55** + 7 módulos | `8540292` |
| `FileEditor.tsx` | 1.362 | **244** + 11 módulos | `3d75d49` |
| `checkpoint.rs` | 1.336 | **47** + 6 módulos | `adbdd64` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 11: `InboxView.tsx` (1.289), `agentApp.ts` (1.289), `GitChangesPanel.tsx` (1.252), `preview.ts` (1.234), `AppearancePage.tsx` (1.214) e `automations.rs` (1.323). Depois: `AgentMarkdown` (1.202), `NotesView` (1.169), `mcp.rs` (1.315), `discord_presence.rs` (1.290) e `worktrees.rs` (1.221).

### Onda 11

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `InboxView.tsx` | 1.289 | **369** + 7 módulos | `da46182` |
| `agentApp.ts` | 1.289 | **77** + 8 módulos | `dce0827` |
| `GitChangesPanel.tsx` | 1.252 | **175** + 9 módulos | `c7c93da` |
| `preview.ts` | 1.234 | **44** + 6 módulos | `4fb486d` |
| `AppearancePage.tsx` | 1.214 | **42** + 9 módulos | `795b5f3` |
| `automations.rs` | 1.323 | **32** + 6 módulos | `4aca66a` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 12: `AgentMarkdown.tsx` (1.202), `NotesView.tsx` (1.169), `mcp.rs` (1.315), `discord_presence.rs` (1.290), `worktrees.rs` (1.221) e `fs/files.rs` (1.133). Depois: `UnifiedDiffView` (1.021), `InboxComments` (903) e `pty.rs` (1.051).

### Onda 12

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `AgentMarkdown.tsx` | 1.202 | **334** + 9 módulos | `59f6835` |
| `NotesView.tsx` | 1.169 | **238** + 7 módulos | `8c457bc` |
| `mcp.rs` | 1.315 | **26** + 6 módulos | `accdcfc` |
| `discord_presence.rs` | 1.290 | **41** + 7 módulos | `9b090f5` |
| `worktrees.rs` | 1.221 | **35** + 7 módulos | `32399c4` |
| `fs/files.rs` | 1.133 | **49** + 6 módulos | `351d973` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 13: `pacmanArcade.ts` (1.152), `UnifiedDiffView.tsx` (1.021), `InboxComments.tsx` (903), `session.ts` (891), `pty.rs` (1.051) e `fs/git.rs` (990). Depois: `BtwSheet` (874), `InboxPrChecks` (871), `models.ts` (860), `opencodeProtocol` (858), `editorSearch` (858) e `checkpoint/turn.rs` (998).

### Onda 13

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `pacmanArcade.ts` | 1.152 | **213** + 6 módulos | `bbd2213` |
| `UnifiedDiffView.tsx` | 1.021 | **317** + 8 módulos | `2673d4e` |
| `InboxComments.tsx` | 903 | **143** + 5 módulos | `aca6b5d` |
| `session.ts` | 891 | **16** + 5 módulos | `cf219bb` |
| `pty.rs` | 1.051 | **33** + 8 módulos | `ccd1f8e` |
| `fs/git.rs` | 990 | **61** + 8 módulos | `73a6361` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 14: `checkpoint/turn.rs` (998), `BtwSheet.tsx` (874), `InboxPrChecks.tsx` (871), `models.ts` (860), `opencodeProtocol.ts` (858) e `editorSearch.ts` (858). Depois: `OrchestrationPreview` (823), `catalog.ts` (829), `skills.rs` (969) e `remote_ssh.rs` (846).

### Onda 14

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `checkpoint/turn.rs` | 998 | **37** + 8 submódulos | `82ba0bc` |
| `BtwSheet.tsx` | 874 | **166** + 5 módulos | `4e33cc4` |
| `InboxPrChecks.tsx` | 871 | **208** + 7 módulos | `3811000` |
| `models.ts` | 860 | **65** + 4 módulos | `263f4b9` |
| `opencodeProtocol.ts` | 858 | **10** + 4 módulos | `ba8193a` |
| `editorSearch.ts` | 858 | **25** + 4 módulos | `27465ba` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 15: `skills.rs` (969), `remote_ssh.rs` (846), `catalog.ts` (829), `OrchestrationPreview.tsx` (823), `controls.tsx` (815) e `tabGroups.ts` (773). Depois: `mono_transcript.rs` (797), `search.rs` (792) e os arquivos restantes na faixa de 700–800.

### Onda 15

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `skills.rs` | 969 | **24** + 5 módulos | `7565afb` |
| `remote_ssh.rs` | 846 | **24** + 6 módulos | `746ebde` |
| `catalog.ts` | 829 | **24** + 8 módulos | `d18f910` |
| `OrchestrationPreview.tsx` | 823 | **247** + 5 módulos | `041d93e` |
| `controls.tsx` | 815 | **21** + 4 módulos | `414e14d` |
| `tabGroups.ts` | 773 | **57** + 5 módulos | `81aebeb` |

Gate: `check:all` verde (626 arquivos / 5.017 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 16: `mono_transcript.rs` (797), `workspaceSnapshot.ts` (757), `FilePreviewSearch.tsx` (711), `SidebarWorktreeSwitcher.tsx` (705), `SearchView.tsx` (701) e `TerminalGridBackground.tsx` (694).

### Onda 16

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `mono_transcript.rs` | 797 | **145** + 7 módulos | `17c47e4` |
| `workspaceSnapshot.ts` | 757 | **17** + 7 módulos | `bb24315` |
| `FilePreviewSearch.tsx` | 711 | **51** + 5 módulos | `454a8fd` |
| `SidebarWorktreeSwitcher.tsx` | 705 | **128** + 5 módulos | `6df2e09` |
| `SearchView.tsx` | 701 | **155** + 6 módulos | `4ba96f6` |
| `TerminalGridBackground.tsx` | 694 | **234** + 4 módulos | `bf44c94` |

Gate: `check:all` verde (627 arquivos / 5.021 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 17: `search.rs` (792), `window.rs` (742), `resources.rs` (739), `remote.rs` (725), `appearanceSettings.ts` (694) e `sessionFolders.ts` (681).

### Onda 17

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `search.rs` | 792 | **30** + 9 módulos | `315e40c` |
| `window.rs` | 742 | **11** + 4 módulos | `941aa6c` |
| `resources.rs` | 739 | **29** + 6 módulos | `e6071fc` |
| `remote.rs` | 725 | **23** + 6 módulos | `346048c` |
| `appearanceSettings.ts` | 694 | **110** + 3 módulos | `ccf424d` |
| `sessionFolders.ts` | 681 | **47** + 5 módulos | `f0782a2` |

Gate: `check:all` verde (627 arquivos / 5.021 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 18: `GitHistoryGraph.tsx` (678), `ConnectionsSettings.tsx` (676), `shellIntent.ts` (667), `ResourcePressureNotice.tsx` (666), `ChatBackgroundImageControls.tsx` (660) e `reminders.rs` (649).

### Onda 18

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `GitHistoryGraph.tsx` | 678 | **152** + 4 módulos | `d9c4e70` |
| `ConnectionsSettings.tsx` | 676 | **372** + 5 módulos | `9c003d1` |
| `shellIntent.ts` | 667 | **96** + 4 módulos | `6e4ac9a` |
| `ResourcePressureNotice.tsx` | 666 | **102** + 10 módulos | `97515f9` |
| `ChatBackgroundImageControls.tsx` | 660 | **219** + 2 módulos | `5cae9c9` |
| `reminders.rs` | 649 | **35** + 5 módulos | `3d5fa8c` |

Gate: `check:all` verde (627 arquivos / 5.021 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 19 (fechamento dos hotspots > 600): `WorkspacePicker.tsx` (659), `MonoProjectCommit.tsx` (656), `SidebarProjectRail.tsx` (644), `GeneralPage.tsx` (643), `link_preview.rs` (602) e `checkpoint/store.rs` (567). `lib.rs` (626) permanece como raiz de módulos/`generate_handler`.

### Onda 19

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `WorkspacePicker.tsx` | 659 | **91** + 6 módulos e 5 testes | `ea965a6` |
| `MonoProjectCommit.tsx` | 656 | **173** + 5 módulos | `eaacc57` |
| `SidebarProjectRail.tsx` | 644 | **130** + 5 módulos | `6007543` |
| `GeneralPage.tsx` | 643 | **39** + 4 seções | `20b7a8c` |
| `appLifecycle.ts` | 641 | **42** + 4 módulos | `231e6bf` |
| `useProjectMenu.tsx` | 639 | **114** + 5 módulos e 17 testes | `c476d96` |

Gate: `check:all` verde (630 arquivos / 5.043 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 20 (fechamento): `monoHabits.ts` (637), `useCliLaunch.ts` (632), `workspaceThemes.ts` (627), `link_preview.rs` (602), `checkpoint/store.rs` (567) e `session_store/search.rs` (562). `lib.rs` (626) permanece como raiz de módulos/`generate_handler`.

### Onda 20

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `monoHabits.ts` | 637 | **71** + 5 módulos | `05521db` |
| `useCliLaunch.ts` | 632 | **100** + 5 módulos | `d52f136` |
| `workspaceThemes.ts` | 627 | **23** + 5 módulos | `e5d315c` |
| `useTranscriptScrollEngine.ts` | 626 | **158** + 5 módulos | `a591efc` |
| `link_preview.rs` | 602 | **24** + 5 módulos | `0ef943f` |
| `checkpoint/store.rs` | 567 | **134** + 3 submódulos | `0c6ba7f` |

Gate: `check:all` verde (630 arquivos / 5.043 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 21 (última): `attachments.ts` (616), `skills.ts` (614), `SecondOpinionButton.tsx` (613), `MonoOverview.tsx` (613), `UserLinkPreview.tsx` (611) e `session_store/search.rs` (562).

### Onda 21

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `attachments.ts` | 616 | **38** + 3 módulos | `e933924` |
| `skills.ts` | 614 | **79** + 5 módulos | `cd05e49` |
| `SecondOpinionButton.tsx` | 613 | **111** + 3 módulos | `5edf4a2` |
| `MonoOverview.tsx` | 613 | **168** + 4 módulos e 1 teste | `5acf89a` |
| `UserLinkPreview.tsx` | 611 | **27** + 5 módulos | `551121b` |
| `TasksPane.tsx` | 611 | **177** + 3 módulos | `2c8e2e0` |

Gate: `check:all` verde (631 arquivos / 5.046 testes; Rust 789; browser 6/6; boundaries 24/24).

Próxima fila — Onda 22 (fechamento): `platform/tauri/fs.ts` (606) e `ProvidersPage.tsx` (603). Depois disso, nenhum módulo de produção fica acima de 600 linhas, exceto `lib.rs` (raiz de módulos/`generate_handler`).

### Onda 22 (fechamento)

| Frente | Antes | Depois | Commit |
| --- | ---: | ---: | --- |
| `platform/tauri/fs.ts` | 606 | **37** + 3 módulos | `f2abff9` |
| `ProvidersPage.tsx` | 603 | **31** + 6 módulos | `b73452c` |

Gate: `check:all` verde (631 arquivos / 5.046 testes; Rust 789; browser 6/6; boundaries 24/24).

## Status final

- Nenhum arquivo de produção TypeScript acima de 600 linhas. O maior é `orchestrationControl.ts`, com 598.
- O maior arquivo Rust é `lib.rs` (626), que permanece como raiz de módulos e `generate_handler`; o maior módulo funcional é `session_store/search.rs` (562).
- `App.tsx` caiu de 7.990 para 11 linhas; `Workspace`, `Sidebar`, `ProjectRail`, `PaneTree`, `TitleBar`, `Composer`, `SessionBody` e `RemoteSession` operam como fachadas/composições.
- O plano foi executado em 22 ondas, com gate local e CI verdes em todas as publicações.
