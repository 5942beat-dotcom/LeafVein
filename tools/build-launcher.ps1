#Requires -Version 7.2
# The ZIP contains the portable launcher. Only the outer one-click EXE embeds the ZIP.
[CmdletBinding()]
param(
  [semver]$Version,
  [Parameter(Mandatory,ParameterSetName='Archive')][string]$Zip,
  [Parameter(Mandatory,ParameterSetName='Portable')][string]$Folder,
  [Parameter(Mandatory,ParameterSetName='Portable')][string[]]$Files,
  [string]$UpdatePublicKey
)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$null=& "$PSScriptRoot\use-core.ps1"
$portable=$PSCmdlet.ParameterSetName -eq 'Portable'
if($portable){
  $dir=(Get-Item -LiteralPath $Folder).FullName
  $exe=Join-Path $dir 'LeafVein.exe'
  $package=[IO.Path]::GetFileName($dir)
}else{
  $zipPath=(Get-Item -LiteralPath $Zip).FullName
  $exe=[IO.Path]::ChangeExtension($zipPath,'.exe')
  $package=[IO.Path]::GetFileNameWithoutExtension($zipPath)
}
if(Test-Path -LiteralPath $exe){throw 'Launcher target already exists.'}
$compiler=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if(![IO.File]::Exists($compiler)){throw 'The Windows .NET Framework 4.x C# compiler is required.'}
$wpf=Join-Path (Split-Path -Parent $compiler) 'WPF'
$shell=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine\Rhine.xaml'
$index=Join-Path ([IO.Path]::GetDirectoryName($exe)) ([Guid]::NewGuid().ToString('N')+'.index')
if($portable){
  $rows=foreach($file in $Files){
    $hash=(Get-FileHash -LiteralPath (Join-Path $dir $file) -Algorithm SHA256).Hash
    $hash+' '+$file
  }
  $inputBytes=[Text.Encoding]::UTF8.GetBytes($rows -join [char]10)
  $identity=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($inputBytes)).Substring(0,12)
}else{
  $identity=(Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.Substring(0,12)
  $archive=[IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $rows=foreach($item in $archive.Entries){
      if(!$item.FullName.StartsWith("$package/",[StringComparison]::Ordinal)){throw 'Unexpected ZIP root.'}
      $src=$item.Open()
      try { $hash=(Get-FileHash -InputStream $src -Algorithm SHA256).Hash }
      finally { $src.Dispose() }
      $hash+' '+$item.FullName.Substring($package.Length+1)
    }
  } finally { $archive.Dispose() }
}
$versionFile="$index.cs"
try {
  [IO.File]::WriteAllLines($index,(@("$package-$identity")+$rows),[Text.UTF8Encoding]::new($false))
  $argsList=@('/nologo','/target:winexe','/platform:x64','/optimize+','/warnaserror+','/codepage:65001',
    '/reference:System.IO.Compression.dll',"/win32icon:$PSScriptRoot\LeafVein.ico",
    '/reference:System.Security.dll','/reference:System.Xaml.dll',"/reference:$wpf\WindowsBase.dll","/reference:$wpf\PresentationCore.dll",
    "/reference:$wpf\PresentationFramework.dll","/reference:$wpf\UIAutomationTypes.dll","/resource:$shell,LeafVein.Rhine.xaml",
    "/resource:$index,LeafVein.index","/out:$exe","$PSScriptRoot\Launcher.cs","$PSScriptRoot\FirstRun.cs")
  if($Version){
    # Explorer reads the product string separately from the numeric PE version.
    $metadata=@('[assembly:System.Reflection.AssemblyInformationalVersion("'+$Version.ToString()+'")]')
    if($Version.Major -le 65535 -and $Version.Minor -le 65535 -and $Version.Patch -le 65535){
      $metadata+='[assembly:System.Reflection.AssemblyFileVersion("{0}.{1}.{2}.0")]' -f $Version.Major,$Version.Minor,$Version.Patch
    }
    [IO.File]::WriteAllLines($versionFile,[string[]]$metadata,[Text.UTF8Encoding]::new($false))
    $argsList+=$versionFile
  }
  # Pin only canonical public material into both entry points. The desktop
  # never searches the installation folder or the environment for a key.
  if($UpdatePublicKey){
    $keyFile=(Get-Item -LiteralPath $UpdatePublicKey).FullName
    $keyText=[Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($keyFile))
    if($keyText.Length -gt 16384 -or $keyText -cnotmatch '\A<RSAKeyValue><Modulus>[a-zA-Z0-9+/]+=*</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>\z'){
      throw 'Expected canonical RSA public XML without private parameters'
    }
    $public=[Security.Cryptography.RSA]::Create()
    try{
      $public.FromXmlString($keyText)
      if($public.KeySize -lt 2048 -or $public.ToXmlString($false) -cne $keyText){throw 'Invalid update public key'}
    }finally{$public.Dispose()}
    $argsList+="/resource:$keyFile,LeafVein.UpdateKey"
  }
  if(!$portable){$argsList+="/resource:$zipPath,LeafVein.zip"}
  if(($rows -cmatch ' cinema/short\.mp4$') -and ($rows -cmatch ' cinema/full\.mp4$')){$argsList+='/define:CINEMA'}
  if($package.EndsWith('-Voice-win-x64')){$argsList+='/define:TRILINGUAL'}
  if($package.EndsWith('-JP-win-x64')){$argsList+='/define:JAPANESE'}
  $kit=Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\UnionMetadata'
  $winmd=Get-ChildItem -Path "$kit\10.*\Windows.winmd" -File |Sort-Object {[version]$_.Directory.Name} -Descending | Select-Object -First 1
  if(!$winmd){throw 'Install the Windows SDK with Windows.winmd'}
  $gac=Join-Path $env:SystemRoot 'Microsoft.NET\assembly\GAC_MSIL'
  $argsList+=@('/main:LeafVein.Launcher','/reference:System.Management.dll','/reference:System.Runtime.Serialization.dll','/reference:System.Xml.Linq.dll',
    '/reference:System.Web.Extensions.dll','/reference:System.Runtime.WindowsRuntime.dll',"/reference:$($winmd.FullName)")
  foreach($name in 'System.Runtime','System.Runtime.InteropServices.WindowsRuntime'){
    $facade=Get-Item "$gac\$name\v4.0_4.0.0.0__b03f5f7f11d50a3a\$name.dll"
    $argsList+="/reference:$($facade.FullName)"
  }
  foreach($part in 'Entry','Store','Processes','Theme','Alias'){$argsList+="$PSScriptRoot\Workspace$part.cs"}
  $argsList+=@((Get-ChildItem -LiteralPath "$project\.leaf-core\desktop" -Filter '*.cs' -File|Sort-Object Name).FullName)
  $argsList+=@("$project\engine\Listener.cs","$project\engine\Shell.cs")
  foreach($part in 'DesktopWelcome','DesktopPreferences','DesktopShortcut','DesktopMigration','DesktopThemeImport','DesktopMaintenance','DesktopManagedLinks','DesktopLinkDialog','DesktopHost','DesktopDiagnostics','DesktopFeedback','IsolatedPeer','IsolatedEntry','UpdateTree','UpdateTransfer','UpdatePrompt','UpdateStore','UpdateEngine','DesktopUpdate'){
    $argsList+="$PSScriptRoot\$part.cs"
  }
  & $compiler @argsList | Out-Host
  if($LASTEXITCODE -or ![IO.File]::Exists($exe)){throw 'Launcher build failed.'}
} finally {
  [IO.File]::Delete($versionFile)
  [IO.File]::Delete($index)
}
