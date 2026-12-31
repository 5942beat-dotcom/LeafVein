# Run with the package runtime on an isolated desktop. Only an inert local
# window can be spawned. No genuine app, store lookup, user profile or port.
# -TrayClose models close-to-hide in WinForms. It cannot verify Electron's
# tray policy, real conversation persistence or foreground focus on a user desktop.
param([Parameter(Mandatory)][string]$Package,[string]$Scripts="$Package\engine\scripts",[switch]$Writable,
  [switch]$DenyLog,[switch]$LateLog,[switch]$DenyStatus,[switch]$LateStatus,[switch]$ActiveLog,[switch]$Alias,[switch]$NoIdentity,[switch]$Limited,[switch]$SpawnFailure,[switch]$Login,[switch]$Unsaved,
  [ValidateSet('release','replacement','readonly')][string]$StatusCase,
  [ValidateSet('release','replacement','readonly','busy')][string]$RequestCase,
  [ValidateSet('clean','timeout','init','unknown','nonzero','watch','launch','id','app','watcher','alias','relay','failed','malformed')][string]$ExitCase,
  [switch]$TrayClose)
$ErrorActionPreference='Stop'
if($RequestCase -and ($StatusCase -or $TrayClose -or $ExitCase -or $DenyStatus -or $LateStatus -or
    $NoIdentity -or $SpawnFailure -or $Login -or $Unsaved)){throw 'conflicting request fixture modes'}
if($TrayClose -and ($StatusCase -or $ExitCase -or $DenyStatus -or $LateStatus -or $NoIdentity -or
    $SpawnFailure -or $Login -or $Unsaved)){throw 'conflicting tray close fixture modes'}
if($StatusCase -and ($Writable -or $ExitCase -or $DenyStatus -or $LateStatus -or $DenyLog -or $LateLog -or
    $ActiveLog -or $NoIdentity -or $SpawnFailure -or $Login -or $Unsaved)){throw 'conflicting relay status fixture modes'}
# Exercise clean shutdown with and without -Writable. File replacement cases
# require the direct transport. The relay uses the authenticated pipe only.
if($ExitCase){
  $ExitCase=$ExitCase.ToLowerInvariant()
  if($DenyStatus -or $LateStatus -or $ActiveLog -or $NoIdentity -or $SpawnFailure -or $Login -or $Unsaved){throw 'conflicting exit fixture modes'}
  if(!$Writable -and $ExitCase -notin 'clean','timeout','init','unknown','nonzero','watch'){throw 'file replacement requires -Writable'}
}
$source=Split-Path -Parent $PSScriptRoot
$marker="LV"+[guid]::NewGuid().ToString('N').Substring(0,12)
$box=Join-Path ([IO.Path]::GetTempPath()) $marker
$entry="$box\engine\scripts"
. "$source\tests\relay-cleanup.ps1"
$null=New-Item -ItemType Directory -Path $box -ErrorAction Stop
$captures=@()
$finished=$false
$rootHandle=[LeafVein.Tests.VerificationFiles]::Lock($box,$true,$false)
try {
  $identity=[LeafVein.Tests.VerificationFiles]::Identity($rootHandle,$box,$true)
  [void][IO.Directory]::CreateDirectory($entry)
  [void][IO.Directory]::CreateDirectory("$box\runtime")
  $compiler="$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  $wpf=Join-Path (Split-Path $compiler) 'WPF'
  . "$PSScriptRoot\test-shortcut.ps1"
  $processes=Use-LeafFixtureWindowClass ([IO.File]::ReadAllText("$source\tools\WorkspaceProcesses.cs"))
  $filter="Name = 'ChatGPT.exe'"
  if($processes.Split([string[]]@($filter),[StringSplitOptions]::None).Length -ne 2){throw 'check process selector'}
  [IO.File]::WriteAllText("$box\processes.cs",$processes.Replace($filter,"Name = '$marker.exe'"))
  $opts=@('/nologo','/target:exe','/platform:x64','/codepage:65001','/main:LeafVein.Probe','/nowarn:0649',
    '/r:System.IO.Compression.dll','/r:System.Xaml.dll','/r:System.Web.Extensions.dll','/r:System.Management.dll',
    "/r:$wpf\WindowsBase.dll","/r:$wpf\PresentationCore.dll","/r:$wpf\PresentationFramework.dll","/r:$wpf\UIAutomationTypes.dll",
    "/out:$box\Probe.exe","$source\tools\Launcher.cs","$source\tools\FirstRun.cs","$source\tools\WorkspaceEntry.cs",
    "$box\processes.cs","$PSScriptRoot\WorkspaceRelayFixture.cs")
  & $compiler @opts
  if($LASTEXITCODE){throw 'compile failed'}
  [IO.File]::Copy("$box\Probe.exe","$box\$marker.exe")
  [IO.File]::Copy("$Package\runtime\node.exe","$box\runtime\node.exe")
  foreach($file in 'workspace-session.mjs','workspace-control.mjs','workspace-pipe.mjs'){[IO.File]::Copy("$Scripts\$file","$entry\$file")}
  # Install the offline doubles before importing the unchanged entry logic.
  $guard=@'
import fs from 'node:fs/promises';
import cp from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {PassThrough} from 'node:stream';
const baseFolder=process.env.LOCALAPPDATA;
await fs.writeFile(baseFolder+'\\fixture.pid',String(process.pid),{flag:'wx'});
const expectAlias=!!await fs.stat(baseFolder+'\\alias').catch(()=>null);
const realSpawn=cp.spawn,throwSpawn=!!await fs.stat(process.env.LOCALAPPDATA+'\\spawnFailure').catch(()=>null);
let spawned=false;
cp.spawn=(app,args,options)=>{
  if (spawned) throw Error('second fixture launch');
  const base=process.env.LOCALAPPDATA,client='Q:\\WindowsApps\\OpenAI.Codex_0.0.0.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe';
  const via=base+'\\Microsoft\\WindowsApps\\chatgpt-desktop.exe';
  if ((expectAlias?(app!==via || options.argv0!==client):app!==client) ||
      String(args)!=='--remote-debugging-pipe') throw Error('unexpected launch');
  if (throwSpawn) throw Object.assign(Error('denied'),{code:'ENOENT'});
  const name=base.split('\\').pop();
  if(!/^LV[a-f0-9]{12}$/.test(name)) throw Error('test root');
  spawned=true;
  const child=realSpawn(base+'\\'+name+'.exe',args,{argv0:client,cwd:base,stdio:'ignore'});
  const input=child.stdio[3]=new PassThrough(), output=child.stdio[4]=new PassThrough();
  input.on('data',frame=>{
    const {id,method}=JSON.parse(frame.toString().slice(0,-1));
    if(method!=='Browser.getVersion')throw Error('unexpected request');
    output.write(JSON.stringify({id,result:{protocolVersion:'1.3'}})+'\0');
  });
  return child;
};
const deny=async()=>{throw Object.assign(Error('test Node-only denial'),{code:'EPERM'});};
const original=fs.open;
if (!await fs.stat(process.env.LOCALAPPDATA+'\\writable').catch(()=>null)){
  fs.open=(file,flags)=>flags==='r'?original(file,flags):deny();
  fs.rename=fs.writeFile=fs.rm=fs.mkdir=deny;
}
syncBuiltinESMExports();
'@
  [IO.File]::WriteAllText("$entry\workspace-entry.mjs",$guard+[Environment]::NewLine+[IO.File]::ReadAllText("$Scripts\workspace-entry.mjs"))
  [IO.File]::WriteAllText("$entry\injector.mjs",@'
if(process.argv.includes('--check-payload'))console.log('{"pass":true,"themeId":"leafvein","safeCssStatus":"validated"}');
export async function runWatch(options,{pipe,readControl,progress}) {
  const sessions=new Map([['marker',{evaluate:async()=>true}]]);
  const {stat}=await import('node:fs/promises');
  const has=key=>stat(process.env.LOCALAPPDATA+'\\'+key).then(()=>true,()=>false);
  if(await has('exit.case')) {
    const {readFile,writeFile}=await import('node:fs/promises');
    const base=process.env.LOCALAPPDATA;
    const scenario=await readFile(base+'\\exit.case','utf8');
    // Keep the initial receipt pending. The inert child closes itself after
    // observing it, so the real workspaceExited and finish paths run.
    while(!pipe.closed) await new Promise(resolve=>setTimeout(resolve,20));
    if(scenario==='watch') throw Error('fixture watch failure');
    if(scenario==='timeout') process.stderr.write('LV-W-TIMEOUT\n');
    else if(scenario==='init') process.stderr.write('LV-W-INIT\n');
    else if(scenario==='unknown') process.stderr.write('untrusted fixture detail\n');
    else if(scenario==='nonzero') process.exitCode=1;
    else if(scenario!=='clean') {
      // Replace the pending receipt before finish. The real closing writer
      // must preserve a replacement, even when it claims a clean shutdown.
      const file=base+'\\LeafVein\\workspace-v1\\status.json';
      const receipt=JSON.parse(await readFile(file,'utf8'));
      receipt.state=scenario==='failed'?'failed':'exited';
      if(scenario==='launch'||scenario==='id') receipt[scenario]='0'.repeat(32);
      else if(scenario==='app'||scenario==='watcher') receipt[scenario]++;
      else if(scenario==='alias') receipt.alias=!receipt.alias;
      else if(scenario==='relay') receipt.relay=true;
      await writeFile(file,scenario==='malformed'?'{':JSON.stringify(receipt));
    }
    return;
  }
  // Do not report the synthetic view ready before the marker's Shown event.
  if(await has('trayClose')){
    for(let attempt=0;!await has('window.id');++attempt){
      if(pipe.closed || attempt>=100)throw Error('marker did not show');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
  }
  const signIn=await has('login'),unsaved=await has('unsaved');
  while(!pipe.closed) {
    const current=await readControl();
    if(signIn&&!current.id)await progress(new Map(),null,false,true);
    else await progress(sessions,'fixture',unsaved,false,async () => {
      const {readFile}=await import('node:fs/promises');
      const shown=process.env.LOCALAPPDATA+'\\shown.id';
      for(let n=0;n<40 && !pipe.closed;n++){
        if(await readFile(shown,'utf8').catch(()=>null)===current.id)return true;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      return false;
    });
    await new Promise(resolve=>setTimeout(resolve,60));
  }
}
'@)
  if($Writable){[IO.File]::WriteAllText("$box\writable","direct")}
  foreach($flag in 'denyLog','lateLog','activeLog','lateStatus','denyStatus','alias','noIdentity','limited','spawnFailure','login','unsaved','trayClose'){
    if((Get-Variable -Name $flag -ValueOnly)){[IO.File]::WriteAllText("$box\$flag","fixture")}
  }
  if($ExitCase){[IO.File]::WriteAllText("$box\exit.case",$ExitCase)}
  if($RequestCase){[IO.File]::WriteAllText("$box\request.case",$RequestCase.ToLowerInvariant())}
  if($StatusCase){[IO.File]::WriteAllText("$box\status.case",$StatusCase.ToLowerInvariant())}
  if($TrayClose){
    New-LeafFixtureShortcut "$box\Probe.exe"
  }
  $actions=if($ExitCase -or $DenyStatus -or $LateStatus -or $NoIdentity -or $SpawnFailure){@('start')}else{@('start','reopen')}
  # A watcher may inherit the first probe's output pipe. Wait on each
  # probe itself; drain its captured output only after the reopen check.
  foreach($action in $actions){
    $info=[Diagnostics.ProcessStartInfo]::new("$box\Probe.exe",$action)
    $info.UseShellExecute=$false
    $info.CreateNoWindow=$true
    $info.RedirectStandardOutput=$info.RedirectStandardError=$true
    $probe=[Diagnostics.Process]::Start($info)
    try {
      $captures+=@($probe.StandardOutput.ReadToEndAsync(),$probe.StandardError.ReadToEndAsync())
      if(!$probe.WaitForExit(45000)){throw "relay $action timed out"}
      if($probe.ExitCode){throw "relay $action failed"}
    } finally { $probe.Dispose() }
  }
  Wait-RelayExit $box $marker -RequirePid:(!$DenyStatus)
  $finished=$true
} finally {
  try {
    if([IO.File]::Exists("$box\$marker.exe") -and ![IO.File]::Exists("$box\done")){
      [IO.File]::Open("$box\done",'CreateNew','Write','None').Dispose()
    }
    foreach($capture in $captures){
      if(!$capture.Wait(2000)){throw 'Fixture output still open'}
      if($capture.Result){$capture.Result.TrimEnd() -split '\r?\n'}
    }
  } catch {
    if($finished){throw}
    Write-Warning $_.Exception.Message
  } finally { $rootHandle.Dispose() }
}
# Only a fully successful test reaches this point. A PowerShell exception can
# leave LASTEXITCODE at zero even though the test never finished.
try { Remove-RelayFixture $box $marker $identity -TrayClose:$TrayClose }
catch {
  $cause=$_.Exception.GetBaseException()
  if($cause -isnot [ComponentModel.Win32Exception]){throw}
  throw "Relay cleanup failed in $box (Win32 $($cause.NativeErrorCode)): $($cause.Message)"
}
