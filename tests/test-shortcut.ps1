# Each activation must start in a fresh process, with no special arguments.
# The target and link live next to each other in a single private test tree.
function New-LeafFixtureShortcut([string]$Target){
  $dir=Split-Path -LiteralPath $Target
  $path=Join-Path $dir 'LeafVein.lnk'
  if((Split-Path $Target -Leaf) -cne 'Probe.exe' -or (Test-Path -LiteralPath $path) -or
     !(Test-Path -LiteralPath $Target -PathType Leaf)){throw 'invalid shortcut fixture'}
  $shell=New-Object -ComObject WScript.Shell
  $link=$shell.CreateShortcut($path)
  $link.TargetPath=$Target
  $link.WorkingDirectory=$dir
  $link.WindowStyle=1
  $link.Save()
  $saved=$shell.CreateShortcut($path)
  if($saved.TargetPath -ine $Target -or $saved.WorkingDirectory -ine $dir -or
     $saved.Arguments -or $saved.WindowStyle -ne 1){throw 'invalid test shortcut'}
}

# Only test doubles are WinForms. Keep the real launcher restricted to Electron.
function Use-LeafFixtureWindowClass([string]$Code){
  $match='name.ToString()=="Chrome_WidgetWin_1"'
  if($Code.Split([string[]]@($match),[StringSplitOptions]::None).Length -ne 2){throw 'check frame predicate'}
  return $Code.Replace($match,'name.ToString().StartsWith("WindowsForms10.Window.",StringComparison.Ordinal)')
}
