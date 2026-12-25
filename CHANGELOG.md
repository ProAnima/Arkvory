# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## Next release

**Changed**

- The console has a new, simpler layout. The sidebar shows sections, and the pages of a section are tabs under its title. The console opens on the files of a repository you can read; the repository is a list beside the tabs instead of a name typed into a connection card. Your account, the theme, the language, feedback and signing out are in the menu with your name. Every address, right and feature of 0.9.0 is still there.
- Console: an upload starts as soon as you choose or drop a file, takes several files one after another, and registers a UPack package by itself. Lists follow the filters at once, without an Apply button.
- Console: one form creates a person together with their access to a repository, and one window per person or group holds everything about it. A new service account opens with the form of its first key.
- Console: **Turn on** beside the warning of the backup page turns on the daily schedule.
- A new password has at least 10 characters instead of 12, up to 128 as before: in the console, in the first-owner form, in Remote Setup, in the owner file of a silent installation and in the API.

**Added**

- Console: quick search (Ctrl+K, or Cmd+K on a Mac) opens a page, runs an action or finds a file by name.
- Console: the history page suggests the paths of the repository, so you need not remember them.

**Fixed**

- Signing in and changing a password no longer check the length of the password typed to prove who you are. A short one gets "Wrong username or password", like any other wrong password; before, the console said "Check this value".
- Console: a password that was typed and not sent leaves its field when you sign out. Before, the next person at the same tab could find it there.
- Console: opening the same file from a list again keeps the labels and metadata you have not saved and does not stop a file being attached.
- Console: a form names the rule a field broke (the length of a new password, the characters of a user name), and a message under one field no longer moves it out of line with its neighbours.
- Console: a command on the help page is no longer cut inside an option such as `--token-file`, and the cards there are only as high as their text.
- Console: the list of files shows **Download**, and the history of a path shows **Restore**, only to an account or key that may use them. Before, the server refused after the click.
- Backups: when a table that this release does not back up stops a backup, the log names the table in `unknownTables`. Before, the name was hidden as if it were a key.
