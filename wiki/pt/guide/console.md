---
title: O console web
---

# O console web

O console web é a interface do Arkvory no navegador. Ele faz parte do servidor, então você não o instala separadamente. Abra `/console/` no endereço do seu servidor, por exemplo `http://127.0.0.1:8080/console/` no próprio servidor ou `https://arkvory.example/console/` depois de configurar o [HTTPS](../install/https).

O console usa a mesma API HTTP que o [cliente de linha de comando](../protocols/cli) e o [SDK](../protocols/sdk). O servidor verifica cada solicitação. Quando um botão está oculto, isso significa apenas que sua conta ou sua chave não pode usar aquela operação.

## Layout {#layout}

A barra lateral lista as seções. Quando uma seção tem várias páginas, elas aparecem como abas abaixo do título. Em uma tela estreita, o botão [[ui:navigationMenu]] abre as seções.

| Seção                | Páginas                                                                        |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]], [[ui:packages]], [[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]], [[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]], [[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]], [[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]], [[ui:backups]], [[ui:modules]], [[ui:cluster]], [[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]], [[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]], [[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]], [[ui:settingsConsole]]                                         |

As páginas de arquivos trabalham com um único repositório. Escolha-o na lista [[ui:repository]], ao lado das abas: a página aberta passa a mostrar o outro repositório. O botão [[ui:uploadFile]] fica no topo dessas páginas.

[[ui:paletteOpen]], ou Ctrl+K (Cmd+K no Mac), abre uma página, inicia uma ação ou encontra um arquivo pelo nome.

Seu nome, na parte inferior da barra lateral, abre um menu: [[ui:accountOpen]], [[ui:settingsConsole]], a aparência, o idioma, [[ui:tourStart]], [[ui:reportOpen]] e [[ui:signOut]]. No celular, esse menu fica na barra superior.

Cada página tem o próprio endereço, como `#/catalog`, `#/packages` ou `#/backups`. Um artefato aberto tem o endereço `#/artifact/<repository>/<id>`. Você pode salvar esses endereços nos favoritos e enviá-los a outras pessoas. O endereço nunca contém uma senha, uma chave nem um texto de busca. Se você abrir um link antes de entrar, o console o abre depois que você entrar.

Você vê apenas as páginas que sua conta ou chave pode usar:

| Página                                                                              | Quem vê                                                               |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [[ui:administration]], [[ui:updates]], [[ui:modules]], [[ui:privacy]], [[ui:fleet]] | Administradores                                                       |
| [[ui:backups]]                                                                      | Administradores e a chave de recuperação                              |
| [[ui:services]]                                                                     | A chave de recuperação e as chaves de operador com direitos delegados |
| [[ui:cluster]]                                                                      | Administradores de um [cluster](../operate/cluster)                   |

Um ponto ao lado de [[ui:sectionServer]] significa que algo ali precisa de atenção, por exemplo uma nova versão.

## Entrar {#signing-in}

Antes de você entrar, o console mostra apenas o cartão de entrada. As duas páginas de [[ui:sectionHelp]] podem ser abertas sem uma conta.

1. Preencha os campos [[ui:accountName]] e [[ui:password]].
2. Selecione [[ui:signIn]]. Uma sessão dura 12 horas.
3. O console abre os arquivos do primeiro repositório que você pode ler.

Para se conectar com uma chave em vez de uma senha, abra [[ui:keySignIn]], cole a chave e selecione [[ui:connect]]. A chave fica na memória desta aba do navegador. O console nunca a salva.

O botão [[ui:signUp]] aparece somente quando o administrador permite o autocadastro. [[ui:signOut]], no menu da sua conta, encerra a sessão.

Para alterar sua senha ou criar um token de acesso pessoal, abra [[ui:accountOpen]] no mesmo menu. Um token de acesso pessoal é uma chave para as suas próprias ferramentas. Consulte [Contas e acesso](../use/accounts).

### O primeiro proprietário {#the-first-owner}

Uma instalação nova não tem contas. O instalador gráfico do Windows `Arkvory-Setup-x64.exe` emite por conta própria o código de instalação e abre o console com ele, então você começa no passo 3. Com o script do Windows PowerShell, Linux ou Docker, siga todos os passos:

1. No servidor, execute `arkvory owner-code` como administrador. Ele exibe um código de instalação de uso único e um endereço do console que já o contém.
2. Abra o endereço ou abra [[ui:navStart]], expanda [[ui:welcomeOwner]] e informe o código em [[ui:welcomeSetupCode]].
3. Informe um nome e uma senha de pelo menos 10 caracteres e selecione [[ui:welcomeCreate]]. O console faz o seu login.

Um código vale por 24 horas e uma única vez; um novo código substitui o anterior. O formulário só funciona enquanto não há contas. Você nunca informa a chave de recuperação no navegador. O proprietário é um administrador. Ele também recebe acesso de gravação ao repositório `releases` por meio do grupo `arkvory-owners`.

## Arquivos {#library}

### Todos os arquivos {#artifacts}

A página [[ui:catalog]] lista os arquivos publicados do repositório. Pesquise por nome ou por um valor de metadados. Em [[ui:filters]], você também pode indicar um rótulo, e uma chave e um valor exatos. Cada linha mostra o nome, o tamanho, o horário de publicação, os estágios e os rótulos. Selecione o nome para ver os detalhes de um arquivo ou [[ui:download]] para salvá-lo. O botão [[ui:more]] mostra a próxima página.

### Pacotes {#packages}

A página [[ui:packages]] lista as versões UPack registradas. Informe o [[ui:packageName]] exato ou abra [[ui:filters]] para escolher [[ui:packageGroup]], [[ui:sortBy]] e [[ui:groupBy]]. A lista muda na hora. A coluna de estágios mostra onde cada versão foi promovida. Consulte [Pacotes](../use/packages).

### Histórico de arquivos {#file-history}

Um caminho de arquivo, como `builds/game/1.4/GameSetup.exe`, pode apontar para conteúdo novo muitas vezes. Cada alteração é uma nova versão. Em [[ui:history]], selecione um arquivo da lista, ou digite o caminho dele e selecione [[ui:historyLoad]]. Você vê cada versão com o autor e o horário. Você pode abrir qualquer versão para baixar o conteúdo original dela. Restaurar uma versão antiga cria uma nova versão; nada é excluído. Consulte [Arquivos e caminhos](../use/files).

### Detalhes do artefato {#artifact-details}

A página de um arquivo começa com o nome dele e os botões [[ui:download]] e [[ui:downloadLink]]; este último cria um link que funciona por uma hora sem uma chave. Abaixo estão:

- **Resumo**: [[ui:summarySize]], [[ui:summaryCreated]] e [[ui:summaryHash]] com um botão [[ui:copyHash]].
- [[ui:stagesTitle]]: [[ui:stageAdd]] marca o artefato com um estágio, como `qa` ou `release`. [[ui:promoteTitle]] o publica em outro repositório. Consulte [Promoção](../use/promotion).
- **Propriedades**: [[ui:labels]], [[ui:collections]] e [[ui:metadataFields]]. Selecione [[ui:save]] para armazená-los. O arquivo em si não muda.
- [[ui:attachmentsTitle]]: [[ui:attachmentAdd]] vincula um manifesto, um SBOM, uma assinatura, um relatório ou outro arquivo a este build. [[ui:attachmentHistory]] mostra os conjuntos anteriores.
- [[ui:settingsAdvanced]]: [[ui:register]] indexa um arquivo UPack, e [[ui:assign]] torna este artefato o conteúdo atual de um caminho de arquivo. O ID do artefato também fica aqui.
- [[ui:deletionTitle]]: [[ui:deletionInspect]] mostra o que ainda usa o artefato. Para excluir, cole o ID do artefato e selecione [[ui:deletionSubmit]]. A exclusão exige uma chave de serviço com a ação `artifact.delete`; login por senha, token pessoal e chave de recuperação não podem excluir.

## Transferências {#transfers}

### Upload {#upload}

Em [[ui:upload]], solte um arquivo ou escolha-o. Você também pode soltá-lo em qualquer outra página do console: ele vai para o repositório escolhido e esta página se abre sozinha. O upload começa na hora: o console calcula o SHA-256 do arquivo e depois o envia em partes. Um arquivo UPack é registrado automaticamente como pacote. Os arquivos concluídos aparecem na lista abaixo; selecione um nome para abrir o arquivo. Você pode escolher vários arquivos de uma vez: eles são enviados um após o outro. Se você só pode ler o repositório, a página informa isso e não oferece o upload. Um arquivo adicionado enquanto outro está em pausa vai primeiro; o que está em pausa espera por [[ui:uploadContinue]].

[[ui:pause]] interrompe a transferência e mantém as partes já enviadas; [[ui:uploadContinue]] envia o restante. Para continuar depois, guarde o [[ui:uploadId]]: informe-o em [[ui:resumeTitle]] e, em seguida, escolha o mesmo arquivo. O navegador avisa antes de você sair da página durante um upload. Consulte [Transferências](../use/transfers).

### Downloads {#downloads}

A página [[ui:downloads]] é uma fila dos arquivos que você baixa pelo console. O console verifica o SHA-256 de cada arquivo antes de salvar o arquivo final.

- Os botões [[ui:downloadsPause]], [[ui:downloadsResume]], [[ui:downloadsClearWaiting]], [[ui:downloadsCancel]] e [[ui:downloadsClearFinished]] controlam a fila inteira.
- Em [[ui:downloadSettings]], você define [[ui:downloadConcurrency]] (de 1 a 8), [[ui:downloadInterval]] e [[ui:downloadWait]]. No mesmo lugar, [[ui:downloadsHold]] faz os novos downloads esperarem antes de haver algo na fila.
- Depois de recarregar a página, entre novamente e abra esta página: a fila volta sozinha. Em seguida, retome cada arquivo e escolha onde salvá-lo.

Downloads grandes exigem o Chrome ou o Edge em um endereço seguro (HTTPS ou o computador local). Os dados temporários ficam no armazenamento privado do navegador.

## Repositórios, acesso e servidor {#resources}

### Usuários e acesso {#users-and-access}

Os administradores gerenciam as pessoas em [[ui:administration]]. [[ui:createUser]] pede um nome, uma senha e o acesso: leitura ou gravação em um repositório, um grupo ou direitos de administrador. Com isso, a pessoa já pode começar a trabalhar. [[ui:accessManage]], na linha de uma pessoa ou de um grupo, reúne tudo em uma única janela: os grupos ou os membros, o acesso aos repositórios, uma nova senha e [[ui:disableUser]].

Um repositório não tem uma etapa de criação separada: ele passa a existir assim que um grupo ou uma política de serviço o menciona. Consulte [Contas e acesso](../use/accounts).

### Repositórios {#repositories}

A página [[ui:repositories]] mostra os repositórios que você pode ver, com [[ui:repositoryRights]]. O nome de um repositório abre seus arquivos. Cada linha tem [[ui:repositoryStorage]] (cota, limpeza automática e limpeza física, abaixo da lista; exige uma chave de serviço com as ações `storage.read` ou `storage.manage`) e, para os administradores, [[ui:repositoryAccess]]. Um repositório espelhado mostra o selo [[ui:mirrorBadge]]. Consulte [Repositórios](../use/repositories) e [Armazenamento](../operate/storage).

### Chaves de serviço {#service-access}

A página [[ui:services]] reúne as contas de ferramentas e sistemas de CI. Para ver esta página, conecte-se com a chave de recuperação ou com uma chave de operador. Selecione [[ui:serviceCreate]], informe um nome e escolha o repositório e as permissões dele: [[ui:bindingRead]] e [[ui:bindingPublish]] preenchem conjuntos típicos.

A nova conta se abre com o formulário da primeira chave dela. Selecione [[ui:keyIssue]]. O segredo é exibido uma única vez: copie-o, confirme [[ui:keySaved]] e selecione [[ui:keyActivate]]. Uma chave que não é ativada expira após 15 minutos. Use [[ui:keyRotate]] para substituir uma chave e [[ui:keyRevoke]] para cancelá-la. [[ui:delegations]] permite que o proprietário dê a um operador direitos administrativos limitados.

### Atualizações {#updates}

A página [[ui:updates]] informa primeiro se há uma nova versão pronta. Selecione [[ui:updateCheck]] ou [[ui:updateInstall]]. Em [[ui:updateSettings]], ative [[ui:updateAutomatic]] e escolha a [[ui:updateHour]]. Consulte [Atualizações](../install/updates).

### Backups {#backups}

A página [[ui:backups]] informa primeiro se os backups estão em ordem e depois mostra o último backup, a próxima execução, o agente de backup e o armazenamento de backups. Cada aviso indica o próximo passo; o botão [[ui:backupScheduleOn]] liga o agendamento diário com um só clique. Selecione [[ui:backupRun]] para iniciar um backup. A lista [[ui:backupPoints]] mostra os pontos de restauração; você pode verificar cada byte de um ponto ou fixá-lo. Em [[ui:backupPlan]], você define o horário diário, o fuso horário e quantos pontos manter. A restauração é um comando no servidor. Consulte [Backups](../operate/backups).

### Primeiros passos e referência da API {#getting-started-and-api-reference}

A página [[ui:navStart]] mostra os primeiros passos para um servidor novo. A página [[ui:help]] lista comandos de exemplo. Abaixo estão, em grupos, as operações da API que sua conta ou chave atual pode chamar; [[ui:helpLoad]] lê a lista de novo.

## Feedback {#feedback}

Depois de entrar, o botão [[ui:reportOpen]] envia uma mensagem para a ProAnima Studio por meio do hub. Você pode adicionar até 6 imagens e um endereço de e-mail para receber a resposta. Os administradores podem anexar o log do servidor. Selecione [[ui:reportShow]] para ver exatamente o que será enviado.

## Aparência e idioma {#appearance-and-language}

A opção [[ui:theme]] tem três valores: [[ui:system]], [[ui:light]] e [[ui:dark]]. A lista [[ui:language]] começa com [[ui:languageSystem]], a opção padrão: o console segue os idiomas do navegador e, se nenhum estiver disponível, usa o inglês. Depois vêm todos os idiomas do console pelo nome próprio de cada um: Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी e العربية. A página muda na hora, sem recarregar e sem perder o que você digitou; em árabe, ela é lida da direita para a esquerda. O link [[ui:helpDocs]] em [[ui:help]] abre esta documentação no idioma do console. O navegador salva apenas o tema e o idioma, nada sobre sua conta ou seus repositórios.

A página [[ui:settingsConsole]] abre com Ctrl+, ou Cmd+, e organiza essas opções na mesma ordem dos outros produtos ProAnima: [[ui:settingsGeneral]] (idioma), [[ui:settingsAppearance]] (tema), [[ui:settingsAccount]], [[ui:updates]], [[ui:privacy]], [[ui:settingsAdvanced]] e [[ui:settingsAbout]]. Cada mudança vale na hora. Os administradores também veem links para as páginas de licença, atualizações e estatísticas. [[ui:settingsReset]] volta o idioma e o tema deste navegador aos valores padrão. [[ui:settingsAbout]] mostra a versão aos administradores e traz links para o site do produto, as notas de versão, as licenças de terceiros, as informações legais e a privacidade; [[ui:aboutCopy]] copia o que uma mensagem de feedback precisa.

## Tours guiados {#guided-tours}

Após o primeiro login, um tour curto percorre as partes principais da janela: as seções, a lista de repositórios, a busca rápida, as configurações e o menu da sua conta. Cada tela principal (artefatos, pacotes, detalhes do artefato, envio, downloads, usuários e acesso, sites, backups, módulos e configurações) mostra seu próprio tour na primeira vez que você a abre. [[ui:tourSkip]] está sempre visível; [[ui:tourSkip]], Escape e [[ui:tourDone]] encerram um tour, que não abre mais sozinho. [[ui:tourStart]], no menu da sua conta, mostra a qualquer momento o tour da tela atual. Em [[ui:settingsConsole]] › [[ui:settingsGeneral]], desative [[ui:settingsTours]] ou escolha [[ui:tourRestart]]; [[ui:settingsReset]] também reativa os tours. O navegador guarda apenas quais tours você concluiu.

## Arkvory Pro {#arkvory-pro}

[[ui:proOpen]] em [[ui:modules]] e em [[ui:settingsConsole]] › [[ui:settingsAccount]] mostra o que os módulos pagos acrescentam: deduplicação e transferências delta; sem licença, os dados continuam legíveis. O console não vende o Pro: na mesma janela você pode escrever para a ProAnima Studio, e [[ui:licenceHaveKey]] mostra o comando que ativa uma chave no servidor. Veja [Licenças](../operate/licenses).

## Páginas relacionadas {#related-pages}

- [Início rápido](./quick-start)
- [Conceitos](./concepts)
- [Contas e acesso](../use/accounts)
- [Solução de problemas](../operate/troubleshooting)
