#Requires -Version 7.2
# No client or real updater. A small stand-in observes whether the parent can
# exit normally once its last workspace closes while the update dialog is open.
param([Parameter(Mandatory)][string]$NodeExe,[Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$root=[IO.Path]::GetFullPath($Proof)
if(![IO.Path]::IsPathFullyQualified($Proof) -or (Test-Path -LiteralPath $root)){throw 'Fresh proof path required'}
for($p=[IO.DirectoryInfo]::new($root);$p;$p=$p.Parent){
    if($p.Exists -and ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Unexpected test path'}
}
$null=[IO.Directory]::CreateDirectory("$root\engine\scripts")
Copy-Item -LiteralPath "$PSScriptRoot\..\engine\scripts\desktop-actions.mjs" -Destination "$root\engine\scripts"
@'
using System;
using System.IO;
using System.Diagnostics;
class WaitForHelper {
    static int Main(string[] args) {
        if(args.Length!=1 || args[0]!="--updates") return 1;
        using(var p=Process.GetProcessById(Int32.Parse(File.ReadAllText("sample.pid")))){
            // Acquire the process handle before the helper can stop.
            if(p.Handle==IntPtr.Zero) return 2;
            File.WriteAllText("ready","ready");
            File.WriteAllText("result.tmp",p.WaitForExit(2500)?"released":"still waiting for the dialog");
            File.Move("result.tmp","observed");
        }
        return 0;
    }
}
'@ | Set-Content -LiteralPath "$root\Idle.cs" -Encoding utf8
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$root\LeafVein.exe" "$root\Idle.cs"
@'
import fs from 'node:fs';
import path from 'node:path';
import {desktopActions} from './engine/scripts/desktop-actions.mjs';
const session={closed:false,evaluate:async()=>true};
fs.writeFileSync('sample.pid',String(process.pid));
const timeout=setTimeout(()=>process.exit(2),10000);
const current=setInterval(()=>{
  if(!fs.existsSync('ready'))return;
  session.closed=true;
  clearInterval(current);clearTimeout(timeout);
},20);
void desktopActions(session,path.resolve('engine'))('updates');
'@ | Set-Content -LiteralPath "$root\workspace.mjs" -Encoding utf8
Push-Location -LiteralPath $root
try{
    & $NodeExe "$root\workspace.mjs"
    for($i=0;$i -lt 100 -and !(Test-Path -LiteralPath "$root\observed");$i++){Start-Sleep -Milliseconds 50}
    if(!(Test-Path -LiteralPath "$root\observed")){throw 'The update dialog did not survive the helper'}
    $result=Get-Content -LiteralPath "$root\observed" -Raw
    if($result -cne 'released'){throw "Update cannot see an idle workspace. Helper $result"}
    'PASS closing the workspace releases its helper before the update dialog exits'
}finally{Pop-Location}
