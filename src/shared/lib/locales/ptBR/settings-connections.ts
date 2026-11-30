export const ptBRSettingsConnections = {
  "settings.opencode.refresh": "Atualizar",
  "settings.opencode.check_updates": "Verificar atualizações",
  "settings.opencode.update_all": "Atualizar todos",
  "settings.opencode.update": "Atualizar",
  "settings.opencode.updating": "Atualizando…",
  "settings.opencode.loading": "Lendo plugins e configuração…",
  "settings.opencode.error":
      "Não foi possível ler o estado do OpenCode.\n\n{detail}",
  "settings.opencode.stream_filter.title": "Stream de eventos",
  "settings.opencode.stream_filter.description":
      "Decida quais eventos o serviço do OpenCode envia para o app.",
  "settings.opencode.stream_filter.label":
      "Só os eventos que este build entende",
  "settings.opencode.stream_filter.row_description":
      "Desligado: chega tudo e o app descarta o que não usa. Ligado: o servidor manda só os eventos que o app usa, e tipos novos de versões futuras do OpenCode ficam de fora.",
  "settings.opencode.plugins": "Plugins instalados",
  "settings.opencode.plugins_description":
      "Plugins que você instalou para este projeto ou para a sua conta. Os nativos do OpenCode ficam ocultos.",
  "settings.opencode.plugins_empty": "Nenhum plugin instalado",
  "settings.opencode.plugins_empty_description":
      "As ferramentas e os provedores do próprio OpenCode continuam ativos; eles não são plugins seus e ficam fora desta lista.",
  "settings.opencode.native_show": "Mostrar plugins nativos ({count})",
  "settings.opencode.native_hide": "Ocultar plugins nativos",
  "settings.opencode.source.builtin": "Nativo",
  "settings.opencode.source.package": "Pacote npm",
  "settings.opencode.source.local": "Plugin local",
  "settings.opencode.source.other": "Plugin",
  "settings.opencode.state.active": "Ativo",
  "settings.opencode.state.pending": "Pendente",
  "settings.opencode.state.loading": "Carregando",
  "settings.opencode.state.failed": "Falhou",
  "settings.opencode.state.disabled": "Desativado",
  "settings.opencode.update_hint":
      "Atualizar um plugin reinicia o serviço do OpenCode. As sessões continuam salvas e o stream de eventos reconecta. O KernelCode não instala nem remove plugins do OpenCode; edite a configuração do projeto ou do usuário para isso.",
  "settings.opencode.config": "Arquivos de configuração",
  "settings.opencode.config_description":
      "Na ordem em que o OpenCode lê. O primeiro tem precedência.",
  "settings.opencode.config_empty":
      "O OpenCode não informou arquivos de configuração para este projeto.",
  "settings.opencode.config_directory": "diretório",
  "settings.opencode.config_document": "documento",
  "settings.opencode.config_keys": "{count} chaves",
  "settings.opencode.reveal": "Revelar",
  "settings.opencode.config_readonly":
      "A configuração é somente leitura aqui. Edite o arquivo para mudar. Regras de permissão e políticas do workspace ficam em Permissões.",
  "settings.opencode.status_failed": "Falhou ao carregar",
  "settings.opencode.status_outdated": "Atualização disponível",
  "settings.worktrees.project.label": "Worktrees do projeto",
  "settings.worktrees.create": "Criar worktree",
  "settings.worktrees.intro":
      "Sessões podem compartilhar um worktree. Excluir um mantém suas sessões por padrão e descarta alterações não commitadas. Seu branch e commits são mantidos.",
  "settings.worktrees.refresh": "Atualizar",
  "settings.worktrees.refresh_aria": "Atualizar worktrees",
  "settings.worktrees.refresh_failed":
      "Falha ao atualizar: {error}. Clique para tentar de novo.",
  "settings.worktrees.add_project":
      "Adicione um projeto para gerenciar seus worktrees.",
  "settings.worktrees.loading": "Carregando worktrees…",
  "settings.worktrees.empty_title": "Nenhum worktree adicional",
  "settings.worktrees.empty_body":
      "Crie um worktree para trabalhar em outro branch numa pasta separada.",
  "settings.worktrees.unlock_first": "Destrave este worktree no Git primeiro",
  "settings.worktrees.branch_first":
      "Crie um branch antes de excluir este worktree destacado",
  "settings.worktrees.selected_folder": "Pasta do projeto selecionada",
  "settings.worktrees.current_branch": "Branch atual: {branch}",
  "settings.worktrees.detached_at": "Destacado em {hash}",
  "settings.worktrees.sessions_using_one": "{count} sessão neste worktree está",
  "settings.worktrees.sessions_using_other":
      "{count} sessões neste worktree estão",
  "settings.worktrees.sessions_in_one": "{count} sessão neste worktree",
  "settings.worktrees.sessions_in_other": "{count} sessões neste worktree",
  "settings.worktrees.missing": "Pasta ausente",
  "settings.worktrees.status_unavailable": "Status indisponível",
  "settings.worktrees.dirty": "Alterações não commitadas",
  "settings.worktrees.clean": "Limpo",
  "settings.worktrees.unpushed_one":
      "{count} commit não está em um remoto. Ele permanece no branch.",
  "settings.worktrees.unpushed_other":
      "{count} commits não estão em um remoto. Eles permanecem no branch.",
  "settings.worktrees.unpushed_one_short": "{count} commit",
  "settings.worktrees.unpushed_other_short": "{count} commits",
  "settings.worktrees.unpublished_one": "{count} commit não publicado",
  "settings.worktrees.unpublished_other": "{count} commits não publicados",
  "settings.worktrees.locked": "Bloqueado",
  "settings.worktrees.reveal_aria": "Revelar {name}",
  "settings.worktrees.reveal_title": "Revelar pasta",
  "settings.worktrees.delete_aria": "Excluir {name}",
  "settings.worktrees.reveal_worktree": "worktree",
  "settings.worktrees.delete_title": "Excluir worktree",
  "settings.worktrees.created_in": "Novos worktrees são criados em {path}.",
  "settings.worktrees.error_sessions_kept":
      "Sessões ainda usam este worktree e não puderam ser excluídas.",
  "settings.worktrees.error_sessions_partial":
      "Algumas sessões não puderam ser excluídas, então o worktree foi mantido.",
  "settings.worktrees.error_partial_deleted":
      "As sessões foram excluídas, mas o worktree foi mantido. {error}",
  "settings.worktrees.create_title": "Criar worktree",
  "settings.worktrees.create_intro":
      "Uma cópia de trabalho independente de {path}. Alterações não commitadas existentes ficam na cópia atual.",
  "settings.worktrees.branch_label": "Branch",
  "settings.worktrees.branch_type": "Tipo de branch",
  "settings.worktrees.branch_new": "Criar um novo branch",
  "settings.worktrees.branch_existing": "Usar um branch local existente",
  "settings.worktrees.branch_search": "Pesquisar opções…",
  "settings.worktrees.existing_label": "Branch existente",
  "settings.worktrees.new_name": "Nome do novo branch",
  "settings.worktrees.choose_branch": "Escolha um branch…",
  "settings.worktrees.no_branches": "Nenhum branch local correspondente",
  "settings.worktrees.new_placeholder": "feature/minha-tarefa",
  "settings.worktrees.start_from": "Começar de",
  "settings.worktrees.base_head": "Commit atual{current}",
  "settings.worktrees.search_options": "Pesquisar opções…",
  "settings.worktrees.search_local": "Pesquisar branches locais…",
  "settings.worktrees.search_refs": "Pesquisar branches e refs…",
  "settings.worktrees.created_in_root": "Criado em {path}",
  "settings.worktrees.cancel": "Cancelar",
  "settings.worktrees.delete_title_confirm": "Excluir worktree?",
  "settings.worktrees.delete_body":
      "Isso exclui definitivamente a cópia de trabalho e tudo que está dentro dela.",
  "settings.worktrees.delete_with_session": "Excluir worktree e sessão",
  "settings.worktrees.delete_with_sessions": "Excluir worktree e sessões",
  "settings.worktrees.sessions_kept":
      "mantidas. Selecione um branch ou worktree para continuar.",
  "settings.worktrees.sessions_deleted": "excluídas permanentemente.",
  "settings.worktrees.dirty_discarded":
      "Todas as alterações não commitadas e não rastreadas aqui são descartadas.",
  "settings.worktrees.unchecked_discarded":
      "Não foi possível verificar as alterações. Tudo que não está commitado aqui é descartado.",
  "settings.worktrees.branch_kept": "e seus commits são mantidos.",
  "settings.worktrees.branch_kept_prefix": "O branch",
  "settings.worktrees.branch_kept_bare": "O branch é mantido.",
  "settings.worktrees.unpushed_kept":
      "não estão em um remoto. Eles ficam no branch.",
  "settings.worktrees.delete_sessions_label":
      "Excluir também as sessões associadas",
  "settings.worktrees.picker_choose": "Escolher cópia de trabalho",
  "settings.worktrees.picker_continue":
      "Selecione um branch ou worktree para continuar esta sessão",
  "settings.worktrees.picker_working_copy": "Cópia de trabalho: {path}",
  "settings.worktrees.picker_loading": "Carregando cópias de trabalho…",
  "settings.worktrees.picker_unavailable": "Worktree indisponível",
  "settings.worktrees.picker_no_repo": "Sem repo",
  "settings.worktrees.picker_loading_short": "Carregando…",
  "settings.worktrees.picker_detached": "destacado {ref}",
  "settings.worktrees.picker_detached_row": "Destacado {hash}",
  "settings.providers.default.title": "Agentes",
  "settings.providers.default.description":
      "O KernelCode roda o OpenCode. Escolha o agente padrão; o modelo fica em CLIs de agente.",
  "settings.providers.default.project_description":
      "Escolha o agente padrão de {project}; o modelo de cada agente fica em CLIs de agente.",
  "settings.providers.default.current": "Atual: {harness}",
  "settings.providers.default.badge": "Padrão",
  "settings.providers.default.hidden": "Oculto do seletor de modelos",
  "settings.providers.default.model": "Modelo do agente",
  "settings.providers.default.existing_hint":
      "O modelo do agente padrão vale para novas conversas. Sessões existentes mantêm o modelo com que foram criadas.",
  "settings.providers.group.title": "CLIs de agente",
  "settings.providers.group.description":
      "Um provedor aparece como instalado quando a CLI dele é encontrada no PATH ou em um caminho configurado. O modelo escolhido vale para novas conversas quando este agente for o padrão. Os caminhos de CLI são globais no KernelCode e valem para todo projeto.",
  "settings.providers.binary.too_old":
      "O OpenCode v{version} é antigo demais. Atualize para v{minimum} ou mais recente.",
  "settings.providers.scope.global": "Global",
  "settings.providers.scope.selector": "Escopo dos padrões de provedor",
  "settings.providers.group.project_description":
      "Estas escolhas valem só para {project}. Os caminhos de CLI permanecem globais no KernelCode.",
  "settings.providers.advanced.title": "Avançado",
  "settings.providers.new_layout": "Novo layout",
  "settings.providers.new_layout.description":
      "Usa a versão redesenhada da barra lateral, do seletor de projetos, das abas do espaço de trabalho e do painel direito. Desligue para voltar ao layout clássico.",
  "settings.providers.usage.title": "Uso e privacidade",
  "settings.providers.usage.account.label": "Conta OpenCode",
  "settings.providers.usage.account.description":
      "A conta ativa que o OpenCode usa neste computador.",
  "settings.providers.usage.account.reveal": "Mostrar e-mail",
  "settings.providers.usage.account.hide": "Ocultar e-mail",
  "settings.providers.usage.mask_emails.label": "Mascarar e-mails de contas",
  "settings.providers.usage.mask_emails.description":
      "Desfoca o e-mail da conta OpenCode em Configurações e no popover de uso até um clique, então ele fica fora de capturas de tela.",
  "settings.providers.row.hidden_globally": "Oculto globalmente",
  "settings.providers.row.model_available_one": "{count} modelo disponível.",
  "settings.providers.binary_ui.details_aria":
      "Mostre os detalhes do CLI da {provider}",
  "settings.providers.binary_ui.details_restart_aria":
      "Mostre os detalhes do CLI da {provider}, reinício necessário",
  "settings.providers.binary_ui.path_title": "Caminho do CLI da {provider}",
  "settings.providers.binary_ui.restart_suffix": " — reinício necessário",
  "settings.providers.binary_ui.details": "Detalhes do CLI da {provider}",
  "settings.providers.binary_ui.global_path": "Caminho global",
  "settings.providers.binary_ui.restart_required": "Reinício necessário",
  "settings.providers.binary_ui.auto_detected": "Detectado automaticamente",
  "settings.providers.binary_ui.cli_path": "Caminho do CLI",
  "settings.providers.binary_ui.auto_path_placeholder":
      "Caminho detectado automaticamente",
  "settings.providers.binary_ui.hint":
      "Informe o caminho absoluto do executável do CLI. As mudanças valem depois de reiniciar o KernelCode.",
  "settings.providers.binary_ui.save_failed":
      "Não foi possível salvar o caminho do binário.",
  "settings.providers.binary_ui.use_auto":
      "Usar caminho detectado automaticamente",
  "settings.providers.binary_ui.save_path": "Salvar caminho",
  "settings.providers.binary_ui.unresolved": "Não foi possível resolver o CLI",
  "settings.providers.binary_ui.checking": "Verificando o CLI selecionado…",
  "settings.providers.binary_ui.retry_version":
      "Tente de novo para verificar este CLI",
  "settings.providers.binary_ui.needs_attention": "Precisa de atenção",
  "settings.providers.binary_ui.checking_version": "Verificando versão…",
  "settings.providers.binary_ui.reveal_failed":
      "Não foi possível abrir o local do CLI: {reason}",
  "settings.providers.binary_ui.retry_configured":
      "Repetir caminho configurado",
  "settings.providers.binary_ui.retry_configured_aria":
      "Repetir o caminho configurado da {provider}",
  "settings.providers.binary_ui.retry_auto": "Repetir detecção automática",
  "settings.providers.binary_ui.retry_auto_aria":
      "Repetir a detecção automática da {provider}",
  "settings.providers.binary_ui.open_location": "Abrir local",
  "settings.providers.binary_ui.open_location_aria":
      "Abrir o local do CLI da {provider}",
  "settings.providers.binary_ui.edit_path": "Editar caminho",
  "settings.providers.binary_ui.edit_path_aria":
      "Edite o caminho do CLI da {provider}",
  "settings.providers.binary_ui.last_tested":
      "Última versão testada: v{version}",
  "settings.providers.binary_ui.service_checking":
      "Verificando o serviço em segundo plano…",
  "settings.providers.binary_ui.service_running": "Serviço rodando em {url}",
  "settings.providers.binary_ui.service_stopped":
      "Serviço em segundo plano não está rodando",
  "settings.providers.binary_ui.service_unknown":
      "Estado do serviço em segundo plano indisponível",
  "settings.providers.binary_ui.service_health": "Saúde: {health}",
  "settings.providers.binary_ui.health.healthy": "saudável",
  "settings.providers.binary_ui.health.unreachable": "não responde",
  "settings.providers.binary_ui.health.unknown": "desconhecida",
  "settings.providers.binary_ui.server_version": "Servidor v{version}",
  "settings.providers.idle.label": "Manter agentes ociosos prontos",
  "settings.providers.idle.description":
      "Uma conversa encerrada mantém sua CLI de agente rodando por alguns minutos, então a próxima mensagem começa na hora. Cada uma pode ocupar algumas centenas de MB de memória. Acima desse número, a que está ociosa há mais tempo é encerrada; ela volta na sua próxima mensagem após um curto reinício. Escolha Nenhum numa máquina com pouca memória.",
  "settings.providers.idle.none": "Nenhum",
  "settings.providers.row.models_available_other":
      "{count} modelos disponíveis.",
  "settings.providers.row.model_selector": "Modelo de {harness}",
  "settings.providers.row.use_default": "Usar como padrão",
  "settings.providers.row.show_in_picker": "Exibir no seletor",
  "settings.providers.row.show_in_picker_toggle":
      "Exibir {harness} no seletor de modelos",
  "settings.providers.catalog.retry": "Tentar de novo",
  "settings.providers.catalog.reason.no-binary":
      "Binário do OpenCode não encontrado",
  "settings.providers.catalog.reason.unsupported-version":
      "Versão do OpenCode muito antiga",
  "settings.providers.catalog.reason.models-empty":
      "OpenCode não informou modelos",
  "settings.providers.catalog.reason.parse-error": "Saída do OpenCode ilegível",
  "settings.providers.catalog.reason.probe-failed":
      "O OpenCode não respondeu",
  "settings.mcp.refresh": "Atualizar",
  "settings.mcp.add": "Adicionar servidor MCP",
  "settings.mcp.loading": "Verificando servidores…",
  "settings.mcp.empty": "Nenhum servidor MCP configurado para este provedor.",
  "settings.mcp.scope.project": "Projeto",
  "settings.mcp.scope.user": "Usuário",
  "settings.mcp.transport.local": "Local",
  "settings.mcp.transport.remote": "Remoto",
  "settings.mcp.status.configured": "Configurado",
  "settings.mcp.status.disabled": "Desativado",
  "settings.mcp.status.invalid": "Inválido",
  "settings.mcp.status.connected": "Conectado",
  "settings.mcp.status.pending": "Conectando",
  "settings.mcp.status.failed": "Falhou",
  "settings.mcp.status.needs_auth": "Login necessário",
  "settings.mcp.show_config": "Mostrar configuração",
  "settings.mcp.footer": "Entrar abre o navegador quando um servidor pede.",
  "settings.mcp.add_title": "Adicionar servidor MCP",
  "settings.mcp.add_description":
      "Cole a configuração do servidor e escolha onde adicionar.",
  "settings.mcp.add_scope": "Escopo",
  "settings.mcp.add_name": "Nome",
  "settings.mcp.add_name_hint": "(opcional para um bloco mcpServers)",
  "settings.mcp.add_name_placeholder": "meu-servidor",
  "settings.mcp.add_config": "Configuração JSON",
  "settings.mcp.add_hint":
      "Cole uma entrada de um bloco mcpServers, ou um único objeto de servidor com um nome acima.",
  "settings.mcp.project_secret_warning":
      "A config de projeto é gravada no repositório. Headers e variáveis de ambiente podem conter tokens e acabar commitados. Use o escopo Usuário para segredos.",
  "settings.mcp.add_placeholder":
      '{"mcpServers":{"my-server":{"command":"npx","args":["-y","example-mcp"]}}}',
  "settings.mcp.add_submit": "Adicionar servidor",
  "settings.mcp.add_busy": "Adicionando…",
  "settings.mcp.connections": "Conexões MCP",
  "settings.mcp.connections_description":
      "Servidores configurados para o projeto selecionado e para a sua conta de usuário.",
  "settings.mcp.sign_in": "Entrar",
  "settings.mcp.add_provider_value": "Provedor: {label}",
  "settings.mcp.problem.object": "A configuração precisa ser um objeto JSON",
  "settings.mcp.servers.label": "Servidores MCP",
  "settings.connections.machines.label": "Seus computadores",
};
