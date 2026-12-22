---
title: Windows
---

# Windows

WindowsでArkvoryを実行する方法は3つあります。

- **グラフィカルインストーラー**`Arkvory-Setup-x64.exe`。推奨される方法です。Windowsサービスと専用のPostgreSQLデータベースをインストールします。インターネット接続は不要です。
- **PowerShellスクリプト**`install.ps1`。同じWindowsサービスをインストールしますが、既存のPostgreSQLサーバーを使います。
- **Docker Desktop**と`install.ps1 -Mode compose`。評価専用です。[Docker Compose](./docker)を参照してください。

## 要件 {#requirements}

- Windows x64、ビルド10.0.17763以降（Windows 10 バージョン1809、Windows Server 2019以降）。
- Administratorsグループに属するアカウント。
- データ用のローカルNTFSボリューム。ファイルストレージにネットワーク共有は使用できません。
- ユーザープロファイルと`AppData`の外にあるインストールディレクトリ。サービスアカウントが、すべての親ディレクトリを読み取れる必要があります。

## グラフィカルインストーラーでインストールする {#install-with-the-graphical-installer}

**インストール前の検証**

SHA-256 だけでは発行元を確認できません。新しいリリースでは、組み込みの Ed25519 リリース鍵で一覧 `release-inventory.json` の署名 `release-inventory.json.sig` を検証します。0.8.0 にはリリース全体の署名付き一覧がありません。

`RELEASE_DIR` にはリリースの 22 ファイルだけを置きます。信頼できる別の作業ディレクトリで対象のコミットをチェックアウトし、`npm ci` と `npm run build` を実行します。`X.Y.Z` は先頭の `v` を除いた期待するバージョンに、`COMMIT` は 40 文字の完全なコミット ID に置き換えます。検証に失敗した場合はインストールを中止してください。

```text
npm run release:sign -- verify "RELEASE_DIR" X.Y.Z COMMIT
```

1. [GitHub Releases](https://github.com/ProAnima/Arkvory/releases)から`Arkvory-Setup-x64.exe`をダウンロードします。
2. ファイルを実行します。セットアップはWindowsの言語で開きます。最初のページでは言語とテーマを変更できます。それ以外は何も尋ねられません。このページのリンクからライセンス条項を開けます。インストールすると、この条項に同意したことになります。
3. **インストール**をクリックし、ユーザー アカウント制御のメッセージを承認します。
4. セットアップがデータベースとサービスを準備するまで待ちます。最後の手順で、所有者アカウント用の1回限りのセットアップコードが発行されます。
5. **Arkvory を起動**をクリックします。コンソールが所有者フォームで開き、セットアップコードは入力済みです。所有者の名前とパスワードを入力して、[[ui:welcomeCreate]]を選択します。名前は3〜64文字で、英字（ラテン文字）、数字、ドット、ハイフン、アンダースコアを使えます。パスワードは12〜128文字です。

インストーラーには、発行元証明書の署名がありません。Windowsでは発行元が不明と表示され、セットアップの開始前にSmartScreenが警告することがあります。ファイルを実行する前に、SHA-256を同じリリースの`native-win32.json`の値と比較してください。

セットアップコードを読み取れるのは、セットアップを実行したWindowsアカウントだけです。コードの有効期間は24時間で、使えるのは1回だけ、しかもアカウントが1つもない間だけです。それまでは、スタートメニューの**Arkvory**からも、コード入りの所有者フォームが開きます。24時間を過ぎたら、`owner-code`コマンドで新しいコードを発行します（[PowerShellでインストールする](#install-with-powershell-and-an-existing-postgresql)を参照）。

セットアップは、スタートメニューにもショートカットを2つ作成します。**Arkvory**（コンソール）と**Arkvory API and CLI**（コンソールのヘルプページ）です。

以前のリリースのセットアップで作成したインストールは、その場で更新されます。フォルダー`C:\Program Files\ProAnima\Arkvory`、サービス、データ、設定はそのまま保持され、新しいアンインストーラーが入ります。

Microsoftランタイムのために再起動が必要だと表示された場合は、Windowsを再起動して、セットアップをもう一度実行してください。既存のArkvoryのデータは保持されます。

インストール直後は、自動更新がオフです。オンにするには、[更新](./updates)を参照してください。

### サイレントインストール {#silent-installation}

自動デプロイでは、所有者アカウントをJSONファイルに記述します。SYSTEMとAdministratorsだけが読み取れるように、ファイルを保護してください。

```json
{ "name": "admin", "password": "<12文字以上のパスワード>" }
```

```powershell
.\Arkvory-Setup-x64.exe --silent --owner-file C:\secure\owner.json
```

インストーラーは、アカウントを作成した後、所有者ファイルを削除します。パスワードをコマンド引数として渡さないでください。`--owner-file`を指定しない場合は、後から`owner-code`コマンドで得たセットアップコードを使って所有者を作成します。構成が完了しなかった場合、セットアップは0以外の終了コードで終了します。理由はセットアップのログに記録されます。更新の実行中は、セットアップを実行しないでください。

以前のリリース向けに書いたスクリプトでは、`/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`をそのまま使えます。スイッチ`/OWNERFILE=`は使えなくなりました。代わりに`--owner-file`を使ってください。

## グラフィカルインストーラーが作成するもの {#what-the-graphical-installer-creates}

| 項目               | 場所または値                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| プログラムファイル | `C:\Program Files\Arkvory`（以前のリリースから更新した場合は`C:\Program Files\ProAnima\Arkvory`のまま）                                           |
| データ、設定、ログ | `C:\ProgramData\ProAnima\Arkvory`（インストールルート）                                                                                           |
| データベース       | ルートの`database\`にあるPostgreSQL 18.7。`127.0.0.1`上の45329-45348のうち最初の空きポートを使い、Windowsが起動時に予約するポートから除外されます |
| コンソール         | `http://127.0.0.1:8080/console/`                                                                                                                  |
| 回復キー           | ルートの`config\bootstrap-token.txt`                                                                                                              |
| 更新タスク         | タスク スケジューラの`ProAnimaArkvoryUpdate`。SYSTEMとして毎分実行されます                                                                        |

### サービス {#services}

| サービス名        | 表示名                    | アカウント                    | スタートアップの種類 |
| ----------------- | ------------------------- | ----------------------------- | -------------------- |
| `Arkvoryapi`      | ProAnima Arkvory api      | `NT AUTHORITY\LocalService`   | 自動（遅延開始）     |
| `Arkvoryworker`   | ProAnima Arkvory worker   | `NT AUTHORITY\LocalService`   | 自動（遅延開始）     |
| `Arkvorybackup`   | ProAnima Arkvory backup   | `NT AUTHORITY\LocalService`   | 自動（遅延開始）     |
| `Arkvorydatabase` | ProAnima Arkvory database | `NT AUTHORITY\NetworkService` | 自動                 |

サービスは、サインインしているユーザーがいなくても実行されます。API、ワーカー、バックアップエージェントは、LocalServiceアカウントを共有します。データベースはNetworkServiceで実行されるため、APIのアカウントはデータベースファイルを読み取れません。

ルートに対するフルコントロールを持つのは、SYSTEMとAdministratorsだけです。LocalServiceはルートを読み取れ、変更できるのは`data\`、`logs\`、更新リクエストの受信フォルダーだけです。回復キーと、インストーラーのその他の資格情報ファイルを読み取れるのは、SYSTEMとAdministratorsだけです。プログラム フォルダー`runtime\`、`releases\`、`config\`、`modules\`の所有者はAdministratorsで、変更できるのはSYSTEMとAdministratorsだけです。これらのフォルダー、またはその中のフォルダーがジャンクションやシンボリック リンクの場合、セットアップと`install.ps1`はエラーで停止します。通常のフォルダーに置き換えてから、セットアップをもう一度実行してください。

## PowerShellと既存のPostgreSQLでインストールする {#install-with-powershell-and-an-existing-postgresql}

組織ですでにPostgreSQLを運用している場合は、この方法を使います。管理対象のデータベースサービスは作成されず、**アプリ**にも項目は追加されません。

1. データベース管理者に、空のデータベースと、それを所有するロールを用意してもらいます。Arkvoryはこのロールでマイグレーションを実行します。
2. リリースから`install.ps1`をダウンロードして、内容を確認します。
3. Windows PowerShellを**管理者として実行**で開き、次を実行します。

```powershell
.\install.ps1 -AutomaticUpdates
```

スクリプトは、PostgreSQLの接続URLを尋ねます。入力した内容は表示されません。その後、`nodejs.org`からNode.js 24.22.3をダウンロードし、SHA-256を確認して、最新の安定版リリースをインストールします。ルートにNode.jsがすでにある場合、スクリプトがそれを使うのは、`node.exe`のSHA-256が想定どおりで、フォルダーにほかのものがないときだけです。そうでない場合は、Node.jsをダウンロードし直し、以前のフォルダーを`runtime\unverified-…`に移動します。

プロンプトの代わりに、保護されたJSONファイルを渡すこともできます。

```json
{ "ARKVORY_DATABASE_URL": "postgresql://arkvory:<password>@db.example:5432/arkvory" }
```

```powershell
.\install.ps1 -Config C:\secure\arkvory.json
```

PowerShellがスクリプトの実行をブロックする場合は、`powershell -ExecutionPolicy Bypass -File .\install.ps1`を実行します。この変更が有効なのは、このプロセスだけです。

| パラメーター                   | 意味                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| `-Root <path>`                 | インストールルート。既定値：`C:\ProgramData\ProAnima\Arkvory`           |
| `-Version <x.y.z>`             | 最新版の代わりに、この安定版バージョンをインストールします              |
| `-Mode windows`または`compose` | Windowsサービス（既定）または[Docker Compose](./docker)                 |
| `-Engine docker`または`podman` | Compose用のコンテナーエンジン                                           |
| `-Config <file>`               | データベースURLを含む、`ARKVORY_*`設定のJSONファイル                    |
| `-Artifact <directory>`        | GitHubの代わりに、展開済みの`Arkvory-Windows.zip`からインストールします |
| `-AutomaticUpdates`            | 自動更新をオンにします                                                  |
| `-Pin`                         | インストールしたバージョンを固定します                                  |

`-Root`、`-Config`、`-Artifact`は、`-Artifact $PWD.Path`のように、絶対パスで指定してください。

スクリプトは、所有者アカウントを作成しません。管理者として開いたPowerShellで`& 'C:\Program Files\Arkvory\arkvory.ps1' owner-code --root C:\ProgramData\ProAnima\Arkvory`を実行します。1回限りのセットアップコードと、そのコードを含むコンソールのアドレスが表示されます。サーバー上でそのアドレスを開き、所有者の名前とパスワードを入力して、[[ui:welcomeCreate]]を選択します。コードの有効期間は24時間で、使えるのは1回だけ、しかもアカウントが1つもない間だけです。

## サービスを管理する {#manage-the-services}

```powershell
Get-Service Arkvoryapi, Arkvoryworker, Arkvorybackup, Arkvorydatabase
Restart-Service Arkvoryapi, Arkvoryworker
sc.exe qfailure Arkvoryapi
```

管理コマンドは、管理者権限で起動したPowerShellで実行し、常に`--root`オプションを付ける必要があります。

```powershell
$root = 'C:\ProgramData\ProAnima\Arkvory'
# グラフィカルインストーラー
& 'C:\Program Files\Arkvory\arkvory.ps1' status --root $root
# スクリプトによるインストール
& "$root\runtime\node-v24.22.3-win-x64\node.exe" "$root\manage.mjs" status --root $root
```

`arkvory.ps1 help`を実行すると、すべてのコマンドを確認できます。コマンドについては、[設定](./configuration)と[更新](./updates)で説明しています。

## 障害からの復旧 {#recovery-after-a-failure}

- サービスのプロセスが要求なしに停止すると、Windowsは10秒後にそのプロセスを再起動します。失敗の回数は、1時間後にリセットされます。
- メインスレッドが60秒間ハングしたプロセスは自分で終了し、Windowsが再起動します。[自己修復](../operate/self-healing)を参照してください。
- 準備状態チェックの失敗だけでは、サービスは再起動されません（たとえば、サーバーが処理中のリクエストを完了させている間）。ただし、データベースが応答しなくなると、APIとワーカーはストレージの所有権を確認できなくなります。約8秒後に自分で終了し、Windowsはデータベースが復旧するまで、10秒ごとに再起動を繰り返します。
- 自分で停止したサービスは、自分で開始するか、Windowsが再起動するまで、停止したままです。

グラフィカルインストーラーをもう一度実行すると、サービスのスタートアップの種類と回復アクションが復元されます。

## ログ {#logs}

| ルート内の場所     | 内容                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `logs\`            | API、ワーカー、バックアップエージェントの出力。ファイルは20 MiBでローテーションされ、古いファイルは5個保持されます |
| `logs\updater.log` | 更新タスクの出力。ローテーションの方法は同じです                                                                   |
| `database\`        | データベースサービスのログ（`arkvory-database*.log`）                                                              |
| `bootstrap.log`    | グラフィカルインストーラーの構成ステップの出力                                                                     |

セットアップは、実行したユーザーの`%TEMP%\arkvory-setup.log`に独自のログを書き込みます。セットアップコードがこのログに書き込まれることはありません。APIとワーカーは、1行につき1つのJSONレコードを書き込みます。[監視](../operate/monitoring)を参照してください。

## アンインストール {#uninstall}

**設定 > アプリ**を開き、**Arkvory**を選択して、**アンインストール**をクリックします。アンインストーラーは次の処理を行います。

1. `ProAnimaArkvoryUpdate`タスクを削除します。
2. `Arkvorybackup`、`Arkvoryworker`、`Arkvoryapi`、`Arkvorydatabase`を停止して削除します。
3. セットアップが追加したデータベース ポートの除外を削除します。
4. プログラムファイルを削除します。

`C:\ProgramData\ProAnima\Arkvory`は、意図的に**残します**。データベース、すべてのファイル、設定、回復キーが含まれているためです。バックアップの保管庫には一切手を触れません。同じバージョンまたはそれより新しいバージョンのセットアップを後から実行すると、残されたデータを引き続き使用します。データを削除するには、先にバックアップを取ってから、フォルダーを自分で削除してください。

ウィンドウを表示せずにアンインストールするには、管理者権限のPowerShellで`& 'C:\Program Files\Arkvory\uninstall.exe' --uninstall --silent`を実行します。

スクリプトによるインストールには、アンインストーラーがありません。サービスを削除するには、管理者権限のPowerShellで次を実行します。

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

Docker Desktopは、1人のユーザーのアプリケーションです。コンテナーが実行されるのは、このユーザーがサインインしてDocker Desktopが起動した後だけです。コンピューターを再起動すると、それまでArkvoryは利用できません。Docker Desktopでインストールする場合は、**Settings > General > Start Docker Desktop when you sign in**を有効にしてください。この設定がオフのとき、インストーラーと`status`コマンドは警告を表示します。サインインなしで起動する必要があるサーバーには、このページで説明しているネイティブサービスを使用してください。

## トラブルシューティング {#troubleshooting}

| 問題                                                               | 対処                                                                                                                                                            |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| セットアップが、構成が完了しなかったと報告する                     | `bootstrap.log`、セットアップのログ、データベースのログを確認します。データベースのフォルダーは削除しないでください                                             |
| `database\bootstrap-started`はあるが、`database\initialized`がない | データベースの作成が中断されました。クラスターを削除したり、SQLを手作業でやり直したりしないでください。原因を解消してから、`finish-install`コマンドを実行します |
| `Run installer as Administrator`                                   | **管理者として実行**でPowerShellを起動します                                                                                                                    |
| `Use a dedicated directory`                                        | ルートにすでにファイルがあります。空のディレクトリを使用してください。既存のインストールは、そのコマンドで管理します                                            |
| `Node.js runtime is incomplete after extraction`                   | ウイルス対策ソフトウェアの隔離（検疫）の内容を確認します                                                                                                        |
| `Another installation owns this service`                           | 別のルートにあるインストールのサービスが存在します。先にそれらを削除してください                                                                                |

データを削除せずに、中断したインストールを完了するには、次を実行します。

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' finish-install --root C:\ProgramData\ProAnima\Arkvory
```

その他のヒントは、[トラブルシューティング](../operate/troubleshooting)にあります。
