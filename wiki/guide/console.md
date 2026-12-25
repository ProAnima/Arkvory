---
title: The web console
---

# The web console

The web console is the browser interface of Arkvory. It is part of the server, so you do not install it separately. Open `/console/` on your server address, for example `http://127.0.0.1:8080/console/` on the server itself, or `https://arkvory.example/console/` after you set up [HTTPS](../install/https).

The console uses the same HTTP API as the [command-line client](../protocols/cli) and the [SDK](../protocols/sdk). The server checks every request. When a button is hidden, it only means that your account or key cannot use that operation.

## Layout {#layout}

The sidebar lists the sections. A section with several pages shows them as tabs under the title. On a narrow screen, the sections open with the [[ui:navigationMenu]] button.

| Section              | Pages                                                                          |
| -------------------- | ------------------------------------------------------------------------------ |
| [[ui:sectionFiles]]  | [[ui:catalog]], [[ui:packages]], [[ui:history]]                                |
| [[ui:navTransfers]]  | [[ui:upload]], [[ui:downloads]]                                                |
| [[ui:repositories]]  | [[ui:repositories]], [[ui:capacity]]                                           |
| [[ui:access]]        | [[ui:administration]], [[ui:services]]                                         |
| [[ui:sectionServer]] | [[ui:updates]], [[ui:backups]], [[ui:modules]], [[ui:cluster]], [[ui:privacy]] |
| [[ui:fleet]]         | [[ui:fleet]], [[ui:mirrors]]                                                   |
| [[ui:sectionHelp]]   | [[ui:navStart]], [[ui:help]]                                                   |
| [[ui:settings]]      | [[ui:account]], [[ui:settingsConsole]]                                         |

The pages of files work with one repository. Choose it in the [[ui:repository]] list beside the tabs: the open page then shows the other repository. The button [[ui:uploadFile]] is at the top of these pages.

[[ui:paletteOpen]], or Ctrl+K (Cmd+K on a Mac), opens a page, starts an action or finds a file by its name.

Your name at the bottom of the sidebar opens a menu: [[ui:accountOpen]], [[ui:settingsConsole]], the appearance, the language, [[ui:tourStart]], [[ui:reportOpen]] and [[ui:signOut]]. On a phone, this menu is in the top bar.

Each page has its own address, such as `#/catalog`, `#/packages` or `#/backups`. An open artifact has the address `#/artifact/<repository>/<id>`. You can bookmark these addresses and send them to other people. The address never contains a password, a key or a search text. If you open a link before you sign in, the console opens it after you sign in.

You see only the pages that your account or key can use:

| Page                                                                                | Who sees it                                               |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [[ui:administration]], [[ui:updates]], [[ui:modules]], [[ui:privacy]], [[ui:fleet]] | Administrators                                            |
| [[ui:backups]]                                                                      | Administrators and the recovery key                       |
| [[ui:services]]                                                                     | The recovery key, and operator keys with delegated rights |
| [[ui:cluster]]                                                                      | Administrators of a [cluster](../operate/cluster)         |

A dot beside [[ui:sectionServer]] means that something there needs attention, for example a new version.

## Signing in {#signing-in}

Before you sign in, the console shows only the sign-in card. The two pages of [[ui:sectionHelp]] are open without an account.

1. Enter your [[ui:accountName]] and [[ui:password]].
2. Select [[ui:signIn]]. A session lasts 12 hours.
3. The console opens the files of the first repository that you can read.

To connect with a key instead of a password, open [[ui:keySignIn]], paste the key and select [[ui:connect]]. The key stays in the memory of this browser tab. The console never saves it.

[[ui:signUp]] appears only when the administrator allows self-registration. [[ui:signOut]] in the menu of your account ends the session.

To change your password or to create a personal access token, open [[ui:accountOpen]] in the same menu. A personal access token is a key for your own tools. See [Accounts and access](../use/accounts).

### The first owner {#the-first-owner}

A new installation has no accounts. The Windows graphical installer `Arkvory-Setup-x64.exe` issues the setup code itself and opens the console with it, so you start at step 3. With the Windows PowerShell script, Linux or Docker, do all the steps:

1. On the server, run `arkvory owner-code` as an administrator. It prints a one-time setup code and a console address that carries it.
2. Open the address, or open [[ui:navStart]], expand [[ui:welcomeOwner]] and enter the code in [[ui:welcomeSetupCode]].
3. Enter a name and a password of at least 10 characters, then select [[ui:welcomeCreate]]. The console signs you in.

A code works for 24 hours and once; a new code replaces the previous one. The form works only while there are no accounts. You never enter the recovery key in the browser. The owner is an administrator. The owner also gets write access to the `releases` repository through the `arkvory-owners` group.

## Files {#library}

### All files {#artifacts}

[[ui:catalog]] lists the published files of the repository. Search by name or by a metadata value. [[ui:filters]] adds one label and an exact key and value. Each row shows the name, size, publication time, stages and labels. Select the name to see the details of a file, or [[ui:download]] to save it. [[ui:more]] shows the next page.

### Packages {#packages}

[[ui:packages]] lists registered UPack versions. Enter the exact [[ui:packageName]], or open [[ui:filters]] to choose the [[ui:packageGroup]], [[ui:sortBy]] and [[ui:groupBy]]. The list changes at once. The stages column shows where each version is promoted. See [Packages](../use/packages).

### File history {#file-history}

A file path, such as `builds/game/1.4/GameSetup.exe`, can point to new content many times. Each change is a new version. In [[ui:history]], select a file in the list, or type its path and select [[ui:historyLoad]]. You see each version with its author and time. You can open any version to download its original content. Restoring an old version creates a new version; it does not delete anything. See [Files and paths](../use/files).

### Artifact details {#artifact-details}

The page of a file starts with its name, [[ui:download]] and [[ui:downloadLink]], which creates a link that works for one hour without a key. Below are:

- **Summary**: [[ui:summarySize]], [[ui:summaryCreated]] and [[ui:summaryHash]] with a [[ui:copyHash]] button.
- [[ui:stagesTitle]]: [[ui:stageAdd]] marks the artifact with a stage, such as `qa` or `release`. [[ui:promoteTitle]] publishes it in another repository. See [Promotion](../use/promotion).
- **Properties**: [[ui:labels]], [[ui:collections]] and [[ui:metadataFields]]. Select [[ui:save]] to store them. The file itself does not change.
- [[ui:attachmentsTitle]]: [[ui:attachmentAdd]] links a manifest, SBOM, signature, report or other file to this build. [[ui:attachmentHistory]] shows earlier sets.
- [[ui:settingsAdvanced]]: [[ui:register]] indexes a UPack archive, [[ui:assign]] makes this artifact the current content of a file path. The artifact ID is here too.
- [[ui:deletionTitle]]: [[ui:deletionInspect]] shows what still uses the artifact. To delete, paste the artifact ID and select [[ui:deletionSubmit]]. Deleting needs a service key that has the action `artifact.delete`; a password sign-in, a personal token and the recovery key cannot delete.

## Transfers {#transfers}

### Upload {#upload}

In [[ui:upload]], drop a file or choose it. You can also drop a file on any other page of the console: it goes to the chosen repository, and this page opens by itself. The upload starts at once: the console computes the SHA-256 of the file, then sends it in parts. A UPack file is registered as a package by itself. The finished files are listed below; select a name to open it. You can choose several files at once: they go one after another. If you may only read the repository, the page says so and offers no upload. A file that you add while another one is paused goes first; the paused one waits for [[ui:uploadContinue]].

[[ui:pause]] stops the transfer and keeps the uploaded parts, [[ui:uploadContinue]] sends the rest. To continue later, keep the [[ui:uploadId]]: enter it under [[ui:resumeTitle]], then choose the same file. The browser warns you before you leave the page during an upload. See [Transfers](../use/transfers).

### Downloads {#downloads}

[[ui:downloads]] is a queue of files that you download from the console. The console checks the SHA-256 of each file before it saves the final file.

- [[ui:downloadsPause]], [[ui:downloadsResume]], [[ui:downloadsClearWaiting]], [[ui:downloadsCancel]] and [[ui:downloadsClearFinished]] control the whole queue.
- [[ui:downloadSettings]] sets [[ui:downloadConcurrency]] (1 to 8), [[ui:downloadInterval]] and [[ui:downloadWait]]. [[ui:downloadsHold]], also there, makes new downloads wait before anything is in the queue.
- After a page reload, sign in again and open this page: the queue comes back by itself. Then resume each file and choose where to save it.

Large downloads need Chrome or Edge on a secure address (HTTPS or the local computer). Temporary data stays in the private storage of the browser.

## Repositories, access and server {#resources}

### Users and access {#users-and-access}

Administrators manage people in [[ui:administration]]. [[ui:createUser]] asks for a name, a password and the access: read or write for a repository, a group, or administrator rights. That is enough for the person to start working. [[ui:accessManage]] in the row of a person or a group opens one window with everything about them: groups or members, access to repositories, a new password, [[ui:disableUser]].

A repository has no separate create step: it exists as soon as a group or a service policy names it. See [Accounts and access](../use/accounts).

### Repositories {#repositories}

[[ui:repositories]] shows the repositories that you can see, with [[ui:repositoryRights]]. The name of a repository opens its files. Each row has [[ui:repositoryStorage]] (quota, automatic cleanup and physical cleanup, below the list; it needs a service key with the actions `storage.read` or `storage.manage`) and, for administrators, [[ui:repositoryAccess]]. A mirrored repository shows the [[ui:mirrorBadge]] badge. See [Repositories](../use/repositories) and [Storage](../operate/storage).

### Service keys {#service-access}

[[ui:services]] holds the accounts of tools and CI systems. To see this page, connect with the recovery key or with an operator key. Select [[ui:serviceCreate]], enter a name and choose the repository and its permissions: [[ui:bindingRead]] and [[ui:bindingPublish]] fill typical sets.

The new account opens with the form of its first key. Select [[ui:keyIssue]]. The secret is shown only once: copy it, confirm [[ui:keySaved]] and select [[ui:keyActivate]]. A key that is not activated expires after 15 minutes. Use [[ui:keyRotate]] to replace a key and [[ui:keyRevoke]] to stop it. [[ui:delegations]] lets the owner give an operator limited administrative rights.

### Updates {#updates}

[[ui:updates]] says first whether a new version is ready. Select [[ui:updateCheck]] or [[ui:updateInstall]]. Under [[ui:updateSettings]], turn on [[ui:updateAutomatic]] and choose the [[ui:updateHour]]. See [Updates](../install/updates).

### Backups {#backups}

[[ui:backups]] says first whether backups are healthy, then shows the latest backup, the next run, the backup agent and the backup storage. Each warning names the next step; [[ui:backupScheduleOn]] turns on the daily schedule with one press. Select [[ui:backupRun]] to start a backup. [[ui:backupPoints]] lists restore points; you can verify every byte of a point or pin it. [[ui:backupPlan]] sets the daily time, the time zone and how many points to keep. Restoring is a command on the server. See [Backups](../operate/backups).

### Getting started and API reference {#getting-started-and-api-reference}

[[ui:navStart]] shows the first steps for a new server. [[ui:help]] lists example commands. Below them are the API operations that your current account or key can call, in groups; [[ui:helpLoad]] reads them again.

## Feedback {#feedback}

After you sign in, [[ui:reportOpen]] sends a message to ProAnima Studio through the hub. You can add up to 6 images and an email address for a reply. Administrators can attach the server log. Select [[ui:reportShow]] to see exactly what is sent.

## Appearance and language {#appearance-and-language}

[[ui:theme]] has three options: [[ui:system]], [[ui:light]] and [[ui:dark]]. [[ui:language]] starts with [[ui:languageSystem]], the default: the console follows the browser's languages and falls back to English. Then it lists every language of the console by its own name: Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी and العربية. The page switches at once, without reloading and without losing what you typed; in Arabic it reads right to left. [[ui:helpDocs]] in [[ui:help]] opens this documentation in the language of the console. The browser saves only the theme and the language, nothing about your account or repositories.

[[ui:settingsConsole]] opens with Ctrl+, or Cmd+, and keeps these choices in the same order as other ProAnima products: [[ui:settingsGeneral]] (language), [[ui:settingsAppearance]] (theme), [[ui:settingsAccount]], [[ui:updates]], [[ui:privacy]], [[ui:settingsAdvanced]] and [[ui:settingsAbout]]. A change applies at once. Administrators also see links to the licence, update and statistics pages. [[ui:settingsReset]] returns the language and the theme of this browser to their defaults. [[ui:settingsAbout]] shows the version to administrators and links to the product website, the release notes, third-party licences, legal information and privacy; [[ui:aboutCopy]] copies what a feedback message needs.

## Guided tours {#guided-tours}

After the first sign-in, a short tour walks through the main parts of the window: the sections, the list of repositories, the quick search, the settings and the menu of your account. Each key screen (artifacts, packages, artifact details, upload, downloads, users and access, sites, backups, modules and settings) shows its own tour the first time you open it. [[ui:tourSkip]] is always there; [[ui:tourSkip]], Escape and [[ui:tourDone]] end a tour, and it does not open by itself again. [[ui:tourStart]] in the menu of your account shows the tour of the current screen at any time. In [[ui:settingsConsole]] › [[ui:settingsGeneral]], turn off [[ui:settingsTours]] or select [[ui:tourRestart]]; [[ui:settingsReset]] also turns tours back on. The browser keeps only which tours you have finished.

## Arkvory Pro {#arkvory-pro}

[[ui:proOpen]] on [[ui:modules]] and in [[ui:settingsConsole]] › [[ui:settingsAccount]] shows what the paid modules add: deduplication and delta transfers, while data stays readable without a licence. The console does not sell Pro: the same window lets you write to ProAnima Studio, and [[ui:licenceHaveKey]] shows the command that activates a key on the server host. See [Licences](../operate/licenses).

## Related pages {#related-pages}

- [Quick start](./quick-start)
- [Concepts](./concepts)
- [Accounts and access](../use/accounts)
- [Troubleshooting](../operate/troubleshooting)
