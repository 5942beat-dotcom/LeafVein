# Windows PowerShell 5.1. Exercise the read-only checks without a desktop or network.
$ErrorActionPreference='Stop'
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'engine\Windows.ps1')
$oldTemp=$env:TEMP
$oldTmp=$env:TMP
try {
  $env:TEMP=$PSScriptRoot
  $env:TMP=$PSScriptRoot+'\'
  $result=@(Get-LeafTempRoots)
  if($result.Count -ne 1 -or $result[0].Name -ne 'TEMP/TMP' -or $result[0].State -ne 'Present' -or
      $null -eq $result[0].FreeGiB){throw 'Roots on the same path were counted twice or not inspected'}
  $missing=Join-Path $PSScriptRoot ("missing root ["+[Guid]::NewGuid().ToString('N')+"]")
  $env:TMP=$missing
  $result=@(Get-LeafTempRoots)
  if($result.Count -ne 2 -or $result[1].State -ne 'Unavailable' -or $env:TMP -ne $missing -or
     [IO.Directory]::Exists($missing)){throw 'A missing directory should be reported without repair'}
  $env:TEMP='\\example.invalid\tool-share'
  $env:TMP=''
  $result=@(Get-LeafTempRoots)
  if($result.Count -ne 1 -or $result[0].State -ne 'Unknown'){throw 'Remote paths must be skipped'}
} finally {
  $env:TEMP=$oldTemp
  $env:TMP=$oldTmp
}
$target=[pscustomobject]@{type='page';url='';id='mock';webSocketDebuggerUrl='ws://127.0.0.1:9437/devtools/page/mock'}
foreach($url in 'app://-/index.html?initialRoute=%2Flocal','app://codex/','app://codex/index.html#workspace'){
  $target.url=$url
  if(!(Test-DreamSkinCdpPageTarget $target 9437)){throw 'Workspace not recognized'}
}
foreach($url in 'app://-/index.html.bak','app://-/tool.html','app://tools/index.html','https://example.test/index.html'){
  $target.url=$url
  if(Test-DreamSkinCdpPageTarget $target 9437){throw 'Unrelated tool document accepted'}
}
'PASS  read-only temporary roots and desktop page selection'
