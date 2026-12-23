# Only ephemeral loopback sockets. Check the same local port on both families,
# including a live change of ownership after a listener is gone.
$ErrorActionPreference='Stop'
. (Join-Path (Split-Path -Parent $PSScriptRoot) 'engine/Windows.ps1')
$v4=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$v6=$null
try {
  $v4.Start()
  $number=$v4.LocalEndpoint.Port
  $rows=@(Get-DreamSkinPortListeners $number)
  if($rows.Count -ne 1 -or $rows[0].LocalAddress -cne '127.0.0.1' -or $rows[0].OwningProcess -ne $PID){
    throw 'Incorrect IPv4 ownership.'
  }
  if(Test-DreamSkinPortAvailable $number){throw 'An active port was marked as free.'}
  $fake=[pscustomobject]@{Executable=(Get-Process -Id $PID).Path}
  if(Test-DreamSkinCodexPortOwner -Port $number -Codex $fake -ExpectedPid ($PID+1)){
    throw 'A different process using the same host was accepted.'
  }
  if([Net.Sockets.Socket]::OSSupportsIPv6){
    $v6=[Net.Sockets.TcpListener]::new([Net.IPAddress]::IPv6Loopback,$number)
    $v6.Server.DualMode=$false
    $v6.Start()
    $both=@(Get-DreamSkinPortListeners $number)
    if($both.Count -ne 2 -or $both.LocalAddress -notcontains '::1' -or $both.OwningProcess -ne $PID){
      throw 'Missing IPv6 ownership.'
    }
    if(Test-DreamSkinCodexPortOwner -Port $number -Codex $fake -ExpectedPid $PID){
      throw 'The trial requires an exclusive IPv4 loopback listener.'
    }
    $v4.Stop()
    if(Test-DreamSkinPortAvailable $number){throw 'An IPv6 listener was missed.'}
  }
} finally {
  if($v6){$v6.Stop()}
  $v4.Stop()
}
if(!(Test-DreamSkinPortAvailable $number)){throw 'A stale owner was retained.'}
'Listener checks passed.'
