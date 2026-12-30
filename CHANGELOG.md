# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## Next release

**Added**

- Console: the page Privacy shows administrators the install number, the random number that anonymous statistics are sent with, and a button to copy it. When statistics are turned off, the previous number stays on the page until you close it, so you can email it to the studio and have the data already sent deleted. `arkvory configure --statistics off` prints it once in the terminal. The question about statistics and the hint under the switch now name this number.

**Changed**

- One mark everywhere: the README, both Windows installers, the Linux packages, Remote Setup and the documentation site show the current Arkvory mark, the layers with an amber core that the console already has. The blue tile with the letter A is gone. The command-line client and Remote Setup no longer have icons of their own; their names tell them apart.
- Remote Setup and the documentation site have the colours of the console: a neutral ground with an amber accent in the light and the dark theme. The blue palette is gone.

**Fixed**

- Console: the list of sites shows every button of a site at every width. In most languages the last buttons were cut off on a screen of 1280 pixels.
- Console: a cluster with a copy to spare no longer says "3 of 2 required". It names the complete copies and how many a write needs.
