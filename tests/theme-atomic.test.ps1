# Windows x64. Exercise both writers without a desktop client or a real profile.
param([string]$Source=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
. (Join-Path $Source 'engine\Windows.ps1')
. (Join-Path $Source 'engine\Theme.ps1')
Add-Type -AssemblyName System.Drawing

function Assert-ThemeTest($Condition,[string]$Message){
  if(!$Condition){throw "FAIL $Message"}
}
function New-TestPrint([string]$Path,[Drawing.Color]$Color){
  $bitmap=[Drawing.Bitmap]::new(3840,2160)
  try {
    $graphics=[Drawing.Graphics]::FromImage($bitmap)
    try {$graphics.Clear($Color)} finally {$graphics.Dispose()}
    $bitmap.Save($Path,[Drawing.Imaging.ImageFormat]::Png)
  } finally {$bitmap.Dispose()}
}
function Get-TestBytes([string]$Path){
  [Convert]::ToBase64String([IO.File]::ReadAllBytes($Path))
}
function Get-ThemeSnapshot {
  $rows=foreach($path in ([IO.Directory]::GetFileSystemEntries($fixtureActive) | Sort-Object)){
    [IO.Path]::GetFileName($path)+'='+(Get-TestBytes $path)
  }
  return $rows -join "`n"
}
function Assert-ThemeFailure([scriptblock]$Operation,[string]$Label){
  try {$null=& $Operation} catch {return}
  throw "FAIL $variant accepted $Label"
}
function Assert-ThemeUnchanged([scriptblock]$Operation,[string]$Label,[string]$Locked){
  $before=Get-ThemeSnapshot
  $handle=$null
  try {
    if($Locked){$handle=[IO.File]::Open($Locked,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)}
    Assert-ThemeFailure $Operation $Label
  } finally {if($handle){$handle.Dispose()}}
  Assert-ThemeTest ((Get-ThemeSnapshot) -ceq $before) "$variant changed files after $Label"
}
function Assert-ThemeInstalled([string]$Print,[string]$Tone){
  Assert-ThemeTest ((Get-TestBytes $fixtureArt) -ceq (Get-TestBytes $Print)) "$variant image"
  Assert-ThemeTest ((Get-TestBytes $fixtureCss) -ceq (Get-TestBytes "$prints\$Tone\theme.css")) "$variant CSS"
  Assert-ThemeTest ((Get-TestBytes $fixtureJson) -ceq (Get-TestBytes "$prints\theme.json")) "$variant JSON"
  Assert-ThemeTest ([IO.File]::ReadAllText("$fixtureActive\unrelated.txt") -ceq 'keep') "$variant external file"
  Assert-ThemeTest ([IO.Directory]::GetFileSystemEntries($fixtureActive).Length -eq 4) "$variant staging residue"
}
function Invoke-ThemeOpen {
  if($variant -eq 'PowerShell'){
    Initialize-LeafTheme -Root $caseRoot -Templates $prints
  }else{
    [LeafVein.Launcher]::Prepare($sandbox,$caseRoot)
  }
}

# Inject a competing writer at a real path check, without timing sleeps.
$originalGuard=${function:Assert-DreamSkinNoReparseComponents}
$script:themeRace=''
function Assert-DreamSkinNoReparseComponents([string]$Path){
  & $originalGuard $Path
  if($script:themeRace -eq 'first' -and $Path -ieq "$prints\theme.json"){
    $script:themeRace=''
    [IO.File]::Copy($importPrint,$fixtureArt)
  }
  if($script:themeRace -eq 'rollback' -and $Path -ieq $fixtureJson -and [IO.File]::Exists($fixtureArt)){
    $script:themeRace=''
    [IO.File]::Copy($importPrint,$fixtureArt,$true)
    throw 'Injected late publish failure'
  }
}

$sandbox=Join-Path ([IO.Path]::GetTempPath()) ('LeafTheme-'+[guid]::NewGuid().ToString('N'))
$prints=Join-Path $sandbox 'themes'
$dayPrint=Join-Path $prints 'background.png'
$nightPrint=Join-Path $prints 'dark\background.png'
$importPrint=Join-Path $sandbox 'import.png'
Assert-DreamSkinNoReparseComponents $sandbox
if(Test-Path -LiteralPath $sandbox){throw 'Test folder already exists'}
[void][IO.Directory]::CreateDirectory($sandbox)
try {
  # Compile the production compatibility writer. Only the launcher dependency
  # is replaced, using the same path guard and deterministic race as the script.
  $bridge=@'
namespace LeafVein {
    public static class Launcher {
        public static System.Action<string> CheckPath { get; set; }
        public static void Prepare(string package, string home) {
            WorkspaceTheme.Prepare(package, home);
        }
    }
}
'@
  [IO.File]::WriteAllText("$sandbox\Fixture.cs",$bridge)
  $compiler=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  & $compiler /nologo /target:library /platform:x64 /warnaserror+ /codepage:65001 /r:System.Drawing.dll "/out:$sandbox\Fixture.dll" "$Source\tools\WorkspaceTheme.cs" "$sandbox\Fixture.cs"
  if($LASTEXITCODE -ne 0){throw 'Theme fixture did not compile.'}
  $null=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes("$sandbox\Fixture.dll"))
  [LeafVein.Launcher]::CheckPath=[Action[string]]{param($Path) Assert-DreamSkinNoReparseComponents $Path}

  foreach($tone in 'light','dark'){
    [void][IO.Directory]::CreateDirectory("$prints\$tone")
    [IO.File]::WriteAllText("$prints\$tone\theme.css","/* $tone */")
  }
  [IO.File]::WriteAllText("$prints\theme.json",'{"image":"background.png"}')
  New-TestPrint $dayPrint ([Drawing.Color]::White)
  New-TestPrint $nightPrint ([Drawing.Color]::Black)
  New-TestPrint $importPrint ([Drawing.Color]::DarkSlateGray)
  $nightBytes=[IO.File]::ReadAllBytes($nightPrint)

  $single=Join-Path $sandbox 'single.txt'
  Write-LeafBytes $single ([byte[]](1,2)) -CreateOnly
  Assert-ThemeFailure {Write-LeafBytes $single ([byte[]](3,4)) -CreateOnly} 'duplicate CreateOnly'
  Assert-ThemeTest ((Get-TestBytes $single) -ceq 'AQI=') 'CreateOnly preserved original'
  Write-LeafBytes $single ([byte[]](3,4))
  Assert-ThemeTest ((Get-TestBytes $single) -ceq 'AwQ=') 'single-file replacement'

  foreach($variant in 'PowerShell','Native'){
    $caseRoot=Join-Path $sandbox $variant
    $fixtureActive=Join-Path $caseRoot 'active'
    $fixtureArt=Join-Path $fixtureActive 'background.png'
    $fixtureCss=Join-Path $fixtureActive 'theme.css'
    $fixtureJson=Join-Path $fixtureActive 'theme.json'
    $outside=Join-Path $caseRoot 'outside'
    [void][IO.Directory]::CreateDirectory($outside)
    $null=New-Item -ItemType Junction -Path $fixtureActive -Target $outside
    try {
      Assert-ThemeFailure {Invoke-ThemeOpen} 'active junction'
      Assert-ThemeTest ([IO.Directory]::GetFileSystemEntries($outside).Length -eq 0) "$variant wrote through junction"
    } finally {[IO.Directory]::Delete($fixtureActive)}
    [void][IO.Directory]::CreateDirectory($fixtureActive)
    [IO.File]::WriteAllText("$fixtureActive\unrelated.txt",'keep')

    foreach($missing in $dayPrint,$nightPrint){
      [IO.File]::Move($missing,"$missing.saved")
      try {Assert-ThemeUnchanged {Invoke-ThemeOpen} "missing $missing"}
      finally {[IO.File]::Move("$missing.saved",$missing)}
    }
    [IO.File]::WriteAllBytes($nightPrint,[byte[]]$nightBytes[0..63])
    try {Assert-ThemeUnchanged {Invoke-ThemeOpen} 'truncated night PNG'}
    finally {[IO.File]::WriteAllBytes($nightPrint,$nightBytes)}

    foreach($locked in $fixtureCss,$fixtureJson){
      [IO.File]::WriteAllText($locked,'pre-existing descriptor')
      Assert-ThemeUnchanged {Invoke-ThemeOpen} "first install with locked $locked" $locked
      [IO.File]::Delete($locked)
    }
    foreach($race in 'first','rollback'){
      $initial=Get-ThemeSnapshot
      $script:themeRace=$race
      Assert-ThemeFailure {Invoke-ThemeOpen} "competing image during $race"
      Assert-ThemeTest (!$script:themeRace) "$variant did not reach $race race"
      Assert-ThemeTest ((Get-TestBytes $fixtureArt) -ceq (Get-TestBytes $importPrint)) "$variant overwrote competing image"
      [IO.File]::Delete($fixtureArt)
      Assert-ThemeTest ((Get-ThemeSnapshot) -ceq $initial) "$variant left files after $race race"
    }

    $result=Invoke-ThemeOpen
    if($variant -eq 'PowerShell'){
      Assert-ThemeTest ($result -is [string] -and $result -ceq 'light') 'default tone and return shape'
    }
    Assert-ThemeInstalled $dayPrint 'light'
    [IO.File]::Delete($nightPrint)
    try {
      Assert-ThemeUnchanged {Invoke-ThemeOpen} 'cached default without night PNG'
      if($variant -eq 'PowerShell'){
        $result=Initialize-LeafTheme -Root $caseRoot -Templates $prints -ImageFile $importPrint
        Assert-ThemeTest ($result -is [string] -and $result -ceq 'dark') 'import tone and return shape'
        Assert-ThemeUnchanged {Initialize-LeafTheme -Root $caseRoot -Templates $prints -UseDefault} 'reset without night PNG'
      }else{
        [IO.File]::Copy($importPrint,$fixtureArt,$true)
      }
      $null=Invoke-ThemeOpen
      Assert-ThemeInstalled $importPrint 'dark'
    } finally {[IO.File]::WriteAllBytes($nightPrint,$nightBytes)}

    [IO.File]::WriteAllText($fixtureCss,'old CSS')
    [IO.File]::WriteAllText($fixtureJson,'{"old":true}')
    $refresh=if($variant -eq 'PowerShell'){
      {Initialize-LeafTheme -Root $caseRoot -Templates $prints -UseDefault}
    }else{{Invoke-ThemeOpen}}
    foreach($locked in $fixtureCss,$fixtureJson){
      Assert-ThemeUnchanged $refresh "existing theme with locked $locked" $locked
    }
    $null=& $refresh
    if($variant -eq 'PowerShell'){
      Assert-ThemeInstalled $dayPrint 'light'
      Assert-ThemeUnchanged {Initialize-LeafTheme -Root $caseRoot -Templates $prints -ImageFile $importPrint} 'import with locked JSON' $fixtureJson
    }else{
      Assert-ThemeInstalled $importPrint 'dark'
    }
    if($variant -eq 'PowerShell'){
      $before=Get-ThemeSnapshot
      $transaction=[pscustomobject]@{Files=$null}
      $null=Initialize-LeafTheme -Root $caseRoot -Templates $prints -UseDefault -Transaction $transaction
      Assert-ThemeTest ($transaction.Files.Count -eq 3) 'backups stay available through the live update'
      Complete-LeafGroup $transaction.Files -Undo
      Assert-ThemeTest ((Get-ThemeSnapshot) -ceq $before) 'no renderer receipt restores all profile files'
      $null=Initialize-LeafTheme -Root $caseRoot -Templates $prints -UseDefault -Transaction $transaction
      Complete-LeafGroup $transaction.Files
      Assert-ThemeInstalled $dayPrint 'light'
    }
    Write-Output "PASS $variant theme preparation and rollback"
  }
} finally {
  if('LeafVein.Launcher' -as [type]){[LeafVein.Launcher]::CheckPath=$null}
  [IO.Directory]::Delete($sandbox,$true)
}
