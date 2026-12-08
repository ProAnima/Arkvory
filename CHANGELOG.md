# Changelog

Entries for the next release, copied into its GitHub release notes when it is published. Published releases and their notes: [GitHub Releases](https://github.com/ProAnima/Arkvory/releases).

## Next minor release

**Changed**

- Console: the look of ProAnima Brand, the design system of all ProAnima Studio products. The palette is the brand's "proanima" in the light and dark themes with the Arkvory accent (orange); the navigation is a quiet panel with the chosen section marked by the accent, cards and fields are less rounded, panels are flat, and tables use 40px rows with monospaced headers. The console ships its fonts — Inter, Sora for titles and JetBrains Mono for keys, versions and code — and loads nothing from the network; the Content Security Policy now allows fonts from the console itself only. The header shows the product mark with "Arkvory by ProAnima", the footer "© 2026 ProAnima Studio". Every text keeps a contrast of at least 4.5:1 in both themes.
- Console: the navigation opens with the names of sections and remembers when you fold it into the rail of icons. States (Connected, Running, Action required) are outlined badges with a dot, labels and module sources are square tags, messages keep readable dark or light text on a tinted ground, and dialogs put their answer on the right. Empty screens, the gaps between cards on the artifact and API screens, the backup findings on a phone and the package filters are tidied.
- Console: before you sign in, a section with data shows one sign-in card in the middle of the page with "Arkvory by ProAnima", and no empty workspace behind it. Getting started and API & CLI stay readable without an account.
