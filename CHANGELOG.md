# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## After 0.10.0

Not in 0.10.0: these entries go into the release that follows it.

**Changed**

- One mark everywhere: the README, both Windows installers, the Linux packages, Remote Setup and the documentation site show the current Arkvory mark, the layers with an amber core that the console already has. The blue tile with the letter A is gone. The command-line client and Remote Setup no longer have icons of their own; their names tell them apart.
- Remote Setup and the documentation site have the colours of the console: a neutral ground with an amber accent in the light and the dark theme. The blue palette is gone.

## Next release

**Changed**

- Updating: the database schema stays at 54, so an update from 0.9.0 asks for no backup first. An update from 0.8.0 or earlier changes the schema and still installs only behind a fresh, verified backup.
- The console has a new, simpler layout. The sidebar shows sections, and the pages of a section are tabs under its title. The console opens on the files of a repository you can read; the repository is a list beside the tabs instead of a name typed into a connection card. Your account, the theme, the language, feedback and signing out are in the menu with your name. Every address, right and feature of 0.9.0 is still there.
- Console: an upload starts as soon as you choose or drop a file, takes several files one after another, and registers a UPack package by itself. Lists follow the filters at once, without an Apply button.
- Console: one form creates a person together with their access to a repository, and one window per person or group holds everything about it. A new service account opens with the form of its first key.
- Console: **Turn on** beside the warning of the backup page turns on the daily schedule.
- Console: the look follows the current ProAnima Brand: the brand's backdrop, tags for stages and labels, an icon for the kind of each file, and an empty page that says what to do first. On a wide screen the title and the tabs stand over the content.
- Console: a table folds by its own width. In a narrow window its rows become cards with named values, so no button is hidden behind the edge and no word is broken into letters.
- Console: the words "file" and "file ID" replace "artifact" and "artifact ID". The API and the command-line client keep their names.
- Console: the name of a repository opens its files; the separate button is gone.
- Console: the history page lists the files that have a history. One press shows the versions of a file.
- Console: the API operations on the help page load by themselves and are grouped by address.
- Console: after a reload the download queue comes back by itself when you open the downloads. An empty queue is held from its settings, with **Hold new downloads**.
- A new password has at least 10 characters instead of 12, up to 128 as before: in the console, in the first-owner form, in Remote Setup, in the owner file of a silent installation and in the API.

**Added**

- Console: quick search (Ctrl+K, or Cmd+K on a Mac) opens a page, runs an action or finds a file by name.
- Console: drop a file anywhere in the window to upload it to the chosen repository. While it is over the window, the console says where it goes.
- Console: it opens faster. The server sends its files packed, 0.7 MB instead of 2.2 MB, and a reload of the page downloads only what changed.
- Console: a file added while another upload is paused goes first. Before, it took the place of the paused one and failed.
- Console: each block of commands has a button that copies it.

**Fixed**

- Signing in and changing a password no longer check the length of the password typed to prove who you are. A short one gets "Wrong username or password", like any other wrong password; before, the console said "Check this value".
- Console: a password that was typed and not sent leaves its field when you sign out. Before, the next person at the same tab could find it there.
- Console: opening the same file from a list again keeps the labels and metadata you have not saved and does not stop a file being attached.
- Console: a form names the rule a field broke (the length of a new password, the characters of a user name), and a message under one field no longer moves it out of line with its neighbours.
- Console: a command on the help page is no longer cut inside an option such as `--token-file`, and the cards there are only as high as their text.
- Console: the list of files shows **Download**, and the history of a path shows **Restore**, only to an account or key that may use them. Before, the server refused after the click.
- Console: an account or key that may only read a repository is no longer offered an upload that the server would refuse; the upload page says that the access is read-only.
- Console: the map of sites is drawn at its real size. Before, it was as small as an icon.
- Console: a list that is still loading says so, and one that could not be read no longer says that it is empty. The backup page no longer says "Loading status…" forever after an error.
- Console: in Arabic, sizes, command examples and the map of sites keep the right order.
- Backups: when a table that this release does not back up stops a backup, the log names the table in `unknownTables`. Before, the name was hidden as if it were a key.
