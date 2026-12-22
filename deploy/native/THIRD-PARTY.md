# Dependencies distributed with native installers

Arkvory is provided under the ProAnima Arkvory License 1.0 (LICENSE.md), © 2026 ProAnima Studio. Independent components retain their own licenses:

- Node.js 24.22.3: MIT and bundled notices in `runtime/NODE-LICENSE.txt` (Linux: `NODE-LICENSE.txt`).
- PostgreSQL 18.7 Windows binaries supplied by EDB: `runtime/postgres/server_license.txt`, `commandlinetools_3rd_party_licenses.txt` and `doc`. Linux uses distribution packages with their original notices.
- WinSW 2.12.0: MIT, copyright 2008–2020 Kohsuke Kawaguchi, Sun Microsystems, Inc., CloudBees, Inc., Oleg Nenashev, and other contributors. https://github.com/winsw/winsw/blob/v2.12.0/LICENSE.txt
- Microsoft Visual C++ Redistributable x64: Microsoft redistribution license and bundled installer terms. https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist
- The Windows installer and uninstaller are ProAnima Setup, ProAnima Studio's shared installer, built from `setup/` of ProAnima Brand at the commit in `deploy/proanima-setup.json`. The Rust crates it is built with (MIT, Apache-2.0, BSD and similar licenses) are listed with their licenses in its README. `arkvory.exe` is built from `deploy/launcher` with the Rust standard library (MIT or Apache-2.0).

Versions, origin URLs and SHA-256 values are pinned in `scripts/native-dependencies.mjs`. Dependency upgrades require new checksums and native acceptance. Database major upgrades are operator maintenance, never an automatic side effect of updating Arkvory.
