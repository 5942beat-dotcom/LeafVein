param([switch]$Dark)
$night=$Dark.IsPresent
. "$PSScriptRoot\..\agy\plugin\native\LocationDialog.ps1" -Inspect -ReportShown
function Request-LeafPositionPermission { throw 'No geolocation in smoke test' }
function Request-LeafPositionOnce { throw 'No geolocation in smoke test' }
$dialog=New-LeafLocationDialog $night
$dialog.Tag.allow.Enabled=$false
$dialog.Text='Morning Dew UI test (automatic close)'
$dialog.Tag.timer.Add_Tick({
  $window=$this.Tag.form
  if($this.Tag.clock.ElapsedMilliseconds -lt 250){return}
  if($this.Tag.announced -and [DewLocationWindow]::IsWindowVisible($window.Handle) -and
     $window.TopMost -and [Windows.Forms.Screen]::FromControl($window).WorkingArea.Contains($window.Bounds)){
    [Console]::WriteLine('visible')
  }
  $this.Tag.cancel.PerformClick()
})
try{
  [void]$dialog.ShowDialog()
  [Console]::WriteLine($dialog.Tag.result.status)
}finally{Close-LeafLocationDialog $dialog}
