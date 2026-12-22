param([Parameter(Mandatory)][string]$Root, [Parameter(Mandatory)][string]$Payload)
$ErrorActionPreference = 'Stop'
$fresh = -not (Test-Path -LiteralPath (Join-Path $Root 'installation.json'))
# apply.ps1 runs Node.js from the root next: the root, its code directories and the credential
# files belong to Administrators before that, and links there stop Setup (ADR 0031). A new
# installation gets a protected runtime directory before the runtime is copied into it.
$protect = @{ Root = $Root }
if ($fresh) { $protect.Create = @('runtime') }
& (Join-Path $PSScriptRoot 'protect-windows.ps1') @protect
# Existing installations keep their database major. The journalled updater of apply.ps1 replaces
# their Node.js once the new release runs (ADR 0101); nothing here touches a running one.
if ($fresh) {
  # The Inno Setup installer of earlier releases wrote the owner's credentials to bootstrap.owner
  # (ADR 0033); ProAnima Setup never does (ADR 0099). A file of that name from before is removed
  # rather than left with a password in it. File.Delete ignores a missing file.
  [IO.File]::Delete((Join-Path $Root 'bootstrap.owner'))
  $shipped = Join-Path $Payload 'runtime'
  $runtime = Join-Path $Root 'runtime'
  Copy-Item -LiteralPath $shipped -Destination $Root -Recurse -Force
  # A new installation runs exactly the runtime Setup ships: Windows loads libraries from the
  # directory of an executable first, so nothing else may remain beside it.
  $expected = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach ($entry in Get-ChildItem -LiteralPath $shipped -Recurse -Force) { [void]$expected.Add($entry.FullName.Substring($shipped.Length)) }
  foreach ($entry in Get-ChildItem -LiteralPath $runtime -Recurse -Force) {
    if (-not $expected.Contains($entry.FullName.Substring($runtime.Length))) { throw "Setup stopped: $($entry.FullName) is not part of the shipped runtime. Remove $runtime and run Setup again." }
  }
}
# The Start menu folder the Inno Setup installer made; [cleanup] in setup.toml removed its two
# shortcuts. Only an empty folder goes.
$group = Join-Path ([Environment]::GetFolderPath('CommonPrograms')) 'ProAnima Arkvory'
if ((Test-Path -LiteralPath $group) -and -not (Get-ChildItem -LiteralPath $group -Force)) { Remove-Item -LiteralPath $group }
$vc = Start-Process -FilePath (Join-Path $Payload 'vc_redist.x64.exe') -ArgumentList '/install','/quiet','/norestart' -WindowStyle Hidden -Wait -PassThru
if ($vc.ExitCode -notin @(0,1638,3010)) { throw 'Microsoft runtime installation failed' }
if ($vc.ExitCode -eq 3010) { exit 3010 }
