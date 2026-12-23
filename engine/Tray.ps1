# Source checkout only. The Windows package contains the compiled GUI helper.
param(
  [Parameter(Mandatory)][ValidatePattern('^[0-9]+-[0-9]+$')][string]$ExpectedOwner,
  [Parameter(Mandatory)][string]$Executable
)
$ErrorActionPreference='Stop'
$files=foreach($name in 'Listener.cs','Shell.cs','TrayMain.cs'){Join-Path $PSScriptRoot $name}
Add-Type -Path $files -ReferencedAssemblies System.Drawing,System.Windows.Forms
exit [LeafVein.TrayMain]::Run($ExpectedOwner,$Executable,$PSScriptRoot)
