---
title: Updates
description: How Arkvory finds, verifies and installs new releases, with manual and automatic updates, the backup before a schema change, rollback, pinning and offline updates.
---

# Updates

ProAnima Studio announces each stable release of Arkvory through a hub. Your server asks the hub which version it may install, downloads the release, checks its signature and installs it. Nothing is installed unless you start it, or you turn on automatic updates. Automatic updates are off by default.

An update is not a rolling update. The services stop for a short time, and running transfers are interrupted. Clients that can resume continue their transfers. Update in a maintenance window.

## How updates work {#how-it-works}

- **Releases.** Only published, stable releases with a version `x.y.z` are installed. Prereleases, branches, arbitrary addresses and older versions are refused.
- **The hub decides.** Every 6 hours the server asks the hub for the version that is approved for it. The hub holds a new version back or releases it step by step. The files themselves come from GitHub through short-lived links that the hub issues. The server needs no GitHub token for this.
- **Signature.** Each release manifest is signed by ProAnima Studio. The server checks the signature with a public key that is built into the installed program, and then the SHA-256 of the archive. A release that is unsigned or altered is not installed, whether it comes from the hub or from GitHub. The hub is not trusted for integrity.
- **The host updater.** A timer on the server (`arkvory-update.timer` on Linux, the task `ProAnimaArkvoryUpdate` on Windows) runs the updater every minute. It picks up requests from the console, checks for releases when 6 hours have passed since the last check, and starts the automatic update in its hour. Checks run even when automatic installation is off.

### What an update does {#what-an-update-does}

1. While the services keep running, it downloads the release, checks the signature and the SHA-256, and unpacks the files into `releases/<version>/` in the installation root. For Compose, it builds the new image.
2. If the release changes the database schema, it takes and verifies a fresh backup first. See [The backup before an update](#backup).
3. It stops the backup agent, the worker and the API. Each gets up to 120 seconds to finish.
4. It switches the installation to the new version. A schema change runs its migration now.
5. It starts the API and the worker and waits until the API reports ready three times in a row. Then it starts the backup agent. The agent is not part of the check: if it does not report within about 90 seconds, the update prints a warning and stays.
6. It sends the anonymous `updated` event to the hub, if an administrator has turned statistics on. A failure here never undoes the update.

The old version stays in `releases/`. All data, keys and configuration stay as they were.

## Check for updates {#check}

Sign in to the console as an administrator and open [[ui:updates]]. The page says first whether a newer release is ready, and shows [[ui:updateCurrent]], [[ui:updateLatest]] and [[ui:updateChecked]]. Select [[ui:updateCheck]] to ask the hub now. On the other pages, a dot beside [[ui:sectionServer]] tells you when a newer release exists.

If a check fails or the update channel or source changes, the updater clears the previous offer. Checks normally run every 6 hours. Select [[ui:updateCheck]] to try again now.

On the server, `arkvory status --root <root>` shows the installed version, the automatic update setting and the pin.

If the page says that the host updater is not connected, run `arkvory updates-connect --root <root>`. It connects the console and the update timer of an installation that was updated from an old release. If the page says that the updater has stopped reporting, the timer or the task has not run for 5 minutes. See [Troubleshooting](#troubleshooting).

## Install by hand {#manual}

### In the console {#manual-console}

1. Open [[ui:updates]] and check that [[ui:updateLatest]] shows the version you want.
2. Select [[ui:updateInstall]]. The dialog names the version and warns that transfers can be interrupted.
3. Select [[ui:updateConfirmButton]]. The console sends the version and the SHA-256 that you saw. If the published bytes have changed since, the request is refused.
4. Wait. The request is accepted at once; the host updater picks it up within a minute. The page may lose the connection while the services restart and reconnects by itself. Do not send a second request.

The console refuses an installation when the version is pinned. See [Pin a version](#pin).

### With a command {#manual-command}

```bash
sudo arkvory update --root /opt/proanima-arkvory
sudo arkvory update --root /opt/proanima-arkvory --version 1.2.3
```

Without `--version`, the command installs the version the hub approves for this server. With `--version`, it installs that exact stable version, which must be newer than the installed one. The command exits with an error code when the update fails. How to run the command on each platform is in [Configuration](./configuration#lifecycle-commands).

## Automatic updates {#automatic}

Turn automatic updates on in one of three ways:

- In the console, open [[ui:updates]], select [[ui:updateAutomatic]] under [[ui:updateSettings]], choose [[ui:updateHour]] and select [[ui:updateSave]].
- On the server: `arkvory configure --root <root> --enable-updates`.
- When you install with a script: `--automatic` for `install.sh`, `-AutomaticUpdates` for `install.ps1`.

Turn them off with the console or `arkvory configure --root <root> --disable-updates`.

| Rule         | Value                                                                                                                              |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Window       | The chosen UTC hour. The default is 03:00 to 03:59 UTC. Only the console sets the hour                                             |
| Attempts     | At most one per UTC day, whether it succeeds or fails. A missed window is not made up later in the day                             |
| Skipped when | The version is pinned, the last check failed, or no newer release is known                                                         |
| Release      | The same release must be approved in the window and again before services stop. If the UTC hour ends first, services keep running. |

Schedule your backups outside the update window. An update stops the backup agent, and a running backup is interrupted and queued again.

## The backup before an update {#backup}

An update that does not change the database schema takes no backup. Rely on your scheduled backups.

A release that changes the database schema installs only behind a fresh, verified backup. The updater does this while the services still run:

1. The updater requests a fresh backup, waits for its structural check and pins that restore point. All three steps share one 6-hour limit.
2. Before stopping services, the updater rechecks the vault and confirms the same verified point is still pinned. It then stops services, migrates the database and starts the new release.

The backup needs three things: a connected backup vault that is available, a backup agent that is online, and at least one backup that has completed earlier. The first full backup of terabytes is planned work, never a side effect of an update. If one of the three is missing, the update is **refused before anything changes**. The services keep running, the console shows that the installation was refused, and an automatic update tries again on the next day. Connect the vault and run the first backup: see [Backups](../operate/backups).

The point excludes writes accepted after the snapshot. If you cannot lose any acknowledged writes (RPO 0), arrange a write pause before starting the update, let pending writes finish and keep writers paused until you verify the installation. The updater does not pause writes for you.

The point stays pinned even if the update stops early. Unpin it manually only after you verify the installation and a replacement point. See [Roll back and recover](#rollback).

### Upgrade with a backup of your own {#manual-upgrade}

Without a built-in vault, make and verify your own backup of the database and of the whole storage, then give the updater a file that records it:

```bash
sudo arkvory upgrade --root /opt/proanima-arkvory --version 1.2.3 --backup-record /secure/backup-record.txt
```

The file is your own note. The updater only checks that it exists; it does not prove that the backup is complete. The journal and the rollback are the same as for `update`. This command works only forward and is refused when the version is pinned to another version.

## Roll back and recover {#rollback}

### Automatic rollback {#automatic-rollback}

- **No schema change.** If the new version does not become ready, the updater stops it, restores the previous release, waits for readiness and reports `Update failed; previous release restored`.
- **Schema change, failed migration.** The migration runs in one transaction. A failed migration rolls back, and the previous release starts again on the unchanged schema.
- **Schema change, new version does not start after the migration.** The previous release cannot read the new schema, so there is no automatic way back. The updater marks the journal `maintenance-required` and names the backup point. Fix the cause and run `recover`, which finishes the update. Or restore the backup point named in `journal.json` and run the previous version.

Arkvory has no downgrade command. The command refuses an older version. The previous version stays in `releases/` for the automatic rollback only.

### Recover an interrupted update {#recover-update}

A crash or a power loss during an update leaves two things: the lock `operation.lock` and the record `journal.json` in the installation root. New updates and most commands refuse to run until you recover. Never delete the lock before you know the state.

When no update was in progress (the journal is complete or missing) and the process that held the lock no longer runs, for example a stopped update check or, on a [cluster](../operate/cluster), a lock taken on the server that was fenced, the next command removes the lock by itself and logs a warning.

1. Stop the update timer, so that no new run starts. On Linux: `sudo systemctl stop arkvory-update.timer`. On Windows: `Disable-ScheduledTask -TaskName ProAnimaArkvoryUpdate`. In a Compose installation without the timer, stop your scheduled job.
2. Make sure that no updater process runs. Save `journal.json` and the logs. If the stop was unconfirmed (`stop-unconfirmed`), check the running services before recovery.
3. Only then delete `operation.lock`.
4. Run `arkvory recover --root <root>`. It moves in the direction the journal allows:
   - For the same schema, before migration or when the journal records a rollback in progress, it restores the previous release.
   - For a schema change with migration under way or complete, it repeats the migration and starts the new release.
   - For a [Node.js update](#node-runtime), it restores the previous Node.js.
5. Check that the services are ready and that a test download works. Start the timer again: `sudo systemctl start arkvory-update.timer`, or `Enable-ScheduledTask -TaskName ProAnimaArkvoryUpdate`.

If the console request that started the update is still stored, `arkvory updates-reset --root <root>` removes it. Run it only after you have checked the state. It does not remove the lock.

## Pin a version {#pin}

Pin a version to stop every update to another version.

```bash
sudo arkvory configure --root <root> --pin                  # pin the installed version
sudo arkvory configure --root <root> --pin --version 1.2.3  # pin another stable version
sudo arkvory configure --root <root> --unpin
```

While a version is pinned:

- automatic updates do nothing,
- the console refuses to install a release and asks you to remove the pin on the server,
- `arkvory update` installs the pinned version, and refuses another `--version`,
- checks still run, so the console still shows newer releases.

To install a newer version after you have pinned an older one, pin the newer version and run `arkvory update`. You can also pin while installing with a script: `--pin` for `install.sh`, `-Pin` for `install.ps1`.

## The hub, the channel and statistics {#hub}

### What the server sends to the hub {#hub-data}

| When                                      | What is sent                                                                                                                                                                                                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Update check, every 6 hours or on request | A request for the update of the project `arkvory` with the installed version, the operating system (`linux` or `windows`), the processor (`x86_64` or `aarch64`) and the channel. With statistics on, the header `X-Install-Id` with a random installation ID is added |
| An update finished, with statistics on    | One `updated` event with the installation ID, the new version, the operating system, the processor and the channel                                                                                                                                                     |
| Download of a release                     | The hub answers with a link to GitHub. The files come from there                                                                                                                                                                                                       |

No key, account, host name or stored content is sent, and no credential reaches the hub. The installation ID is a random value that identifies nothing but the installation. According to the project, the hub stores no IP addresses, names or content. The hub also receives feedback that a user sends from the console. That is a separate action of the user.

Statistics stay off until an administrator turns them on. With statistics off, the server sends no installation ID and no events. The hub then offers a version only when it has released it to all installations.

### Statistics {#statistics}

Arkvory asks once, where an administrator first sets it up, and sends nothing to the studio before the answer:

- **Console.** The first administrator who signs in is asked whether Arkvory may send anonymous statistics, with two equal answers: [[ui:consentYes]] and [[ui:consentNo]]. Later the switch [[ui:privacyStatistics]] on the page [[ui:privacy]] changes the answer. The change goes to the host updater at once, without a save button, and applies within a minute.
- **Command line.** `arkvory configure` in a terminal asks the same question while nobody has answered it. `--statistics on` or `--statistics off` answers it in a script.
- **Installation without questions.** `install.sh`, `install.ps1`, the packages and Setup never ask. Statistics stay off unless you pass `--statistics on` to `arkvory install` or set the environment variable `ARKVORY_STATISTICS=on`.

Each time statistics are turned off, the installation ID is deleted. Turning them on again creates a new one, so the hub cannot connect the two periods. This ID is separate from the licence ID in `config/install-id`, which never goes with statistics. Administrators see the ID of statistics on the page [[ui:privacy]] as [[ui:installNumber]]. When you turn statistics off in the console or with `arkvory configure --statistics off` in a terminal, the previous ID is shown one last time: email it to info@proanima.net to have the data already sent deleted.

Version 0.7 and earlier had statistics on by default. Such installations are asked again after the update: that default does not count as an answer. If you had turned statistics off, they stay off and you are not asked.

### Options {#hub-options}

| Setting     | Default                            | Change it                                                                                                            |
| ----------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Statistics  | off until an administrator answers | Console: [[ui:privacyStatistics]] on [[ui:privacy]]. Command: `--statistics off` or `--statistics on`                |
| Channel     | `stable`                           | `--update-channel beta` to receive versions that ProAnima Studio offers earlier, `--update-channel stable` to return |
| Hub address | `https://hub.proanima.net`         | `--hub-url https://hub.example` for a hub of your own, `--hub-off` to use GitHub only. The address must use HTTPS    |

All of them are `arkvory configure --root <root>` options and take effect without a restart. The settings are stored in `config/hub.json`. A change of the hub address also changes where the console sends feedback, after the next restart of the services.

### When the hub is unreachable {#hub-unreachable}

For automatic updates and installs from the console, the updater asks the configured source to confirm the same version, schema and SHA-256 before preparation and again before stopping services. If the hub is unavailable or withdraws approval, the update stops without switching to GitHub. A manual `arkvory update` on the host can use GitHub’s latest stable release if the hub times out, is unreachable or returns a server error. A refusal or an invalid signature blocks the update.

If the releases on GitHub need authentication, create the file `github-token.txt` in the installation root with a token that can read the repository contents. Only administrators may read the file. The updater uses it, the services do not, and it is never passed as a command option. With `--hub-off`, the updater always uses GitHub.

The server needs HTTPS access to `hub.proanima.net`, `api.github.com`, `github.com` and the GitHub download hosts.

## Offline installations {#offline}

A server without internet access cannot check for releases. The page [[ui:updates]] then shows that the check failed. This does not affect the services. Update from files instead.

1. On a computer with internet access, download the kit for the platform of your server: `Arkvory-Linux.tar.gz` or `Arkvory-Windows.zip`. Compare their SHA-256 with `release-checksums.json` of the release.
2. Copy the kit to the server and unpack it. The directory contains `arkvory-release.json`, `arkvory-runtime.zip` and `arkvory-setup.mjs`. The kit has no signature file. Download `arkvory-release.json.sig` from the same release page and put it next to `arkvory-release.json`: the updater then verifies the signature too.
3. Run the update with the absolute path of the directory:

   ```bash
   sudo arkvory update --root /opt/proanima-arkvory --artifact /media/release --require-signature
   ```

   ```powershell
   & 'C:\Program Files\Arkvory\arkvory.ps1' update --root C:\ProgramData\ProAnima\Arkvory --artifact D:\release --require-signature
   ```

With `--require-signature`, the host CLI rejects a local `--artifact` if `arkvory-release.json.sig` is missing. Without that flag a signature is optional. The CLI always checks a supplied signature and the archive SHA-256 against the manifest. A schema change still requires a verified backup.

A native package or `Arkvory-Setup-x64.exe` carries its release and needs no internet access. A Compose update builds the image on the host. It needs Docker Hub only when the base image `node:24.24.0-bookworm-slim` is not on the host yet.

## Update by platform {#platforms}

### Windows {#platform-windows}

Run a newer `Arkvory-Setup-x64.exe` over the installed one. Setup finds the data and keeps the accounts. It updates the programs, the services and the database release in the same way as an update from the console. Setup of an older version is refused, and Setup of the same version repairs the services. Do not start Setup while an update is running. You can also update from the console or with the command. A newer Setup also brings its [Node.js](#node-runtime).

### Linux packages {#platform-linux}

Download the newer package from the release page and install it like the first one: `sudo apt install ./Arkvory-amd64.deb` or `sudo dnf install ./Arkvory-x86_64.rpm`. There is no apt or dnf repository, so `apt upgrade` and `dnf upgrade` do not find new versions. The configuration step of the package runs the same update as the command, with the release inside the package. The running services keep serving until the switch. A newer package also brings its [Node.js](#node-runtime).

If the update is refused, for example because a schema change needs a backup that does not exist, the old version keeps running and the configuration step fails. Fix the cause, then repeat the step with `sudo dpkg --configure -a` on Debian and Ubuntu, or by installing the same package again on RPM systems.

After an update from the console, the version shown by the package manager can be older than the running version. A package older than the running version is refused.

### Script installation {#platform-script}

A script installation has no `arkvory` command. Update from the console, or run `manage.mjs update` with the Node.js of the installation. See [Configuration](./configuration#lifecycle-commands). An update does not replace the Node.js of the installation: run [`runtime-update`](#node-runtime) after it.

### Docker Compose {#platform-compose}

Update from the console or with `manage.mjs update`. The updater builds the image of the new version, replaces the `backup`, `worker` and `api` containers and keeps the volumes. A Compose installation without `root` needs a scheduled `updates-poll`. See [Docker Compose](./docker#updates-compose).

## Node.js of an installation {#node-runtime}

Arkvory runs on its own copy of Node.js inside the installation. Security fixes of Node.js reach your server only when this copy is replaced. How that happens depends on the installation:

| Installation                                                     | How it gets a new Node.js                                                                                                                       |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux package                                                    | A newer package replaces it by itself, right after it has installed the release                                                                 |
| Windows, graphical installer                                     | A newer Setup does the same                                                                                                                     |
| Either of them after an update from the console or with `update` | Run `runtime-update`, or install the package or Setup of the running version once more                                                          |
| Script installation                                              | Run `runtime-update` after the update                                                                                                           |
| Docker Compose                                                   | The containers get it with the new image. The updater on the host has its own Node.js: run `runtime-update` for it. The containers keep running |
| [Cluster](../operate/cluster)                                    | As with the Linux package, on the active server. The copy lives on the volume, so the standby servers need nothing more                         |

`arkvory status --root <root>` and the log of an update warn you while the installed Node.js is older than the one the release ships.

### Run the command {#runtime-update}

The command stops the services for a short time. Run it in a maintenance window:

```bash
sudo arkvory runtime-update --root /opt/proanima-arkvory
```

```powershell
& 'C:\Program Files\Arkvory\arkvory.ps1' runtime-update --root C:\ProgramData\ProAnima\Arkvory
```

It downloads the version that the installed release names from `nodejs.org` and checks the SHA-256. This is the only time Arkvory contacts `nodejs.org` after the installation. In a script installation and in Compose, run it as `manage.mjs runtime-update`: see [Configuration](./configuration#lifecycle-commands).

On a server without internet access the download fails and the command prints the address of the file. Download that file on another computer, copy it to the server and pass its absolute path. A file with another SHA-256 is refused:

```bash
sudo arkvory runtime-update --root /opt/proanima-arkvory --archive /media/node-v24.24.0-linux-x64.tar.xz
```

### What it does and how it fails {#runtime-steps}

1. While the services keep running, it checks the new file and starts it once on this server. If that fails, nothing has changed.
2. It stops the backup agent, the worker and the API, replaces the file, starts the services and waits until they are ready.
3. If they do not become ready, it puts the previous Node.js back, starts the services on it and reports `Node.js update failed; previous Node.js restored`.

A package and Setup do the same, so with a newer Node.js the services stop a second time after the release. If this step fails, the new release stays and runs on the previous Node.js, and the package or Setup reports an error. Fix the cause and install the same package or Setup again: the release stays as it is, and this step runs again.

- The file keeps its place, so services and scheduled commands need no change. The directory `runtime/node-v…` of a script installation therefore keeps the version of the first installation in its name. `node --version` shows the real one.
- On Linux the database service of a package, and `arkvory-replica` in a cluster, restart in the same stop. On Windows the database service takes the new Node.js at its next start, for example when the server restarts.
- An older version is never installed, and a move to another major version is refused.
- If the services run on a Node.js outside the `runtime` directory, the command refuses, and a package or Setup leaves it alone with a warning. Update it yourself.

## After the update {#after}

- Check `arkvory status --root <root>` and sign in to the console.
- Delete versions you no longer need from `releases/`. Keep the current version and the previous one named in `journal.json`. Old versions, download files and staging are never deleted by the updater.
- An update does not upgrade the PostgreSQL programs, the operating system or the container engine. Update them separately. Whether it brings a new Node.js depends on the installation: see [Node.js of an installation](#node-runtime). A change of the PostgreSQL major version is a migration of its own: back up first.

## Troubleshooting {#troubleshooting}

| What you see                                                             | What to do                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The page says the host updater is not connected                          | Run `arkvory updates-connect --root <root>` in a maintenance window                                                                                                                                                                  |
| The page says the updater has stopped reporting                          | Check the timer or the task. On Linux: `systemctl status arkvory-update.timer` and `journalctl -u arkvory-update`. On Windows: the task `ProAnimaArkvoryUpdate` and `logs\updater.log`. Check that `operation.lock` is not left over |
| The release check failed                                                 | Check access to the hub and GitHub from the server. The services are not affected                                                                                                                                                    |
| The installation was refused because a backup is needed                  | Connect the vault, wait for the first backup, check the status again. See [The backup before an update](#backup)                                                                                                                     |
| The update failed                                                        | Read `journal.json`, the updater log and the service logs before you try again                                                                                                                                                       |
| Manual recovery is required                                              | Follow [Recover an interrupted update](#recover-update)                                                                                                                                                                              |
| The settings changed while the request was waiting                       | Refresh the page and send the request again                                                                                                                                                                                          |
| `Node.js … is older than …`                                              | Run `runtime-update` in a maintenance window. See [Node.js of an installation](#node-runtime)                                                                                                                                        |
| `Node.js update failed; previous Node.js restored`                       | The services run on the previous Node.js. Read the service logs, then try again. See [Node.js of an installation](#node-runtime)                                                                                                     |
| `Installation is locked`                                                 | Another operation runs, or one crashed. See [Recover an interrupted update](#recover-update)                                                                                                                                         |
| `Interrupted deployment; use recover after inspecting journal.json`      | An earlier update did not finish. Recover first                                                                                                                                                                                      |
| `Downgrades are forbidden`                                               | The version is not newer than the installed one                                                                                                                                                                                      |
| `Version is pinned`                                                      | Remove the pin, or install the pinned version                                                                                                                                                                                        |
| `Interrupted update request; inspect installation and use updates-reset` | A request from the console was accepted but not finished. Check the state, then run `updates-reset`                                                                                                                                  |

More hints are in [Troubleshooting](../operate/troubleshooting) and [Self-healing](../operate/self-healing).

Before upgrading an existing database to PostgreSQL 18.7, read [the vendor’s post-update requirements](https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/).
