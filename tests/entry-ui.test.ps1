# Test the real CMD entry points in a folder with only a marker launcher.
param([string]$Root=(Split-Path -Parent $PSScriptRoot),[string]$Scratch=[IO.Path]::GetTempPath())
$ErrorActionPreference='Stop'
$base=[IO.Path]::GetFullPath($Scratch)
$testDir=Join-Path $base ('叶脉 启动测试 '+[Guid]::NewGuid().ToString('N'))
$eng=Join-Path $testDir 'engine'
[void][IO.Directory]::CreateDirectory($eng)
function Run-Entry([ValidateSet('Start','Settings')]$Name,$Expected){
  $info=[Diagnostics.ProcessStartInfo]::new((Join-Path ([Environment]::SystemDirectory) 'cmd.exe'),"/d /c $Name.cmd")
  $info.WorkingDirectory=$testDir
  $info.UseShellExecute=$false
  $info.CreateNoWindow=$true
  $info.RedirectStandardInput=$true
  $info.RedirectStandardOutput=$true
  $info.RedirectStandardError=$true
  $process=[Diagnostics.Process]::Start($info)
  try{
    $process.StandardInput.Close()
    $stdout=$process.StandardOutput.ReadToEndAsync()
    $stderr=$process.StandardError.ReadToEndAsync()
    if(!$process.WaitForExit(12000)){throw "Timeout $Name"}
    if($process.ExitCode -ne $Expected){throw "$Name expected $Expected got $($process.ExitCode) $($stderr.Result)"}
    return $stdout.Result
  }finally{$process.Dispose()}
}
try{
  foreach($name in 'Start','Settings'){
    [IO.File]::Copy("$Root\$name.cmd","$testDir\$name.cmd")
    $output=Run-Entry $name 1
    if($output -notmatch 'ZIP' -or !$output.Contains("$name.cmd")){throw "No extraction guidance $output"}
    "PASS incomplete $name points back to extraction"
  }
  if([IO.File]::Exists("$Root\LeafVein.exe")){
    # Exercise both release CMD files against an inert native marker. No client.
    $code=@'
using System;
using System.IO;
class Probe {
  static int Main(string[] args) {
    File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"native.txt"),String.Join(" ",args));
    return 0;
  }
}
'@
    $cs="$testDir\marker.cs"
    [IO.File]::WriteAllText($cs,$code)
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo "/out:$testDir\LeafVein.exe" $cs
    if($LASTEXITCODE){throw 'fixture compiler failed'}
    foreach($name in 'Start','Settings'){
      $null=Run-Entry $name 0
      $expected=if($name -eq 'Settings'){'--settings'}else{''}
      if([IO.File]::ReadAllText("$testDir\native.txt") -cne $expected){throw "Unexpected arguments $name"}
      "PASS $name invokes local executable with exactly the allowed arguments"
    }
    return
  }
  [IO.File]::Copy("$Root\engine\Desktop.ps1","$eng\Desktop.ps1")
  foreach($name in 'Welcome.ps1','Rhine.xaml','Windows.ps1'){[IO.File]::WriteAllText("$eng\$name",'fixture')}
  $launch='param([string]$Action)
[IO.File]::WriteAllText("$PSScriptRoot\action.txt",$Action)
if([IO.File]::Exists("$PSScriptRoot\fail")){throw "当前会话中已有 ChatGPT 主实例。"}'
  $notice='function Show-LeafNotice($Heading,$Text,$Kind){
  [IO.File]::AppendAllText("$PSScriptRoot\diagnostic.txt","$Kind $Heading $Text")
}'
  [IO.File]::WriteAllText("$eng\LeafVein.ps1",$launch,[Text.Encoding]::UTF8)
  [IO.File]::WriteAllText("$eng\Rhine.ps1",$notice,[Text.Encoding]::UTF8)
  # A packaged Start.cmd with all script fixtures present but no EXE must
  # stop. Do not put the real launcher or a client inside this fixture.
  $routes='Start','Settings'
  if([IO.File]::Exists("$Root\LeafVein.exe")){
    $null=Run-Entry Start 1
    if([IO.File]::Exists("$eng\action.txt")){throw 'Missing launcher ran the script'}
    'PASS missing portable launcher never runs Desktop.ps1'
    $routes=@('Settings')
  }
  foreach($name in $routes){
    $expected=if($name -eq 'Start'){'Open'}else{'Settings'}
    $null=Run-Entry $name 0
    if([IO.File]::ReadAllText("$eng\action.txt") -cne $expected){throw "Unexpected routing $name"}
    "PASS $name routes to $expected"
  }
  [IO.File]::WriteAllText("$eng\fail",'fixture')
  $null=Run-Entry $routes[0] 2
  $text=[IO.File]::ReadAllText("$eng\diagnostic.txt")
  if(($text -split 'Error').Count -ne 2 -or !$text.Contains('已有 ChatGPT') -or !$text.Contains('任务栏右下角')){throw "Bad diagnostic $text"}
  'PASS one actionable notice for a running client'
}finally{
  $path=(Get-Item -LiteralPath $testDir).FullName
  if([IO.Path]::GetDirectoryName($path) -ine $base.TrimEnd('\') -or $path -ine $testDir){throw 'Unexpected test directory'}
  Remove-Item -LiteralPath $path -Recurse -Force
}
