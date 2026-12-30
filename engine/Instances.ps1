# Windows PowerShell 5.1. Windows.ps1 supplies the path comparison.
# Match the entire fixed launch command, including the executable, rather
# than accepting a path that merely occurs inside another option.
function Test-LeafLaunchCommand([string]$CommandLine,[string[]]$Tokens){
  $pattern=foreach($value in $Tokens){
    if(!$value -or $value.Contains('"')){return $false}
    $escaped=[regex]::Escape($value)
    if($value -match '\s'){'"'+$escaped+'"'}else{'(?:"'+$escaped+'"|'+$escaped+')'}
  }
  return $CommandLine -imatch ('\A'+($pattern -join '[ \t]+')+'[ \t]*\z')
}

function Get-LeafAppRole([string]$CommandLine){
  # argv[0] follows separate Windows quoting rules. An unrecognizable
  # command line must never make a possible main process disappear.
  if([string]::IsNullOrWhiteSpace($CommandLine) -or $CommandLine.IndexOf([char]0) -ge 0){return}
  $image=[regex]::Match($CommandLine,'\A(?:"[^"]+"|[^" \t]+)(?=[ \t]|\z)')
  if(!$image.Success -or $image.Value.Trim('"') -notmatch '(?:^|[\\/])ChatGPT\.exe\z'){return}

  # Follow CommandLineToArgvW boundaries without compiling a helper or
  # starting a process. A final space flushes the last complete argument.
  $tail=$CommandLine.Substring($image.Length)+' '
  $word=[Text.StringBuilder]::new()
  $quoted=$false
  $switches=$true
  $role='Root'
  foreach($part in [regex]::Matches($tail,'[ \t]+|\\+"*|"+|[^ \t"\\]+')){
    $s=$part.Value
    if($s.EndsWith('"')){
      # Before a quote, each pair of backslashes yields one literal slash.
      # An odd remaining slash escapes the first quote in the run.
      $slashes=$s.LastIndexOf('\')+1
      [void]$word.Append([char]'\',($slashes -shr 1))
      $quotes=$s.Length-$slashes
      if($slashes -band 1){[void]$word.Append('"');$quotes--}
      # Consecutive quotes count the opening quote already in effect.
      if($quoted){$quotes++}
      while($quotes -ge 3){[void]$word.Append('"');$quotes-=3}
      $quoted=($quotes -eq 1)
    }elseif(!$quoted -and ($s[0] -eq ' ' -or $s[0] -eq "`t")){
      $value=$word.ToString()
      [void]$word.Clear()
      if($value -ceq '--'){$switches=$false}
      if($switches -and $value.StartsWith('--type=',[StringComparison]::OrdinalIgnoreCase)){
        if($value -notmatch '^--type=[^\s"]+\z'){return}
        $role='Child'
      }
    }else{
      [void]$word.Append($s)
    }
  }
  if(!$quoted){return $role}
}

function Get-LeafAppRoots($Codex){
  $ErrorActionPreference='Stop'
  $hint='如有 ChatGPT 正在运行，请先保存工作，再从 ChatGPT 原生托盘退出后重试。'
  if([string]::IsNullOrWhiteSpace($Codex.Executable)){
    throw "缺少已核验的 ChatGPT 商店路径。$hint"
  }
  # The caller has verified this Store installation. Query by name and
  # session first so a different installation cannot be silently filtered out.
  try {
    $sessionId=(Get-Process -Id $PID -ErrorAction Stop).SessionId
    if($null -eq $sessionId -or $sessionId -lt 0){throw 'Session unavailable'}
    $filter="Name = 'ChatGPT.exe' AND SessionId = $sessionId"
    $fields='ProcessId','CreationDate','ExecutablePath','CommandLine','ParentProcessId','SessionId'
  }catch{
    throw "无法读取当前会话中的 ChatGPT 进程。$hint"
  }

  # WMI can briefly see an initializing or exiting Electron process without
  # its command line. Discard that entire snapshot, never skip the unknown
  # process or infer its identity from a parent PID. Invalid nonblank rows
  # and provider failures still refuse immediately.
  for($attempt=0; ;$attempt++){
    try {
      $rows=@(Get-CimInstance -ClassName Win32_Process -Filter $filter -Property $fields -ErrorAction Stop)
    }catch{
      throw "无法读取当前会话中的 ChatGPT 进程。$hint"
    }
    $pending=$false
    # Validate the entire snapshot before exposing any original CIM objects.
    # Never fall back to a second lookup by a potentially recycled PID.
    $roots=@(foreach($row in $rows){
      if([string]::IsNullOrWhiteSpace($row.CommandLine)){$pending=$true;continue}
      $role=Get-LeafAppRole $row.CommandLine
      if($role -eq 'Child'){continue}
      if($role -ne 'Root'){throw "无法识别 ChatGPT 进程的命令行。$hint"}
      if([string]::IsNullOrWhiteSpace($row.ExecutablePath) -or $row.ProcessId -le 0 -or
         $row.CreationDate -isnot [datetime] -or $null -eq $row.ParentProcessId -or $row.SessionId -ne $sessionId){
        throw "无法读取 ChatGPT 主实例的完整身份。$hint"
      }
      if(!(Test-DreamSkinPathEqual -Left $row.ExecutablePath -Right $Codex.Executable)){
        throw "ChatGPT 主实例与已核验的商店路径不符。$hint"
      }
      $row
    })
    if(!$pending){return $roots}
    if($attempt -ge 8){throw "无法识别 ChatGPT 进程的命令行。$hint"}
    Start-Sleep -Milliseconds 200
  }
}

function Assert-LeafSingleInstance($Codex,$Expected=$null){
  $roots=@(Get-LeafAppRoots $Codex)
  if($roots.Count -gt 1){
    $reason='当前会话中有多个 ChatGPT 主实例。'
  }elseif($null -eq $Expected){
    if($roots.Count -eq 0){return}
    $reason='当前会话中已有 ChatGPT 主实例。'
  }elseif($roots.Count -eq 0){
    $reason='原来的 ChatGPT 主实例已退出。'
  }elseif($roots[0].ProcessId -eq $Expected.ProcessId -and
          $roots[0].CreationDate.Equals($Expected.CreationDate)){
    return
  }else{
    $reason='当前 ChatGPT 主实例的身份已变化。'
  }
  throw ($reason+'如仍有实例运行，请先保存工作，再从 ChatGPT 原生托盘退出后重试。')
}
