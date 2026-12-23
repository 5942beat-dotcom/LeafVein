#Requires -Version 7.2
# Use PowerShell 7's Roslyn and Windows' .NET Framework assemblies. The
# resulting lightweight x64 windowless process has no SDK dependency.
param([Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
$src=Join-Path $PSScriptRoot '..\engine'
$framework=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319'
[Microsoft.CodeAnalysis.SyntaxTree[]]$trees=foreach($name in 'Listener.cs','Shell.cs','TrayMain.cs'){
  $text=[IO.File]::ReadAllText((Join-Path $src $name)).Replace("`r`n","`n")
  [Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($text,$null,$name)
}
[Microsoft.CodeAnalysis.MetadataReference[]]$refs=foreach($name in 'mscorlib','System','System.Core','System.Drawing','System.Windows.Forms'){
  [Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile((Join-Path $framework "$name.dll"))
}
$opts=[Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions]::new([Microsoft.CodeAnalysis.OutputKind]::WindowsApplication).
  WithPlatform([Microsoft.CodeAnalysis.Platform]::X64).
  WithOptimizationLevel([Microsoft.CodeAnalysis.OptimizationLevel]::Release).
  WithDeterministic($true)
$compiler=[Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('LeafVein.Tray',$trees,$refs,$opts)
$bytes=[IO.MemoryStream]::new()
try {
  $result=$compiler.Emit($bytes)
  if(!$result.Success){throw ($result.Diagnostics -join [Environment]::NewLine)}
  $out=[IO.File]::Open($Output,'CreateNew','Write','None')
  try {$bytes.WriteTo($out)}finally{$out.Dispose()}
}finally{$bytes.Dispose()}
