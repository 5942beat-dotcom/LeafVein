#Requires -Version 5.1
# 仅限 Windows PowerShell 5.1 x64 和私有测试桌面。Package 指向真实解压包。
# 仅复制随包运行时和 watcher 引导。客户端、端口、渲染器和托盘均不接触真实环境。
param([Parameter(Mandatory=$true)][string]$Package,[string]$SourceRoot)
$ErrorActionPreference='Stop'
if($PSVersionTable.PSEdition -ne 'Desktop' -or ![Environment]::Is64BitProcess){throw '需要 Windows PowerShell 5.1 x64'}

function Assert-LocalItem([string]$Path){
  if($Path -notmatch '\A[A-Za-z]:[\\/]'){throw '仅允许本机绝对路径'}
  $full=[IO.Path]::GetFullPath($Path)
  $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($full))
  if($drive.DriveType -ne [IO.DriveType]::Fixed){throw '仅允许本机固定磁盘'}
  for($here=$full;$here;$here=[IO.Path]::GetDirectoryName($here)){
    if(([IO.File]::GetAttributes($here) -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw '拒绝链接或重解析点'}
  }
}
function Assert-PlainTree([string]$Directory){
  foreach($item in [IO.Directory]::GetFileSystemEntries($Directory)){
    $attr=[IO.File]::GetAttributes($item)
    if(($attr -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw '拒绝清理含链接的测试目录'}
    if(($attr -band [IO.FileAttributes]::Directory) -ne 0){Assert-PlainTree $item}
  }
}
function Replace-Unique([string]$Text,[string]$Before,[string]$After){
  $ordinal=[StringComparison]::Ordinal
  $first=$Text.IndexOf($Before,$ordinal)
  if($first -lt 0 -or $first -ne $Text.LastIndexOf($Before,$ordinal) -or $Text.Contains($After)){
    throw "进程选择条件已变化，停止编译 $Before"
  }
  $changed=$Text.Replace($Before,$After)
  if($changed.Contains($Before) -or !$changed.Contains($After) -or
     $changed.IndexOf($After,$ordinal) -ne $changed.LastIndexOf($After,$ordinal)){
    throw "进程选择条件替换失败 $Before"
  }
  return $changed
}
function Invoke-FixtureProgram([string]$File,[string[]]$Options,[string]$LocalDir,[int]$Timeout){
  $info=[Diagnostics.ProcessStartInfo]::new()
  $info.FileName=$File
  $info.WorkingDirectory=$box
  $info.UseShellExecute=$false
  $info.Arguments=($Options | ForEach-Object {'"'+$_+'"'}) -join ' '
  $info.EnvironmentVariables.Clear()
  $info.EnvironmentVariables['SystemRoot']=$windows
  $info.EnvironmentVariables['WINDIR']=$windows
  foreach($key in 'TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOME'){$info.EnvironmentVariables[$key]=$LocalDir}
  $process=[Diagnostics.Process]::Start($info)
  try {
    if(!$process.WaitForExit($Timeout)){throw '合成测试进程超时'}
    return $process.ExitCode
  } finally {$process.Dispose()}
}

$source=if($SourceRoot){(Get-Item -LiteralPath $SourceRoot).FullName}else{Split-Path -Parent $PSScriptRoot}
$windows=[IO.Path]::GetDirectoryName([Environment]::SystemDirectory)
$compiler="$windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if(![IO.Path]::IsPathRooted($Package)){$Package=[IO.Path]::Combine($PWD.ProviderPath,$Package)}
Assert-LocalItem $Package
$Package=[IO.Path]::GetFullPath($Package)
$node=[IO.Path]::Combine($Package,'runtime\node.exe')
$bootstrap=[IO.Path]::Combine($Package,'engine\scripts\watch-bootstrap.cjs')
foreach($file in $node,$bootstrap,$compiler){
  Assert-LocalItem $file
  if(![IO.File]::Exists($file)){throw '缺少随包运行时、引导脚本或 Framework 编译器'}
}
$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
Assert-LocalItem $temp
$marker='LVI'+[guid]::NewGuid().ToString('N')
$box=[IO.Path]::Combine($temp,$marker)
$entry="$box\engine\scripts"
$probe="$box\app\Probe.exe"
. "$PSScriptRoot\test-shortcut.ps1"
$processes=Use-LeafFixtureWindowClass ([IO.File]::ReadAllText("$source\tools\WorkspaceProcesses.cs"))
# 三处必须各命中一次。保留原有的会话、PID、映像、命令行和创建时间核验。
$processes=Replace-Unique $processes "Name = 'ChatGPT.exe'" "Name = '$marker.exe'"
$processes=Replace-Unique $processes '@"\app\ChatGPT.exe"' ('@"\app\'+$marker+'.exe"')
$processes=Replace-Unique $processes '@"(?:\A|[\\/])ChatGPT\.exe\z"' ('@"(?:\A|[\\/])'+$marker+'\.exe\z"')
if($processes -match 'ChatGPT\\?\.exe'){throw '仍存在真实客户端映像选择条件'}
# 仅在夹具编译副本中注入命令行读数，保留真实的进程查询和身份校验。
$processes=Replace-Unique $processes 'string command = row["CommandLine"] as string;' 'string command = IsolatedWindowFixture.ReadCommand(app, row["CommandLine"] as string);'

$canRemove=$true
$caseDir=$null
if([IO.Directory]::Exists($box) -or [IO.File]::Exists($box)){throw '测试目录已存在'}
[void](New-Item -ItemType Directory -Path $box -ErrorAction Stop)
Assert-LocalItem $box
[IO.File]::WriteAllText("$box\fixture.id",$marker)
try {
  foreach($folder in $entry,"$box\app","$box\runtime"){[void][IO.Directory]::CreateDirectory($folder)}
  [IO.File]::WriteAllText("$box\processes.cs",$processes)
  [IO.File]::Copy($node,"$box\runtime\node.exe")
  [IO.File]::Copy($bootstrap,"$entry\watch-bootstrap.cjs")
  # 合成模块只接受真实引导和 IsolatedEntry 生成的参数，不创建任何网络连接。
  [IO.File]::WriteAllText("$entry\injector.mjs",@'
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
const local=process.env.LOCALAPPDATA;
const root=path.dirname(local), id=path.basename(root);
assert.match(id,/^LVI[0-9a-f]{32}$/);
assert.ok(['active case','login case'].includes(path.basename(local)));
assert.equal(fs.readFileSync(path.join(root,'fixture.id'),'utf8'),id);
assert.equal(process.execPath.toLowerCase(),path.join(root,'runtime','node.exe').toLowerCase());
assert.equal(process.argv[1].toLowerCase(),path.join(root,'engine','scripts','injector.mjs').toLowerCase());
const file=name=>path.join(local,name);
const home=file('LeafVein');
const common=['--port','9437','--browser-id',id,'--theme-dir',path.join(home,'active')];
const args=process.argv.slice(2);
if(args[0]==='--watch'){
  assert.deepEqual(args,['--watch',...common,'--cold-opening']);
  assert.equal(process.env.LEAFVEIN_LOG_DIR,undefined);
  assert.equal(process.env.LEAFVEIN_USAGE_CLI,undefined);
  fs.writeFileSync(file('watcher.pid'),String(process.pid),{flag:'wx'});
  fs.writeFileSync(file('watcher.ready'),'ready',{flag:'wx'});
  const deadline=Date.now()+90000;
  while(!fs.existsSync(file('stop'))){
    if(Date.now()>=deadline)throw Error('watcher lifetime exceeded');
    await delay(50);
  }
}else{
  const cold=!fs.existsSync(file('verified'));
  const hidden=fs.existsSync(file('hidden'));
  assert.deepEqual(args,['--verify','--verify-meter','off',...common,'--timeout-ms',cold?'42000':'12000',
    ...(hidden?['--from-tray']:[])]);
  const state=JSON.parse(fs.readFileSync(path.join(home,'running.json'),'utf8'));
  assert.equal(state.browserId,id);
  assert.equal(state.port,9437);
  assert.equal(state.profilePath,path.join(home,'profile'));
  assert.equal(state.meter,false);
  if(hidden){
    fs.writeFileSync(file('show-request'),id,{flag:'wx'});
    for(let i=0;!fs.existsSync(file('draft-intact'));i++){
      if(i>=80)throw Error('form did not show');
      await delay(50);
    }
  }
  const pending=fs.existsSync(file('pending'));
  fs.appendFileSync(file('verified'),pending?'pending\n':'active\n');
  const report={mode:'verify',port:9437,targets:[]};
  if(pending){
    report.pending='onboarding';
    process.exitCode=2;
  }else{
    report.targets.push({result:{pass:true,installed:true,version:'1.10.2',expectedVersion:'1.10.2',
      revision:'00112233445566778899',expectedRevision:'00112233445566778899',
      themeId:'leafvein',stylePresent:true,mediaType:'image',readiness:{windowPass:true,
      structurePass:true,viewportPass:true,documentPass:true}}});
  }
  process.stdout.write(JSON.stringify(report));
}
'@)
  $opts=@('/nologo','/noconfig','/target:exe','/platform:x64','/langversion:5','/codepage:65001',
    '/main:LeafVein.IsolatedWindowFixture','/r:System.dll','/r:System.Core.dll','/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll','/r:System.Management.dll','/r:System.Web.Extensions.dll',
    "/out:$probe","$source\tools\IsolatedEntry.cs","$box\processes.cs","$PSScriptRoot\IsolatedWindowFixture.cs")
  $code=Invoke-FixtureProgram $compiler $opts $box 60000
  if($code -ne 0 -or ![IO.File]::Exists($probe)){throw '合成测试编译失败'}
  [IO.File]::Copy($probe,"$box\app\$marker.exe")
  New-LeafFixtureShortcut $probe
  foreach($scenario in 'active case','login case'){
    $caseDir=[IO.Path]::Combine($box,$scenario)
    [void][IO.Directory]::CreateDirectory($caseDir)
    $canRemove=$false
    $code=Invoke-FixtureProgram $probe @('exercise') $caseDir 150000
    $canRemove=[IO.File]::Exists("$caseDir\drained") -and [IO.File]::ReadAllText("$caseDir\drained") -ceq $marker
    if(!$canRemove -or $code -ne 0){throw "独立窗口测试失败 $scenario"}
    "PASS $scenario"
  }
} finally {
  if($marker -cnotmatch '\ALVI[0-9a-f]{32}\z' -or [IO.Path]::GetFullPath($box) -cne $box -or
     [IO.Path]::GetDirectoryName($box) -cne $temp -or [IO.Path]::GetFileName($box) -cne $marker){
    throw '测试目录边界不符，拒绝清理'
  }
  Assert-LocalItem $box
  Assert-PlainTree $box
  if([IO.File]::ReadAllText("$box\fixture.id") -cne $marker){throw '测试目录归属不符，拒绝清理'}
  if($canRemove){
    [IO.Directory]::Delete($box,$true)
    if([IO.Directory]::Exists($box)){throw '测试目录未清理'}
  }else{
    if($caseDir -and [IO.Path]::GetDirectoryName($caseDir) -ceq $box -and
       [IO.Path]::GetFileName($caseDir) -cin @('active case','login case') -and ![IO.File]::Exists("$caseDir\stop")){
      [IO.File]::Open("$caseDir\stop",[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read).Dispose()
    }
    Write-Warning "未确认所有合成子进程退出，保留测试目录 $box"
  }
}
