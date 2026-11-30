import type { Locale } from "../../../shared/lib/locale";

/**
 * User-facing release notes in the interface language. The bundled CHANGELOG
 * stays the English source of truth; versions translated here override only
 * the body shown in "What's new". Older entries fall back to the changelog.
 */
const PT_BR: Record<string, string> = {
  "0.21.1": `### Adicionado

- O updater do AppImage agora consulta o GitHub Releases (\`latest.json\`),
  verifica a assinatura, baixa a nova imagem e reinicia o app. O workflow de
  release publica o AppImage assinado, o \`.sig\` e o manifesto.
- Instalações \`.deb\` e \`.rpm\` continuam atualizando pelo apt/dnf.

### Corrigido

- O AppImage é re-assinado depois do repack, para o updater aceitar os bytes
  publicados.
`,
  "0.21.0": `### Adicionado

- O seletor de modelos do OpenCode mantém os metadados do provedor e mostra
  os grupos Default / OpenCode e OpenCode Go.
- O uso de contexto passa a mostrar tokens em cache, de raciocínio e de
  escrita de cache, com o limiar de compactação e o botão Compactar agora.

### Alterado

- Build somente para Linux: ramos, ícones e caminhos de inicialização do
  Windows e do macOS foram removidos.
- A interface segue o idioma do sistema, inglês ou português do Brasil.
- Sessões e automações salvas com modos retirados (\`workspace-write\`, \`auto\`,
  \`auto-accept-edits\`) passam a abrir como Supervisionado, sem ganhar acesso
  total.

### Corrigido

- Travessia de caminho em operações de arquivo, injeção de CRLF em requisições
  HTTP, poluição de protótipo em lookups da interface e escapes ANSI de 8 bits.
- Corridas e vazamentos no runtime: cache de inbox obsoleto, rejeições não
  tratadas, listeners e timers sem limpeza e \`kill(-1)\` em grupos de processos.
- Acesso por teclado: foco visível em controles que só apareciam no hover,
  ícones decorativos ocultos de tecnologias assistivas e imagens com dimensões.

### Removido

- Os plugins de qualidade e sandbox embutidos no OpenCode; o app não os injeta
  mais no servidor e remove as cópias gerenciadas por versões anteriores no
  primeiro boot.
- Os alvos de bundle e ícones do Windows e do macOS.
`,
  "0.20.84": `### Alterado

- A lista de mensagens parou de varrer o histórico inteiro a cada
  atualização do stream, e turnos antigos não repintam quando só o turno vivo
  muda. No teste de 20 turnos, 2 repintam por atualização.
`,
  "0.20.83": `### Adicionado

- A cota do OpenCode Go agora aparece também nas sessões do DeepSeek
  Harness que usam a rota opencode-go. O chip lê o serviço local do
  OpenCode; o SDK do DSH não expõe as janelas da assinatura.
`,
  "0.20.82": `### Adicionado

- Cartões de tarefas encerrados agora têm um X para dispensar; somem do
  transcript e do dock do compositor.

### Corrigido

- Um turno concluído sem texto agora mostra um aviso, em vez de deixar só o
  cronômetro e um espaço vazio.
`,
  "0.20.81": `### Corrigido

- Mudar o modo de acesso numa sessão viva do DeepSeek Harness agora aplica o
  preset na hora, sem esperar o próximo turno.
`,
  "0.20.80": `### Adicionado

- Servidores MCP do DeepSeek Harness agora podem ser gerenciados em
  Configurações → DeepSeek Harness, com transporte stdio ou streamable-http.

### Corrigido

- Apagar uma conversa do DeepSeek Harness também remove a sessão salva no
  store do DSH depois da confirmação.
`,
  "0.20.79": `### Corrigido

- Pausar, retomar e limpar o goal agora rodam como comando nativo no card e
  no menu \`/goal\`: sem mensagem de usuário nem turno do assistente, e o
  clear vale mesmo com o turno do goal rodando. A ponte reconecta uma sessão
  adormecida antes de enviar.
`,
  "0.20.78": `### Corrigido

- O tempo de trabalho agora vira horas: um turno de 73m 8s aparece como
  \`1h 13m\` em vez de continuar contando minutos depois dos 59. Transcript,
  agentes ao vivo, tarefas e hábitos usam o mesmo formatador.
`,
  "0.20.77": `### Corrigido

- Subagentes do DeepSeek Harness agora mostram o que fizeram e a resposta
  final na linha de spawn. Os eventos da sessão filha (mensagens, comandos e
  resultados) entram no run do pai em vez de serem descartados; o SDK não
  permite reabrir a sessão filha como um chat separado.
`,
  "0.20.76": `### Corrigido

- Uma mensagem enviada durante um turno do DeepSeek Harness agora entra na
  fila nativa do próprio harness na hora, em vez de esperar na fila local do
  KernelCode. Ela fica visível na fila até o harness confirmar a mensagem e
  então aparece no transcript no turno que a consome. O SDK não tem remoção
  por mensagem: uma mensagem admitida só pode ser descartada parando a sessão.
`,
  "0.20.75": `### Corrigido

- O compositor mostra o nome amigável do modelo desde a abertura: o rótulo
  com prefixo do provedor (\`opencode-Go/...\`) não aparece mais enquanto o
  catálogo ao vivo não responde.
- Mensagens de erro do DeepSeek Harness (sessão perdida, timeouts de turno e
  de comando, modelo inválido, versão sem suporte e encerramento do processo)
  agora seguem o idioma da interface, sem nomes de métodos do protocolo.
- Ferramentas desconhecidas do DSH aparecem com palavras legíveis em vez do
  nome cru em snake_case, e o título de fallback do DSH não disputa mais com
  o título gerado da sessão.
- O motivo de falha do probe na tarja de conexão ficou mais curto e não repete
  "Não foi possível".
`,
  "0.20.74": `### Adicionado

- Integração com o DeepSeek Harness: catálogo de modelos tolerante a
  inicialização fria, herança dos servidores MCP configurados no perfil Web,
  presets de acesso iguais aos modos do KernelCode e geração de títulos de
  sessão, commit, pull request e branch pelo próprio DSH.
- Na primeira execução, o KernelCode cria \`~/Desktop\` quando a conta não tem
  essa pasta.
- A leitura de um job em background mostra o label do comando que o produziu
  em vez do nome da ferramenta.

### Corrigido

- Turnos do DSH completam por \`session/wait\`, jobs em background aparecem e
  mantêm a sessão ocupada, e fins por limite ou bloqueio são reportados como
  tais em vez de "concluído".
- Uma sessão do DSH aberta em outro cliente agora explica o conflito em vez de
  mostrar o erro de protocolo.
- Mudanças de modelo, MCP ou permissão no DSH Web chegam ao próximo probe ou
  sessão sem reiniciar o KernelCode.
- "Workspace write" no DSH não pede aprovação dentro do projeto; "Supervised"
  continua pedindo e "Full access" segue sendo o único modo fora do workspace.
- Aprovações do DSH não oferecem mais "Always allow"; a task list fecha com o
  turno que a escreveu, subagentes paralelos ficam na linha do spawn certa e
  os cards de goal e de mudanças gravadas seguem o composer.
- O probe ACP e os runs efêmeros removem suas sessões do store do DSH.
`,
  "0.20.73": `### Corrigido

- A recuperação de um anexo rejeitado pelo provedor agora encontra o turno de
  usuário anterior mesmo quando o 2.3.2 não envia \`parentID\`, em vez de
  deixar a sessão presa.
- Títulos de sessão, mensagens de commit, conteúdo de pull request e nomes de
  branch usam a rota de geração de texto sem sessão, então não criam, streamam
  e apagam mais uma sessão temporária do OpenCode.
- \`PATCH /session/{id}\` é tratado como a escrita 204 que ele é, em vez de ser
  tipado como uma sessão retornada.
- O aviso de "mais novo que o testado" usa a versão do serviço em execução
  quando disponível, caindo para o CLI só quando o serviço não informa versão.

### Adicionado

- Um fixture capturado de turno simples do 2.3.2 agora reproduz um turno real
  de reasoning/texto, passo sem ferramenta e terminal de execução pelo
  cliente.`,
  "0.20.72": `### Corrigido

- Selecionar outro modelo em um cliente do OpenCode agora limpa a leitura da
  janela de contexto do modelo anterior, então o medidor não mostra a janela
  antiga até o próximo turno reportar a nova.

### Adicionado

- Um fixture capturado do OpenCode 2.3.2 agora reproduz os frames reais de
  ciclo de vida da sessão, seleção de modelo/agente, arquivamento e exclusão
  pelo cliente.`,
  "0.20.71": `### Corrigido

- Mensagens do OpenCode 2.3.2 agora leem o modelo do campo aninhado
  \`model\`, então uma sessão reaberta mantém a leitura correta da janela de
  contexto.
- Modelo e agente escolhidos em outro cliente do OpenCode agora são aplicados
  à sessão do KernelCode em vez de serem descartados como eco.
- O histórico de shell lê apenas a página mais nova de mensagens, em vez de
  percorrer a sessão inteira a cada três segundos; a recuperação após
  reconexão usa a mesma leitura limitada.

### Alterado

- OpenCode 2.3.2 é a linha testada. Testes direcionados cobrem mensagens
  paginadas por cursor, metadados tipados de modelo, seleção externa de
  modelo/agente e os formatos de serviço/config; os fixtures de replay de
  turno completo continuam em 2.1.4.`,
  "0.20.70": `### Corrigido

- O nível de pensamento escolhido para uma sessão agora sobrevive ao voltar
  para o modelo dela. O último nível escolhido globalmente era aplicado
  depois do ajuste da própria sessão, então voltar ao modelo trocava o Max
  pelo High padrão do catálogo. O seletor agora salva a escolha na sessão
  imediatamente, sem esperar o debounce do autosave.`,
  "0.20.69": `### Corrigido

- Sessões do OpenCode v2 agora leem a linha do tempo completa de mensagens em
  ordem cronológica, seguindo o cursor do servidor por todas as páginas. Uma
  reconexão não reconstrói mais um turno antigo a partir da página mais nova,
  e o histórico de shell e as estimativas de contexto não leem mais o
  transcript ao contrário.
- Uma sessão com comando em segundo plano ainda rodando não é mais desanexada
  e abortada ao fechar a aba ou trocar de tela. Ela fica anexada até o comando
  terminar, então o turno de continuação não se perde.`,
  "0.20.68": `### Adicionado

- Arquivos .html e .htm agora abrem como páginas renderizadas no painel de
  arquivos, com alternância Prévia/Fonte. CSS, scripts, imagens e fontes
  relativos carregam da pasta do próprio arquivo por uma URL temporária com
  token; a página roda em um frame isolado, segue o tema do app, não busca
  dados e não alcança o KernelCode. Configurações → Chat tem a opção de
  desligar a prévia e abrir .html como texto.

### Corrigido

- Ctrl+Z no composer agora desfaz inserções feitas por slash command, menção,
  troca de modo, citação e outras edições programáticas, em vez de não fazer
  nada. Essas edições preservam o histórico nativo de undo, e o eco do
  rascunho do componente pai não reescreve mais um composer em foco.`,
  "0.20.67": `### Corrigido

- O menu de método de merge do pull request agora usa o destaque deslizante
  do app, com espaço entre os três métodos, e as setas mais Enter movem e
  escolhem uma opção.`,
  "0.20.66": `### Corrigido

- As setas do modelo, do modo de acesso e do diretório de trabalho agora
  animam o giro de 180° ao abrir ou fechar o popover, como os selects das
  Configurações, em vez de virar de uma vez enquanto o menu desliza. Com
  movimento reduzido, a transição é pulada.`,
  "0.20.65": `### Corrigido

- Abrir o Inbox agora marca como lido o item mais recente que ele abre
  sozinho, então o ponto de não lido some sem um segundo clique.
- Os controles de pull request (merge, draft, ready, fechar e reabrir) ficam
  ocultos quando a conta GitHub conectada tem apenas permissão de leitura ou
  triagem no repositório, em vez de deixar a ação falhar depois da confirmação.`,
  "0.20.64": `### Alterado

- O cartão de respostas mostra a pergunta completa em vez de apenas o cabeçalho
  curto, esconde a contagem redundante quando há uma única pergunta e não
  repete o ícone de pergunta que já está na linha da ferramenta.

### Corrigido

- Uma chamada de pergunta que forma um grupo de atividade de uma etapa não
  mostra mais o ícone genérico da fase ao lado do próprio ícone de pergunta.`,
  "0.20.63": `### Adicionado

- As respostas escolhidas agora aparecem como um cartão no transcript: uma
  linha por pergunta, as opções selecionadas como chips, texto livre e marca
  de ignorada, em vez de uma única fileira compacta de cápsulas.

### Corrigido

- O cartão de identidade do Discord ganhou espaço acima e não fica mais colado
  na descrição da seção.
- A animação de partículas do título na barra lateral não reinicia mais no
  meio de uma varredura quando o harness manda um título provisório seguido
  do nome gerado da sessão.`,
  "0.20.62": `### Corrigido

- As respostas da pergunta agora aparecem abaixo da linha da pergunta na
  trilha de trabalho recolhida. As cápsulas de resposta eram espremidas ao lado
  do resumo até sumirem, e a trilha escondia o ícone da linha; os dois ficam
  visíveis agora.
- O bloco da conta do Discord virou um cartão de identidade: avatar maior,
  nome de exibição, @handle, selo de conexão e ID da conta.`,
  "0.20.61": `### Adicionado

- "Iniciar minimizado" acompanha "Iniciar com o sistema": a entrada de
  autostart recebe a flag "--minimized" e o KernelCode abre oculto em segundo
  plano.

### Alterado

- A verificação manual de atualizações mostra o resultado dentro do app. A
  caixa nativa do GTK/WebKit sumiu, e uma atualização disponível abre o diálogo
  do próprio app com as notas da versão.
- A janela de novidades traduz os títulos das seções e as notas recentes para o
  idioma da interface.
- Os seletores das Configurações usam o mesmo destaque deslizante do resto do
  app, sem tooltip nativo duplicado ao passar o mouse.
- Os seletores de modelo dos provedores agrupam por provedor (plano de API), e
  uma recarga do catálogo mantém o padrão atual em vez de promover um modelo
  novo.

### Corrigido

- O cargo test não envia mais a notificação "banco de sessões recuperado" ao
  corromper seu banco temporário, que parecia um aviso real de corrupção
  durante o desenvolvimento.`,
  "0.20.60": `### Adicionado

- Metadados AppStream para o app empacotado, instalados pelo .deb, .rpm e
  AppImage, e validados pelo appimagetool durante o repack. A entrada de
  desktop agora tem nome genérico, palavras-chave de busca e suporte a
  notificações.

### Alterado

- As descrições do app, do bundle e do crate citam os dois runtimes em vez de
  apenas OpenCode, e os metadados da página do projeto seguem o mesmo texto.

### Corrigido

- A linha da ferramenta de pergunta agora diz "Preparando formulário de
  perguntas" enquanto a chamada roda e mostra um ícone de pergunta em vez do
  spinner genérico. Quando respondida, a linha mantém o que foi perguntado e o
  que foi escolhido, incluindo respostas livres, em vez de sumir no texto
  "pergunta".
- As respostas do DeepSeek Harness são lidas do lote de respostas da chamada,
  para que o transcript as relacione com as perguntas.`,
  "0.20.59": `### Corrigido

- A presença do Discord agora lê a resposta do Discord a cada atualização de
  atividade e mostra uma atividade recusada em vez de fingir que foi aceita;
  uma invariante de socket quebrada reconecta sem derrubar o worker; e o
  relógio do turno é congelado fora da fase de render, para que um render
  descartado não o vaze.
- O cartão ocioso nomeia o projeto uma vez, o texto de atividade da marca é
  traduzido, avatares animados aparecem como GIF, a inicial de fallback
  preserva nomes com emoji, a origem de imagem do CSP é limitada ao caminho de
  avatares do Discord, e um listener de status com falha não deixa mais uma
  rejeição sem tratamento.`,
  "0.20.58": `### Corrigido

- Um turno retomado não mostra mais o modelo padrão do harness quando o modelo
  salvo está ausente do catálogo recarregado. O composer já mantinha o id real;
  o rótulo por turno agora também mantém.`,
};

export function localizedReleaseNotes(
  locale: Locale,
  version: string,
): string | undefined {
  if (locale !== "pt-BR") return undefined;
  return PT_BR[version.trim()];
}
