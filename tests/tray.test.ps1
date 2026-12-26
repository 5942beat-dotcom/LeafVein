#Requires -Version 5.1
# Inspect the compiled x64 assembly without invoking Main, showing a tray,
# starting PowerShell or looking up any client process.
param([Parameter(Mandatory)][string]$Exe)
$ErrorActionPreference='Stop'
$file=(Get-Item -LiteralPath $Exe).FullName
$assembly=[Reflection.Assembly]::LoadFile($file)
$type=$assembly.GetType('LeafVein.LeafTray',$true)
$parse=$type.GetMethod('Parse',[Reflection.BindingFlags]'NonPublic,Static')
$matchesOwner=$type.GetMethod('MatchesOwner',[Reflection.BindingFlags]'NonPublic,Instance')
$startInfo=$type.GetMethod('StartInfo',[Reflection.BindingFlags]'NonPublic,Instance')
function Assert-Tray($condition,$message){
  if(!$condition){throw "FAILED $message"}
  Write-Output "PASS $message"
}
function Read-TrayKey([string[]]$Values){
  $parameters=[object[]]::new(1)
  $parameters[0]=$Values
  $parse.Invoke($null,$parameters)
}
$stamp=[long]'134000000000000001'
$key="4321-$stamp"
$tray=Read-TrayKey -Values @($key)
Assert-Tray ($null -ne $tray) 'canonical PID and UTC FILETIME accepted'
Assert-Tray ($null -eq (Read-TrayKey -Values @())) 'missing argument refused'
Assert-Tray ($null -eq (Read-TrayKey -Values @($key,'Restore'))) 'extra argument refused'
$invalid=@('',"0-$stamp",'4321-0',"04321-$stamp","4321-0$stamp","+$key"," $key","$key ",
  "$key`n",'4321-1-2',"2147483648-$stamp",'4321-9223372036854775808',
  '4321-1.5',"$key -Action Restore",'4321-1;exit','4321-1"')
foreach($value in $invalid){
  if($null -ne (Read-TrayKey -Values @($value))){throw 'Malformed owner key accepted.'}
}
Assert-Tray $true 'malformed, overflowing and noncanonical keys refused'
function Test-TrayOwner([int]$Id=4321,[long]$Time=$stamp,[string]$Name='ChatGPT',[int]$Session=7){
  $matchesOwner.Invoke($tray,[object[]]@($Id,$Time,$Name,$Session,7))
}
Assert-Tray (Test-TrayOwner) 'matching client lifetime and session accepted'
Assert-Tray (Test-TrayOwner -Name 'CHATGPT') 'Windows process name comparison is case insensitive'
Assert-Tray (!(Test-TrayOwner -Id 4322)) 'different PID refused'
Assert-Tray (!(Test-TrayOwner -Time ($stamp+1))) 'reused PID with changed FILETIME refused'
Assert-Tray (!(Test-TrayOwner -Name 'ChatGPT.Helper')) 'different process refused'
Assert-Tray (!(Test-TrayOwner -Session 8)) 'different Windows session refused'
$folder=[IO.Path]::GetDirectoryName($file)
$entry=[IO.Path]::Combine($folder,'Desktop.ps1')
$systemHost=[IO.Path]::Combine([Environment]::SystemDirectory,'WindowsPowerShell\v1.0\powershell.exe')
foreach($restore in $false,$true){
  $action=if($restore){'Restore'}else{'Open'}
  $info=$startInfo.Invoke($tray,[object[]]@($restore))
  $expected='-NoLogo -NoProfile -STA -WindowStyle Hidden -File "'+$entry+'" -Action '+$action+' -ExpectedOwner '+$key
  Assert-Tray ($info.FileName -ieq $systemHost -and $info.WorkingDirectory -ieq $folder -and
    $info.Arguments -ceq $expected -and !$info.UseShellExecute -and $info.CreateNoWindow -and
    $info.WindowStyle -eq [Diagnostics.ProcessWindowStyle]::Hidden) "$action uses only the fixed desktop entry and original owner"
  Assert-Tray (!$info.EnvironmentVariables.ContainsKey('PSModulePath') -and
    !$info.EnvironmentVariables.ContainsKey('NODE_OPTIONS')) "$action removes inherited module and Node options"
}
