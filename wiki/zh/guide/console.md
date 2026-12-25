---
title: Web 控制台
---

# Web 控制台

Web 控制台是 Arkvory 的浏览器界面。它是服务器的一部分，因此无需单独安装。在服务器地址后加上 `/console/` 即可打开，例如在服务器本机上是 `http://127.0.0.1:8080/console/`，设置好 [HTTPS](../install/https) 之后是 `https://arkvory.example/console/`。

控制台使用与[命令行客户端](../protocols/cli)和 [SDK](../protocols/sdk) 相同的 HTTP API。服务器会检查每一个请求。按钮被隐藏，只表示您的账户或密钥无权使用该操作。

## 布局 {#layout}

侧边栏列出各个栏目。包含多个页面的栏目会在标题下方以选项卡的形式显示这些页面。在窄屏幕上，可以用 [[ui:navigationMenu]] 按钮打开栏目。

| 栏目                 | 页面                                                                           |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]]、[[ui:packages]]、[[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]]、[[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]]、[[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]]、[[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]]、[[ui:backups]]、[[ui:modules]]、[[ui:cluster]]、[[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]]、[[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]]、[[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]]、[[ui:settingsConsole]]                                         |

文件页面每次只针对一个仓库。请在选项卡旁边的 [[ui:repository]] 列表中选择仓库：当前打开的页面随即显示所选的仓库。[[ui:uploadFile]] 按钮位于这些页面的顶部。

使用 [[ui:paletteOpen]] 或 Ctrl+K（Mac 上为 Cmd+K），可以打开页面、执行操作或按名称查找文件。

在侧边栏底部选择您的用户名，会打开一个菜单：[[ui:accountOpen]]、[[ui:settingsConsole]]、外观、语言、[[ui:tourStart]]、[[ui:reportOpen]] 和 [[ui:signOut]]。在手机上，此菜单位于顶部栏。

每个页面都有自己的地址，例如 `#/catalog`、`#/packages` 或 `#/backups`。打开的制品的地址是 `#/artifact/<repository>/<id>`。您可以收藏这些地址，也可以发给其他人。地址中从不包含密码、密钥或搜索文本。如果在登录之前打开链接，控制台会在您登录之后打开它。

您只会看到自己的账户或密钥可以使用的页面：

| 页面                                                                                | 谁能看到                             |
| ----------------------------------------------------------------------------------- | ------------------------------------ |
| [[ui:administration]]、[[ui:updates]]、[[ui:modules]]、[[ui:privacy]]、[[ui:fleet]] | 管理员                               |
| [[ui:backups]]                                                                      | 管理员和恢复密钥                     |
| [[ui:services]]                                                                     | 恢复密钥，以及获得委派权限的运维密钥 |
| [[ui:cluster]]                                                                      | [集群](../operate/cluster)的管理员   |

[[ui:sectionServer]] 旁边的圆点表示那里有需要关注的事项，例如有新版本。

## 登录 {#signing-in}

登录之前，控制台只显示登录卡片。[[ui:sectionHelp]] 的两个页面无需账户即可打开。

1. 输入您的 [[ui:accountName]] 和 [[ui:password]]。
2. 选择 [[ui:signIn]]。会话持续 12 小时。
3. 控制台会打开您有权读取的第一个仓库的文件。

若要用密钥代替密码连接，请打开 [[ui:keySignIn]]，粘贴密钥并选择 [[ui:connect]]。密钥只保留在此浏览器标签页的内存中，控制台绝不会保存它。

[[ui:signUp]] 仅在管理员允许自助注册时显示。您的账户菜单中的 [[ui:signOut]] 会结束会话。

若要更改密码或创建个人访问令牌，请在同一菜单中打开 [[ui:accountOpen]]。个人访问令牌是用于您自己的工具的密钥。参见[账户与访问](../use/accounts)。

### 第一个所有者 {#the-first-owner}

全新安装没有任何账户。Windows 图形安装程序 `Arkvory-Setup-x64.exe` 会自行签发安装代码并用它打开控制台，因此您从第 3 步开始。使用 Windows PowerShell 脚本、Linux 或 Docker 安装时，请完成所有步骤：

1. 在服务器上以管理员身份运行 `arkvory owner-code`。它会输出一次性安装代码以及包含该代码的控制台地址。
2. 打开该地址，或者打开 [[ui:navStart]]，展开 [[ui:welcomeOwner]]，并在 [[ui:welcomeSetupCode]] 中输入代码。
3. 输入名称和至少 10 个字符的密码，然后选择 [[ui:welcomeCreate]]。控制台会为您登录。

代码在 24 小时内有效，只能使用一次；新代码会取代之前的代码。该表单仅在尚无任何账户时有效。您永远不需要在浏览器中输入恢复密钥。所有者是管理员，并通过 `arkvory-owners` 组获得对 `releases` 仓库的写入权限。

## 文件 {#library}

### 所有文件 {#artifacts}

[[ui:catalog]] 列出仓库中已发布的文件。可以按名称或元数据值搜索。[[ui:filters]] 还可以按一个标签以及确切的键和值筛选。每一行显示名称、大小、发布时间、阶段和标签。选择名称查看文件的详细信息，或选择 [[ui:download]] 保存文件。[[ui:more]] 显示下一页。

### 包 {#packages}

[[ui:packages]] 列出已注册的 UPack 版本。输入确切的 [[ui:packageName]]，或打开 [[ui:filters]] 设置 [[ui:packageGroup]]、[[ui:sortBy]] 和 [[ui:groupBy]]。列表会立即更新。阶段列显示每个版本晋级到了哪些阶段。参见[包](../use/packages)。

### 文件历史 {#file-history}

一个文件路径（例如 `builds/game/1.4/GameSetup.exe`）可以多次指向新的内容。每次变更都是一个新版本。在 [[ui:history]] 中，在列表中选择文件，或输入其路径并选择 [[ui:historyLoad]]，即可看到每个版本及其作者和时间。可以打开任意版本来下载它的原始内容。恢复旧版本会创建一个新版本，不会删除任何内容。参见[文件与路径](../use/files)。

### 制品详情 {#artifact-details}

文件页面的顶部是文件名、[[ui:download]] 和 [[ui:downloadLink]]，后者会创建一个无需密钥、一小时内有效的链接。下方是：

- **概要**：[[ui:summarySize]]、[[ui:summaryCreated]] 和 [[ui:summaryHash]]，并带有 [[ui:copyHash]] 按钮。
- [[ui:stagesTitle]]：[[ui:stageAdd]] 会给制品标记一个阶段，例如 `qa` 或 `release`。[[ui:promoteTitle]] 会把它发布到另一个仓库。参见[晋级](../use/promotion)。
- **属性**：[[ui:labels]]、[[ui:collections]] 和 [[ui:metadataFields]]。选择 [[ui:save]] 保存它们。文件本身不会改变。
- [[ui:attachmentsTitle]]：[[ui:attachmentAdd]] 会把清单、SBOM、签名、报告或其他文件关联到此构建。[[ui:attachmentHistory]] 显示之前的几组附件。
- [[ui:settingsAdvanced]]：[[ui:register]] 会为 UPack 归档建立索引，[[ui:assign]] 会把此制品设为某个文件路径的当前内容。制品 ID 也在这里。
- [[ui:deletionTitle]]：[[ui:deletionInspect]] 显示仍在使用该制品的内容。若要删除，请粘贴制品 ID 并选择 [[ui:deletionSubmit]]。删除需要带有 `artifact.delete` 操作的服务密钥；密码登录、个人令牌和恢复密钥都不能删除。

## 传输 {#transfers}

### 上传 {#upload}

在 [[ui:upload]] 中，拖放文件或选择文件。您也可以把文件拖放到控制台的任何其他页面：它会上传到所选仓库，本页面会自动打开。上传会立即开始：控制台先计算文件的 SHA-256，然后按分片发送。UPack 文件会自动注册为包。上传完成的文件列在下方；选择名称即可打开。您可以一次选择多个文件：它们会依次上传。如果您只能读取该仓库，页面会说明这一点，并且不提供上传。在另一个文件暂停时添加的文件会先上传；暂停的文件会等待您选择 [[ui:uploadContinue]]。

[[ui:pause]] 会停止传输，并保留已上传的分片；[[ui:uploadContinue]] 会发送其余分片。若要稍后继续，请记下 [[ui:uploadId]]：在 [[ui:resumeTitle]] 下输入它，然后选择同一个文件。上传期间离开页面之前，浏览器会发出警告。参见[传输](../use/transfers)。

### 下载 {#downloads}

[[ui:downloads]] 是您从控制台下载的文件队列。控制台在保存最终文件之前，会检查每个文件的 SHA-256。

- [[ui:downloadsPause]]、[[ui:downloadsResume]]、[[ui:downloadsClearWaiting]]、[[ui:downloadsCancel]] 和 [[ui:downloadsClearFinished]] 用于控制整个队列。
- [[ui:downloadSettings]] 用于设置 [[ui:downloadConcurrency]]（1 到 8）、[[ui:downloadInterval]] 和 [[ui:downloadWait]]。同一位置的 [[ui:downloadsHold]] 可以在队列还是空的时候让新的下载先等待。
- 页面重新加载后，请重新登录并打开此页面：队列会自动恢复。然后逐个继续每个文件，并选择保存位置。

大文件下载需要在安全地址（HTTPS 或本机）上使用 Chrome 或 Edge。临时数据保存在浏览器的私有存储中。

## 仓库、访问与服务器 {#resources}

### 用户与访问 {#users-and-access}

管理员在 [[ui:administration]] 中管理人员。[[ui:createUser]] 会要求填写名称、密码和访问权限：对某个仓库的读取或写入权限、一个组，或管理员权限。填好这些，此人就可以开始工作了。在人员或组所在的行中，[[ui:accessManage]] 会打开一个窗口，其中包含与之相关的所有内容：所属的组或成员、对仓库的访问权限、新密码、[[ui:disableUser]]。

仓库没有单独的创建步骤：只要有组或服务策略提到某个仓库名称，它就存在了。参见[账户与访问](../use/accounts)。

### 仓库 {#repositories}

[[ui:repositories]] 显示您能看到的仓库，以及 [[ui:repositoryRights]]。仓库名称会打开该仓库的文件。每一行有 [[ui:repositoryStorage]]（配额、自动清理和物理清理，在列表下方打开；需要带有 `storage.read` 或 `storage.manage` 操作的服务密钥），管理员还能看到 [[ui:repositoryAccess]]。镜像仓库会显示 [[ui:mirrorBadge]] 徽标。参见[仓库](../use/repositories)和[存储](../operate/storage)。

### 服务密钥 {#service-access}

[[ui:services]] 列有工具和 CI 系统的账户。要看到此页面，请使用恢复密钥或运维密钥连接。选择 [[ui:serviceCreate]]，输入名称，并选择仓库及其权限：[[ui:bindingRead]] 和 [[ui:bindingPublish]] 会填入常用的权限组合。

新账户随即打开，并显示其第一个密钥的表单。选择 [[ui:keyIssue]]。机密只显示一次：复制它，勾选 [[ui:keySaved]]，然后选择 [[ui:keyActivate]]。未激活的密钥会在 15 分钟后过期。使用 [[ui:keyRotate]] 替换密钥，使用 [[ui:keyRevoke]] 停用密钥。[[ui:delegations]] 允许所有者向运维人员授予有限的管理权限。

### 更新 {#updates}

[[ui:updates]] 首先说明是否有新版本可用。选择 [[ui:updateCheck]] 或 [[ui:updateInstall]]。在 [[ui:updateSettings]] 下，打开 [[ui:updateAutomatic]]，并选择 [[ui:updateHour]]。参见[更新](../install/updates)。

### 备份 {#backups}

[[ui:backups]] 首先说明备份是否正常，然后显示最新的备份、下次运行时间、备份代理和备份存储。每条警告都会指出下一步该做什么；[[ui:backupScheduleOn]] 可以一键开启每日计划。选择 [[ui:backupRun]] 启动备份。[[ui:backupPoints]] 列出恢复点；可以逐字节验证某个恢复点，也可以固定它。[[ui:backupPlan]] 设置每日时间、时区和保留多少个恢复点。恢复是在服务器上执行的命令。参见[备份](../operate/backups)。

### 入门与 API 参考 {#getting-started-and-api-reference}

[[ui:navStart]] 显示新服务器的第一步操作。[[ui:help]] 列出示例命令。其下按组列出您当前的账户或密钥可以调用的 API 操作；[[ui:helpLoad]] 会重新读取它们。

## 反馈 {#feedback}

登录后，[[ui:reportOpen]] 会通过中心（hub）向 ProAnima Studio 发送消息。可以添加最多 6 张图片和一个用于回复的电子邮件地址。管理员可以附上服务器日志。选择 [[ui:reportShow]] 可以确切看到发送了哪些内容。

## 外观与语言 {#appearance-and-language}

[[ui:theme]] 有三个选项：[[ui:system]]、[[ui:light]] 和 [[ui:dark]]。[[ui:language]] 的第一项是默认的 [[ui:languageSystem]]：控制台遵循浏览器的首选语言，若无匹配则回退到英语。其后以各自的名称列出控制台的所有语言：Русский、English、Deutsch、Français、Español、Português (Brasil)、简体中文、日本語、한국어、हिन्दी 和 العربية。页面会立即切换，无需重新加载，也不会丢失您已输入的内容；阿拉伯语从右向左显示。[[ui:help]] 中的 [[ui:helpDocs]] 会用控制台当前的语言打开本文档。浏览器只保存主题和语言，不保存任何关于您的账户或仓库的信息。

[[ui:settingsConsole]] 可用 Ctrl+, 或 Cmd+, 打开，这些设置的顺序与其他 ProAnima 产品相同：[[ui:settingsGeneral]]（语言）、[[ui:settingsAppearance]]（主题）、[[ui:settingsAccount]]、[[ui:updates]]、[[ui:privacy]]、[[ui:settingsAdvanced]] 和 [[ui:settingsAbout]]。更改立即生效。管理员还会看到许可证、更新和统计信息页面的链接。[[ui:settingsReset]] 会将此浏览器的语言和主题恢复为默认值。[[ui:settingsAbout]] 向管理员显示版本，并链接到产品网站、版本说明、第三方许可证、法律信息和隐私；[[ui:aboutCopy]] 会复制反馈所需的信息。

## 引导导览 {#guided-tours}

首次登录后，一段简短的导览会介绍窗口的主要部分：各个栏目、仓库列表、快速搜索、设置和您的账户菜单。每个关键页面（制品、包、制品详情、上传、下载、用户与访问、站点、备份、模块和设置）在首次打开时显示自己的导览。[[ui:tourSkip]] 始终可见；[[ui:tourSkip]]、Esc 和 [[ui:tourDone]] 会结束导览，之后不会再自动打开。您的账户菜单中的 [[ui:tourStart]] 可随时显示当前页面的导览。在 [[ui:settingsConsole]] › [[ui:settingsGeneral]] 中可关闭 [[ui:settingsTours]]，或选择 [[ui:tourRestart]]；[[ui:settingsReset]] 也会重新开启导览。浏览器只记录您已完成哪些导览。

## Arkvory Pro {#arkvory-pro}

[[ui:modules]] 页面和 [[ui:settingsConsole]] › [[ui:settingsAccount]] 中的 [[ui:proOpen]] 介绍付费模块增加的功能：去重和增量传输；没有许可证时数据仍可读取。控制台不出售 Pro：可在同一窗口中联系 ProAnima Studio，[[ui:licenceHaveKey]] 会显示在服务器上激活密钥的命令。参见[许可证](../operate/licenses)。

## 相关页面 {#related-pages}

- [快速入门](./quick-start)
- [概念](./concepts)
- [账户与访问](../use/accounts)
- [故障排查](../operate/troubleshooting)
