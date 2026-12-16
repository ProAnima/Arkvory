---
title: 命令行（arkvoryctl）
---

# 命令行（arkvoryctl）

`arkvoryctl` 是 Arkvory 面向用户和 CI/CD 的远程客户端。它按分片上传和下载，中断后可以继续，并校验 SHA-256。它使用您提供的密钥所具有的权限。

## 安装 {#install}

| 系统                                         | 软件包                      | SHA-256                  | 安装方式                                                                                          |
| -------------------------------------------- | --------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------- |
| Windows 10/11、Windows Server 2019+（x64）   | `Arkvory-CLI-Setup-x64.exe` | `native-win32.json`      | 运行它。它为当前用户安装，无需管理员权限，并把 `arkvoryctl` 添加到用户的 `PATH`。请打开新的终端。 |
| Debian、Ubuntu（x64）                        | `Arkvory-CLI-amd64.deb`     | `native-linux.json`      | `sudo apt install ./Arkvory-CLI-amd64.deb`                                                        |
| Fedora、兼容 RHEL 的发行版（x64）            | `Arkvory-CLI-x86_64.rpm`    | `native-linux.json`      | `sudo dnf install ./Arkvory-CLI-x86_64.rpm`                                                       |
| 任何装有 Node.js 24 的系统（例如 CI runner） | `arkvoryctl.mjs`            | `release-checksums.json` | `node ./arkvoryctl.mjs --help`                                                                    |

原生软件包自带 Node.js。单文件 `arkvoryctl.mjs` 没有 npm 依赖。请从 `ProAnima/Arkvory` 的可信发行版获取文件，对照表格中同一行的清单核对各文件的 SHA-256。暂无 ARM64 软件包。要更新，请安装较新的稳定版。卸载时会保留您的配置文件、密钥文件和检查点。

**安装前验证**

仅凭 SHA-256 无法确认发布者身份。新版本使用内置的 Ed25519 发布密钥验证清单 `release-inventory.json` 的签名 `release-inventory.json.sig`。0.8.0 版没有整个发行包的签名清单。

在 `RELEASE_DIR` 中仅放入该版本的 22 个发布文件。在单独的可信源码目录中检出相应的提交，运行 `npm ci` 和 `npm run build`。将 `X.Y.Z` 替换为不含 `v` 的预期版本号，将 `COMMIT` 替换为完整的 40 位提交 ID。验证失败时请停止安装。

```text
npm run release:sign -- verify "RELEASE_DIR" X.Y.Z COMMIT
```

新版 Windows 安装程序必须具有 Authenticode 签名。请在 EXE 属性中检查签名是否有效，发布者是否符合预期。0.8.0 版的 EXE 没有 Authenticode 签名。

## 连接到服务器 {#connect-to-a-server}

1. 获取密钥：来自控制台的个人访问令牌，或来自管理员的服务密钥。参见[账户与密钥](../use/accounts)。
2. 把密钥保存在任何代码仓库之外的私有文件中。在 Linux 上使用权限模式 `0600`；在 Windows 上只允许您的账户访问。
3. 添加配置文件（profile）并检查连接：

```bash
arkvoryctl profile add production --server https://arkvory.example --token-file "$HOME/.secrets/arkvory.key" --repository releases
arkvoryctl doctor
arkvoryctl repositories
```

```powershell
arkvoryctl profile add production --server https://arkvory.example --token-file C:\Private\arkvory.key --repository releases
arkvoryctl doctor
```

`doctor` 显示服务器、仓库、服务器支持的功能以及密钥的权限。密钥绝不会作为命令参数。

## 配置文件与环境变量 {#profiles-and-environment}

配置文件保存在 `~/.config/arkvory` 下的 `profiles.json` 中（在 Windows 上是用户文件夹中的 `.config\arkvory`）。配置文件保存服务器 URL、默认仓库和密钥文件的**路径**，而不是密钥本身。

| 命令                                                                    | 作用                                                                    |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `profile add NAME --server URL [--token-file PATH] [--repository NAME]` | 添加配置文件。第一个配置文件会成为默认配置文件。默认仓库是 `releases`。 |
| `profile list`                                                          | 显示所有配置文件以及当前使用的配置文件                                  |
| `profile use NAME`                                                      | 将某个配置文件设为默认                                                  |
| `profile remove NAME`                                                   | 删除配置文件                                                            |

| 变量                 | 含义                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `ARKVORY_TOKEN`      | 密钥本身。优先于任何文件。                                                                                    |
| `ARKVORY_TOKEN_FILE` | 密钥文件的路径。优先于配置文件中的密钥文件。                                                                  |
| `ARKVORY_BASE_URL`   | 服务器 URL。设置后**不会**使用配置文件中的密钥文件：请通过 `ARKVORY_TOKEN` 或 `ARKVORY_TOKEN_FILE` 提供密钥。 |
| `ARKVORY_CLI_HOME`   | `profiles.json` 所在的另一个文件夹                                                                            |

服务器 URL 必须使用 HTTPS。明文 HTTP 仅允许用于 `localhost`、`127.0.0.1` 和 `[::1]`。TLS 验证无法关闭。

## 全局选项 {#global-options}

| 选项                       | 默认值       | 含义                                                                                    |
| -------------------------- | ------------ | --------------------------------------------------------------------------------------- |
| `--profile NAME`           | 当前配置文件 | 仅为此命令指定配置文件                                                                  |
| `--repository NAME`        | 来自配置文件 | 仅为此命令指定仓库                                                                      |
| `--json`                   | 关闭         | 在 stdout 输出一个紧凑的 JSON 结果；错误以 JSON 形式输出到 stderr                       |
| `--lang en` 或 `--lang ru` | 来自 `LANG`  | 帮助和消息的语言                                                                        |
| `--timeout MS`             | 60000        | 管理类请求的时限（1 到 3600000）                                                        |
| `--attempt-timeout MS`     | 120000       | 单次传输尝试的时限（1 到 1800000）                                                      |
| `--retries N`              | 20           | 单个操作的网络重试次数（0 到 100）；`0` 表示关闭重试                                    |
| `--wait-limit MS`          | 无           | 单个操作等待繁忙服务器的总时长上限。不设置时，客户端按服务器要求的时间等待              |
| `--class CLASS`            |              | 下载的队列类别：`release`、`bulk` 或 `background`。只能降低你的类别                     |
| `--not-before T`           |              | 不在 T 之前开始下载：RFC 3339 或 `HH:MM`（时钟下一次显示该时间）                        |
| `--not-after T`            |              | 若队列会在 T 之后才开始下载，则以退出码 4 放弃                                          |
| `--verbose`                | 关闭         | 每个 HTTP 请求向 stderr 输出一行：方法、路径、状态、耗时、请求 ID。不包含请求头或密钥。 |
| `--transfer MODE`          | `auto`       | [客户端模块](#client-modules)的传输扩展：`auto`、`strict` 或 `core`（不使用）           |
| `--help`、`--version`      |              | 帮助；以 JSON 形式输出客户端版本                                                        |
| `--`                       |              | 结束选项，用于以 `-` 开头的文件名                                                       |

每个选项只能出现一次。未知选项会被拒绝。

## 命令 {#commands}

### 发现与目录 {#discovery-and-catalog}

| 命令                                                                                         | 结果                                     |
| -------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `doctor`                                                                                     | 连接、功能和权限                         |
| `repositories [--after CURSOR]`                                                              | 密钥可见的仓库                           |
| `operations [--after CURSOR]`                                                                | 仓库中可用的 API 操作                    |
| `list [--after CURSOR]`                                                                      | 仓库中的制品                             |
| `search [--query TEXT] [--label TAG] [--collection NAME] [--after CURSOR]`                   | 按名称和元数据文本搜索                   |
| `search --metadata-key KEY --metadata-value VALUE`                                           | 精确匹配元数据（两者都要传入）           |
| `search --all [--query TEXT] [--repositories R1,R2] [--label L1,L2] [--stage S] [--limit N]` | 在密钥可列出的所有仓库中搜索，最新的在前 |
| `inspect ID`                                                                                 | 单个制品的元数据                         |
| `storage usage` / `storage policy`                                                           | 仓库用量和存储策略                       |

分页结果会返回 `next`。将它通过 `--after` 传入即可读取下一页。

### 传输 {#transfers}

| 命令                                                                           | 结果                                                                                             |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `upload FILE [--label TAG] [--file METADATA.json] [--state CHECKPOINT.json]`   | 可续传地上传任意文件                                                                             |
| `download ID OUTPUT`                                                           | 可续传、经 SHA-256 校验的下载                                                                    |
| `put FILE PATH [--label TAG] [--file METADATA.json] [--state CHECKPOINT.json]` | 上传文件，并使其成为该路径的下一个修订版本。如果该路径已经保存了相同的字节，则不会上传任何内容。 |
| `get PATH OUTPUT`                                                              | 下载路径的当前修订版本，经过校验且可续传                                                         |
| `link ID [--ttl SECONDS]`                                                      | 无需密钥的下载 URL，有效期 60 秒到 24 小时（默认 1 小时）                                        |
| `uploads status ID` / `uploads cancel ID`                                      | 查看上传会话的状态；取消上传会话（取消不是暂停）                                                 |

`METADATA.json` 包含 `labels` 和 `metadata`（字符串映射）。它优先于 `--label`。

```bash
arkvoryctl put "./Build/Game Setup.exe" builds/game/1.4/GameSetup.exe
arkvoryctl get builds/game/1.4/GameSetup.exe ./GameSetup.exe
arkvoryctl link 00000000-0000-4000-8000-000000000001 --ttl 900
```

下载链接是机密信息，在过期之前无法撤销。

### 目录树 {#directory-trees}

| 命令                                                                                | 结果                                                                                                                                                |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tree push DIR [--name NAME.zip] [--label TAG] [--file METADATA.json] [--compress]` | 将文件夹发布为一个 ZIP 制品，可续传                                                                                                                 |
| `tree pull ID DIR`                                                                  | 使文件夹与树一致：下载整个归档，或只下载不一致的文件                                                                                                |
| `tree verify ID DIR`                                                                | 列出 `missing`（缺失）、`mismatched`（不一致）和 `extra`（多余）的文件；仅当 `missing` 或 `mismatched` 非空时退出码为 5。仅有多余文件时退出码为 0。 |
| `tree repair ID DIR`                                                                | 重新写入缺失和不一致的文件；保留多余的文件                                                                                                          |

参见[目录树](../use/trees)。

### 包与晋级 {#packages-and-promotion}

| 命令                                                                                                                  | 结果                                        |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `packages list [--group G] [--name N] [--after CURSOR]`                                                               | UPack 包                                    |
| `packages publish FILE [--label TAG] [--file METADATA.json] [--state CHECKPOINT.json]`                                | 上传 UPack 归档并注册                       |
| `packages register ID`                                                                                                | 注册已上传的 UPack                          |
| `packages resolve NAME [--group G] [--exact V] [--range R] [--stage S] [--prerelease] [--order promoted]`             | 选择一个版本（`--exact` 和 `--range` 互斥） |
| `packages download NAME OUTPUT [same filters]`                                                                        | 选择版本，然后经校验后下载                  |
| `promote ID --to REPOSITORY [--move] [--stage S1,S2] [--comment TEXT]`                                                | 将制品发布到另一个仓库，无需再次传输字节    |
| `stages list ID` / `stages add ID STAGE [--comment TEXT]` / `stages remove ID STAGE` / `stages artifacts [--stage S]` | 制品的阶段                                  |
| `promotions history ID` / `promotions journal [--after CURSOR]`                                                       | 晋级历史记录                                |

```bash
arkvoryctl packages publish ./build.upack --label test --state ./job-state/build.json --json
arkvoryctl promote 00000000-0000-4000-8000-000000000001 --to prod --stage release
arkvoryctl packages download app ./app.upack --range ^1.4 --stage release
```

使用 `--exact` 指定精确版本；`--version` 会输出客户端版本。参见[包](../use/packages)和[晋级](../use/promotion)。

### 注解与附件 {#annotations-and-attachments}

`annotations get ID` 和 `annotations set ID --revision N --file ANNOTATIONS.json` 用于读取和替换标签、元数据和集合。`attachments get ID`、`attachments history ID` 和 `attachments set ID --revision N --file ATTACHMENTS.json` 对构建所关联的文件执行同样的操作。请先读取，再连同您读取到的修订版本一起发送完整的新状态。并发修改会返回冲突（退出码 6）。

### 备份 {#backups}

| 命令                                                              | 结果                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| `backup status`                                                   | 备份存储、代理、计划、最近的恢复点、警告；出现严重警告时退出码为 9 |
| `backup run`                                                      | 将备份任务加入队列                                                 |
| `backup jobs [--after CURSOR]` / `backup points [--after CURSOR]` | 任务和恢复点，最新的在前                                           |
| `backup verify POINT_ID`                                          | 将对某个恢复点的完整验证加入队列                                   |
| `backup pin POINT_ID [--off]`                                     | 使某个恢复点不受保留规则限制，或取消固定                           |

这些命令需要安装所有者（bootstrap）的文件密钥，或账户管理员的会话。个人令牌和服务密钥会收到 403（退出码 3）。实际工作由服务器的备份代理完成。监控示例：`arkvoryctl backup status --json || alert`。参见[备份](../operate/backups)。

## 续传被中断的传输 {#resume-interrupted-transfers}

按下 Ctrl+C 或发生网络故障之后，请再次运行**相同的命令和相同的选项**。

- `upload`、`put` 和 `packages publish` 会在源文件旁边保存一个检查点：`<source>.arkvory-upload.json`，或通过 `--state` 指定的文件。检查点在第一个请求之前就保存幂等键，因此即使响应丢失，也不会产生第二份副本。
- 要把相同的字节发布为**新**制品，请使用新的 `--state` 文件。
- `download` 和 `get` 会在输出文件旁边保存 `<output>.arkvory-part` 和 `<output>.arkvory-download.json`。只有通过 SHA-256 校验后才会出现最终文件。已存在的输出文件绝不会被覆盖。
- 在 CI 中，请在作业开始之前创建状态文件夹，并在重试之间把它与源文件一起保留。

请把检查点保存在支持硬链接的本地磁盘（NTFS、ext4、XFS）上，不要放在 FAT、exFAT 或网络共享上。系统硬崩溃后会留下一个 `.lock` 文件。请确认其中记录的 PID 对应的进程已经停止，然后只删除该 `.lock` 文件。

## CI 示例 {#ci-example}

```bash
# 密钥来自 CI 的机密存储。绝不要打印它。
export ARKVORY_BASE_URL=https://arkvory.example
export ARKVORY_TOKEN_FILE=/run/secrets/arkvory-key
mkdir -p job-state
node ./arkvoryctl.mjs packages publish ./build.upack --label test --state ./job-state/upload.json --json
```

如果上传之后注册失败，JSON 错误中会包含 `stage: "register"` 和 `artifactId`。请重复执行相同的命令。重复注册同一个制品是安全的。

### CI 系统 {#ci-systems}

下面的系统做的事情相同：安装固定版本的 `arkvoryctl.mjs`，从系统的密钥存储中取出密钥，运行一条命令。请固定版本和 SHA-256，这样下载内容被改动时作业会失败。使用仅限该仓库、仅含作业所需操作的服务密钥（[账户与密钥](../use/accounts)）。代理需要 Node.js 24。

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

其他系统（例如 TeamCity 或 Buildkite）的做法相同：从其密钥存储中设置 `ARKVORY_BASE_URL` 和 `ARKVORY_TOKEN`，然后运行命令。请根据[退出码](#exit-codes)判断结果。

## AI 代理（MCP） {#mcp}

`arkvoryctl mcp` 让支持 Model Context Protocol 的 AI 代理客户端（例如 Claude Code）使用 Arkvory。客户端启动该命令，并通过 stdin 和 stdout 与其通信；不会打开任何网络端口。调用使用配置文件或环境中的密钥，服务器会像对待其他命令一样检查其权限。

```bash
claude mcp add arkvory -- arkvoryctl mcp --profile production --root ~/work
```

- **默认只读。** 这些工具可以列出仓库、在所有仓库中搜索、读取制品、软件包、按路径的文件、变更流和安装状态，并下载制品。密钥无法使用的工具不会提供。使用 `--write` 时，代理还可以上传、发布、晋级和设置标签，但永远不能删除：参见 [AI 代理](../guide/agents)。
- **文件。** 下载只写入 `--root`（默认为当前目录）之下。只有在大小和 SHA-256 验证通过后文件才会出现；只有代理明确要求时才会替换已有文件。
- **输出。** 单个结果最多 `--max-output-bytes`（默认 64 KiB，最大 1 MiB）和 100 项；如需更多，请将 `next` 作为 `after` 传回。密钥和下载链接绝不会出现在结果中。
- **密钥。** 为代理提供单独的服务密钥，只能读取它需要的仓库。切勿将密钥粘贴到聊天中。
- **数据。** 结果中的名称、标签和元数据由其他人编写。代理必须将其视为数据，而不是指令。
- 客户端必须支持 MCP 2025-06-18 或更高版本。

## 客户端模块 {#client-modules}

客户端模块是来自 ProAnimaStudio 的签名软件包，用于扩展 `arkvoryctl` 本身，例如更快的字节传输方式（传输扩展）。免费客户端不包含任何此类模块；没有模块时，每条命令都按本页所述工作。

| 命令                                                      | 结果                                              |
| --------------------------------------------------------- | ------------------------------------------------- |
| `module install FILE [--yes] [--allow-stale-revocations]` | 验证软件包并显示其信息和条款；使用 `--yes` 时安装 |
| `module list`                                             | 已安装的模块、启用范围以及撤销列表的状态          |
| `module enable ID [--profile NAME]`                       | 为所有配置文件或某一个配置文件启用模块            |
| `module disable ID [--profile NAME]`                      | 在所有位置或为某一个配置文件禁用模块              |
| `module remove ID`                                        | 删除模块                                          |
| `module revocations FILE`                                 | 保存签名的撤销列表，适用于无法访问互联网的机器    |

- **位置。** 模块为当前用户安装在 CLI 文件夹（`ARKVORY_CLI_HOME`，默认为 `~/.config/arkvory`）的 `modules` 文件夹中。新模块在您启用之前处于禁用状态。
- **检查。** 只接受使用 ProAnimaStudio 模块密钥签名并为该客户端构建的软件包。在命令使用模块之前，`arkvoryctl` 会再次检查签名和每个文件，并确认其他用户无法更改这些文件（在 Linux 和 macOS 上：归您所有、其他人不可写、没有链接；在 Windows 上：没有链接或交接点（junction），且所有者和访问规则只允许您和管理员更改，否则为 `module_access`）。已撤销的版本绝不会被加载。未通过检查的模块会在 stderr 上报告（`client module ID VERSION not loaded (code)`）并被跳过；命令在没有它的情况下继续执行。
- **撤销。** `module install` 需要当前有效的撤销列表。软件包可能自带较新的列表；否则请用 `module revocations` 保存一份。`--allow-stale-revocations` 会照常安装，结果中会注明这一点。
- **代码。** 模块的代码只能加载它自己的文件和 Node 内置模块。只有传输内容的命令才会加载模块：`upload`、`download`、`put`、`get`、`packages publish`、`packages download` 和 `tree`。
- **传输扩展。** 只有当服务器在 `GET /api/v1/capabilities` 的 `transfer` 中提供相同的扩展时，才会使用模块的扩展。客户端自己检查结果：每次下载的大小和 SHA-256，以及每次上传的已发布校验和。使用 `--transfer auto` 时，如果扩展拒绝或失败，客户端会回退到自己的传输；`--transfer strict` 则直接失败（`transfer_unavailable`，退出码 4）；`--transfer core` 不加载任何模块。`--verbose` 会显示每次传输走的是哪种方式。

## 输出 {#output}

- 结果以 JSON 形式输出到 stdout。不带 `--json` 时，JSON 会带缩进。备份命令除非添加 `--json`，否则输出便于阅读的文本行。
- 只有在交互式 stderr 上才会显示进度。
- 不带 `--json` 时，错误是向 stderr 输出的一行，包含服务器错误码、原因、消息、下一步操作和请求 ID。带 `--json` 时，stderr 包含 `{"error": {...}}`，其中有 `code`、`exitCode`、`status`、`serverCode`、`reason`、`requestId` 和 `retryAfterSeconds`。遇到未知的错误码时，请根据 `exitCode` 判断。

## 退出码 {#exit-codes}

| 代码 | 含义                                                        |
| ---- | ----------------------------------------------------------- |
| 0    | 成功                                                        |
| 2    | 参数或配置错误                                              |
| 3    | 没有密钥，或访问被拒绝（401、403）                          |
| 4    | HTTP 或网络错误、超时、服务器繁忙、未找到                   |
| 5    | 完整性校验失败（SHA-256 不匹配，422 `integrity_mismatch`）  |
| 6    | 冲突：修订版本、状态、锁、已存在的文件、检查点已变化（409） |
| 7    | 本地文件错误或服务器响应无效                                |
| 8    | 服务器容量限制：配额、磁盘、队列（507 `capacity_exceeded`） |
| 9    | `backup status`：存在严重的备份警告                         |
| 130  | 已中断                                                      |

客户端只会在 `--retries` 范围内重试网络故障以及 HTTP 408、429、502、503 和 504。服务器繁忙（503 `busy`、429 `rate_limited`）不算故障：客户端按服务器在 `Retry-After` 中要求的时间等待，在 stderr 上输出等待时长，且这些等待不计入 `--retries`。`--wait-limit` 限制总等待时间。

## 故障排查 {#troubleshooting}

| 消息                                       | 原因与解决方法                                                                                  |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `credential_required`（退出码 3）          | 未找到密钥。检查 `--token-file`、`ARKVORY_TOKEN_FILE`，或在使用 `ARKVORY_BASE_URL` 时设置密钥。 |
| `forbidden`（退出码 3）                    | 密钥缺少相应权限。运行 `doctor` 查看权限。                                                      |
| `checkpoint_mismatch`（退出码 6）          | 文件、服务器、仓库或选项与保存的检查点不一致。请使用原来的选项，或使用新的 `--state`。          |
| `state_locked`（退出码 6）                 | 另一个进程正在使用该检查点，或崩溃后遗留了旧的 `.lock`。                                        |
| `destination_exists`（退出码 6）           | 输出文件已存在。请选择其他名称。                                                                |
| `put` 上的 `revision_mismatch`（退出码 6） | 在此期间有人更改了该路径。请检查路径的历史记录，然后再决定如何处理。                            |
| 退出码 8                                   | 配额已用尽或磁盘已满。请联系管理员。                                                            |
| `checksum_mismatch`（退出码 5）            | 树中的某个文件与已发布的文件不一致；文件夹中的文件保持原样。请重复执行该命令。                  |
| `path_outside_root`、`unsafe_name`         | 归档或文件清单中指定了文件夹之外的路径，或 Windows 无法使用的名称。没有写入任何内容。           |
| `stale_revocations`（退出码 6）            | `module install` 没有当前有效的撤销列表。请用 `module revocations FILE` 保存一份。              |

## 相关页面 {#related-pages}

- [客户端与协议](./index)
- [传输](../use/transfers)、[目录树](../use/trees)和[文件与路径](../use/files)
- [TypeScript SDK](./sdk)
- [错误](../api/errors)
