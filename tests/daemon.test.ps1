# Windows PowerShell 5.1. Launch only the inert local marker below.
param([Parameter(Mandatory)][string]$NodePath,[string]$Root)
if(!$Root){$Root=Split-Path -Parent $PSScriptRoot}
$ErrorActionPreference='Stop'
. (Join-Path $Root 'engine\Windows.ps1')
$dir=Join-Path ([IO.Path]::GetTempPath()) ('LeafVein 助手 '+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($dir)
$marker=Join-Path $dir 'marker'
$scriptFile=Join-Path $dir 'noop.cjs'
$out=Join-Path $dir 'skin.log'
$err=Join-Path $dir 'error.log'
$stale="$out.bootstrap-result.json"
$preferences='{"mode":"off","sound":false}'
function Confirm-Marker($Job,[string]$Status) {
  try {
    if(!$Job.WaitForExit(7000)){throw 'marker timed out'}
    $lines=[IO.File]::ReadAllLines($marker)
    if($lines.Length -ne 1){throw 'duplicate child'}
    $row=$lines[0]|ConvertFrom-Json
    if($Job.LogStatus -cne $Status -or $row.pid -ne $Job.Id -or $row.setup -cne $preferences -or $row.leak){
      throw 'wrong process, log state or first-run preferences'
    }
    if([IO.File]::ReadAllText($stale) -cne 'stale'){throw 'read or replaced a stale bootstrap file'}
  }finally{$Job.Dispose()}
  [IO.File]::Delete($marker)
}
try {
  [IO.File]::WriteAllText($stale,'stale')
  [IO.File]::WriteAllText($scriptFile,@'
const fs=require('node:fs');
const leak=!!process.env.DREAMSKIN_DAEMON_INFO || !!process.env.DREAMSKIN_DAEMON_SPAWN;
const row={pid:process.pid,setup:process.env.LEAFVEIN_FIRST_RUN,leak};
fs.appendFileSync(process.argv[2],JSON.stringify(row)+'\n');
console.log('ready');
console.error('test');
setTimeout(()=>{},650);
'@)
  $opts=@{NodePath=$NodePath;ArgumentList=@($scriptFile,$marker);StdoutPath=$out;StderrPath=$err;FirstRun=$preferences}
  Confirm-Marker (Start-DreamSkinDetachedNodeDaemon @opts) 'OK'
  if([IO.File]::ReadAllText($out).Trim() -cne 'ready' -or [IO.File]::ReadAllText($err).Trim() -cne 'test'){
    throw 'normal logging failed'
  }
  'PASS child identity, first-run fields, stderr/stdout and stale receipt isolation'
  foreach($denied in $out,$err) {
    [IO.File]::WriteAllText($denied,'protected')
    [IO.File]::SetAttributes($denied,[IO.FileAttributes]::ReadOnly)
    try {
      $why=''
      try{$null=Start-DreamSkinDetachedNodeDaemon @opts}catch{$why=$_.Exception.Message}
      if($why -notmatch 'LV-I-BOOT (EPERM|EACCES)' -or $why.Contains($dir) -or [IO.File]::Exists($marker)){
        throw "unreported denial or launched without required logs: $why"
      }
      $code=$Matches[1]
      Confirm-Marker (Start-DreamSkinDetachedNodeDaemon @opts -OptionalLogs) $code
      if([IO.File]::ReadAllText($denied) -cne 'protected'){throw 'overwrote protected data'}
      "PASS $([IO.Path]::GetFileName($denied)) $code preserves the denial and starts just one optional-log marker"
    } finally {[IO.File]::SetAttributes($denied,[IO.FileAttributes]::Normal)}
  }
  $opts.StdoutPath=Join-Path $dir 'missing\out'
  $msg=''
  try{$null=Start-DreamSkinDetachedNodeDaemon @opts -OptionalLogs}catch{$msg=$_.Exception.Message}
  if($msg -notmatch 'LV-I-BOOT ENOENT' -or $msg.Contains($dir) -or [IO.File]::Exists($marker)){throw 'unexpected fallback'}
  'PASS missing parent is not treated as denied logging'
  & {
    function Invoke-DreamSkinDaemonBootstrap {
      [pscustomobject]@{ExitCode=1;Output='{"pid":123,"error":"private path"}'}
    }
    $msg=''
    try{$null=Start-DreamSkinDetachedNodeDaemon @opts -OptionalLogs}catch{$msg=$_.Exception.Message}
    if($msg -notmatch 'LV-I-BOOT UNKNOWN' -or $msg -match 'private'){throw 'untrusted text escaped'}
    'PASS unknown error text stays private'
  }
} finally {
  foreach($item in $scriptFile,$out,$err,$marker,$stale){[IO.File]::Delete($item)}
  [IO.Directory]::Delete($dir)
}
