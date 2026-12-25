---
title: Quick start
---

# Quick start

This page shows the shortest path from nothing to a running Arkvory server with one uploaded file. Choose one installation method in step 1, then follow the other steps in order.

Download installers only from the [releases page](https://github.com/ProAnima/Arkvory/releases) of the project, and compare their SHA-256 with `native-win32.json` or `native-linux.json` of the same release. The installers and packages are not signed with a publisher certificate.

## Step 1. Install the server {#step-1-install-the-server}

### Windows {#windows}

You need Windows 10 version 1809 or later, or Windows Server 2019 or later, on x64, and administrator rights. An internet connection is not needed.

1. Run `Arkvory-Setup-x64.exe`. Windows SmartScreen may warn about an unknown publisher.
2. Click **Install** and confirm the administrator prompt. By installing, you accept the license terms.
3. When Setup is done, click **Launch Arkvory**. The console opens at the owner form with a one-time setup code filled in.
4. Enter a name and a password of at least 10 characters, then select [[ui:welcomeCreate]]. This is the first administrator account, so you can skip step 3 below.

Setup installs the program into `C:\Program Files\Arkvory` and the data into `C:\ProgramData\ProAnima\Arkvory`. It creates four Windows services: `Arkvorydatabase`, `Arkvoryapi`, `Arkvoryworker` and `Arkvorybackup`. They run without a signed-in user. See [Windows](../install/windows).

### Linux {#linux}

Use the package for your distribution. The package manager also installs the PostgreSQL server (versions 16 to 19 are supported).

```bash
# Debian, Ubuntu
sudo apt install ./Arkvory-amd64.deb

# Fedora, RHEL-compatible
sudo dnf install ./Arkvory-x86_64.rpm
```

The installation root is `/opt/proanima-arkvory`. The package creates the systemd services `arkvory-database`, `arkvory-api`, `arkvory-worker` and `arkvory-backup`. Check them:

```bash
systemctl status arkvory-api arkvory-worker arkvory-backup
```

See [Linux](../install/linux).

### Docker Compose {#docker-compose}

You need Docker with Compose. On Windows, use Docker Desktop with Linux containers. The script downloads Node.js and the release, so it needs internet access.

Download `install.sh` or `install.ps1` from the release and read it before you run it.

```bash
sudo bash ./install.sh --mode compose
```

On Windows, run PowerShell as the same user that runs Docker Desktop, without administrator rights:

```powershell
.\install.ps1 -Mode compose
```

The installation root is `/opt/proanima-arkvory` on Linux and `C:\ProgramData\ProAnima\Arkvory` on Windows. The stack contains the API, the worker, the backup agent and PostgreSQL 18. See [Docker](../install/docker).

## Step 2. Open the console {#step-2-open-the-console}

Open `http://127.0.0.1:8080/console/` in a browser on the server.

The server listens only on the local address `127.0.0.1` at first. To open the console from your own computer, forward the port through SSH:

```bash
ssh -L 8080:127.0.0.1:8080 admin@arkvory.example
```

Then open `http://127.0.0.1:8080/console/` on your computer. To give other machines access, set up [HTTPS](../install/https) first.

## Step 3. Create the owner {#step-3-create-the-owner}

Skip this step if you created the owner right after `Arkvory-Setup-x64.exe`. If you did not, open **Arkvory** in the Start menu within 24 hours: the form still has the setup code.

For a Windows PowerShell script installation, Linux or Docker, or when that code has expired, create the first account with a one-time **setup code**. Get it on the server as an administrator:

```bash
sudo arkvory owner-code --root /opt/proanima-arkvory
```

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' owner-code --root C:\ProgramData\ProAnima\Arkvory
```

The command prints the code and a console address that carries it. The code works for 24 hours, once, and only while the installation has no accounts.

1. Open the printed address, or open [[ui:navStart]] in the console and expand [[ui:welcomeOwner]].
2. Enter the code in [[ui:welcomeSetupCode]] if the field is empty.
3. Enter the owner name and a password of at least 10 characters, then select [[ui:welcomeCreate]]. The console signs you in as the owner.

The command reads the **recovery key** in `config/bootstrap-token.txt` of the installation root. Keep that file secret and do not delete it: installation and update tools use it, and you never enter it in the browser. See [Security](../operate/security).

The owner is an administrator and can write to the repository `releases`. To create another repository, open [[ui:administration]] and select [[ui:accessManage]] in the row of the group `arkvory-owners`. Under [[ui:grants]], type a new name, such as `builds`, choose [[ui:write]] and select [[ui:saveGrant]]. A repository name uses lowercase Latin letters, digits, `-` and `_`, and has at most 64 characters.

## Step 4. Create a key for your tools {#step-4-create-a-key-for-your-tools}

Scripts and the command-line client need a key. For a first test, use a personal access token:

1. Open the menu with your name at the bottom of the sidebar, select [[ui:accountOpen]] and find [[ui:personalAccessTokens]].
2. Enter a [[ui:tokenName]], set [[ui:tokenScope]] to [[ui:tokenScopeReadWrite]] and select [[ui:generateToken]].
3. Copy the token. It is shown only once.
4. Save it in a file that only you can read, for example `~/.arkvory/key`.

For CI/CD and deployment agents, create a service account with its own key instead. See [Accounts and access](../use/accounts).

## Step 5. Upload and download with curl {#step-5-upload-and-download-with-curl}

A file path in a repository works like a file on a web server. `PUT` stores a new version of the path, and `GET` returns the current version.

```bash
export ARKVORY_KEY="$(cat ~/.arkvory/key)"

# Upload
curl -T ./Setup.exe -H "Authorization: Bearer $ARKVORY_KEY" \
  http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe

# Download
curl -fL -H "Authorization: Bearer $ARKVORY_KEY" -o Setup-copy.exe \
  http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe
```

The upload returns JSON like this:

```json
{
  "path": "builds/game/1.0/Setup.exe",
  "revision": 1,
  "created": true,
  "artifact": { "id": "…", "size": "1048576", "sha256": "…" }
}
```

If you upload the same bytes again, the answer is `200` with `"created": false`, and no new version is made. A new file gets status `201`.

In PowerShell:

```powershell
$headers = @{ Authorization = "Bearer $env:ARKVORY_KEY" }
$url = 'http://127.0.0.1:8080/api/v1/repositories/releases/raw/builds/game/1.0/Setup.exe'
Invoke-WebRequest -Method Put -InFile .\Setup.exe -Headers $headers -Uri $url
Invoke-WebRequest -Headers $headers -Uri $url -OutFile .\Setup-copy.exe
```

One `PUT` request must finish within 30 minutes. For very large files or slow networks, use the command-line client: it uploads in parts and continues after a failure. See [Raw files](../protocols/raw-files).

## Step 6. Use the command-line client {#step-6-use-the-command-line-client}

Install `arkvoryctl` on your own computer: `Arkvory-CLI-Setup-x64.exe` on Windows, `Arkvory-CLI-amd64.deb` or `Arkvory-CLI-x86_64.rpm` on Linux. On a CI machine with Node.js 24, `arkvoryctl.mjs` also works.

```bash
arkvoryctl profile add local --server http://127.0.0.1:8080 --token-file ~/.arkvory/key
arkvoryctl doctor
arkvoryctl put ./Setup.exe builds/game/1.0/Setup.exe
arkvoryctl get builds/game/1.0/Setup.exe ./Setup-copy.exe
```

The profile uses the repository `releases` unless you add `--repository`. If a transfer stops, run the same command again: it continues from where it stopped and checks the SHA-256 at the end. The client accepts plain HTTP only for the local computer; use HTTPS for a remote server. See [Command-line client](../protocols/cli).

## Next steps {#next-steps}

- [Concepts](./concepts): repositories, artifacts, stages and keys.
- [HTTPS](../install/https): open the server to other machines safely.
- [Backups](../operate/backups): connect a vault before you store important data.
- [Packages](../use/packages) and [Promotion](../use/promotion): versioned builds for deployment.
- [The web console](./console): a tour of all sections.
