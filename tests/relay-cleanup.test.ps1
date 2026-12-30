# Test with actual deny-delete handles in a private, randomly named fixture.
$ErrorActionPreference='Stop'
. "$PSScriptRoot\relay-cleanup.ps1"
if (!('RelayLockTest' -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.Threading;
public static class RelayLockTest {
  public static void ReleaseLater(IDisposable handle) {
    ThreadPool.QueueUserWorkItem(delegate(object unused) { Thread.Sleep(800); handle.Dispose(); });
  }
}
"@
}
function New-RelaySample {
  $name='LV'+[guid]::NewGuid().ToString('N').Substring(0,12)
  $folder=Join-Path ([IO.Path]::GetTempPath()) $name
  $null=New-Item -ItemType Directory -Path $folder
  $guard=[LeafVein.Tests.VerificationFiles]::Lock($folder,$true,$false)
  try {
    $id=[LeafVein.Tests.VerificationFiles]::Identity($guard,$folder,$true)
    $null=[IO.Directory]::CreateDirectory("$folder\engine\scripts")
    $null=[IO.Directory]::CreateDirectory("$folder\runtime")
    [IO.File]::WriteAllText("$folder\runtime\node.exe",'test payload')
    [IO.File]::WriteAllText("$folder\done",'test')
  } finally { $guard.Dispose() }
  @{Box=$folder;Marker=$name;Identity=$id}
}
function Assert-SampleRetained($Sample,[string]$Reason) {
  $failure=$null
  try { Remove-RelayFixture @Sample } catch { $failure=$_.Exception.GetBaseException() }
  if (!$failure -or $failure.Message -notmatch $Reason -or
      [IO.File]::ReadAllText("$($Sample.Box)\runtime\node.exe") -cne 'test payload' -or
      [IO.File]::ReadAllText("$($Sample.Box)\done") -cne 'test') { throw "Expected an intact fixture: $Reason" }
  "PASS retained fixture: $Reason"
}
$sample=New-RelaySample
$dir=[LeafVein.Tests.VerificationFiles]::Lock("$($sample.Box)\engine\scripts",$true,$false)
try {
  [RelayLockTest]::ReleaseLater($dir)
  Remove-RelayFixture @sample
  if (!$dir.IsClosed -or (Test-Path -LiteralPath $sample.Box)) { throw 'Did not wait for directory release' }
} finally { $dir.Dispose() }
'PASS delayed working directory release'

$sample=New-RelaySample
$locked=[IO.File]::Open("$($sample.Box)\runtime\node.exe",'Open','Read','Read')
try {
  $clock=[Diagnostics.Stopwatch]::StartNew()
  Assert-SampleRetained $sample 'node\.exe'
  if ($clock.ElapsedMilliseconds -lt 4900 -or $clock.ElapsedMilliseconds -gt 12000) { throw 'Unexpected retry duration' }
} finally { $locked.Dispose() }
$wrong=$sample.Clone()
$wrong.Identity='another directory'
Assert-SampleRetained $wrong 'Replaced relay fixture'
$extra="$($sample.Box)\extra.txt"
[IO.File]::WriteAllText($extra,'keep')
Assert-SampleRetained $sample 'Unexpected fixture entry'
if ([IO.File]::ReadAllText($extra) -cne 'keep') { throw 'Unexpected file was changed' }
[IO.File]::Delete($extra)
$other=New-RelaySample
$link="$($sample.Box)\LeafVein"
$null=New-Item -ItemType Junction -Path $link -Target $other.Box
try { Assert-SampleRetained $sample 'Linked or read-only' }
finally {
  if ((Get-Item -LiteralPath $link -Force).LinkType -eq 'Junction') { [IO.Directory]::Delete($link,$false) }
}
if ([IO.File]::ReadAllText("$($other.Box)\done") -cne 'test') { throw 'Junction target was modified' }
Remove-RelayFixture @other
Remove-RelayFixture @sample
if ((Test-Path -LiteralPath $sample.Box) -or (Test-Path -LiteralPath $other.Box)) { throw 'Cleanup did not recover' }
'PASS cleanup after release and junction isolation'
