param([Parameter(Mandatory)][string]$Root, [string]$Sid, [Parameter(Mandatory)][string]$Out)
# ADR 0099: Setup's elevated step hands the first owner's one-time code (ADR 0098) to the person
# who installed, and to no one else. The code goes from `arkvory owner-code --json` into memory,
# never to the output (Setup writes a step's output to its log), and into $Out: a file born with
# a protected DACL that grants only $Sid read and delete. arkvory.exe, running as that person,
# opens the address once and removes the file. Without a person, or once an account exists,
# there is no file.
$ErrorActionPreference = 'Stop'
# An earlier code is gone in every case: the server keeps one live code, and an old file must
# not outlive it. Administrators may delete it through the folder's own rights.
[IO.File]::Delete($Out)
# Local and domain accounts (S-1-5-21-…) and Microsoft Entra accounts (S-1-12-1-…); never a
# service account such as SYSTEM, which a silent run from a management agent may be.
if ($Sid -notmatch '^S-1-(5-21|12-1)(-\d{1,10}){4}$') {
  Write-Output 'No setup code: no signed-in person to hand it to'
  exit 0
}
$node = Join-Path $Root 'runtime/node.exe'
$manage = Join-Path $Root 'manage.mjs'
$ErrorActionPreference = 'Continue'
$answer = & $node $manage owner-code --root $Root --json 2>$null
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($code -ne 0) {
  Write-Output "No setup code: arkvory owner-code exited with $code"
  exit 1
}
$issued = ($answer | Out-String) | ConvertFrom-Json
if (-not $issued.issued) {
  Write-Output "No setup code: $($issued.reason)"
  exit 0
}
$person = [Security.Principal.SecurityIdentifier]::new($Sid)
$security = [Security.AccessControl.FileSecurity]::new()
# No inherited entries: Users and Administrators read Program Files, they must not read this.
$security.SetAccessRuleProtection($true, $false)
$rights = [Security.AccessControl.FileSystemRights]'Read, Delete, Synchronize'
$security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($person, $rights, 'Allow'))
# The handle opened at creation may write whatever the DACL says; nobody else can open it
# between creation and the protected DACL, because they are one call.
$stream = [IO.File]::Create($Out, 4096, [IO.FileOptions]::None, $security)
try {
  $bytes = [Text.Encoding]::ASCII.GetBytes([string]$issued.url)
  $stream.Write($bytes, 0, $bytes.Length)
} finally {
  $stream.Dispose()
}
Write-Output "Setup code for $Sid in $Out"
