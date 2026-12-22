---
title: Variáveis de ambiente
---

# Variáveis de ambiente

O Arkvory é configurado com variáveis de ambiente cujos nomes começam com `ARKVORY_`. Esta página lista todas as variáveis lidas pelos processos do servidor, pelo cliente de linha de comando e pelos scripts de instalação.

## De onde vêm os valores {#where-the-values-come-from}

Os instaladores gravam as configurações do servidor em um único arquivo, `config/runtime.json`, na raiz da instalação. O iniciador de cada serviço lê esse arquivo e repassa os valores à API, ao worker e ao agente de backup. Cada chave deve começar com `ARKVORY_`, e cada valor deve ser uma string.

```json
{
  "ARKVORY_HOST": "127.0.0.1",
  "ARKVORY_PORT": "8080",
  "ARKVORY_CAPACITY_BYTES": "10995116277760",
  "ARKVORY_DATABASE_URL": "postgresql://arkvory:PASSWORD@127.0.0.1:54329/arkvory",
  "ARKVORY_DATA_DIR": "/opt/proanima-arkvory/data",
  "ARKVORY_KEYS_FILE": "/opt/proanima-arkvory/config/keys.json",
  "ARKVORY_MAX_DOWNLOADS": "32"
}
```

O arquivo contém a senha do banco de dados. Mantenha os direitos de acesso como o instalador os definiu.

Para alterar uma configuração, edite `config/runtime.json` e reinicie os serviços. Prefira o comando `arkvory configure` quando ele cobrir a configuração (HTTPS, armazenamento de backups, espelhos, atualizações). Ele valida a alteração e restaura o arquivo antigo quando os serviços não iniciam. Consulte [Configuração](../install/configuration).

```bash
sudo systemctl restart arkvory-api arkvory-worker arkvory-backup
```

```powershell
Restart-Service Arkvoryapi, Arkvoryworker, Arkvorybackup
```

Um valor fora do intervalo permitido interrompe o processo na inicialização, com uma mensagem que cita a variável. Nesse caso, o Arkvory não recorre a um valor padrão.

A coluna "Lida por" usa estes nomes: **API** é o servidor HTTP (também um gateway de leitura), **worker** é o worker em segundo plano, **agente** é o agente de backup, **CLI** é o `arkvoryctl`.

## Essenciais {#core}

| Variável                          | Lida por                      | Padrão                  | Significado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | ----------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_DATABASE_URL`            | API, worker, agente, migração | obrigatória             | URL de conexão do PostgreSQL (`postgres://` ou `postgresql://`). Use um banco de dados separado para cada instalação.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `ARKVORY_DATA_DIR`                | API, worker, agente           | obrigatória             | Diretório de armazenamento local: staging, conteúdo e o arquivo `storage-id`. Não use um compartilhamento de rede.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_HOST`                    | API                           | `127.0.0.1`             | Endereço em que escutar. Os instaladores gravam `127.0.0.1`; no Docker Compose é `0.0.0.0` dentro do contêiner, e a porta é publicada somente no loopback do host.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_PORT`                    | API                           | `8080`                  | Porta TCP, 1–65535.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `ARKVORY_WEB_DIR`                 | API                           | `apps/web/public`       | Diretório com os arquivos do console web. O iniciador o define para o release atual a cada inicialização.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ARKVORY_DATABASE_POOL_SIZE`      | API                           | `20`                    | Tamanho do pool de consultas da API, 4–200. Sessões de longa duração usam um pool separado de 8 conexões.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ARKVORY_MODULES_FILE`            | API, worker, agente           | não definida            | Caminho absoluto de um arquivo JSON que escolhe os módulos integrados, por exemplo `{"format": 1, "modules": {"npm": {"enabled": false}}}`. Só `oci`, `lfs` e `npm` podem ser desligados; `upack`, `raw` e `local-storage` são o núcleo. As configurações de `local-storage` acrescentam [volumes de armazenamento](../operate/storage#volumes). Um módulo ou campo desconhecido interrompe a inicialização. A API, os gateways de leitura, o worker e o agente de backup devem ler o mesmo arquivo: um gateway de leitura ou worker com outro plano não fica pronto. Um módulo assinado instalado só é executado quando o arquivo o ativa ([Módulos](../operate/modules#load)). |
| `ARKVORY_MODULES_DIR`             | API, worker, agente           | definida pelo iniciador | Caminho absoluto do diretório `modules` da raiz da instalação, onde os serviços encontram os módulos assinados instalados. Não definida (Docker Compose): nenhum módulo assinado é carregado.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ARKVORY_MODULE_REVOCATIONS_FILE` | API, worker, agente           | definida pelo iniciador | Caminho absoluto da lista de revogação de módulos armazenada, `config/module-revocations.json` da raiz da instalação.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Armazenamento e limites {#storage-and-limits}

| Variável                          | Lida por            | Padrão           | Significado                                                                                                                                                                                                 |
| --------------------------------- | ------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_CAPACITY_BYTES`          | API, worker         | 10 TiB           | Limite superior, em bytes, de todo o conteúdo reservado: publicado, uploads não concluídos e conteúdo que aguarda a limpeza. Não é uma verificação de disco. O worker o lê somente para cópias de espelhos. |
| `ARKVORY_STORAGE_RESERVE_BYTES`   | API, worker, agente | `1073741824`     | Espaço livre, em bytes, que os uploads nunca usam. Ele é reservado para o banco de dados, os logs e o sistema. `0` desativa a reserva.                                                                      |
| `ARKVORY_STORAGE_RESERVE_INODES`  | API, worker         | `100000`         | Inodes livres que as gravações nunca usam em cada volume. Sistemas de arquivos sem contagem de inodes, como o NTFS, ignoram esta verificação. `0` a desativa.                                               |
| `ARKVORY_REHOME_BYTES_PER_SECOND` | worker              | `0` (sem limite) | Velocidade de cópia, em bytes por segundo, das [movimentações entre volumes](../operate/storage#rehome).                                                                                                    |
| `ARKVORY_MAX_OBJECT_BYTES`        | API                 | cerca de 10 TiB  | Maior objeto, em bytes. O maior valor permitido é 10.000 partes de 1 GiB. Defina um valor menor para limitar o tamanho dos arquivos.                                                                        |

## Transferências e largura de banda {#transfers-and-bandwidth}

Estes limites valem para um único processo da API. As taxas são em bytes por segundo: `0` significa sem limite; qualquer outro valor deve estar entre 65.536 e 1 TiB.

| Variável                                          | Lida por | Padrão                                        | Significado                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------- | -------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_MAX_UPLOADS`                             | API      | `8`                                           | Uploads em execução ao mesmo tempo, 1–32.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ARKVORY_MAX_DOWNLOADS`                           | API      | `16`                                          | Downloads em execução ao mesmo tempo, 1–256.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `ARKVORY_MAX_UPLOADS_PER_PRINCIPAL`               | API      | `min(4, ARKVORY_MAX_UPLOADS)`                 | Uploads simultâneos de uma conta ou chave, até o limite total de uploads.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ARKVORY_MAX_DOWNLOADS_PER_PRINCIPAL`             | API      | `min(4, ARKVORY_MAX_DOWNLOADS)`               | Downloads simultâneos de uma conta ou chave, até o limite total de downloads.                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ARKVORY_DOWNLOAD_STRATEGY`                       | API      | `ordered`                                     | Como a fila ordena downloads completos de objetos acima de `ARKVORY_DOWNLOAD_SESSION_MIN_BYTES`: `ordered` (classes de prioridade, contas e chaves em revezamento), `smallest-first` (objetos pequenos primeiro) ou `shared` (sem fila: cada solicitação é admitida sozinha). Com gateways de leitura (as variáveis `ARKVORY_GATEWAY_SLOTS`, `ARKVORY_GATEWAY_SLOT`, `ARKVORY_SHARED_DOWNLOAD_BYTES_PER_SECOND`), o padrão é `shared` em todos os processos, inclusive no gravador. |
| `ARKVORY_MAX_DOWNLOAD_SESSIONS`                   | API      | `ARKVORY_MAX_DOWNLOADS`                       | Sessões de download de arquivos inteiros que transferem bytes ao mesmo tempo, 1–1024. `ARKVORY_DOWNLOAD_QUEUE_LIMIT` limita o total de sessões ativas e em espera.                                                                                                                                                                                                                                                                                                                  |
| `ARKVORY_DOWNLOAD_RESERVE`                        | API      | `1`                                           | Vagas reservadas a pessoas (sessões do console e tokens pessoais) durante uma atualização em massa. Abaixo de quatro vagas, `0` por padrão.                                                                                                                                                                                                                                                                                                                                         |
| `ARKVORY_DOWNLOAD_WEIGHTS`                        | API      | `interactive=8,release=4,bulk=2,background=1` | Parte das vagas livres por classe. Informe só as classes que mudar.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `ARKVORY_DOWNLOAD_SESSION_MIN_BYTES`              | API      | `16777216`                                    | Objetos até este tamanho não passam pela fila e são admitidos por solicitação.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ARKVORY_DOWNLOAD_IDLE_SECONDS`                   | API      | `30`                                          | Uma pausa maior entre intervalos libera a vaga. O download mantém a vez por dez minutos.                                                                                                                                                                                                                                                                                                                                                                                            |
| `ARKVORY_DOWNLOAD_AGING_MINUTES`                  | API      | `15`                                          | Cada espera assim sobe um download uma classe, no máximo até `release`. `0` desliga o envelhecimento.                                                                                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_DOWNLOAD_PREEMPT`                        | API      | `true`                                        | Clientes do protocolo de fila (SDK, `arkvoryctl`) cedem a vaga num limite de intervalo a uma classe maior ou a uma chave abaixo da sua parte, depois de ocupá-la por um minuto.                                                                                                                                                                                                                                                                                                     |
| `ARKVORY_DOWNLOAD_RANGES_PER_SESSION`             | API      | `4`                                           | Solicitações simultâneas de um download: intervalos paralelos, clientes atrás de um mesmo endereço.                                                                                                                                                                                                                                                                                                                                                                                 |
| `ARKVORY_DOWNLOAD_QUEUE_LIMIT`                    | API      | `65536`                                       | Downloads no total, ativos e em espera. Acima disso o cliente é solicitado a voltar em um minuto.                                                                                                                                                                                                                                                                                                                                                                                   |
| `ARKVORY_DOWNLOAD_QUEUE_PER_PRINCIPAL`            | API      | `4096`                                        | Downloads no total de uma conta, chave ou link.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ARKVORY_DOWNLOAD_HOLD_SECONDS`                   | API      | `20`                                          | Por quanto tempo a solicitação de uma ferramenta fora do protocolo de fila (docker, npm, curl, um navegador) fica retida até a vez antes da resposta 503. Padrão: `ARKVORY_TRANSFER_QUEUE_TIMEOUT_MS / 1000`. `0` responde na hora.                                                                                                                                                                                                                                                 |
| `ARKVORY_SITE_NAME`                               | API      | o nome do host                                | Como esta instalação se chama na página Sites de outras instalações, 1–63 caracteres.                                                                                                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_FLEET_KEY_FILE`                          | API      | `fleet.key` em `ARKVORY_DATA_DIR`             | A chave que sela as chaves dos sites que esta instalação gerencia. O processo de gravação a cria no primeiro início; proteja-a como o diretório de dados. Não fica no banco de dados nem nos backups.                                                                                                                                                                                                                                                                               |
| `ARKVORY_SITE_URL`                                | API      | não definida                                  | O endereço `https://host[:port]` pelo qual outros sites chegam a esta instalação. Quando definida, espelhos de outros sites cuja origem é esta instalação ligam a ela no mapa da página Sites em vez de mostrar um endereço externo. Um valor inválido impede o início.                                                                                                                                                                                                             |
| `ARKVORY_FLEET_LAG_ALERT`                         | API      | `1000`                                        | Quantas alterações um espelho de um site gerenciado pode estar atrás da sua origem antes que a página Sites do controlador gere um alerta. Número inteiro, 1 ou mais.                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_TRANSFER_QUEUE_LIMIT`                    | API      | `64`                                          | Transferências que podem aguardar uma vaga livre, 1–1024.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ARKVORY_TRANSFER_QUEUE_PER_PRINCIPAL`            | API      | `8`                                           | Transferências em espera de uma conta ou chave, até o limite da fila.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_TRANSFER_QUEUE_TIMEOUT_MS`               | API      | `20000`                                       | Quanto tempo uma transferência pode esperar na fila, 1–120.000 ms.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ARKVORY_MAX_REQUESTS`                            | API      | `128`                                         | Solicitações autenticadas ao mesmo tempo, 1–4096. Deve ser maior que uploads mais downloads. Quando não é definida e os limites de transferência são altos, o padrão é uploads mais downloads mais 64.                                                                                                                                                                                                                                                                              |
| `ARKVORY_UPLOAD_BYTES_PER_SECOND`                 | API      | `0`                                           | Taxa total de upload do processo.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ARKVORY_DOWNLOAD_BYTES_PER_SECOND`               | API      | `0`                                           | Taxa total de download do processo.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `ARKVORY_UPLOAD_BYTES_PER_SECOND_PER_PRINCIPAL`   | API      | `0`                                           | Taxa de upload de uma conta ou chave, somando todas as conexões dela.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ARKVORY_DOWNLOAD_BYTES_PER_SECOND_PER_PRINCIPAL` | API      | `0`                                           | Taxa de download de uma conta ou chave, somando todas as conexões dela.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ARKVORY_UPLOAD_IDLE_TIMEOUT_MS`                  | API      | `30000`                                       | Uma solicitação de upload que não envia dados durante esse tempo é interrompida, 1–1.800.000 ms.                                                                                                                                                                                                                                                                                                                                                                                    |
| `ARKVORY_UPLOAD_DEADLINE_MS`                      | API      | `1800000`                                     | Maior duração de uma solicitação de upload, 1–1.800.000 ms. Não pode ser menor que o tempo limite de inatividade.                                                                                                                                                                                                                                                                                                                                                                   |

## Rede, HTTPS e navegadores {#network-https-and-browsers}

| Variável                     | Lida por | Padrão       | Significado                                                                                                                                                                                                |
| ---------------------------- | -------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_TLS_CERT_FILE`      | API      | não definida | Certificado PEM (com a cadeia) para o HTTPS integrado. Defina-o junto com o arquivo de chave.                                                                                                              |
| `ARKVORY_TLS_KEY_FILE`       | API      | não definida | Chave privada PEM sem senha.                                                                                                                                                                               |
| `ARKVORY_TLS_MIN_VERSION`    | API      | `TLSv1.2`    | `TLSv1.2` ou `TLSv1.3`.                                                                                                                                                                                    |
| `ARKVORY_TLS_RELOAD_SECONDS` | API      | `300`        | Com que frequência os arquivos de certificado renovados são lidos: 30–86.400 segundos, ou `0` para lê-los somente na inicialização.                                                                        |
| `ARKVORY_CORS_ORIGINS`       | API      | vazia        | Lista separada por vírgulas de até 16 origens de navegador, para um console em outro endereço. Somente HTTPS, ou HTTP no loopback.                                                                         |
| `ARKVORY_TRUSTED_PROXIES`    | API      | vazia        | Até 32 endereços de proxy reverso (IP ou CIDR), confiáveis para o endereço do cliente (`X-Forwarded-For`), ID da requisição (`X-Request-Id`), host (`X-Forwarded-Host`) e protocolo (`X-Forwarded-Proto`). |

Nos links absolutos de Git LFS e npm, `X-Forwarded-Proto: https` pode mudar o esquema para HTTPS mesmo quando vem de uma origem não confiável. Não pode rebaixar HTTPS nem tornar confiáveis o endereço do cliente, o ID da requisição ou o host encaminhado.

O HTTPS integrado é para instalações nativas. Com o Docker Compose, use um proxy reverso. Consulte [HTTPS](../install/https).

## Identidade e chaves {#identity-and-keys}

| Variável                     | Lida por    | Padrão      | Significado                                                                                                                                                         |
| ---------------------------- | ----------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_KEYS_FILE`          | API, worker | obrigatória | Arquivo JSON com chaves de arquivo, como a chave de recuperação e a chave de verificação de integridade (health check). Ele guarda hashes SHA-256, nunca as chaves. |
| `ARKVORY_ALLOW_REGISTRATION` | API         | desativada  | `true` permite que as pessoas criem as próprias contas na página de login. Qualquer outro valor a mantém desativada.                                                |

## Backups {#backups}

| Variável                          | Lida por        | Padrão       | Significado                                                                                                                                                                                    |
| --------------------------------- | --------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_BACKUP_VAULT`            | agente          | não definida | Diretório de um vault inicializado. Sem ele, o agente é executado e informa que nenhum vault está configurado. `arkvory configure --backup-vault` o grava.                                     |
| `ARKVORY_BACKUP_VAULT_KEY_FILE`   | agente          | não definida | Arquivo com a chave do agente para um vault criptografado (`AK1-…`), ou um kit de recuperação. Os comandos também o aceitam como `--key-file`. `arkvory configure --vault-key-file` o escreve. |
| `ARKVORY_BACKUP_BYTES_PER_SECOND` | agente          | sem limite   | Limite da taxa de cópia de um backup, no mínimo 65.536.                                                                                                                                        |
| `ARKVORY_BACKUP_POLL_SECONDS`     | agente          | `15`         | Com que frequência o agente procura novas tarefas de backup, 1–3600 segundos.                                                                                                                  |
| `ARKVORY_BACKUP_LEASE_SECONDS`    | agente          | `60`         | Tempo de lease que impede que um segundo agente seja executado ao mesmo tempo, 2–3600 segundos.                                                                                                |
| `ARKVORY_BACKUP_SNAPSHOT_SECONDS` | agente          | `1800`       | Limite de tempo para a parte de snapshot do banco de dados de um backup, 60–86.400 segundos.                                                                                                   |
| `ARKVORY_BACKUP_BARRIER_SECONDS`  | agente          | `30`         | Quanto tempo um backup espera por uma etapa de limpeza em execução, 1–600 segundos.                                                                                                            |
| `ARKVORY_RESTORE_DATABASE_URL`    | comando restore | não definida | Banco de dados de destino de uma restauração. É mais seguro que `--database-url`, porque outros usuários não o veem na lista de processos.                                                     |

Consulte [Backups](../operate/backups).

## Espelhos {#mirrors}

| Variável                  | Lida por    | Padrão       | Significado                                                                                                                       |
| ------------------------- | ----------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_MIRRORS_FILE`    | API, worker | não definida | Arquivo JSON que lista os repositórios espelhados (até 64). `arkvory configure --mirror` o grava.                                 |
| `ARKVORY_MIRRORS_CA_FILE` | worker      | não definida | Caminho absoluto de um arquivo PEM com autoridades certificadoras extras para os servidores de origem. O TLS é sempre verificado. |

Consulte [Espelhos](../operate/mirrors).

## Webhooks {#webhooks}

| Variável                         | Lida por | Padrão       | Significado                                                                                                                               |
| -------------------------------- | -------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_WEBHOOKS_FILE`          | worker   | não definida | Arquivo JSON com a lista de assinaturas de webhook (até 16). Sem ele, nenhum webhook é enviado.                                           |
| `ARKVORY_WEBHOOKS_ALLOW_PRIVATE` | worker   | não definida | Redes em formato CIDR separadas por vírgulas (até 32) que podem receber webhooks além dos endereços públicos, por exemplo `10.20.0.0/16`. |
| `ARKVORY_WEBHOOKS_CA_FILE`       | worker   | não definida | Caminho absoluto de um arquivo PEM com autoridades de certificação adicionais para os receptores. O TLS é sempre verificado.              |

Veja [Webhooks](../protocols/webhooks).

## Eventos {#events}

| Variável                         | Lida por | Padrão  | Significado                                                                                                                                   |
| -------------------------------- | -------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_EVENTS_RETENTION_HOURS` | worker   | 168     | Por quantas horas o fluxo de eventos guarda um evento, de 1 a 8760. Eventos mais antigos são removidos; um cursor anterior a eles recebe 410. |
| `ARKVORY_EVENTS_MAX_ROWS`        | worker   | 5000000 | Máximo de eventos que o fluxo guarda, de 1000 a 1000000000. Os mais antigos são removidos primeiro.                                           |

Veja [Eventos](../protocols/events).

## Cluster de alta disponibilidade {#cluster}

| Variável                 | Lida por | Padrão       | Significado                                                                                                                                                                                           |
| ------------------------ | -------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_REPLICA_SOCKET` | API      | não definida | Socket do serviço `arkvory-replica`. `arkvory configure --cluster` a define. Com ela, uma gravação recebe 2xx somente quando as cópias exigidas estão completas. Não definida: servidor independente. |

Veja [Cluster de alta disponibilidade](../operate/cluster).

## Atualizações e o hub {#updates-and-the-hub}

| Variável                     | Lida por | Padrão                     | Significado                                                                                                                                                                                                                                |
| ---------------------------- | -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ARKVORY_HUB_URL`            | API      | `https://hub.proanima.net` | Endereço do hub da ProAnima Studio, usado somente pelo feedback do console (o hub de atualizações fica em `config/hub.json` e é alterado com `arkvory configure`). Um valor vazio desativa o feedback. Somente HTTPS, ou HTTP no loopback. |
| `ARKVORY_HUB_PROJECT`        | API      | `arkvory`                  | Nome do projeto no hub.                                                                                                                                                                                                                    |
| `ARKVORY_UPDATE_CONTROL_DIR` | API      | não definida               | Diretório que a API compartilha com o atualizador do host. Os instaladores o definem. Sem ele, o console não consegue solicitar atualizações.                                                                                              |

Consulte [Atualizações](../install/updates).

## Logs e encerramento {#logging-and-shutdown}

| Variável                   | Lida por            | Padrão  | Significado                                                                                         |
| -------------------------- | ------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `ARKVORY_LOG_LEVEL`        | API, worker, agente | `info`  | `debug`, `info`, `warning` ou `error`.                                                              |
| `ARKVORY_ACCESS_LOG`       | API                 | `true`  | `true` grava uma linha JSON para cada solicitação HTTP; `false` a desativa.                         |
| `ARKVORY_DRAIN_TIMEOUT_MS` | API                 | `30000` | Depois de um sinal de parada, o tempo para as solicitações em andamento terminarem, 0–3.600.000 ms. |

## Gateways de leitura {#read-gateways}

Quando qualquer uma destas variáveis é definida, o slot, o número de slots e a taxa compartilhada são obrigatórios. O processo de escrita usa o papel `api` e o slot `0`. Cada gateway de leitura usa o papel `reader` e o próprio slot. Consulte [Gateways de leitura](../operate/read-gateways).

| Variável                                                 | Lida por | Padrão       | Significado                                                                                                            |
| -------------------------------------------------------- | -------- | ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_ROLE`                                           | API      | `api`        | `api` (o processo de escrita) ou `reader` (um gateway de leitura).                                                     |
| `ARKVORY_GATEWAY_SLOTS`                                  | API      | não definida | Número de processos que compartilham o limite de download, 2–16.                                                       |
| `ARKVORY_GATEWAY_SLOT`                                   | API      | não definida | Slot deste processo, de `0` até o número de slots menos um.                                                            |
| `ARKVORY_SHARED_DOWNLOAD_BYTES_PER_SECOND`               | API      | não definida | Taxa total de download de todos os processos. Cada slot recebe uma parte igual, de no mínimo 65.536 bytes por segundo. |
| `ARKVORY_SHARED_DOWNLOAD_BYTES_PER_SECOND_PER_PRINCIPAL` | API      | `0`          | Taxa total de download de uma conta ou chave em todos os processos; `0` significa sem limite.                          |

## Watchdog {#watchdog}

| Variável                   | Lida por            | Padrão | Significado                                                                                                                                                                           |
| -------------------------- | ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_WATCHDOG_SECONDS` | API, worker, agente | `60`   | Um processo que fica bloqueado por esse tempo se encerra sozinho, e o gerenciador de serviços o inicia de novo. `0` o desativa (para um depurador); caso contrário, 10–3600 segundos. |

Consulte [Autorrecuperação](../operate/self-healing).

## Cliente de linha de comando {#command-line-client}

| Variável              | Lida por | Padrão                                  | Significado                                                                 |
| --------------------- | -------- | --------------------------------------- | --------------------------------------------------------------------------- |
| `ARKVORY_BASE_URL`    | CLI      | perfil e depois `http://127.0.0.1:8080` | Endereço do servidor. Quando definida, a chave também deve vir do ambiente. |
| `ARKVORY_TOKEN`       | CLI      | não definida                            | A própria chave. Tem prioridade sobre um arquivo de chave.                  |
| `ARKVORY_TOKEN_FILE`  | CLI      | arquivo de chave do perfil              | Caminho de um arquivo que contém a chave.                                   |
| `ARKVORY_CLI_HOME`    | CLI      | `~/.config/arkvory`                     | Diretório do arquivo `profiles.json`.                                       |
| `ARKVORY_CLI_VERSION` | CLI      | `development`                           | Versão que `--version` imprime. Os pacotes de release a contêm.             |

Consulte [Cliente de linha de comando](../protocols/cli).

## Scripts de instalação {#installer-scripts}

Estas variáveis são lidas pelo `install.sh` no Linux. No Windows, o `install.ps1` usa, em vez delas, parâmetros como `-Root` e `-Artifact`.

| Variável                  | Padrão                        | Significado                                                                            |
| ------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| `ARKVORY_INSTALL_ROOT`    | `/opt/proanima-arkvory`       | Raiz da instalação. Não coloque uma instalação nativa em um diretório pessoal.         |
| `ARKVORY_ARTIFACT_DIR`    | não definida                  | Diretório de um release descompactado. O script o instala em vez de baixar um release. |
| `ARKVORY_RELEASE_VERSION` | a versão estável mais recente | Versão estável exata a instalar, como `1.2.3`.                                         |

## Definidas pelo instalador {#set-by-the-installer}

O instalador define estas variáveis para os próprios processos auxiliares. Não as defina você mesmo.

| Variável                  | Significado                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `ARKVORY_IMAGE`           | Imagem de contêiner do release atual, em `config/compose.env`.                          |
| `ARKVORY_SERVICE_WRAPPER` | Caminho do wrapper do serviço de backup do Windows, usado quando o serviço está parado. |
| `ARKVORY_PROTECT_ROOT`    | Raiz da instalação cujas regras de acesso são definidas no Windows.                     |
| `ARKVORY_ENGINE_USER`     | No Windows com o Docker Desktop, dá ao usuário atual acesso à raiz.                     |

## Páginas relacionadas {#related-pages}

- [Configuração](../install/configuration)
- [Monitoramento](../operate/monitoring)
- [Segurança](../operate/security)
- [Armazenamento](../operate/storage)
