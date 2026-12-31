# The fixture creates its own random child of TEMP. Hold this directory while
# the helpers run, then compare its file ID after acquiring delete access.
if (!('LeafVein.Tests.VerificationFiles' -as [type])) {
  Add-Type -Path "$PSScriptRoot\..\tools\VerificationFiles.cs"
}
function Wait-RelayProcess([Diagnostics.Process]$Process, [string]$Image, [Diagnostics.Stopwatch]$Clock) {
  if (!$Process) { return }
  try {
    if ($Process.HasExited) { return }
    if ($Process.Path -ine $Image) {
      if ($Process.HasExited) { return }
      throw "Unexpected fixture process image for $Image"
    }
    if (!$Process.WaitForExit([Math]::Max(0,6000-[int]$Clock.ElapsedMilliseconds))) {
      throw "Fixture process still running: $Image"
    }
  } finally { $Process.Dispose() }
}

function Wait-RelayExit([string]$Box, [string]$Marker, [switch]$RequirePid) {
  $clock=[Diagnostics.Stopwatch]::StartNew()
  foreach ($p in @(Get-Process -Name $Marker -ErrorAction SilentlyContinue)) {
    Wait-RelayProcess $p "$Box\$Marker.exe" $clock
  }
  # Some failures occur before the watcher even starts.
  $pidFile="$Box\fixture.pid"
  if (!$RequirePid -and ![IO.File]::Exists($pidFile)) { return }
  $value=[IO.File]::ReadAllText($pidFile)
  if ($value -cnotmatch '^[1-9][0-9]*$') { throw 'Invalid fixture watcher PID' }
  $watcher=Get-Process -Id ([int]$value) -ErrorAction SilentlyContinue
  Wait-RelayProcess $watcher "$Box\runtime\node.exe" $clock
}

function Remove-RelayFixture([string]$Box,[string]$Marker,[string]$Identity,[switch]$TrayClose) {
  if ($Marker -cnotmatch '^LV[a-f0-9]{12}$' -or $Box -cne (Join-Path ([IO.Path]::GetTempPath()) $Marker)) {
    throw "Unexpected fixture path: $Box"
  }
  $dirs='engine','engine\scripts','runtime','LeafVein','LeafVein\workspace-v1'
  $files=@(
    "$Marker.exe",'Probe.exe','processes.cs','fixture.pid','done','window.id','runtime\node.exe',
    'engine\scripts\workspace-entry.mjs','engine\scripts\workspace-session.mjs','engine\scripts\workspace-control.mjs',
    'engine\scripts\workspace-pipe.mjs','engine\scripts\injector.mjs','LeafVein\workspace-v1\errors.log',
    'LeafVein\workspace-v1\status.json','LeafVein\workspace-v1\request.json','status.case','request.case','exit.case',
    'writable','denyLog','lateLog','activeLog','lateStatus','denyStatus','alias','noIdentity','limited','spawnFailure','login','unsaved'
  )
  if ($TrayClose) { $files+=@('trayClose','LeafVein.lnk','shown.id') }
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while ($true) {
    $handles=[Collections.Generic.List[Microsoft.Win32.SafeHandles.SafeFileHandle]]::new()
    $pending=[Collections.Generic.List[string]]::new()
    $pending.Add($Box)
    $deleting=$false
    try {
      # Acquire every handle before removing even one file. A current directory
      # or an image may still be locked briefly after the process signalled exit.
      for ($i=0; $i -lt $pending.Count; $i++) {
        $path=$pending[$i]
        $dir=[LeafVein.Tests.VerificationFiles]::Lock($path,$true,$true)
        $handles.Add($dir)
        if (!$i -and [LeafVein.Tests.VerificationFiles]::Identity($dir,$Box,$true) -cne $Identity) {
          throw 'Replaced relay fixture'
        }
        # Finish enumeration before a rejection can leave a search handle open.
        foreach ($item in [IO.DirectoryInfo]::new($path).GetFileSystemInfos()) {
          $rel=$item.FullName.Substring($Box.Length+1)
          if ($item.Attributes -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::ReadOnly)) {
            throw "Linked or read-only fixture entry: $rel"
          }
          if ($item -is [IO.DirectoryInfo] -and $rel -cin $dirs) {
            $pending.Add($item.FullName)
          } elseif ($item -is [IO.FileInfo] -and $rel -cin $files) {
            if (@(Get-Item -LiteralPath $item.FullName -Force -Stream *).Count -ne 1) {
              throw "Unexpected fixture streams: $rel"
            }
            $handles.Add([LeafVein.Tests.VerificationFiles]::Lock($item.FullName,$false,$true))
          } else { throw "Unexpected fixture entry: $rel" }
        }
      }
      $deleting=$true
      for ($i=$handles.Count-1; $i -ge 0; $i--) {
        # A just-closed handle can leave its child pending deletion. Only retry
        # this exact handle, never broaden the selection or walk a changed tree.
        while ($true) {
          try { [LeafVein.Tests.VerificationFiles]::Remove($handles[$i]); break }
          catch {
            $failure=$_.Exception.GetBaseException()
            if ($failure -isnot [ComponentModel.Win32Exception] -or
                $failure.NativeErrorCode -notin 32,33,145,1224 -or $clock.ElapsedMilliseconds -ge 5000) { throw }
            Start-Sleep -Milliseconds 100
          }
        }
        $handles[$i].Dispose()
      }
      return
    } catch {
      $failure=$_.Exception.GetBaseException()
      if ($deleting -or $failure -isnot [ComponentModel.Win32Exception] -or
          $failure.NativeErrorCode -notin 32,33,1224 -or $clock.ElapsedMilliseconds -ge 5000) { throw }
    } finally {
      foreach ($h in $handles) { $h.Dispose() }
    }
    Start-Sleep -Milliseconds 100
  }
}
