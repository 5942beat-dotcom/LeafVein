#Requires -Version 7.2
# Use the two trusted input sets from a local compile.json. Never reuse its release paths.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Recipe,
  [string]$Output,
  [switch]$Keep
)
$ErrorActionPreference='Stop'
$sets=(Get-Content -LiteralPath $Recipe -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable).options
$variants=[ordered]@{Effects='Effects';Voice='Trilingual'}
$shared=@('NodeExe','Day','Night','Cinema')
$jobs=foreach($label in $variants.Keys){
  $record=$sets[$label]
  if($record.Edition -cne $variants[$label] -or $record.OneClick -isnot [bool] -or !$record.OneClick -or
     !$record.Version -or $record.Version -cne $sets.Effects.Version){
    throw "Expected a matching one-click recipe for $label"
  }
  $keys=$shared
  if($label -eq 'Voice'){$keys+=@('Whispers','CompletionAudio','PortraitExpressions','PortraitSpeaking')}
  if($label -eq 'Voice' -and $record.Contains('ReleasePortraitJapanese')){$keys+='ReleasePortraitJapanese'}
  foreach($key in $record.Keys){
    if($key -notin ($keys+@('Output','Edition','Version','OneClick'))){throw "Unrecognized build input: $key"}
  }
  $params=@{VerifyOnly=$true;OneClick=$true;Edition=$record.Edition;Version=$record.Version;Keep=[bool]$Keep}
  if($Output){$params.Output=$Output}
  foreach($key in $keys){
    $path=$record[$key]
    if($path -isnot [string] -or ![IO.Path]::IsPathFullyQualified($path) -or !(Test-Path -LiteralPath $path)){
      throw "Missing absolute input for $label/$key"
    }
    $params[$key]=$path
  }
  $params
}
foreach($job in $jobs){
  & "$PSScriptRoot\..\tools\build.ps1" @job
}
