#Requires -Version 5.1
# Windows PowerShell 5.1 x64 -STA。仅调用解压包的主题事务和 Prepare。
param(
  [Parameter(Mandatory)][string]$Root,
  [Parameter(Mandatory)][string]$Proof
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2.0
if($PSVersionTable.PSEdition -ne 'Desktop' -or [IntPtr]::Size -ne 8 -or
   [Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA'){
  throw '需要 Windows PowerShell 5.1 x64 -STA。'
}
Add-Type -AssemblyName System.Drawing

function Assert-Maintenance([bool]$Condition,[string]$Label){
  if(!$Condition){throw "FAIL desktop maintenance $Label"}
}
function Resolve-LocalPath([string]$Path){
  if($Path -notmatch '^[A-Za-z]:[\\/]' -or $Path.Substring(2).Contains(':')){
    throw '测试路径须为本机绝对路径。'
  }
  $full=[IO.Path]::GetFullPath($Path)
  $drive=[IO.Path]::GetPathRoot($full)
  if($drive.Length -ne 3 -or [IO.DriveInfo]::new($drive).DriveType -ne [IO.DriveType]::Fixed){
    throw '测试路径须位于本机固定磁盘。'
  }
  $here=$drive
  foreach($part in $full.Substring(3).Split('\')){
    if(!$part){continue}
    $here=[IO.Path]::Combine($here,$part)
    try{$attributes=[IO.File]::GetAttributes($here)}
    catch [IO.FileNotFoundException],[IO.DirectoryNotFoundException]{break}
    if($attributes -band [IO.FileAttributes]::ReparsePoint){throw '测试路径不能包含链接。'}
  }
  return $full
}
function Get-Digest([string]$Path){
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

if(![IO.Path]::IsPathRooted($Root)){$Root=[IO.Path]::Combine($PWD.ProviderPath,$Root)}
$package=Resolve-LocalPath $Root
$proofDir=Resolve-LocalPath $Proof
if([IO.Directory]::Exists($proofDir) -or [IO.File]::Exists($proofDir)){
  throw 'Proof 必须是尚不存在的全新目录。'
}
if($proofDir.StartsWith($package.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){
  throw 'Proof 必须位于解压包之外。'
}
$exe=Resolve-LocalPath "$package\LeafVein.exe"
$buildFile=Resolve-LocalPath "$package\LeafVein.build.json"
$build=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($buildFile))
$version=[Diagnostics.FileVersionInfo]::GetVersionInfo($exe).ProductVersion
Assert-Maintenance ($version -and $version -ceq $build.version) 'EXE product version matches package metadata'
$assembly=[Reflection.Assembly]::LoadFile($exe)
Assert-Maintenance ($null -eq $assembly.GetManifestResourceInfo('LeafVein.zip')) 'portable package'
$flags=[Reflection.BindingFlags]'NonPublic,Static'
$importType=$assembly.GetType('LeafVein.DesktopThemeImport',$true)
$themeType=$assembly.GetType('LeafVein.WorkspaceTheme',$true)
$signature=[type[]]@([string],[string],[string],[bool],[Action].MakeByRefType())
$begin=$importType.GetMethod('Begin',$flags,$null,$signature,$null)
$prepare=$themeType.GetMethod('Prepare',$flags,$null,[type[]]@([string],[string]),$null)
Assert-Maintenance ($importType.IsNotPublic -and $importType.IsAbstract -and $importType.IsSealed -and
  $null -ne $begin -and $begin.IsAssembly -and $begin.ReturnType -eq [IDisposable] -and
  $begin.GetParameters()[4].IsOut) 'internal static Begin with out Action commit'
Assert-Maintenance ($null -ne $prepare -and $prepare.IsAssembly -and $prepare.ReturnType -eq [void]) 'WorkspaceTheme.Prepare contract'

$templates=@{}
foreach($name in 'background.png','dark\background.png','light\theme.css','dark\theme.css','theme.json'){
  $templates[$name]=Get-Digest (Resolve-LocalPath "$package\themes\$name")
}
# 保留合成目录供复核。禁止复用已有目录，也不递归清理调用方提供的路径。
$null=New-Item -ItemType Directory -Path $proofDir
$caseHome=[IO.Path]::Combine($proofDir,'LeafVein')
$active=[IO.Path]::Combine($caseHome,'active')
$art="$active\background.png"
$css="$active\theme.css"
$descriptor="$active\theme.json"
[void][IO.Directory]::CreateDirectory($active)
[IO.File]::WriteAllText("$caseHome\launch-mode-v1.txt","Isolated`r`n",[Text.Encoding]::UTF8)
[IO.File]::WriteAllText("$caseHome\consent-v1.txt",'Off')
[IO.File]::WriteAllText("$caseHome\theme-preferences.json",'{"schemaVersion":1,"themes":{"leafvein":{"transparency":57}}}')
[IO.File]::WriteAllText("$active\unrelated.txt",'keep')

function New-TestImage([string]$Path,[int]$Width,[int]$Height,[switch]$AsJpeg){
  $bitmap=[Drawing.Bitmap]::new($Width,$Height)
  try{
    $graphics=[Drawing.Graphics]::FromImage($bitmap)
    try{
      $graphics.Clear([Drawing.Color]::MidnightBlue)
      if($AsJpeg){
        $graphics.FillRectangle([Drawing.Brushes]::Khaki,[int]($Width/4),0,[int]($Width/2),$Height)
      }
    }finally{$graphics.Dispose()}
    $format=if($AsJpeg){[Drawing.Imaging.ImageFormat]::Jpeg}else{[Drawing.Imaging.ImageFormat]::Png}
    $bitmap.Save($Path,$format)
  }finally{$bitmap.Dispose()}
}
function Get-HomeSnapshot([switch]$WithoutTheme){
  $rows=foreach($folder in $caseHome,$active){
    foreach($path in [IO.Directory]::GetFileSystemEntries($folder)){
      $attributes=[IO.File]::GetAttributes($path)
      Assert-Maintenance (!($attributes -band [IO.FileAttributes]::ReparsePoint)) 'no links in synthetic home'
      if($path -ieq $active){continue}
      if($WithoutTheme -and $path -in $art,$css,$descriptor){continue}
      Assert-Maintenance ([IO.File]::Exists($path)) "unexpected directory $path"
      $path.Substring($caseHome.Length+1)+'='+(Get-Digest $path)
    }
  }
  return ($rows | Sort-Object) -join "`n"
}
function Invoke-ThemePrepare {
  [void]$prepare.Invoke($null,[object[]]@($package.PSObject.BaseObject,$caseHome.PSObject.BaseObject))
}
function Assert-Pixel([Drawing.Color]$Actual,[Drawing.Color]$Expected,[string]$Label){
  foreach($channel in 'R','G','B'){
    Assert-Maintenance ([Math]::Abs([int]$Actual.$channel - [int]$Expected.$channel) -le 8) "$Label $channel"
  }
}
function Assert-Wallpaper([string]$Kind){
  if($Kind -eq 'Default'){
    Assert-Maintenance ((Get-Digest $art) -ceq $templates['background.png']) 'exact bundled day print for automatic day/night switching'
  }elseif($Kind -eq 'PNG'){
    Assert-Maintenance ((Get-Digest $art) -ceq $pngHash) 'original 4K PNG bytes preserved'
  }elseif($Kind -eq 'JPEG'){
    Assert-Maintenance ([IO.FileInfo]::new($art).Length -le 10MB) 'converted PNG fits the theme reader'
    $bitmap=[Drawing.Image]::FromFile($art)
    try{
      Assert-Maintenance ($bitmap.RawFormat.Guid -eq [Drawing.Imaging.ImageFormat]::Png.Guid -and
        $bitmap.Width -eq 3840 -and $bitmap.Height -eq 2160) 'JPEG converted to a 3840 x 2160 PNG'
      Assert-Pixel ($bitmap.GetPixel(1920,1080)) ([Drawing.Color]::Khaki) 'JPEG center'
      Assert-Pixel ($bitmap.GetPixel(480,1080)) ([Drawing.Color]::MidnightBlue) 'JPEG left stripe'
    }finally{$bitmap.Dispose()}
  }else{throw "Unknown wallpaper $Kind"}
}
function Assert-Installed([string]$Kind){
  Assert-Wallpaper $Kind
  $tone=if($Kind -eq 'PNG'){'dark'}else{'light'}
  Assert-Maintenance ((Get-Digest $css) -ceq $templates["$tone\theme.css"]) "$Kind $tone CSS"
  Assert-Maintenance ((Get-Digest $descriptor) -ceq $templates['theme.json']) "$Kind packaged theme descriptor"
  Assert-Maintenance ((Get-HomeSnapshot -WithoutTheme) -ceq $settings) "$Kind settings, unrelated files and transaction cleanup"
}
function Test-ThemeChange([string]$Kind,[ValidateSet('Reject','Cancel','LaunchFailure','Commit')][string]$Outcome,$ImagePath=$null){
  $before=Get-HomeSnapshot
  # 反射的 out 参数由同一个 object[] 接收，不能传入 PowerShell 包装对象。
  $values=[object[]]@($package.PSObject.BaseObject,$caseHome.PSObject.BaseObject,$null,($Kind -eq 'Default'),$null)
  if($null -ne $ImagePath){$values[2]=$ImagePath.PSObject.BaseObject}
  try{$transaction=$begin.Invoke($null,$values)}catch{
    if($Outcome -ne 'Reject'){throw}
    for($cause=$_.Exception;$null -ne $cause;$cause=$cause.InnerException){
      if($cause -is [IO.InvalidDataException] -or $cause -is [FormatException] -or
         $cause -is [ArgumentException] -or $cause -is [NotSupportedException] -or
         $cause.GetType() -eq [IO.IOException]){break}
    }
    if($null -eq $cause){throw}
    Assert-Maintenance ((Get-HomeSnapshot) -ceq $before) "$Kind rejection leaves the entire home unchanged"
    return
  }
  try{
    Assert-Maintenance ($Outcome -ne 'Reject') "accepted $Kind"
    $commit=$values[4]
    Assert-Maintenance ($transaction -is [IDisposable] -and $commit -is [Action]) "$Kind transaction and commit callback"
    Assert-Wallpaper $Kind
    if($Outcome -eq 'LaunchFailure'){
      # 在真实 Prepare 发布描述文件时制造共享冲突，先释放锁再让事务回滚。
      $locked=[IO.File]::Open($descriptor,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
      try{
        $failed=$false
        try{Invoke-ThemePrepare}catch{
          $cause=$_.Exception.GetBaseException()
          if($cause -isnot [IO.IOException] -and $cause -isnot [UnauthorizedAccessException]){throw}
          $failed=$true
        }
        Assert-Maintenance $failed "$Kind Prepare must fail with locked theme.json"
      }finally{$locked.Dispose()}
    }elseif($Outcome -eq 'Commit'){
      Invoke-ThemePrepare
      Assert-Wallpaper $Kind
      $published=Get-Digest $art
      $commit.Invoke()
    }
    # Cancel 模拟用户取消确认，直接释放事务，不调用启动或提交。
  }finally{
    if($transaction -is [IDisposable]){$transaction.Dispose()}
  }
  if($Outcome -ne 'Commit'){
    Assert-Maintenance ((Get-HomeSnapshot) -ceq $before) "$Kind $Outcome restores all previous bytes and removes staging files"
    return
  }
  Assert-Installed $Kind
  Assert-Maintenance ((Get-Digest $art) -ceq $published) "$Kind survives commit and Dispose"
  $committed=Get-HomeSnapshot
  Invoke-ThemePrepare
  Assert-Installed $Kind
  Assert-Maintenance ((Get-HomeSnapshot) -ceq $committed) "$Kind survives the next ordinary preparation"
}

$png="$proofDir\合成深色.png"
$jpeg="$proofDir\合成双色.jpeg"
$badPng="$proofDir\truncated.png"
$badJpeg="$proofDir\truncated.jpg"
$tooWide="$proofDir\too-wide.png"
$tooLarge="$proofDir\too-large.jpg"
New-TestImage $png 3840 2160
New-TestImage $jpeg 1280 720 -AsJpeg
New-TestImage $tooWide 20000 64
$pngHash=Get-Digest $png
$jpegHash=Get-Digest $jpeg
$pngBytes=[IO.File]::ReadAllBytes($png)
$jpegBytes=[IO.File]::ReadAllBytes($jpeg)
[IO.File]::WriteAllBytes($badPng,[byte[]]$pngBytes[0..63])
[IO.File]::WriteAllBytes($badJpeg,[byte[]]$jpegBytes[0..127])
# 在 JPEG 文件头之后插入合法 COM 段，保留实际图像，单独覆盖文件大小限制。
$offset=2
if($jpegBytes[3] -eq 0xe0){$offset=4+256*$jpegBytes[4]+$jpegBytes[5]}
$comment=[byte[]]::new(65536)
$comment[0]=255
$comment[1]=254
$comment[2]=255
$comment[3]=254
$stream=[IO.File]::Open($tooLarge,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
try{
  $stream.Write($jpegBytes,0,$offset)
  for($i=0;$i -lt 512;$i++){$stream.Write($comment,0,$comment.Length)}
  $stream.Write($jpegBytes,$offset,$jpegBytes.Length-$offset)
}finally{$stream.Dispose()}

$settings=Get-HomeSnapshot -WithoutTheme
Invoke-ThemePrepare
Assert-Installed Default
$initial=Get-HomeSnapshot
Test-ThemeChange PNG Cancel $png
Test-ThemeChange JPEG Commit $jpeg
Test-ThemeChange 'truncated PNG' Reject $badPng
Test-ThemeChange 'truncated JPEG' Reject $badJpeg
Test-ThemeChange 'excessive width' Reject $tooWide
Test-ThemeChange 'excessive file size' Reject $tooLarge
'PASS Apply cancellation, JPEG conversion and invalid image rejection'

# 旧描述文件与模板存在字节差异，回滚必须恢复原件，不能用模板重建冒充恢复。
[IO.File]::AppendAllText($css,"`r`n/* previous style */")
[IO.File]::AppendAllText($descriptor,"`r`n")
Test-ThemeChange PNG LaunchFailure $png
Test-ThemeChange PNG Commit $png
Test-ThemeChange Default Cancel
Test-ThemeChange Default LaunchFailure
Test-ThemeChange Default Commit
Assert-Maintenance ((Get-HomeSnapshot) -ceq $initial) 'Default restores the complete initial theme and settings'
Assert-Maintenance ((Get-Digest $png) -ceq $pngHash -and (Get-Digest $jpeg) -ceq $jpegHash) 'source images remain intact'
foreach($name in $templates.Keys){
  Assert-Maintenance ((Get-Digest "$package\themes\$name") -ceq $templates[$name]) "package template unchanged $name"
}
"PASS desktop maintenance $version $($build.edition) PNG persistence, Apply/Default rollback and default restoration"

# Only dispatch to synthetic delegates. No calls to the registered Store app.
$hostType=$assembly.GetType('LeafVein.DesktopHost',$true)
$command=$assembly.GetType('LeafVein.Launcher',$true).GetMethod('Command',$flags)
foreach($pair in @(@('','Open'),@('--settings','Settings'),@('--check','Check'),
    @('--restore','Pause'),@('--apply','Apply'),@('--default','Default'),
    @('--shortcuts','Shortcuts'),@('--migration','Migration'),@('--updates','Updates'))){
  $argv=[string[]]@()
  if($pair[0]){$argv=[string[]]@($pair[0])}
  Assert-Maintenance ($command.Invoke($null,(,$argv)) -ceq $pair[1]) "dispatch $($pair[1])"
}
$bad=$false
try{$null=$command.Invoke($null,(,[string[]]@('--apply','C:\synthetic.png')))}catch{$bad=$true}
Assert-Maintenance $bad 'renderer cannot supply an image path'
$dispatch=$hostType.GetMethod('Status',$flags)
$calls=[Collections.Generic.List[string]]::new()
$owner=[Func[int]]{$calls.Add('owner');return 731}
$workspace=[Func[int,string,string]]{
  param($number,$action)
  $calls.Add("$number-$action")
  if($action -eq 'Restore'){return 'paused'}
  return 'active'
}
$separate=[Func[bool,bool,string]]{
  param($check,$exit)
  $calls.Add("isolated-$check-$exit")
  if($exit){return 'retained'}
  return 'active'
}
foreach($case in @(@('Workspace',$false,'active'),@('Workspace',$true,'paused'),
    @('Isolated',$false,'active'),@('Isolated',$true,'retained'),@($null,$false,'active'))){
  $state=$dispatch.Invoke($null,[object[]]@($case[0],$case[1],$owner,$workspace,$separate))
  Assert-Maintenance ($state -ceq $case[2]) 'status from verified reply'
}
Assert-Maintenance (($calls -join ',') -ceq 'owner,731-Check,owner,731-Restore,isolated-True-False,isolated-False-True,isolated-True-False') 'no open during diagnostics or pause'
$missing=[Func[int]]{return 0}
Assert-Maintenance ($dispatch.Invoke($null,[object[]]@('Workspace',$false,$missing,$workspace,$separate)) -ceq 'absent') 'absent remains absent'
'PASS seven CMD verbs, fixed image chooser, checked workspace pause and isolated recovery'

$withImage=$hostType.GetMethod('WithImage',$flags)
$baseline=Get-HomeSnapshot
foreach($result in 'pending','waiting','unsaved'){
  $confirm=[Func[string]]{return $result}
  $actual=$withImage.Invoke($null,[object[]]@($package,$caseHome,$png,$false,$confirm))
  Assert-Maintenance ($actual -ceq $result -and (Get-HomeSnapshot) -ceq $baseline) "unconfirmed revision $result restores all prior bytes"
}
$confirm=[Func[string]]{return 'reused'}
Assert-Maintenance ($withImage.Invoke($null,[object[]]@($package,$caseHome,$png,$false,$confirm)) -ceq 'reused') 'commit hot apply'
Assert-Installed PNG
$confirm=[Func[string]]{return 'active'}
Assert-Maintenance ($withImage.Invoke($null,[object[]]@($package,$caseHome,$null,$true,$confirm)) -ceq 'active') 'commit default'
Assert-Installed Default
Assert-Maintenance ((Get-HomeSnapshot -WithoutTheme) -ceq $settings) 'original settings unchanged'
'PASS active and reused commit, pending waiting and unsaved undo the image change'

$shouldOffer=$hostType.GetMethod('ShouldOffer',$flags)
$mark=$hostType.GetMethod('MarkOffered',$flags)
$params=[object[]]@($package,$caseHome)
Assert-Maintenance (!$shouldOffer.Invoke($null,$params)) 'no record directory, no shell scan'
[void][IO.Directory]::CreateDirectory("$caseHome\shortcuts-v1")
Assert-Maintenance $shouldOffer.Invoke($null,$params) 'first launch can offer'
$mark.Invoke($null,$params)
Assert-Maintenance (!$shouldOffer.Invoke($null,$params)) 'deferral suppresses another automatic prompt'
Assert-Maintenance $shouldOffer.Invoke($null,[object[]]@("$package-next",$caseHome)) 'a distinct new package retains its offer'
'PASS migration invitation is scoped to this program location and version'
