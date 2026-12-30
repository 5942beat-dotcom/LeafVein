# Load the ZIP launcher in a child process to release the EXE after inspection.
# Never call its Main, interact with ChatGPT or modify a supplied installation.
param([Parameter(Mandatory)][string]$Directory,[switch]$Reject,[switch]$CheckEmbedded)
$ErrorActionPreference='Stop'
$folder=(Get-Item -LiteralPath $Directory).FullName
$assembly=[Reflection.Assembly]::LoadFile((Join-Path $folder 'LeafVein.exe'))
if($assembly.GetManifestResourceInfo('LeafVein.zip')){throw 'Expected the portable EXE'}
$launcher=$assembly.GetType('LeafVein.Launcher',$true)
$prepare=$launcher.GetMethod('Prepare',[Reflection.BindingFlags]'NonPublic,Static')
$progress=0
$failure=$null
try{
  $result=$prepare.Invoke($null,[object[]]@([string]$env:TEMP,[Action[int]]{param($p) $script:progress=$p}))
}catch{
  $failure=$_.Exception.GetBaseException()
}
if($Reject){
  if($failure -isnot [IO.IOException] -or !$failure.Message.Contains('全部解压')){throw 'Did not refuse a damaged folder'}
}elseif($failure){throw $failure}
elseif($result -cne $folder -or $progress -ne 100){throw 'Wrong portable directory or progress'}
if($CheckEmbedded){
  $outer=[Reflection.Assembly]::LoadFile("$folder.exe")
  $embedded=$outer.GetManifestResourceStream('LeafVein.zip')
  if(!$embedded){throw 'Missing one-click payload'}
  try{
    $hash=(Get-FileHash -InputStream $embedded -Algorithm SHA256).Hash
    if($hash -cne (Get-FileHash -LiteralPath "$folder.zip" -Algorithm SHA256).Hash){throw 'Embedded ZIP mismatch'}
  }finally{$embedded.Dispose()}
  'PASS embedded ZIP validation'
}
'PASS portable package validation'
