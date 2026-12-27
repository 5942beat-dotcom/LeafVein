# Load the release assembly without calling its interactive Main. Exercise
# first and repeat use in a dedicated test folder, never the real profile.
param([Parameter(Mandatory)][string]$Exe,[string]$Scratch=$env:TEMP,[switch]$Keep)
$ErrorActionPreference='Stop'
$exeFile=Get-Item -LiteralPath $Exe
$scratchDir=Get-Item -LiteralPath $Scratch -Force
if (!$scratchDir.PSIsContainer -or ($scratchDir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
  throw 'Expected a regular scratch directory'
}
$testName='测试 叶脉 '+[Guid]::NewGuid().ToString('N')
$root=Join-Path $scratchDir.FullName $testName
if(Test-Path -LiteralPath $root){throw 'Test folder already exists'}
[void][IO.Directory]::CreateDirectory($root)
Write-Output "TEST_SCRATCH=$root"
$assembly=[Reflection.Assembly]::LoadFile($exeFile.FullName)
$launcher=$assembly.GetType('LeafVein.Launcher',$true)
$prepare=$launcher.GetMethod('Prepare',[Reflection.BindingFlags]'NonPublic,Static')
$info=$launcher.GetMethod('StartInfo',[Reflection.BindingFlags]'NonPublic,Static')
function Assert-LeafPackage($ok,$message){
  if(!$ok){throw "FAILED $message"}
  Write-Output "PASS $message"
}
function Expand-LeafTestPackage {
  $prepare.Invoke($null,[object[]]@([string]$root.PSObject.BaseObject,[Action[int]]{param($p) $script:lastProgress=$p}))
}
function Confirm-LeafRefusal($reason){
  $err=$null
  try { $null=Expand-LeafTestPackage } catch { $err=$_.Exception.GetBaseException() }
  $hint=$err.Message.Contains('全部解压') -and $err.Message.Contains('Start.cmd')
  Assert-LeafPackage ($err -is [IO.IOException] -and $err.Message.Contains('未覆盖') -and $hint) $reason
}
$zip=[IO.Path]::ChangeExtension($exeFile.FullName,'.zip')
$embedded=$assembly.GetManifestResourceStream('LeafVein.zip')
try {
  Assert-LeafPackage ((Get-FileHash -InputStream $embedded).Hash -ceq (Get-FileHash -LiteralPath $zip).Hash) 'embedded ZIP identical to distribution'
}finally{$embedded.Dispose()}
$script:lastProgress=0
$watch=[Diagnostics.Stopwatch]::StartNew()
$folder=Expand-LeafTestPackage
$initial=$watch.ElapsedMilliseconds
$entry=Join-Path $folder 'engine\Desktop.ps1'
Assert-LeafPackage ($lastProgress -eq 100 -and [IO.File]::Exists($entry)) 'complete first preparation'
$product=$exeFile.VersionInfo.ProductVersion
$portable=(Get-Item -LiteralPath (Join-Path $folder 'LeafVein.exe')).VersionInfo
Assert-LeafPackage ($product -and $portable.ProductVersion -ceq $product -and
  ([IO.Path]::GetFileName($folder)).StartsWith("LeafVein-$product-",[StringComparison]::Ordinal)) 'both EXEs report the installed product version'
# The first dialog has to work before any package script can be trusted.
# Inspect real WPF controls without opening windows or reading live preferences.
$resource=$assembly.GetManifestResourceStream('LeafVein.Rhine.xaml')
try{
  Assert-LeafPackage ((Get-FileHash -InputStream $resource).Hash -ceq (Get-FileHash -LiteralPath (Join-Path $folder 'engine\Rhine.xaml')).Hash) 'launcher and package share the same embedded dialog design'
}finally{$resource.Dispose()}
$preparation=$launcher.GetMethod('Preparation',[Reflection.BindingFlags]'NonPublic,Static')
$progress=$launcher.GetMethod('SetProgress',[Reflection.BindingFlags]'NonPublic,Static')
$notice=$launcher.GetMethod('Notice',[Reflection.BindingFlags]'NonPublic,Static')
foreach($dark in $false,$true){
  $window=$preparation.Invoke($null,[object[]]@($dark))
  try{
    $button=$window.FindName('Secondary')
    $bar=$window.FindName('Progress')
    Assert-LeafPackage ($button.IsCancel -and $button.Content -ceq '取消启动' -and $window.FindName('Primary').Visibility -eq 'Collapsed') "preparation offers cancellation only (dark=$dark)"
    foreach($step in 40,90){
      $progress.Invoke($null,[object[]]@($window,$step))
      $label=if($step -lt 90){'解压'}else{'核对'}
      Assert-LeafPackage ($bar.Value -eq $step -and !$bar.IsIndeterminate -and [Windows.Automation.AutomationProperties]::GetName($bar).Contains($label)) "accessible $label stage (dark=$dark)"
    }
  }finally{$window.Close()}
  $sample='模拟错误 <测试> & C:\Test\A B'
  $window=$notice.Invoke($null,[object[]]@('叶脉启动未完成',$sample,$dark))
  try{
    $body=$window.FindName('Body').Children[0].Child
    Assert-LeafPackage ($body.Text -ceq $sample -and $body.IsReadOnly -and $body.TextWrapping -eq 'Wrap' -and $window.FindName('Primary').IsCancel -and $window.FindName('Primary').Content -ceq '知道了') "literal, selectable and dismissible diagnosis (dark=$dark)"
  }finally{$window.Close()}
}
$stamp=[IO.File]::GetLastWriteTimeUtc($entry)
$script:lastProgress=0
$watch.Restart()
$again=Expand-LeafTestPackage
$reuse=$watch.ElapsedMilliseconds
Assert-LeafPackage ($again -ceq $folder -and $lastProgress -eq 0 -and $stamp -eq [IO.File]::GetLastWriteTimeUtc($entry)) 'unchanged package reused without extraction'
Write-Output "PREPARE ms first=$initial repeat=$reuse"
$start=$info.Invoke($null,[object[]]@([string]$folder.PSObject.BaseObject))
Assert-LeafPackage ($start.FileName -ieq (Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe') -and
   $start.Arguments -ceq ('-NoLogo -NoProfile -STA -File "'+$entry+'"') -and $start.WorkingDirectory -ceq $folder -and
   !$start.UseShellExecute -and $start.CreateNoWindow) 'fixed system host, literal path, normal execution policy'
# Only run a harmless marker fixture with the production launch arguments.
$dummy=Join-Path $root '模拟 启动'
[void][IO.Directory]::CreateDirectory((Join-Path $dummy 'engine'))
[IO.File]::WriteAllText((Join-Path $dummy 'engine\Desktop.ps1'),'[IO.File]::WriteAllText((Join-Path (Split-Path -Parent $PSScriptRoot) "opened.txt"), "OK")')
$process=[Diagnostics.Process]::Start($info.Invoke($null,[object[]]@([string]$dummy.PSObject.BaseObject)))
try{
  Assert-LeafPackage ($process.WaitForExit(12000) -and !$process.ExitCode -and [IO.File]::ReadAllText((Join-Path $dummy 'opened.txt')) -ceq 'OK') 'marker script started in Chinese path with spaces'
}finally{$process.Dispose()}
# Inspect the portable entry in a separate process so no file is held open.
function Confirm-PortableFolder([string]$Case,[switch]$Reject){
  $arguments=@('-NoLogo','-NoProfile','-NonInteractive','-STA','-File',"$PSScriptRoot\portable.test.ps1",'-Directory',$folder)
  if($Reject){$arguments+='-Reject'}
  $result=& (Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe') @arguments
  Assert-LeafPackage ($LASTEXITCODE -eq 0 -and $result -contains 'PASS portable package validation') $Case
}
$hasPortable=[IO.File]::Exists((Join-Path $folder 'LeafVein.exe'))
if($hasPortable){Confirm-PortableFolder 'ZIP launcher accepts the intact directory'}
# Test corrupt, extra and missing files on our own disposable copy.
$note=Join-Path $folder '快速开始.txt'
$bytes=[IO.File]::ReadAllBytes($note)
[IO.File]::WriteAllText($note,'test')
Confirm-LeafRefusal 'changed file declined'
if($hasPortable){Confirm-PortableFolder 'ZIP launcher refuses changed content' -Reject}
Assert-LeafPackage ([IO.File]::ReadAllText($note) -ceq 'test') 'no overwrite on refusal'
[IO.File]::Delete($note)
Confirm-LeafRefusal 'missing file declined'
if($hasPortable){Confirm-PortableFolder 'ZIP launcher refuses missing content' -Reject}
[IO.File]::WriteAllBytes($note,$bytes)
$extra=Join-Path $folder 'unexpected.txt'
[IO.File]::WriteAllText($extra,'test')
Confirm-LeafRefusal 'additional file declined'
if($hasPortable){Confirm-PortableFolder 'ZIP launcher refuses additional content' -Reject}
[IO.File]::Delete($extra)
Assert-LeafPackage ((Expand-LeafTestPackage) -ceq $folder) 'intact package can be used after recovery'
if($hasPortable){Confirm-PortableFolder 'ZIP launcher accepts the restored directory'}
# Only this invocation owns the GUID directory. Never delete a path from a log
# or from the application under test. Inspect the entire tree before deleting.
function Remove-LeafLauncherScratch {
  $owned = Get-Item -LiteralPath $root -Force
  if (!$owned.PSIsContainer -or $owned.FullName -cne $root -or
      $owned.Parent.FullName -cne $scratchDir.FullName -or $owned.Name -cne $testName) {
    throw "Unexpected test directory: $root"
  }
  $dirs = [Collections.Generic.List[IO.DirectoryInfo]]::new()
  $files = [Collections.Generic.List[IO.FileInfo]]::new()
  $dirs.Add($owned)
  for ($i=0; $i -lt $dirs.Count; $i++) {
    $dir = $dirs[$i]
    if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) {throw "Linked directory: $dir"}
    foreach ($item in $dir.EnumerateFileSystemInfos()) {
      if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
          !$item.FullName.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)) {
        throw "Unexpected test entry: $item"
      }
      if ($item -is [IO.DirectoryInfo]) { $dirs.Add($item) } else { $files.Add($item) }
    }
  }
  foreach ($file in $files) { $file.Delete() }
  for ($i=$dirs.Count-1; $i -ge 0; $i--) { $dirs[$i].Delete($false) }
}
Write-Output "TEST_ROOT=$folder"
if (!$Keep) {
  Remove-LeafLauncherScratch
  Write-Output 'TEST_CLEANED=1'
}
