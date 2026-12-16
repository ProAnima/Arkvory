[CmdletBinding()]
param(
  [string]$Directory,
  [switch]$Preflight,
  [switch]$Sign
)

$ErrorActionPreference = 'Stop'
# A PowerShell 7 parent can pass a module search path incompatible with Windows PowerShell.
Import-Module -Name "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
# Certificate SHA-256 is public. The signing key never leaves the Windows certificate store.
$expected = $env:ARKVORY_WINDOWS_CERT_SHA256
if ($expected -notmatch '^[0-9a-fA-F]{64}$') {
  throw 'Set ARKVORY_WINDOWS_CERT_SHA256 to the approved publisher certificate SHA-256'
}
function Get-PublisherDigest([System.Security.Cryptography.X509Certificates.X509Certificate2]$Certificate) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($sha.ComputeHash($Certificate.RawData)).Replace('-', '') }
  finally { $sha.Dispose() }
}
if ($Sign -or $Preflight) {
  $server = $env:ARKVORY_WINDOWS_TIMESTAMP_URL
  if ($server -notmatch '^https?://[^\s]+$') { throw 'Set ARKVORY_WINDOWS_TIMESTAMP_URL to the approved timestamp server' }
  $certificates = @(Get-ChildItem -LiteralPath Cert:\CurrentUser\My -CodeSigningCert |
    Where-Object { $_.HasPrivateKey -and $_.NotBefore -le (Get-Date) -and $_.NotAfter -gt (Get-Date) -and (Get-PublisherDigest $_) -eq $expected })
  if ($certificates.Count -ne 1) { throw 'The approved code signing certificate is unavailable' }
}
if ($Preflight) { return }
if (-not $Directory) { throw 'Expected an installer directory' }
foreach ($name in @('Arkvory-Setup-x64.exe', 'Arkvory-CLI-Setup-x64.exe')) {
  $file = Join-Path $Directory $name
  $entry = Get-Item -LiteralPath $file
  if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Expected a regular installer'
  }
  if ($Sign) {
    $result = Set-AuthenticodeSignature -LiteralPath $file -Certificate $certificates[0] -HashAlgorithm SHA256 -TimestampServer $server
    if ($result.Status -ne 'Valid') { throw "Cannot sign $name" }
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $file
  if ($signature.Status -ne 'Valid' -or -not $signature.TimeStamperCertificate -or (Get-PublisherDigest $signature.SignerCertificate) -ne $expected) {
    throw "Invalid publisher signature on $name"
  }
}
