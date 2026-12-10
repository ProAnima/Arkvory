# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## Next release

**Changed**

- Statistics: Arkvory sends no install id and no `updated` event to the ProAnimaStudio hub until an administrator agrees. The console asks the first administrator who signs in, with two equal answers, and `arkvory configure` asks in a terminal; an installation without questions stays off unless `--statistics on` or `ARKVORY_STATISTICS=on` is given. The switch moved to a new Privacy page and applies at once. Installations from 0.7 and earlier, where statistics were on by default, are asked again; a previous refusal stays a refusal. Turning statistics off deletes their install id, and turning them on again creates a new one; update checks keep working without it. See [Statistics](https://github.com/ProAnima/Arkvory/blob/main/wiki/install/updates.md#statistics) and [ADR 0092](docs/adr/0092-statistics-consent.md).
