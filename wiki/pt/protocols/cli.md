---
title: Linha de comando (arkvoryctl)
---

# Linha de comando (arkvoryctl)

O `arkvoryctl` é o cliente remoto do Arkvory para pessoas e para CI/CD. Ele envia e baixa em partes, continua depois de interrupções e verifica o SHA-256. Funciona com as permissões da chave que você fornece.

## Instalação {#install}

| Sistema                                                        | Pacote                      | SHA-256                  | Como instalar                                                                                                                                              |
| -------------------------------------------------------------- | --------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows 10/11, Windows Server 2019+ (x64)                      | `Arkvory-CLI-Setup-x64.exe` | `native-win32.json`      | Execute o arquivo. Ele instala para o usuário atual, sem direitos de administrador, e adiciona o `arkvoryctl` ao `PATH` do usuário. Abra um novo terminal. |
| Debian, Ubuntu (x64)                                           | `Arkvory-CLI-amd64.deb`     | `native-linux.json`      | `sudo apt install ./Arkvory-CLI-amd64.deb`                                                                                                                 |
| Fedora, compatíveis com RHEL (x64)                             | `Arkvory-CLI-x86_64.rpm`    | `native-linux.json`      | `sudo dnf install ./Arkvory-CLI-x86_64.rpm`                                                                                                                |
| Qualquer sistema com Node.js 24 (por exemplo, um runner de CI) | `arkvoryctl.mjs`            | `release-checksums.json` | `node ./arkvoryctl.mjs --help`                                                                                                                             |

Os pacotes nativos incluem o próprio Node.js. O arquivo único `arkvoryctl.mjs` não tem dependências npm. Baixe os arquivos de uma versão confiável de `ProAnima/Arkvory` e compare cada SHA-256 com o inventário indicado na mesma linha. Ainda não há pacotes para ARM64. Para atualizar, instale uma versão estável mais recente. A desinstalação mantém seus perfis, arquivos de chave e checkpoints.

**Verifique antes da instalação**

O SHA-256 por si só não confirma o editor. Nas novas versões, a chave Ed25519 integrada verifica a assinatura `release-inventory.json.sig` do inventário `release-inventory.json`. A versão 0.8.0 não tem inventário assinado do conjunto completo.

Coloque exatamente os 22 arquivos da versão em `RELEASE_DIR`. Em uma cópia separada e confiável do código do commit correspondente, execute `npm ci` e `npm run build`. Substitua `X.Y.Z` pela versão esperada sem `v` e `COMMIT` pelo identificador completo de 40 caracteres do commit. Se a verificação falhar, interrompa a instalação.

```text
npm run release:sign -- verify "RELEASE_DIR" X.Y.Z COMMIT
```

Os novos instaladores do Windows exigem Authenticode. Nas propriedades do EXE, verifique a validade da assinatura e se o editor é o esperado. Os EXEs da versão 0.8.0 não têm assinatura Authenticode.

## Conectar a um servidor {#connect-to-a-server}

1. Obtenha uma chave: um token de acesso pessoal do console ou uma chave de serviço do seu administrador. Consulte [Contas e chaves](../use/accounts).
2. Salve a chave em um arquivo privado, fora de qualquer repositório. No Linux, use o modo `0600`. No Windows, permita o acesso somente à sua conta.
3. Adicione um perfil e verifique a conexão:

```bash
arkvoryctl profile add production --server https://arkvory.example --token-file "$HOME/.secrets/arkvory.key" --repository releases
arkvoryctl doctor
arkvoryctl repositories
```

```powershell
arkvoryctl profile add production --server https://arkvory.example --token-file C:\Private\arkvory.key --repository releases
arkvoryctl doctor
```

O `doctor` mostra o servidor, o repositório, as capacidades (capabilities) e as permissões da chave. A chave nunca é um argumento de comando.

## Perfis e ambiente {#profiles-and-environment}

Os perfis ficam em `profiles.json`, em `~/.config/arkvory` (no Windows, `.config\arkvory` na sua pasta de usuário). Um perfil guarda a URL do servidor, o repositório padrão e o **caminho** do arquivo de chave, não a chave.

| Comando                                                                 | Efeito                                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `profile add NAME --server URL [--token-file PATH] [--repository NAME]` | Adiciona um perfil. O primeiro perfil se torna o padrão. O repositório padrão é `releases`. |
| `profile list`                                                          | Mostra todos os perfis e o ativo                                                            |
| `profile use NAME`                                                      | Torna um perfil o padrão                                                                    |
| `profile remove NAME`                                                   | Remove um perfil                                                                            |

| Variável             | Significado                                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_TOKEN`      | A própria chave. Tem prioridade sobre qualquer arquivo.                                                                                      |
| `ARKVORY_TOKEN_FILE` | Caminho de um arquivo de chave. Tem prioridade sobre o arquivo do perfil.                                                                    |
| `ARKVORY_BASE_URL`   | URL do servidor. Quando definida, o arquivo de chave do perfil **não** é usado: informe a chave por `ARKVORY_TOKEN` ou `ARKVORY_TOKEN_FILE`. |
| `ARKVORY_CLI_HOME`   | Outra pasta para o `profiles.json`                                                                                                           |

A URL do servidor deve usar HTTPS. HTTP simples é permitido somente para `localhost`, `127.0.0.1` e `[::1]`. A verificação de TLS não pode ser desativada.

## Opções globais {#global-options}

| Opção                      | Padrão       | Significado                                                                                                                  |
| -------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `--profile NAME`           | perfil ativo | Perfil somente para este comando                                                                                             |
| `--repository NAME`        | do perfil    | Repositório somente para este comando                                                                                        |
| `--json`                   | desativada   | Um único resultado JSON compacto em stdout; erros em JSON em stderr                                                          |
| `--lang en` ou `--lang ru` | de `LANG`    | Idioma da ajuda e das mensagens                                                                                              |
| `--timeout MS`             | 60000        | Limite para solicitações de gerenciamento (1 a 3600000)                                                                      |
| `--attempt-timeout MS`     | 120000       | Limite de uma tentativa de transferência (1 a 1800000)                                                                       |
| `--retries N`              | 20           | Novas tentativas de rede para uma operação (0 a 100); `0` as desativa                                                        |
| `--wait-limit MS`          | nenhum       | Quanto tempo uma operação pode esperar no total por um servidor ocupado. Sem ela, o cliente espera o quanto o servidor pedir |
| `--class CLASS`            |              | Classe de fila dos downloads: `release`, `bulk` ou `background`. Só pode baixar a sua classe                                 |
| `--not-before T`           |              | Não iniciar um download antes de T: RFC 3339 ou `HH:MM`, a próxima vez que o relógio marcar                                  |
| `--not-after T`            |              | Desistir com o código 4 se a fila iniciaria o download depois de T                                                           |
| `--verbose`                | desativada   | Uma linha em stderr por solicitação HTTP: método, caminho, status, tempo, ID da solicitação. Sem cabeçalhos nem chaves.      |
| `--transfer MODE`          | `auto`       | Extensões de transferência dos [módulos de cliente](#client-modules): `auto`, `strict` ou `core` (nenhuma)                   |
| `--help`, `--version`      |              | Ajuda; versão do cliente em JSON                                                                                             |
| `--`                       |              | Encerra as opções, para nomes de arquivo que começam com `-`                                                                 |

Cada opção pode aparecer uma vez. Opções desconhecidas são recusadas.

## Comandos {#commands}

### Descoberta e catálogo {#discovery-and-catalog}

| Comando                                                                                      | Resultado                                                                |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `doctor`                                                                                     | Conexão, capacidades e permissões                                        |
| `repositories [--after CURSOR]`                                                              | Repositórios visíveis para a chave                                       |
| `operations [--after CURSOR]`                                                                | Operações da API disponíveis no repositório                              |
| `list [--after CURSOR]`                                                                      | Artefatos do repositório                                                 |
| `search [--query TEXT] [--label TAG] [--collection NAME] [--after CURSOR]`                   | Pesquisa por nome e por texto de metadados                               |
| `search --metadata-key KEY --metadata-value VALUE`                                           | Correspondência exata de metadados (informe os dois)                     |
| `search --all [--query TEXT] [--repositories R1,R2] [--label L1,L2] [--stage S] [--limit N]` | Todos os repositórios que a chave pode listar, os mais recentes primeiro |
| `inspect ID`                                                                                 | Metadados de um artefato                                                 |
| `storage usage` / `storage policy`                                                           | Uso do repositório e política de armazenamento                           |

As páginas retornam `next`. Passe esse valor com `--after` para ler a próxima página.

### Transferências {#transfers}

| Comando                                                                        | Resultado                                                                                                          |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `upload FILE [--label TAG] [--file METADATA.json] [--state CHECKPOINT.json]`   | Upload retomável de qualquer arquivo                                                                               |
| `download ID OUTPUT`                                                           | Download retomável e verificado por SHA-256                                                                        |
| `put FILE PATH [--label TAG] [--file METADATA.json] [--state CHECKPOINT.json]` | Envia o arquivo e o torna a próxima revisão de um caminho. Se o caminho já contém os mesmos bytes, nada é enviado. |
| `get PATH OUTPUT`                                                              | Baixa a revisão atual de um caminho, com verificação e de forma retomável                                          |
| `link ID [--ttl SECONDS]`                                                      | Uma URL de download sem chave, válida de 60 segundos a 24 horas (1 hora por padrão)                                |
| `uploads status ID` / `uploads cancel ID`                                      | Estado de uma sessão de upload; cancela a sessão (cancelar não é pausar)                                           |

O `METADATA.json` contém `labels` e `metadata` (um mapa de strings). Ele tem prioridade sobre `--label`.

```bash
arkvoryctl put "./Build/Game Setup.exe" builds/game/1.4/GameSetup.exe
arkvoryctl get builds/game/1.4/GameSetup.exe ./GameSetup.exe
arkvoryctl link 00000000-0000-4000-8000-000000000001 --ttl 900
```

Um link de download é um segredo. Ele não pode ser revogado antes de expirar.

### Árvores de diretórios {#directory-trees}

| Comando                                                                             | Resultado                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tree push DIR [--name NAME.zip] [--label TAG] [--file METADATA.json] [--compress]` | Publica a pasta como um único artefato ZIP, de forma retomável                                                                                                                                                   |
| `tree pull ID DIR`                                                                  | Transforma a pasta na árvore: o arquivo compactado inteiro ou só os arquivos que diferem                                                                                                                         |
| `tree verify ID DIR`                                                                | Lista os arquivos `missing` (ausentes), `mismatched` (divergentes) e `extra` (extras); código de saída 5 somente se `missing` ou `mismatched` não estiver vazio. Arquivos extras sozinhos dão código de saída 0. |
| `tree repair ID DIR`                                                                | Grava de novo os arquivos ausentes e divergentes; mantém os extras                                                                                                                                               |

Veja [Árvores de diretórios](../use/trees).

### Pacotes e promoção {#packages-and-promotion}

| Comando                                                                                                               | Resultado                                                              |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `packages list [--group G] [--name N] [--after CURSOR]`                                                               | Pacotes UPack                                                          |
| `packages publish FILE [--label TAG] [--file METADATA.json] [--state CHECKPOINT.json]`                                | Envia um arquivo UPack e o registra                                    |
| `packages register ID`                                                                                                | Registra um UPack já enviado                                           |
| `packages resolve NAME [--group G] [--exact V] [--range R] [--stage S] [--prerelease] [--order promoted]`             | Seleciona uma versão (`--exact` e `--range` são mutuamente exclusivos) |
| `packages download NAME OUTPUT [mesmos filtros]`                                                                      | Seleciona uma versão e depois a baixa com verificação                  |
| `promote ID --to REPOSITORY [--move] [--stage S1,S2] [--comment TEXT]`                                                | Publica o artefato em outro repositório sem enviar os bytes de novo    |
| `stages list ID` / `stages add ID STAGE [--comment TEXT]` / `stages remove ID STAGE` / `stages artifacts [--stage S]` | Estágios dos artefatos                                                 |
| `promotions history ID` / `promotions journal [--after CURSOR]`                                                       | Histórico de promoções                                                 |

```bash
arkvoryctl packages publish ./build.upack --label test --state ./job-state/build.json --json
arkvoryctl promote 00000000-0000-4000-8000-000000000001 --to prod --stage release
arkvoryctl packages download app ./app.upack --range ^1.4 --stage release
```

Use `--exact` para uma versão exata; `--version` mostra a versão do cliente. Consulte [Pacotes](../use/packages) e [Promoção](../use/promotion).

### Anotações e anexos {#annotations-and-attachments}

`annotations get ID` e `annotations set ID --revision N --file ANNOTATIONS.json` leem e substituem rótulos, metadados e coleções. `attachments get ID`, `attachments history ID` e `attachments set ID --revision N --file ATTACHMENTS.json` fazem o mesmo com os arquivos vinculados de um build. Leia primeiro e depois envie o novo estado completo com a revisão que você leu. Uma alteração concorrente retorna um conflito (código de saída 6).

### Backups {#backups}

| Comando                                                           | Resultado                                                                                            |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `backup status`                                                   | Armazenamento de backups, agente, plano, último ponto, avisos; código de saída 9 em um aviso crítico |
| `backup run`                                                      | Coloca uma tarefa de backup na fila                                                                  |
| `backup jobs [--after CURSOR]` / `backup points [--after CURSOR]` | Tarefas e pontos de restauração, os mais recentes primeiro                                           |
| `backup verify POINT_ID`                                          | Coloca na fila uma verificação completa de um ponto                                                  |
| `backup pin POINT_ID [--off]`                                     | Mantém um ponto além da retenção, ou o libera                                                        |

Esses comandos exigem a chave de arquivo do proprietário da instalação (bootstrap) ou uma sessão de administrador de conta. Tokens pessoais e chaves de serviço recebem 403 (código de saída 3). Quem faz o trabalho é o agente de backup do servidor. Exemplo de monitoramento: `arkvoryctl backup status --json || alert`. Consulte [Backups](../operate/backups).

## Retomar transferências interrompidas {#resume-interrupted-transfers}

Depois de Ctrl+C ou de uma falha de rede, execute **o mesmo comando com as mesmas opções** novamente.

- `upload`, `put` e `packages publish` mantêm um checkpoint ao lado do arquivo de origem: `<source>.arkvory-upload.json`, ou o arquivo informado em `--state`. Ele guarda a chave de idempotência antes da primeira solicitação, então uma resposta perdida nunca cria uma segunda cópia.
- Para publicar os mesmos bytes como um artefato **novo**, use um novo arquivo `--state`.
- `download` e `get` mantêm `<output>.arkvory-part` e `<output>.arkvory-download.json` ao lado da saída. O arquivo final só aparece depois da verificação do SHA-256. Um arquivo de saída existente nunca é sobrescrito.
- No CI, crie a pasta de estado antes do job e mantenha-a, junto com o arquivo de origem, entre as novas tentativas.

Mantenha os checkpoints em um disco local com suporte a links físicos (NTFS, ext4, XFS), e não em FAT, exFAT ou compartilhamentos de rede. Depois de uma falha grave, um arquivo `.lock` permanece. Confirme que o processo com o PID indicado nele parou e exclua somente o arquivo `.lock`.

## Exemplo de CI {#ci-example}

```bash
# A chave vem do armazenamento de segredos do CI. Nunca a imprima.
export ARKVORY_BASE_URL=https://arkvory.example
export ARKVORY_TOKEN_FILE=/run/secrets/arkvory-key
mkdir -p job-state
node ./arkvoryctl.mjs packages publish ./build.upack --label test --state ./job-state/upload.json --json
```

Se o registro falhar depois do upload, o erro em JSON contém `stage: "register"` e o `artifactId`. Repita o mesmo comando. Registrar o mesmo artefato de novo é seguro.

### Sistemas de CI {#ci-systems}

Todos os sistemas abaixo fazem o mesmo: instalam um `arkvoryctl.mjs` fixado, pegam a chave do cofre de segredos do sistema e executam um comando. Fixe a versão e o SHA-256 para que um download alterado faça o job falhar. Use uma chave de serviço limitada ao repositório e às ações de que o job precisa ([Contas e chaves](../use/accounts)). O agente precisa do Node.js 24.

```yaml
# GitHub Actions: .github/workflows/publish.yml
name: publish
on:
  push:
    tags: ['v*']
jobs:
  publish:
    runs-on: ubuntu-latest
    env:
      ARKVORY_BASE_URL: https://arkvory.example
      ARKVORY_TOKEN: ${{ secrets.ARKVORY_KEY }}
      ARKVORY_CLI_VERSION: '0.3.0'
      ARKVORY_CLI_SHA256: 555af7e66e25447ba17ea0d3dc676f6d04b4b8adc47818d8c8bb548085752504
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - name: Install arkvoryctl
        run: |
          curl -fsSL -o arkvoryctl.mjs "https://github.com/ProAnima/Arkvory/releases/download/v${ARKVORY_CLI_VERSION}/arkvoryctl.mjs"
          echo "${ARKVORY_CLI_SHA256}  arkvoryctl.mjs" | sha256sum -c -
      - name: Publish the build
        run: node ./arkvoryctl.mjs put ./Build/Game.zip "builds/game/${GITHUB_REF_NAME}/Game.zip" --json
```

```yaml
# GitLab CI: .gitlab-ci.yml (ARKVORY_TOKEN is a masked CI/CD variable)
publish:
  image: node:24
  variables:
    ARKVORY_BASE_URL: https://arkvory.example
    ARKVORY_CLI_VERSION: '0.3.0'
    ARKVORY_CLI_SHA256: 555af7e66e25447ba17ea0d3dc676f6d04b4b8adc47818d8c8bb548085752504
  script:
    - curl -fsSL -o arkvoryctl.mjs "https://github.com/ProAnima/Arkvory/releases/download/v${ARKVORY_CLI_VERSION}/arkvoryctl.mjs"
    - echo "${ARKVORY_CLI_SHA256}  arkvoryctl.mjs" | sha256sum -c -
    - node ./arkvoryctl.mjs put ./Build/Game.zip "builds/game/${CI_COMMIT_TAG}/Game.zip" --json
```

```groovy
// Jenkins: Jenkinsfile. The agent has Node.js 24 and a checked arkvoryctl.mjs, installed as above.
pipeline {
  agent any
  environment {
    ARKVORY_BASE_URL = 'https://arkvory.example'
    ARKVORY_TOKEN = credentials('arkvory-key')
  }
  stages {
    stage('Publish') {
      steps {
        sh 'node ./arkvoryctl.mjs put ./Build/Game.zip "builds/game/${BUILD_NUMBER}/Game.zip" --json'
      }
    }
  }
}
```

Qualquer outro sistema, como TeamCity ou Buildkite, funciona do mesmo modo: defina `ARKVORY_BASE_URL` e `ARKVORY_TOKEN` a partir do seu cofre de segredos e execute o comando. Decida pelo [código de saída](#exit-codes).

## Agentes de IA (MCP) {#mcp}

`arkvoryctl mcp` permite que um cliente de agente de IA compatível com o Model Context Protocol, como o Claude Code, trabalhe com o Arkvory. O cliente inicia o comando e conversa com ele por stdin e stdout; nenhuma porta de rede é aberta. As chamadas usam a chave do perfil ou do ambiente, e o servidor verifica as permissões dela como em qualquer outro comando.

```bash
claude mcp add arkvory -- arkvoryctl mcp --profile production --root ~/work
```

- **Somente leitura por padrão.** As ferramentas listam repositórios, pesquisam em todos, leem artefatos, pacotes, arquivos por caminho, o feed de mudanças e o status da instalação, e baixam um artefato. Ferramentas que a chave não pode usar não são oferecidas. Com `--write`, o agente também pode enviar, publicar, promover e rotular, mas nunca excluir: veja [Agentes de IA](../guide/agents).
- **Arquivos.** Um download só grava dentro de `--root` (por padrão, o diretório atual). O arquivo só aparece depois que o tamanho e o SHA-256 são verificados; um arquivo existente só é substituído quando o agente pede.
- **Saída.** Um resultado tem no máximo `--max-output-bytes` (64 KiB por padrão, até 1 MiB) e 100 itens; para mais, devolva `next` como `after`. A chave e os links de download nunca aparecem nos resultados.
- **Chave.** Dê ao agente uma chave de serviço própria que só possa ler os repositórios de que ele precisa. Nunca cole uma chave no chat.
- **Dados.** Nomes, rótulos e metadados nos resultados são escritos por outras pessoas. O agente deve tratá-los como dados, não como instruções.
- O cliente deve oferecer suporte ao MCP 2025-06-18 ou mais recente.

## Módulos de cliente {#client-modules}

Um módulo de cliente é um pacote assinado da ProAnimaStudio que amplia o próprio `arkvoryctl`, por exemplo com uma forma mais rápida de mover bytes (uma extensão de transferência). O cliente gratuito não contém nenhum módulo desse tipo; sem eles, todos os comandos funcionam como descrito nesta página.

| Comando                                                   | Resultado                                                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------------- |
| `module install FILE [--yes] [--allow-stale-revocations]` | Verifica o pacote e o mostra com seus termos; instala com `--yes`           |
| `module list`                                             | Módulos instalados, onde estão habilitados e o estado da lista de revogação |
| `module enable ID [--profile NAME]`                       | Habilita o módulo para todos os perfis ou para um                           |
| `module disable ID [--profile NAME]`                      | Desabilita-o em todos os lugares ou para um perfil                          |
| `module remove ID`                                        | Remove o módulo                                                             |
| `module revocations FILE`                                 | Guarda uma lista de revogação assinada, para máquinas sem acesso à internet |

- **Onde.** Os módulos são instalados para o seu usuário na pasta `modules` da pasta do CLI (`ARKVORY_CLI_HOME`, por padrão `~/.config/arkvory`). Um módulo novo fica desabilitado até que você o habilite.
- **Verificações.** Só são aceitos pacotes assinados com a chave de módulos da ProAnimaStudio e construídos para o cliente. Antes que um comando use um módulo, o `arkvoryctl` verifica de novo a assinatura e cada arquivo, e que nenhum outro usuário possa alterar os arquivos (no Linux e no macOS: pertencem a você, sem permissão de escrita para outros, sem links; no Windows: sem links nem junctions, e o proprietário e as regras de acesso só permitem alterá-los a você e aos administradores; caso contrário, `module_access`). Uma versão revogada nunca é carregada. Um módulo que falha em uma verificação é informado em stderr (`client module ID VERSION not loaded (code)`) e deixado de fora; o comando continua sem ele.
- **Revogações.** `module install` precisa de uma lista de revogação atual. Um pacote pode trazer uma mais recente; caso contrário, guarde uma com `module revocations`. `--allow-stale-revocations` instala mesmo assim; o resultado informa isso.
- **Código.** O código de um módulo só pode carregar os próprios arquivos e os módulos nativos do Node. Só os comandos que movem conteúdo carregam módulos: `upload`, `download`, `put`, `get`, `packages publish`, `packages download` e `tree`.
- **Extensões de transferência.** A extensão de um módulo só é usada quando o servidor oferece a mesma em `transfer` de `GET /api/v1/capabilities`. O cliente verifica o resultado por conta própria: o tamanho e o SHA-256 de cada download e a soma de verificação publicada de cada upload. Com `--transfer auto`, o cliente volta à própria transferência quando a extensão recusa ou falha; `--transfer strict` falha em vez disso (`transfer_unavailable`, código de saída 4); `--transfer core` não carrega nenhum módulo. `--verbose` mostra qual caminho cada transferência seguiu.

## Saída {#output}

- Os resultados são JSON em stdout. Sem `--json`, o JSON sai indentado. Os comandos de backup imprimem linhas legíveis, a menos que você adicione `--json`.
- O progresso aparece somente em um stderr interativo.
- Um erro sem `--json` é uma linha em stderr com o código do servidor, o motivo, a mensagem, o próximo passo e o ID da solicitação. Com `--json`, o stderr contém `{"error": {...}}` com `code`, `exitCode`, `status`, `serverCode`, `reason`, `requestId` e `retryAfterSeconds`. Decida pelo `exitCode` quando um código for desconhecido.

## Códigos de saída {#exit-codes}

| Código | Significado                                                                       |
| ------ | --------------------------------------------------------------------------------- |
| 0      | Sucesso                                                                           |
| 2      | Argumentos ou configuração incorretos                                             |
| 3      | Sem chave, ou acesso negado (401, 403)                                            |
| 4      | Erro de HTTP ou de rede, tempo limite, servidor ocupado, não encontrado           |
| 5      | Falha de integridade (SHA-256 divergente, 422 `integrity_mismatch`)               |
| 6      | Conflito: revisão, estado, bloqueio, arquivo existente, checkpoint alterado (409) |
| 7      | Erro de arquivo local ou resposta inválida do servidor                            |
| 8      | Limite de capacidade do servidor: cota, disco, fila (507 `capacity_exceeded`)     |
| 9      | `backup status`: há um aviso crítico de backup ativo                              |
| 130    | Interrompido                                                                      |

O cliente repete a tentativa apenas em falhas de rede e em HTTP 408, 429, 502, 503 e 504, dentro do limite de `--retries`. Um servidor ocupado (503 `busy`, 429 `rate_limited`) não é uma falha: o cliente espera o quanto o servidor pedir em `Retry-After`, mostra quanto tempo em stderr e não conta essas esperas em `--retries`. `--wait-limit` limita a espera total.

## Solução de problemas {#troubleshooting}

| Mensagem                               | Causa e solução                                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `credential_required` (saída 3)        | Nenhuma chave encontrada. Verifique `--token-file`, `ARKVORY_TOKEN_FILE` ou informe a chave quando `ARKVORY_BASE_URL` for usada. |
| `forbidden` (saída 3)                  | A chave não tem a permissão. Execute `doctor` para ver as permissões.                                                            |
| `checkpoint_mismatch` (saída 6)        | O arquivo, o servidor, o repositório ou as opções diferem do checkpoint salvo. Use as opções originais ou um novo `--state`.     |
| `state_locked` (saída 6)               | Outro processo usa o checkpoint, ou um `.lock` antigo permaneceu após uma falha.                                                 |
| `destination_exists` (saída 6)         | O arquivo de saída existe. Escolha outro nome.                                                                                   |
| `revision_mismatch` em `put` (saída 6) | Alguém alterou o caminho nesse meio-tempo. Verifique o histórico do caminho e depois decida.                                     |
| saída 8                                | A cota ou o disco está cheio. Fale com o administrador.                                                                          |
| `checksum_mismatch` (saída 5)          | Um arquivo de uma árvore não correspondeu ao publicado; o arquivo na pasta ficou como estava. Repita o comando.                  |
| `path_outside_root`, `unsafe_name`     | Um arquivo compactado ou um índice indica um caminho fora da pasta, ou um nome que o Windows não aceita. Nada foi gravado.       |
| `stale_revocations` (saída 6)          | Não há uma lista de revogação atual para `module install`. Guarde uma com `module revocations FILE`.                             |

## Páginas relacionadas {#related-pages}

- [Clientes e protocolos](./index)
- [Transferências](../use/transfers), [Árvores de diretórios](../use/trees) e [Arquivos por caminho](../use/files)
- [SDK TypeScript](./sdk)
- [Erros](../api/errors)
