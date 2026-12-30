#Requires -Version 5.1
# Inspect a disposable copy in an isolated process. Never invoke the tray's
# Main, a real launcher, a desktop script or any client process.
param([Parameter(Mandatory)][string]$Exe)
$ErrorActionPreference='Stop'
$inputFile=(Get-Item -LiteralPath $Exe).FullName
$inspectTray={
param([string]$file)
$ErrorActionPreference='Stop'
$assembly=[Reflection.Assembly]::LoadFile($file)
$type=$assembly.GetType('LeafVein.LeafTray',$true)
$parse=$type.GetMethod('Parse',[Reflection.BindingFlags]'NonPublic,Static')
$matchesOwner=$type.GetMethod('MatchesOwner',[Reflection.BindingFlags]'NonPublic,Instance')
$startInfo=$type.GetMethod('StartInfo',[Reflection.BindingFlags]'NonPublic,Instance')
function Assert-Tray($condition,$message){
  if(!$condition){throw "FAILED $message"}
  Write-Output "PASS $message"
}
function Read-TrayKey([string[]]$Values){
  $parameters=[object[]]::new(1)
  $parameters[0]=$Values
  $parse.Invoke($null,$parameters)
}
$stamp=[long]'134000000000000001'
$key="4321-$stamp"
$tray=Read-TrayKey -Values @($key)
Assert-Tray ($null -ne $tray) 'canonical PID and UTC FILETIME accepted'
Assert-Tray ($null -eq (Read-TrayKey -Values @())) 'missing argument refused'
Assert-Tray ($null -eq (Read-TrayKey -Values @($key,'Restore'))) 'extra argument refused'
Assert-Tray ($null -eq (Read-TrayKey -Values @($key,'C:\fixture\Other.exe'))) 'caller-supplied target refused'
foreach($option in '--wake-owner','--restore-owner'){
  Assert-Tray ($null -eq (Read-TrayKey -Values @($option,$key))) 'launcher arguments cannot select a tray action'
}
$invalid=@('',"0-$stamp",'4321-0',"04321-$stamp","4321-0$stamp","+$key"," $key","$key ",
  "$key`n",'4321-1-2',"2147483648-$stamp",'4321-9223372036854775808',
  '4321-1.5',"$key -Action Restore",'4321-1;exit','4321-1"')
foreach($value in $invalid){
  if($null -ne (Read-TrayKey -Values @($value))){throw 'Malformed owner key accepted.'}
}
Assert-Tray $true 'malformed, overflowing and noncanonical keys refused'
function Test-TrayOwner([int]$Id=4321,[long]$Time=$stamp,[string]$Name='ChatGPT',[int]$Session=7){
  $matchesOwner.Invoke($tray,[object[]]@($Id,$Time,$Name,$Session,7))
}
Assert-Tray (Test-TrayOwner) 'matching client lifetime and session accepted'
Assert-Tray (Test-TrayOwner -Name 'CHATGPT') 'Windows process name comparison is case insensitive'
Assert-Tray (!(Test-TrayOwner -Id 4322)) 'different PID refused'
Assert-Tray (!(Test-TrayOwner -Time ($stamp+1))) 'reused PID with changed FILETIME refused'
Assert-Tray (!(Test-TrayOwner -Name 'ChatGPT.Helper')) 'different process refused'
Assert-Tray (!(Test-TrayOwner -Session 8)) 'different Windows session refused'
$folder=[IO.Path]::GetDirectoryName($file)
$entry=[IO.Path]::Combine($folder,'Desktop.ps1')
$systemHost=[IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell\v1.0\powershell.exe')
$root=[IO.Path]::GetDirectoryName($folder)
$launcher=Join-Path $root 'LeafVein.exe'
$tools=Join-Path $root 'tools'
$runtime=Join-Path $root 'runtime'
function Assert-TrayRefusal([string]$message){
  foreach($restore in $false,$true){
    $refused=$false
    try{$null=$startInfo.Invoke($tray,[object[]]@($restore))}
    catch{$refused=$_.Exception.GetBaseException() -is [IO.IOException]}
    if(!$refused){throw "FAILED $message (restore=$restore)"}
  }
  Write-Output "PASS $message"
}
[IO.File]::WriteAllText($entry,'# inert desktop fixture')
[IO.File]::WriteAllText((Join-Path $folder 'LeafVein.exe'),'wrong location')
Assert-TrayRefusal 'desktop script and adjacent decoy do not establish a source tree'
[IO.File]::WriteAllText((Join-Path $folder 'LeafTray.cs'),'// source fixture')
Assert-TrayRefusal 'a single source marker is insufficient'
$linkedTools=Join-Path $root 'linked-tools'
[void][IO.Directory]::CreateDirectory($linkedTools)
[IO.File]::WriteAllText((Join-Path $linkedTools 'build-tray.ps1'),'# build fixture')
$null=New-Item -ItemType Junction -Path $tools -Target $linkedTools
try{
  Assert-TrayRefusal 'a junction in the source marker path is refused'
}finally{
  if((Get-Item -LiteralPath $tools -Force).LinkType -ne 'Junction'){throw 'Unexpected fixture link'}
  [IO.Directory]::Delete($tools)
}
[void][IO.Directory]::CreateDirectory($tools)
[IO.File]::WriteAllText((Join-Path $tools 'build-tray.ps1'),'# build fixture')
[void][IO.Directory]::CreateDirectory($runtime)
Assert-TrayRefusal 'missing package launcher cannot fall back even with source markers'
[IO.Directory]::Delete($runtime)
foreach($restore in $false,$true){
  $action=if($restore){'Restore'}else{'Open'}
  $info=$startInfo.Invoke($tray,[object[]]@($restore))
  $expected='-NoLogo -NoProfile -STA -WindowStyle Hidden -File "'+$entry+'" -Action '+$action+' -ExpectedOwner '+$key
  Assert-Tray ($info.FileName -ieq $systemHost -and $info.WorkingDirectory -ieq $folder -and
    $info.Arguments -ceq $expected -and !$info.UseShellExecute -and $info.CreateNoWindow -and
    $info.WindowStyle -eq [Diagnostics.ProcessWindowStyle]::Hidden) "$action uses only the fixed desktop entry and original owner"
  Assert-Tray (!$info.EnvironmentVariables.ContainsKey('PSModulePath') -and
    !$info.EnvironmentVariables.ContainsKey('NODE_OPTIONS')) "$action removes inherited module and Node options"
}
[void][IO.Directory]::CreateDirectory($launcher)
Assert-TrayRefusal 'a directory named LeafVein.exe is refused'
[IO.Directory]::Delete($launcher)

# Compile an inert receiver in the owned directory. Only this fixture may run.
$receiver=Join-Path $root 'Receiver.cs'
[IO.File]::WriteAllText($receiver,@'
using System;
internal static class Receiver {
    static int Main(string[] args) {
        if (args.Length != 2) return 1;
        Console.Write(String.Join("\n", args));
        return 0;
    }
}
'@)
$compiler=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $compiler /nologo /target:exe /platform:x64 /langversion:5 "/out:$launcher" $receiver
if($LASTEXITCODE -ne 0 -or ![IO.File]::Exists($launcher)){throw 'Tray receiver fixture did not compile'}
[void][IO.Directory]::CreateDirectory($runtime)
foreach($restore in $false,$true){
  $option=if($restore){'--restore-owner'}else{'--wake-owner'}
  if($restore){[IO.File]::Delete($entry)}
  $info=$startInfo.Invoke($tray,[object[]]@($restore))
  Assert-Tray ($info.FileName -ieq $launcher -and $info.WorkingDirectory -ieq $root -and
    $info.Arguments -ceq "$option $key" -and !$info.UseShellExecute -and $info.CreateNoWindow -and
    $info.WindowStyle -eq [Diagnostics.ProcessWindowStyle]::Hidden) "$option uses only the fixed parent launcher and original owner"
  Assert-Tray (!$info.EnvironmentVariables.ContainsKey('PSModulePath') -and
    !$info.EnvironmentVariables.ContainsKey('NODE_OPTIONS')) "$option removes inherited module and Node options"
  $info.RedirectStandardOutput=$true
  $process=[Diagnostics.Process]::Start($info)
  try{
    if(!$process.WaitForExit(8000)){
      $process.Kill()
      throw 'Synthetic tray receiver timed out'
    }
    Assert-Tray ($process.ExitCode -eq 0 -and $process.StandardOutput.ReadToEnd() -ceq "$option`n$key") "$option receiver gets exactly two arguments"
  }finally{$process.Dispose()}
}
[IO.File]::Delete($launcher)
[IO.Directory]::Delete($runtime)
[IO.File]::WriteAllText($entry,'# inert desktop fixture')
Assert-TrayRefusal 'an active packaged tray cannot downgrade after launcher removal'
}

# Loading the assembly in a separate job releases its file lock before cleanup.
$base=[IO.DirectoryInfo]::new([IO.Path]::GetTempPath())
for($dir=$base;$null -ne $dir;$dir=$dir.Parent){
  if($dir.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked scratch directory refused'}
}
$work=Join-Path $base.FullName ('LeafVein Tray '+[Guid]::NewGuid().ToString('N'))
if(Test-Path -LiteralPath $work){throw 'Tray fixture directory already exists'}
$engine=Join-Path $work 'engine'
$copy=Join-Path $engine 'LeafVein.Tray.exe'
$job=$null
try{
  [void][IO.Directory]::CreateDirectory($engine)
  [IO.File]::Copy($inputFile,$copy,$false)
  $job=Start-Job -ScriptBlock $inspectTray -ArgumentList $copy
  if(!(Wait-Job -Job $job -Timeout 45)){throw 'Isolated tray fixture timed out'}
  Receive-Job -Job $job -ErrorAction Stop
  if($job.State -ne 'Completed'){throw 'Isolated tray fixture failed'}
}finally{
  if($job){Remove-Job -Job $job -Force}
  if([IO.Directory]::Exists($work)){
    $owned=Get-Item -LiteralPath $work -Force
    if(!$owned.PSIsContainer -or $owned.FullName -cne $work -or
       ($owned.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected tray fixture directory'}
    [IO.Directory]::Delete($work,$true)
  }
}
