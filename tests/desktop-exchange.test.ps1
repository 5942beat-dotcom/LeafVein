# Windows PowerShell 7. Run only in an isolated testing desktop with synthetic data.
param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
if (![IO.Path]::IsPathFullyQualified($Proof) -or (Test-Path -LiteralPath $Proof)) {throw 'Use a new absolute test directory'}
$Root=(Get-Item -LiteralPath $Root).FullName
[void][IO.Directory]::CreateDirectory($Proof)
$env:TMP=$env:TEMP=$Proof
$env:PYTHONIOENCODING='utf-8'
$pw=python -B -c "import playwright,pathlib;print(pathlib.Path(playwright.__file__).parent/'driver'/'package')"
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /warnaserror+ /platform:x64 /target:winexe /codepage:65001 "/out:$Proof\ExchangeTest.exe" "$PSScriptRoot\DesktopExchangeFixture.cs"
Copy-Item -LiteralPath "$Root\LeafVein.exe" -Destination $Proof
python -B -c "import sys;sys.path.insert(0,sys.argv[1]);import appearance,pathlib;pathlib.Path(sys.argv[2]).write_text(appearance.PAGE,encoding='utf8')" $PSScriptRoot "$Proof\workspace.html"
foreach($scope in 'workspace','isolated'){
  "START $scope"
  & "$Root\runtime\node.exe" "$PSScriptRoot\desktop-exchange.mjs" $Root $Proof $pw $scope
}
