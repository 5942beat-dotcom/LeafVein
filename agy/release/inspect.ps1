function Get-DewEnvironment {
  param([switch]$Fast,$Paths)
  $report = [pscustomobject]@{
    X64 = $false; Running = $false; HostPath = $null; HostSource = $null; HostVersion = $null; NodeVersion = $null
    Quota = 'missing'; PluginVersion = $null; Runtime = $null
  }
  if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { return $report }
  $arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  $report.X64 = [Environment]::Is64BitOperatingSystem -and $arch -eq 'AMD64'

  function Get-DewLocalFile([string]$candidate) {
    if ($candidate -notmatch '^[A-Za-z]:[\\/]' -or
        [IO.DriveInfo]::new($candidate.Substring(0,3)).DriveType -ne 'Fixed') { throw 'Non-local path' }
    $file = [IO.FileInfo]::new($candidate)
    $cursor = $file.FullName.Substring(0,3)
    foreach ($part in $file.FullName.Substring(3).Split('\')) {
      $cursor = [IO.Path]::Combine($cursor,$part)
      $flags = [IO.File]::GetAttributes($cursor)
      if (($flags -band [IO.FileAttributes]::ReparsePoint) -or
          [bool]($flags -band [IO.FileAttributes]::Directory) -ne ($cursor -ne $file.FullName)) { throw 'Unsafe path' }
    }
    return $file
  }
  $versionPattern = '\Av?[0-9]{1,5}(?:\.[0-9]{1,5}){1,3}(?:[-+][a-z0-9.-]{1,16})?\z'
  function Get-DewFileVersion($candidate) {
    $file = Get-DewLocalFile $candidate
    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($file.FullName)
    if ($file.Name -eq 'node.exe' -and $info.ProductName -notlike 'Node.js*') { return }
    if ($file.Name -eq 'Antigravity.exe' -and $info.ProductName -notlike '*Antigravity*') { return }
    $value = $info.FileVersion
    if ($value -match $versionPattern) { return $value }
  }
  function Read-DewRecord($candidate) {
    $file = Get-DewLocalFile $candidate
    if ($file.Length -gt 64KB) { return }
    $json = [IO.File]::ReadAllText($file.FullName)
    if ($json.TrimStart().StartsWith('{')) { ConvertFrom-Json -InputObject $json -ErrorAction Stop }
  }

  $appFile = $null
  $localSession = [Diagnostics.Process]::GetCurrentProcess().SessionId
  try {
    $userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $apps = Get-CimInstance Win32_Process -Filter "Name='Antigravity.exe'" -Property ProcessId,SessionId,ExecutablePath -ErrorAction Stop
    foreach ($app in $apps) {
      $mine = $app.SessionId -eq $localSession
      try {
        $owner = Invoke-CimMethod -InputObject $app -MethodName GetOwnerSid -ErrorAction Stop
        if ($owner.ReturnValue -eq 0 -and $owner.Sid) { $mine = $owner.Sid -eq $userSid }
      } catch {}
      if ($mine) { $report.Running = $true; $appFile = $app.ExecutablePath; break }
    }
  } catch {
    $report.Running = @(Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $localSession }).Count -gt 0
  }
  if ($Fast) { return $report }
  foreach ($candidate in @($appFile, "$env:LOCALAPPDATA\Programs\Antigravity\Antigravity.exe",
      "$env:ProgramW6432\Antigravity\Antigravity.exe", "$env:ProgramFiles\Antigravity\Antigravity.exe")) {
    if (!$candidate) { continue }
    try {
      $client = [MorningDew.LocalPaths]::Client($candidate)
      $report.HostVersion = Get-DewFileVersion $client
    } catch {}
    if ($report.HostVersion) { $report.HostPath = $client; $report.HostSource = $candidate; break }
  }
  foreach ($folder in ($env:Path -split ';')) {
    try { $report.NodeVersion = Get-DewFileVersion ($folder.Trim().Trim('"') + '\node.exe'); if ($report.NodeVersion) { break } } catch {}
  }

  $geminiRoot = $Paths.Gemini
  $dataRoot = "$geminiRoot\antigravity\sidecar_data\rhinelab-dew\opening\data"
  if ($env:ANTIGRAVITY_EXECUTABLE_DATA_DIR -and
      $env:ANTIGRAVITY_EXECUTABLE_DATA_DIR.TrimEnd('\') -notin @($dataRoot,
        "$env:USERPROFILE\.gemini\antigravity\sidecar_data\rhinelab-dew\opening\data")) {
    $report.Quota = 'custom'
    return $report
  }
  $expected = 'a96005a611213c9136a0d54c3b842076c2ee93ee7fd40455e24bd84da1203018'
  try {
    $stream = (Get-DewLocalFile "$dataRoot\usage-1.6.4\agy.exe").OpenRead()
    $report.Quota = 'invalid'
    try {
      if ($stream.Length -eq 335365632 -and
          (Get-FileHash -InputStream $stream -Algorithm SHA256 -ErrorAction Stop).Hash -eq $expected) { $report.Quota = 'verified' }
    } finally { $stream.Dispose() }
  } catch [IO.FileNotFoundException],[IO.DirectoryNotFoundException] {}
  catch { $report.Quota = 'invalid' }

  try {
    $manifest = Read-DewRecord "$($Paths.Target)\plugin.json"
    if ($manifest.name -is [string] -and $manifest.name -ceq 'rhinelab-dew' -and
        $manifest.version -is [string] -and $manifest.version -match $versionPattern) { $report.PluginVersion = $manifest.version }
  } catch {}
  if (!$report.PluginVersion) { return $report }
  # Status records transitions, not heartbeats. Reject reused PIDs and future records.
  try {
    $state = Read-DewRecord "$dataRoot\status.json"
    if ($state.version -isnot [string] -or $state.version -cne $report.PluginVersion -or
        $state.phase -isnot [string] -or $state.phase -cnotin 'connected','ready','waiting-for-app','native-logo','play-requested','saved' -or
        ($state.pid -isnot [int] -and $state.pid -isnot [long]) -or $state.pid -le 0) { return $report }
    $stamp = if ($state.at -is [datetime]) { $state.at.ToUniversalTime() } else {
      [datetimeoffset]::ParseExact($state.at,"yyyy-MM-dd'T'HH:mm:ss.fff'Z'",[cultureinfo]::InvariantCulture,
        [Globalization.DateTimeStyles]::AssumeUniversal).UtcDateTime
    }
    $worker = [Diagnostics.Process]::GetProcessById([int]$state.pid)
    try {
      if ($worker.ProcessName -in 'node','Antigravity' -and $stamp -ge $worker.StartTime.ToUniversalTime().AddMilliseconds(-1) -and
          $stamp -le [datetime]::UtcNow -and !$worker.HasExited) {
        # A later successful render or settings change supersedes the initial handshake.
        $report.Runtime = if ($state.phase -in 'native-logo','play-requested','saved') { 'connected' } else { $state.phase }
      }
    } finally { $worker.Dispose() }
  } catch {}
  return $report
}
