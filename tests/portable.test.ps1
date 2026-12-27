# Load the ZIP launcher in a child process to release the EXE after inspection.
# Never call its Main, interact with ChatGPT or modify a supplied installation.
param([Parameter(Mandatory)][string]$Directory,[switch]$Reject)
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
'PASS portable package validation'
