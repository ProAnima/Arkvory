import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

// ADR 0099: the Windows installers are ProAnima Setup manifests. The installer itself is built
// and run by the native-package and native-install gates; these are the rules of the files.
const server = await readFile('deploy/native/setup.toml', 'utf8');
const client = await readFile('deploy/client/setup.toml', 'utf8');
const languages = ['ru', 'en', 'de', 'fr', 'es', 'pt-BR', 'zh-Hans', 'ja', 'ko', 'hi', 'ar'];

/** The value of a top-level key (before the first table). */
const top = (manifest, key) => {
  const head = manifest.split(/^\[/m)[0];
  return new RegExp(`^${key} = (.+)$`, 'm').exec(head)?.[1]?.trim();
};
/** Every table or array-of-tables block with this header, as text. */
const blocks = (manifest, header) =>
  manifest
    .split(/^(?=\[)/m)
    .filter((block) => block.startsWith(`${header}\n`) || block.startsWith(`${header}\r\n`));
/** The text tables that follow a block until the next block of another kind. */
const texts = (manifest, header) =>
  [
    ...manifest.matchAll(
      new RegExp(
        `^\\[${header.replace(/[.[\]]/g, '\\$&')}\\]\\r?\\n((?:(?!\\[).*\\r?\\n?)*)`,
        'gm',
      ),
    ),
  ].map((match) =>
    match[1]
      .split(/\r?\n/)
      .filter((line) => / = /.test(line))
      .map((line) => line.split(' = ')[0]),
  );

test('both installers are ProAnima Setup schema 2 for the arkvory id, in the brand languages', () => {
  for (const manifest of [server, client]) {
    assert.equal(top(manifest, 'schema'), '2');
    assert.equal(top(manifest, 'id'), '"arkvory"');
    assert.equal(top(manifest, 'languages'), JSON.stringify(languages).replaceAll(',', ', '));
  }
  // Two products under one brand id: the CLI is its "part".
  assert.equal(top(server, 'part'), undefined);
  assert.equal(top(client, 'part'), '"CLI"');
  assert.equal(top(server, 'scope'), '"machine"');
  assert.equal(top(client, 'scope'), '"user"');
  assert.equal(top(server, 'main_exe'), '"arkvory.exe"');
  assert.equal(top(client, 'main_exe'), '"arkvory-remote.exe"');
});

test('every text of the window is in all eleven languages', () => {
  for (const manifest of [server, client])
    for (const header of [
      'tagline',
      'point.text',
      'step.label',
      'step.error',
      'finish',
      'finish_update',
      'uninstall.before.error',
    ])
      for (const keys of texts(manifest, header))
        assert.deepEqual(
          keys.map((key) => key.replaceAll('"', '')),
          languages,
          `${header} in ${top(manifest, 'dir_name')}`,
        );
});

test('copies from the Inno Setup installers are taken over by their AppIds', () => {
  assert.match(server, /^\[migrate\]\r?\ninno = \["\{CF8CBDDB-177C-493F-A223-C433AA84EFB6\}"\]$/m);
  assert.match(client, /^\[migrate\]\r?\ninno = \["\{7E91994D-B6CA-4DBA-9756-C074A1A83441\}"\]$/m);
});

test('files only the Inno Setup packages had are removed by both installers', () => {
  const files = (manifest) => /^\[cleanup\]\r?\nfiles = \[(.+)\]$/m.exec(manifest)?.[1] ?? '';
  for (const name of ['wizard.png', 'arkvory.ico', 'arkvory-cli.ico'])
    assert.ok(files(server).includes(`'{dir}\\${name}'`), name);
  for (const name of ['remote-setup.ps1', 'arkvory-cli.ico', 'arkvory-remote.ico'])
    assert.ok(files(client).includes(`'{dir}\\${name}'`), name);
});

test('the installer asks nothing about the owner; a silent install takes the owner file', () => {
  // inst-choices: the window has no page for an account; the one value Setup takes for the
  // product is the owner file, and only in a silent install.
  const options = blocks(server, '[[option]]');
  assert.equal(options.length, 1);
  const [option] = options;
  assert.match(option, /^id = "owner-file"$/m);
  const apply = blocks(server, '[[step]]').find((step) => step.includes('apply.ps1'));
  assert.match(apply, /"-OwnerFile", '\{option:owner-file\}'\]/);
  assert.doesNotMatch(client, /\[\[option\]\]|owner/);
});

test('the setup code goes to the person who installed and to no log', async () => {
  const steps = blocks(server, '[[step]]');
  const issue = steps.at(-1);
  assert.match(issue, /'\{dir\}\\owner-code\.ps1'/);
  assert.match(issue, /"-Sid", '\{user_sid\}', "-Out", '\{dir\}\\owner-setup\.url'\]/);
  // A failed code is not a failed install: the owner can still issue one with arkvory owner-code.
  assert.match(issue, /^optional = true$/m);
  const script = await readFile('deploy/native/owner-code.ps1', 'utf8');
  assert.match(script, /owner-code --root \$Root --json 2>\$null/);
  // Setup logs every step's output: the code and the address are never written to it.
  assert.doesNotMatch(script, /Write-(?:Output|Host)[^\n]*\$issued\.(?:url|code)/);
  assert.match(script, /\$security\.SetAccessRuleProtection\(\$true, \$false\)/);
  assert.match(
    script,
    /\[IO\.File\]::Create\(\$Out, 4096, \[IO\.FileOptions\]::None, \$security\)/,
  );
  // The launcher reads the file beside itself.
  const launcher = await readFile('deploy/launcher/src/main.rs', 'utf8');
  assert.match(launcher, /"owner-setup\.url"/);
});

test('the launchers name ProAnima Studio in their file properties (ADR 0097)', async () => {
  const build = await readFile('deploy/launcher/build.rs', 'utf8');
  assert.match(build, /\.set\("CompanyName", "ProAnima Studio"\)/);
  assert.match(build, /\.set\("LegalCopyright", &format!\("© \{year\} ProAnima Studio"\)\)/);
  // The installers take both from the brand; a manifest that named someone else would differ.
  for (const manifest of [server, client])
    assert.doesNotMatch(manifest, /ProAnimaStudio|Panaev|—/, 'studio name and no long dash');
});

test('the build is pinned to a brand commit', async () => {
  const pin = JSON.parse(await readFile('deploy/proanima-setup.json', 'utf8'));
  assert.match(pin.commit, /^[0-9a-f]{40}$/);
  assert.match(pin.brand, /^\d+\.\d+\.\d+$/);
  for (const manifest of [server, client])
    for (const [, path] of manifest.matchAll(/^(?:icon|tile) = "(\.\.\/[^"]+)"$/gm))
      await access(new URL(path, new URL('../deploy/native/', import.meta.url)));
});
