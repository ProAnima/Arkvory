---
title: Webコンソール
---

# Webコンソール

Webコンソールは、ArkvoryのブラウザーUIです。サーバーの一部なので、別途インストールする必要はありません。サーバーのアドレスの`/console/`を開きます。たとえば、サーバー上では`http://127.0.0.1:8080/console/`、[HTTPS](../install/https)を設定した後は`https://arkvory.example/console/`です。

コンソールは、[コマンドラインクライアント](../protocols/cli)や[SDK](../protocols/sdk)と同じHTTP APIを使います。サーバーはすべてのリクエストを検証します。ボタンが表示されない場合、それは、お使いのアカウントまたはキーでその操作を使えないことを示しているだけです。

## 画面構成 {#layout}

サイドバーにはセクションが並んでいます。複数のページがあるセクションでは、タイトルの下にページがタブで表示されます。狭い画面では、[[ui:navigationMenu]]ボタンでセクションを開きます。

| セクション           | ページ                                                                         |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]]、[[ui:packages]]、[[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]]、[[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]]、[[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]]、[[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]]、[[ui:backups]]、[[ui:modules]]、[[ui:cluster]]、[[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]]、[[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]]、[[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]]、[[ui:settingsConsole]]                                         |

ファイルのページで扱うリポジトリは1つです。タブの横にある[[ui:repository]]の一覧でリポジトリを選ぶと、開いているページがそのリポジトリの表示に切り替わります。[[ui:uploadFile]]ボタンは、これらのページの上部にあります。

[[ui:paletteOpen]]またはCtrl+K（MacではCmd+K）を使うと、ページを開いたり、操作を始めたり、名前でファイルを探したりできます。

サイドバーの下部にある自分のユーザー名を選ぶと、メニューが開きます。メニューには、[[ui:accountOpen]]、[[ui:settingsConsole]]、外観、言語、[[ui:tourStart]]、[[ui:reportOpen]]、[[ui:signOut]]があります。スマートフォンでは、このメニューは上部のバーにあります。

各ページには、`#/catalog`、`#/packages`、`#/backups`のような固有のアドレスがあります。開いているアーティファクトのアドレスは`#/artifact/<repository>/<id>`です。これらのアドレスはブックマークしたり、他の人に送ったりできます。アドレスに、パスワード、キー、検索テキストが含まれることはありません。サインインする前にリンクを開いた場合、コンソールはサインイン後にそのリンクを開きます。

表示されるのは、自分のアカウントまたはキーで使えるページだけです。

| ページ                                                                              | 表示されるユーザー                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------- |
| [[ui:administration]]、[[ui:updates]]、[[ui:modules]]、[[ui:privacy]]、[[ui:fleet]] | 管理者                                             |
| [[ui:backups]]                                                                      | 管理者と回復キー                                   |
| [[ui:services]]                                                                     | 回復キー、および権限を委任されたオペレーターのキー |
| [[ui:cluster]]                                                                      | [クラスター](../operate/cluster)の管理者           |

[[ui:sectionServer]]の横の点は、新しいバージョンがあるなど、そこに確認が必要な項目があることを示します。

## サインイン {#signing-in}

サインインする前は、コンソールにはサインイン用のカードだけが表示されます。[[ui:sectionHelp]]の2つのページは、アカウントがなくても開けます。

1. [[ui:accountName]]と[[ui:password]]を入力します。
2. [[ui:signIn]]を選択します。セッションは12時間続きます。
3. コンソールは、読み取れる最初のリポジトリのファイルを開きます。

パスワードの代わりにキーで接続するには、[[ui:keySignIn]]を開き、キーを貼り付けて[[ui:connect]]を選択します。キーはこのブラウザータブのメモリ内にだけ保持されます。コンソールがキーを保存することはありません。

[[ui:signUp]]は、管理者がセルフ登録を許可している場合にのみ表示されます。アカウントのメニューの[[ui:signOut]]でセッションを終了します。

パスワードを変更したり、個人用アクセストークンを作成したりするには、同じメニューの[[ui:accountOpen]]を開きます。個人用アクセストークンは、自分のツールで使うキーです。[アカウントとアクセス](../use/accounts)を参照してください。

### 最初の所有者 {#the-first-owner}

新しいインストールにはアカウントがありません。Windowsのグラフィカルインストーラー `Arkvory-Setup-x64.exe` はセットアップコードを自分で発行し、そのコードでコンソールを開くため、手順3から始めます。Windows PowerShellスクリプト、Linux、Dockerでは、すべての手順を実行します。

1. サーバー上で、管理者として`arkvory owner-code`を実行します。1回限りのセットアップコードと、そのコードを含むコンソールのアドレスが表示されます。
2. そのアドレスを開くか、[[ui:navStart]]を開いて[[ui:welcomeOwner]]を展開し、[[ui:welcomeSetupCode]]にコードを入力します。
3. 名前と10文字以上のパスワードを入力し、[[ui:welcomeCreate]]を選択します。コンソールがサインインします。

コードの有効期間は24時間で、使えるのは1回だけです。新しいコードを発行すると、前のコードは置き換えられます。このフォームを使えるのは、アカウントが1つもない間だけです。回復キーをブラウザーに入力することはありません。所有者は管理者です。また、所有者は`arkvory-owners`グループを通じて、`releases`リポジトリへの書き込み権限も持ちます。

## ファイル {#library}

### すべてのファイル {#artifacts}

[[ui:catalog]]には、リポジトリの公開済みファイルが一覧表示されます。名前またはメタデータの値で検索できます。[[ui:filters]]では、1つのラベルや、キーと値の完全一致でも絞り込めます。各行には、名前、サイズ、公開日時、ステージ、ラベルが表示されます。名前を選択するとファイルの詳細を表示し、[[ui:download]]を選択するとファイルを保存します。[[ui:more]]で次のページを表示します。

### パッケージ {#packages}

[[ui:packages]]には、登録済みのUPackバージョンが一覧表示されます。正確な[[ui:packageName]]を入力するか、[[ui:filters]]を開いて[[ui:packageGroup]]、[[ui:sortBy]]、[[ui:groupBy]]を指定します。一覧はすぐに更新されます。ステージの列には、各バージョンがプロモートされている先が表示されます。[パッケージ](../use/packages)を参照してください。

### ファイル履歴 {#file-history}

`builds/game/1.4/GameSetup.exe`のようなファイルパスは、何度でも新しいコンテンツを指し示すことができます。変更のたびに、新しいバージョンが作られます。[[ui:history]]で、一覧からファイルを選択するか、パスを入力して[[ui:historyLoad]]を選択します。各バージョンが、作成者と日時とともに表示されます。任意のバージョンを開いて、元のコンテンツをダウンロードできます。古いバージョンを復元すると新しいバージョンが作られ、何も削除されません。[ファイルとパス](../use/files)を参照してください。

### アーティファクトの詳細 {#artifact-details}

ファイルのページの先頭には、ファイル名、[[ui:download]]、そしてキーなしで1時間有効なリンクを作成する[[ui:downloadLink]]があります。その下には次の項目があります。

- **概要**：[[ui:summarySize]]、[[ui:summaryCreated]]、[[ui:summaryHash]]と、[[ui:copyHash]]ボタン。
- [[ui:stagesTitle]]：[[ui:stageAdd]]は、`qa`や`release`などのステージをアーティファクトに付けます。[[ui:promoteTitle]]は、別のリポジトリに公開します。[プロモーション](../use/promotion)を参照してください。
- **プロパティ**：[[ui:labels]]、[[ui:collections]]、[[ui:metadataFields]]。[[ui:save]]を選択して保存します。ファイル自体は変わりません。
- [[ui:attachmentsTitle]]：[[ui:attachmentAdd]]は、マニフェスト、SBOM、署名、レポートなどのファイルをこのビルドに関連付けます。[[ui:attachmentHistory]]には、以前のセットが表示されます。
- [[ui:settingsAdvanced]]：[[ui:register]]は、UPackアーカイブを索引に登録します。[[ui:assign]]は、このアーティファクトをファイルパスの現在のコンテンツにします。アーティファクトのIDもここにあります。
- [[ui:deletionTitle]]：[[ui:deletionInspect]]は、そのアーティファクトを今も使っているものを表示します。削除するには、アーティファクトのIDを貼り付けて[[ui:deletionSubmit]]を選択します。削除には`artifact.delete`アクションを持つサービスキーが必要です。パスワードでのサインイン、個人用トークン、回復キーでは削除できません。

## 転送 {#transfers}

### アップロード {#upload}

[[ui:upload]]で、ファイルをドロップするか、選択します。コンソールのほかのページにドロップすることもできます。ファイルは選択中のリポジトリに送られ、このページが自動的に開きます。アップロードはすぐに始まります。コンソールはまずファイルのSHA-256を計算し、それからパートに分けて送信します。UPackファイルは自動的にパッケージとして登録されます。完了したファイルは下に一覧表示され、名前を選択すると開きます。複数のファイルを一度に選択でき、順番にアップロードされます。リポジトリの読み取りしかできない場合は、ページにその旨が表示され、アップロードは表示されません。別のファイルの一時停止中に追加したファイルが先に送られ、一時停止中のファイルは[[ui:uploadContinue]]を選択するまで待機します。

[[ui:pause]]で転送を止めます。アップロード済みのパートは保持され、[[ui:uploadContinue]]で残りを送信します。後で再開するには、[[ui:uploadId]]を控えておきます。[[ui:resumeTitle]]でそのIDを入力してから、同じファイルを選択します。アップロード中にページを離れようとすると、ブラウザーが警告を表示します。[転送](../use/transfers)を参照してください。

### ダウンロード {#downloads}

[[ui:downloads]]は、コンソールからダウンロードするファイルのキューです。コンソールは、最終的なファイルを保存する前に、各ファイルのSHA-256を確認します。

- [[ui:downloadsPause]]、[[ui:downloadsResume]]、[[ui:downloadsClearWaiting]]、[[ui:downloadsCancel]]、[[ui:downloadsClearFinished]]は、キュー全体を操作します。
- [[ui:downloadSettings]]で、[[ui:downloadConcurrency]]（1〜8）、[[ui:downloadInterval]]、[[ui:downloadWait]]を設定します。同じ場所の[[ui:downloadsHold]]を使うと、キューが空のうちから新しいダウンロードを待機させられます。
- ページを再読み込みした後は、もう一度サインインしてこのページを開きます。キューは自動的に戻ります。続いて各ファイルを再開し、保存先を選びます。

大きなファイルのダウンロードには、安全なアドレス（HTTPSまたはローカルコンピューター）上のChromeまたはEdgeが必要です。一時データは、ブラウザーのプライベートストレージに保存されます。

## リポジトリ、アクセス、サーバー {#resources}

### ユーザーとアクセス {#users-and-access}

管理者は[[ui:administration]]で人を管理します。[[ui:createUser]]では、名前、パスワード、アクセス（リポジトリの読み取りまたは書き込み、グループ、管理者権限のいずれか）を指定します。これだけで、そのユーザーは作業を始められます。ユーザーまたはグループの行の[[ui:accessManage]]を選択すると、そのユーザーまたはグループに関するすべてをまとめた1つのウィンドウが開きます。ここには、所属グループまたはメンバー、リポジトリへのアクセス、新しいパスワード、[[ui:disableUser]]があります。

リポジトリを個別に作成する手順はありません。グループまたはサービスポリシーでその名前が指定された時点で、リポジトリが存在するようになります。[アカウントとアクセス](../use/accounts)を参照してください。

### リポジトリ {#repositories}

[[ui:repositories]]には、表示できるリポジトリが[[ui:repositoryRights]]とともに表示されます。リポジトリの名前を選択すると、そのファイルが開きます。各行には[[ui:repositoryStorage]]（クォータ、自動クリーンアップ、物理クリーンアップ。一覧の下に開き、`storage.read`または`storage.manage`アクションを持つサービスキーが必要です）があり、管理者には[[ui:repositoryAccess]]も表示されます。ミラーされたリポジトリには[[ui:mirrorBadge]]のバッジが表示されます。[リポジトリ](../use/repositories)と[ストレージ](../operate/storage)を参照してください。

### サービスキー {#service-access}

[[ui:services]]には、ツールやCIシステム用のアカウントがあります。このページを表示するには、回復キーまたはオペレーターのキーで接続します。[[ui:serviceCreate]]を選択し、名前を入力して、リポジトリとその権限を選びます。[[ui:bindingRead]]と[[ui:bindingPublish]]は、よく使う権限のセットを入力します。

新しいアカウントが開き、最初のキーのフォームが表示されます。[[ui:keyIssue]]を選択します。シークレットが表示されるのは1回だけです。コピーして、[[ui:keySaved]]にチェックを入れ、[[ui:keyActivate]]を選択します。有効化されていないキーは、15分後に期限切れになります。キーを置き換えるには[[ui:keyRotate]]、停止するには[[ui:keyRevoke]]を使います。[[ui:delegations]]では、所有者がオペレーターに限定的な管理権限を付与できます。

### 更新 {#updates}

[[ui:updates]]には、まず新しいバージョンがあるかどうかが表示されます。[[ui:updateCheck]]または[[ui:updateInstall]]を選択します。[[ui:updateSettings]]で[[ui:updateAutomatic]]をオンにし、[[ui:updateHour]]を選びます。[更新](../install/updates)を参照してください。

### バックアップ {#backups}

[[ui:backups]]には、まずバックアップが正常かどうかが表示され、続いて最新のバックアップ、次回の実行、バックアップエージェント、バックアップの保管庫が表示されます。各警告には次に行うことが示されます。[[ui:backupScheduleOn]]を1回押すだけで、毎日のスケジュールが有効になります。[[ui:backupRun]]を選択するとバックアップを開始します。[[ui:backupPoints]]には復元ポイントが一覧表示され、ポイントの全バイトを検証したり、固定したりできます。[[ui:backupPlan]]では、毎日の実行時刻、タイムゾーン、保持するポイントの数を設定します。復元は、サーバー上で実行するコマンドです。[バックアップ](../operate/backups)を参照してください。

### はじめにとAPIリファレンス {#getting-started-and-api-reference}

[[ui:navStart]]には、新しいサーバーの最初の手順が表示されます。[[ui:help]]には、コマンドの例が一覧表示されます。その下に、現在のアカウントまたはキーで呼び出せるAPI操作がグループごとに表示されます。[[ui:helpLoad]]は、それらを読み込み直します。

## フィードバック {#feedback}

サインイン後に[[ui:reportOpen]]を使うと、ハブ経由でProAnima Studioにメッセージを送信できます。画像を最大6枚と、返信用のメールアドレスを添付できます。管理者はサーバーログも添付できます。[[ui:reportShow]]を選択すると、送信される内容をそのまま確認できます。

## 外観と言語 {#appearance-and-language}

[[ui:theme]]には3つの選択肢があります。[[ui:system]]、[[ui:light]]、[[ui:dark]]です。[[ui:language]]の最初の項目は既定の[[ui:languageSystem]]で、コンソールはブラウザーの言語に従い、一致するものがなければ英語になります。その後に、コンソールのすべての言語が、その言語自身の名前で一覧表示されます。Русский、English、Deutsch、Français、Español、Português (Brasil)、简体中文、日本語、한국어、हिन्दी、العربيةです。ページは、再読み込みも入力内容の消失もなく、すぐに切り替わります。アラビア語は右から左に表示されます。[[ui:help]]の[[ui:helpDocs]]を開くと、コンソールの言語でこのドキュメントが開きます。ブラウザーが保存するのはテーマと言語だけで、アカウントやリポジトリに関する情報は保存しません。

[[ui:settingsConsole]]はCtrl+,またはCmd+,で開き、これらの設定を他のProAnima製品と同じ順序で並べます。[[ui:settingsGeneral]]（言語）、[[ui:settingsAppearance]]（テーマ）、[[ui:settingsAccount]]、[[ui:updates]]、[[ui:privacy]]、[[ui:settingsAdvanced]]、[[ui:settingsAbout]]です。変更はすぐに反映されます。管理者には、ライセンス、更新、統計の各ページへのリンクも表示されます。[[ui:settingsReset]]は、このブラウザーの言語とテーマを既定値に戻します。[[ui:settingsAbout]]は管理者にバージョンを表示し、製品サイト、リリースノート、サードパーティのライセンス、法的情報、プライバシーへのリンクを示します。[[ui:aboutCopy]]はフィードバックに必要な情報をコピーします。

## ガイドツアー {#guided-tours}

最初にサインインすると、短いツアーでウィンドウの主な部分（セクション、リポジトリの一覧、クイック検索、設定、アカウントのメニュー）を案内します。主要な画面（アーティファクト、パッケージ、アーティファクトの詳細、アップロード、ダウンロード、ユーザーとアクセス、サイト、バックアップ、モジュール、設定）は、初めて開いたときにそれぞれのツアーを表示します。[[ui:tourSkip]] は常に表示されます。[[ui:tourSkip]]、Esc、[[ui:tourDone]] でツアーは終わり、その後は自動では開きません。アカウントのメニューの [[ui:tourStart]] で、いつでも現在の画面のツアーを表示できます。[[ui:settingsConsole]] › [[ui:settingsGeneral]] で [[ui:settingsTours]] をオフにするか、[[ui:tourRestart]] を選びます。[[ui:settingsReset]] でもツアーは再びオンになります。ブラウザーが保存するのは、完了したツアーの一覧だけです。

## Arkvory Pro {#arkvory-pro}

[[ui:modules]] と [[ui:settingsConsole]] › [[ui:settingsAccount]] の [[ui:proOpen]] では、有料モジュールで追加される機能（重複排除と差分転送）を確認できます。ライセンスがなくてもデータは読み取れます。コンソールでは Pro を販売していません。同じウィンドウから ProAnima Studio に連絡でき、[[ui:licenceHaveKey]] でサーバー上でキーを有効化するコマンドを確認できます。[ライセンス](../operate/licenses)を参照してください。

## 関連ページ {#related-pages}

- [クイックスタート](./quick-start)
- [基本概念](./concepts)
- [アカウントとアクセス](../use/accounts)
- [トラブルシューティング](../operate/troubleshooting)
