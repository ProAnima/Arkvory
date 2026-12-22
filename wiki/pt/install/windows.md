---
title: Windows
---

# Windows

Há três maneiras de executar o Arkvory no Windows:

- **Instalador gráfico** `Arkvory-Setup-x64.exe`. Recomendado. Instala serviços do Windows e um banco de dados PostgreSQL dedicado. Não precisa de acesso à internet.
- **Script do PowerShell** `install.ps1`. Instala os mesmos serviços do Windows, mas usa o seu servidor PostgreSQL existente.
- **Docker Desktop** com `install.ps1 -Mode compose`. Somente para avaliação. Consulte [Docker Compose](./docker).

## Requisitos {#requirements}

- Windows x64, build 10.0.17763 ou posterior (Windows 10 versão 1809, Windows Server 2019 ou posterior).
- Uma conta no grupo Administradores.
- Um volume NTFS local para os dados. Compartilhamentos de rede não são aceitos para o armazenamento de arquivos.
- Um diretório de instalação fora dos perfis de usuário e do `AppData`. A conta do serviço precisa conseguir ler todos os diretórios pais.

## Instalar com o instalador gráfico {#install-with-the-graphical-installer}

**Verifique antes da instalação**

O SHA-256 por si só não confirma o editor. Nas novas versões, a chave Ed25519 integrada verifica a assinatura `release-inventory.json.sig` do inventário `release-inventory.json`. A versão 0.8.0 não tem inventário assinado do conjunto completo.

Coloque exatamente os 22 arquivos da versão em `RELEASE_DIR`. Em uma cópia separada e confiável do código do commit correspondente, execute `npm ci` e `npm run build`. Substitua `X.Y.Z` pela versão esperada sem `v` e `COMMIT` pelo identificador completo de 40 caracteres do commit. Se a verificação falhar, interrompa a instalação.

```text
npm run release:sign -- verify "RELEASE_DIR" X.Y.Z COMMIT
```

1. Baixe `Arkvory-Setup-x64.exe` do [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).
2. Execute o arquivo. O instalador abre no idioma do Windows. Na primeira página, você pode mudar o idioma e o tema; ele não pergunta mais nada. O link dessa página abre os termos da licença, que você aceita ao instalar.
3. Clique em **Instalar** e confirme a solicitação do Controle de Conta de Usuário.
4. Aguarde enquanto o instalador prepara o banco de dados e os serviços. A última etapa emite um código de instalação de uso único para a conta do proprietário.
5. Clique em **Abrir Arkvory**. O console abre no formulário do proprietário com o código de instalação já preenchido. Informe o nome e a senha do proprietário e selecione **[[ui:welcomeCreate]]**. O nome tem de 3 a 64 caracteres: letras latinas, dígitos, ponto, hífen ou sublinhado. A senha tem de 12 a 128 caracteres.

O instalador não é assinado com um certificado de editor. O Windows mostra o editor como desconhecido, e o SmartScreen pode exibir um aviso antes de o instalador iniciar. Antes de executar o arquivo, compare o SHA-256 dele com o valor em `native-win32.json` do mesmo release.

Somente a conta do Windows que executou o instalador pode ler o código de instalação. O código vale por 24 horas, uma única vez e apenas enquanto não há contas. Até lá, **Arkvory** no menu Iniciar também abre o formulário do proprietário com o código. Depois de 24 horas, emita um novo código com o comando `owner-code` (consulte [Instalar com o PowerShell](#install-with-powershell-and-an-existing-postgresql)).

O instalador também cria dois atalhos no menu Iniciar: **Arkvory** (o console) e **Arkvory API and CLI** (a página de ajuda do console).

Uma instalação feita pelo instalador de uma versão anterior é atualizada no lugar. Ela mantém a pasta `C:\Program Files\ProAnima\Arkvory`, os serviços, os dados e as configurações, e recebe o novo desinstalador.

Se o instalador informar que o runtime da Microsoft exige uma reinicialização, reinicie o Windows e execute o instalador novamente. Os dados existentes do Arkvory são mantidos.

As atualizações automáticas ficam desativadas após a instalação. Para ativá-las, consulte [Atualizações](./updates).

### Instalação silenciosa {#silent-installation}

Para uma implantação automatizada, coloque a conta do proprietário em um arquivo JSON. Proteja o arquivo de modo que somente o SYSTEM e os Administradores possam lê-lo.

```json
{ "name": "admin", "password": "<pelo menos 12 caracteres>" }
```

```powershell
.\Arkvory-Setup-x64.exe --silent --owner-file C:\secure\owner.json
```

O instalador exclui o arquivo do proprietário depois de criar a conta. Nunca passe uma senha como argumento de comando. Sem `--owner-file`, crie o proprietário depois com um código de instalação do comando `owner-code`. O instalador termina com um código diferente de zero quando a configuração não é concluída; o motivo está no log dele. Não execute o instalador enquanto uma atualização está em andamento.

Scripts escritos para versões anteriores podem manter `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`. A opção `/OWNERFILE=` não funciona mais: use `--owner-file`.

## O que o instalador gráfico cria {#what-the-graphical-installer-creates}

| Item                       | Local ou valor                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arquivos do programa       | `C:\Program Files\Arkvory` (a atualização de uma versão anterior mantém `C:\Program Files\ProAnima\Arkvory`)                                               |
| Dados, configuração e logs | `C:\ProgramData\ProAnima\Arkvory` (a raiz da instalação)                                                                                                   |
| Banco de dados             | PostgreSQL 18.7 em `database\` da raiz, em `127.0.0.1`, na primeira porta livre de 45329-45348, excluída das portas que o Windows reserva na inicialização |
| Console                    | `http://127.0.0.1:8080/console/`                                                                                                                           |
| Chave de recuperação       | `config\bootstrap-token.txt` na raiz                                                                                                                       |
| Tarefa de atualização      | `ProAnimaArkvoryUpdate` no Agendador de Tarefas. Executa a cada minuto como SYSTEM                                                                         |

### Serviços {#services}

| Nome do serviço   | Nome para exibição        | Conta                         | Tipo de inicialização        |
| ----------------- | ------------------------- | ----------------------------- | ---------------------------- |
| `Arkvoryapi`      | ProAnima Arkvory api      | `NT AUTHORITY\LocalService`   | Automático (Início Atrasado) |
| `Arkvoryworker`   | ProAnima Arkvory worker   | `NT AUTHORITY\LocalService`   | Automático (Início Atrasado) |
| `Arkvorybackup`   | ProAnima Arkvory backup   | `NT AUTHORITY\LocalService`   | Automático (Início Atrasado) |
| `Arkvorydatabase` | ProAnima Arkvory database | `NT AUTHORITY\NetworkService` | Automático                   |

Os serviços são executados sem nenhum usuário conectado. A API, o worker e o agente de backup compartilham a conta LocalService. O banco de dados é executado sob a conta NetworkService, então a conta da API não consegue ler os arquivos do banco de dados.

A raiz concede controle total somente ao SYSTEM e aos Administradores. O LocalService pode ler a raiz e só pode alterar `data\`, `logs\` e a caixa de entrada de atualizações. A chave de recuperação e os outros arquivos de credenciais do instalador podem ser lidos somente pelo SYSTEM e pelos Administradores. As pastas do programa `runtime\`, `releases\`, `config\` e `modules\` pertencem aos Administradores, e somente o SYSTEM e os Administradores podem alterá-las. Se uma dessas pastas, ou uma pasta dentro delas, for uma junção (junction) ou um link simbólico, o instalador e o `install.ps1` param com um erro. Substitua-a por uma pasta comum e execute o instalador novamente.

## Instalar com o PowerShell e um PostgreSQL existente {#install-with-powershell-and-an-existing-postgresql}

Use este método se a sua organização já executa um PostgreSQL. Ele não cria um serviço de banco de dados gerenciado nem uma entrada em **Aplicativos**.

1. Peça ao administrador do seu banco de dados um banco vazio e uma role proprietária dele. O Arkvory executa as migrações com essa role.
2. Baixe `install.ps1` do release e revise o script.
3. Abra o Windows PowerShell **como administrador** e execute:

```powershell
.\install.ps1 -AutomaticUpdates
```

O script pede a URL de conexão do PostgreSQL. A entrada fica oculta. Em seguida, ele baixa o Node.js 24.22.3 de `nodejs.org`, verifica o SHA-256 e instala a versão estável mais recente. Se a raiz já contiver o Node.js, o script o usa somente quando `node.exe` tem o SHA-256 esperado e a pasta não contém mais nada. Caso contrário, ele baixa o Node.js novamente e move a pasta antiga para `runtime\unverified-…`.

Em vez de digitar no prompt, você pode passar um arquivo JSON protegido:

```json
{ "ARKVORY_DATABASE_URL": "postgresql://arkvory:<senha>@db.example:5432/arkvory" }
```

```powershell
.\install.ps1 -Config C:\secure\arkvory.json
```

Se o PowerShell bloquear scripts, execute `powershell -ExecutionPolicy Bypass -File .\install.ps1`. Isso altera a política somente para este processo.

| Parâmetro                    | Significado                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------- |
| `-Root <path>`               | Raiz da instalação. Padrão: `C:\ProgramData\ProAnima\Arkvory`                 |
| `-Version <x.y.z>`           | Instala esta versão estável em vez da mais recente                            |
| `-Mode windows` ou `compose` | Serviços do Windows (padrão) ou [Docker Compose](./docker)                    |
| `-Engine docker` ou `podman` | Mecanismo de contêineres para o Compose                                       |
| `-Config <file>`             | Arquivo JSON com configurações `ARKVORY_*`, incluindo a URL do banco de dados |
| `-Artifact <directory>`      | Instala a partir de um `Arkvory-Windows.zip` extraído, em vez do GitHub       |
| `-AutomaticUpdates`          | Ativa as atualizações automáticas                                             |
| `-Pin`                       | Fixa a versão instalada                                                       |

Informe `-Root`, `-Config` e `-Artifact` como caminhos absolutos, por exemplo `-Artifact $PWD.Path`.

O script não cria uma conta de proprietário. Em um PowerShell de administrador, execute `& 'C:\Program Files\Arkvory\arkvory.ps1' owner-code --root C:\ProgramData\ProAnima\Arkvory`. Ele exibe um código de instalação de uso único e um endereço do console que já o contém. Abra o endereço no servidor, informe o nome e a senha do proprietário e selecione **[[ui:welcomeCreate]]**. O código vale por 24 horas, uma única vez e apenas enquanto não há contas.

## Gerenciar os serviços {#manage-the-services}

```powershell
Get-Service Arkvoryapi, Arkvoryworker, Arkvorybackup, Arkvorydatabase
Restart-Service Arkvoryapi, Arkvoryworker
sc.exe qfailure Arkvoryapi
```

O comando de gerenciamento precisa de um PowerShell elevado e sempre da opção `--root`:

```powershell
$root = 'C:\ProgramData\ProAnima\Arkvory'
# Instalador gráfico
& 'C:\Program Files\Arkvory\arkvory.ps1' status --root $root
# Instalação por script
& "$root\runtime\node-v24.22.3-win-x64\node.exe" "$root\manage.mjs" status --root $root
```

Execute `arkvory.ps1 help` para ver todos os comandos. Os comandos são descritos em [Configuração](./configuration) e [Atualizações](./updates).

## Recuperação após uma falha {#recovery-after-a-failure}

- Quando o processo de um serviço para sem que ninguém peça, o Windows o inicia de novo após 10 segundos. A contagem de falhas é zerada após uma hora.
- Um processo cuja thread principal fica travada por 60 segundos se encerra sozinho, e o Windows o inicia de novo. Consulte [Autorrecuperação](../operate/self-healing).
- Uma verificação de prontidão que falha, por si só, não reinicia um serviço (por exemplo, enquanto o servidor conclui as solicitações em andamento antes de parar). Mas, quando o banco de dados deixa de responder, a API e o worker não conseguem confirmar que têm a posse do armazenamento: após cerca de 8 segundos, eles se encerram sozinhos, e o Windows os inicia de novo a cada 10 segundos até que o banco de dados volte.
- Um serviço que você mesmo para continua parado até você iniciá-lo ou até o Windows reiniciar.

Executar o instalador gráfico novamente restaura o tipo de inicialização e as ações de recuperação dos serviços.

## Logs {#logs}

| Local na raiz      | Conteúdo                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `logs\`            | Saída da API, do worker e do agente de backup. Os arquivos são rotacionados ao atingir 20 MiB; 5 arquivos antigos são mantidos |
| `logs\updater.log` | Saída da tarefa de atualização, com a mesma rotação                                                                            |
| `database\`        | Logs do serviço de banco de dados (`arkvory-database*.log`)                                                                    |
| `bootstrap.log`    | Saída da etapa de configuração do instalador gráfico                                                                           |

O instalador grava o próprio log em `%TEMP%\arkvory-setup.log` do usuário que o executou. O código de instalação nunca é gravado nele. A API e o worker gravam um registro JSON por linha. Consulte [Monitoramento](../operate/monitoring).

## Desinstalar {#uninstall}

Abra **Configurações > Aplicativos**, selecione **Arkvory** e clique em **Desinstalar**. O desinstalador:

1. Remove a tarefa `ProAnimaArkvoryUpdate`.
2. Para e remove `Arkvorybackup`, `Arkvoryworker`, `Arkvoryapi` e `Arkvorydatabase`.
3. Remove a exclusão da porta do banco de dados que o instalador adicionou.
4. Remove os arquivos do programa.

Ele **mantém** de propósito `C:\ProgramData\ProAnima\Arkvory`: o banco de dados, todos os arquivos, a configuração e a chave de recuperação. Nunca mexe no armazenamento de backups. Se você executar depois o instalador da mesma versão ou de uma mais recente, ele continua com os dados mantidos. Para remover os dados, faça um backup primeiro e depois exclua a pasta você mesmo.

Para desinstalar sem janela, execute `& 'C:\Program Files\Arkvory\uninstall.exe' --uninstall --silent` em um PowerShell elevado.

Uma instalação por script não tem desinstalador. Para remover os serviços dela, execute em um PowerShell elevado:

```powershell
$root = 'C:\ProgramData\ProAnima\Arkvory'
Unregister-ScheduledTask -TaskName ProAnimaArkvoryUpdate -Confirm:$false
foreach ($role in 'backup', 'worker', 'api') {
  $exe = "$root\service\arkvory-$role.exe"
  if ((Get-Service "Arkvory$role").Status -ne 'Stopped') { & $exe stopwait }
  & $exe uninstall
}
```

## Docker Desktop {#docker-desktop}

O Docker Desktop é um aplicativo de um único usuário. Os contêineres dele só são executados depois que esse usuário entra e o Docker Desktop inicia. Depois de uma reinicialização do computador, o Arkvory fica indisponível até lá. Se você instalar com o Docker Desktop, ative **Settings > General > Start Docker Desktop when you sign in**. O instalador e o comando `status` avisam quando essa configuração está desativada. Para um servidor que precisa iniciar sem login, use os serviços nativos descritos nesta página.

## Solução de problemas {#troubleshooting}

| Problema                                                                   | O que fazer                                                                                                                                             |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O instalador informa que a configuração não foi concluída                  | Leia `bootstrap.log`, o log do instalador e os logs do banco de dados. Não exclua a pasta do banco de dados                                             |
| `database\bootstrap-started` existe, mas `database\initialized` não existe | A criação do banco de dados foi interrompida. Não exclua o cluster e não repita o SQL manualmente. Corrija a causa e execute o comando `finish-install` |
| `Run installer as Administrator`                                           | Inicie o PowerShell com **Executar como administrador**                                                                                                 |
| `Use a dedicated directory`                                                | A raiz já contém arquivos. Use um diretório vazio. Gerencie uma instalação existente com os comandos dela                                               |
| `Node.js runtime is incomplete after extraction`                           | Verifique a quarentena do seu antivírus                                                                                                                 |
| `Another installation owns this service`                                   | Já existem serviços de uma instalação em outra raiz. Remova-os primeiro                                                                                 |

Para concluir uma instalação interrompida sem excluir dados:

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' finish-install --root C:\ProgramData\ProAnima\Arkvory
```

Há mais dicas em [Solução de problemas](../operate/troubleshooting).
