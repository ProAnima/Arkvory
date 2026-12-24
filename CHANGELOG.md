# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## Next release

**Changed**

- A new password has at least 10 characters instead of 12, up to 128 as before: in the console, in the first-owner form, in Remote Setup, in the owner file of a silent installation and in the API.

**Fixed**

- Signing in and changing a password no longer check the length of the password typed to prove who you are. A short one gets "Wrong username or password", like any other wrong password; before, the console said "Check this value".
- Console: a form names the rule a field broke (the length of a new password, the characters of a user name), and a message under one field no longer moves it out of line with its neighbours.
- Console: a command on the help page is no longer cut inside an option such as `--token-file`, and the cards there are only as high as their text.
- Console: the list of files shows **Download**, and the history of a path shows **Restore**, only to an account or key that may use them. Before, the server refused after the click.
- Backups: when a table that this release does not back up stops a backup, the log names the table in `unknownTables`. Before, the name was hidden as if it were a key.
