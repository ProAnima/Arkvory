# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## Next release

**Fixed**

- Console: the list of files shows **Download**, and the history of a path shows **Restore**, only to an account or key that may use them. Before, the server refused after the click.
- Backups: when a table that this release does not back up stops a backup, the log names the table in `unknownTables`. Before, the name was hidden as if it were a key.
