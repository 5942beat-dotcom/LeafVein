# A fresh profile is built from files shipped with this package. A local
# import can only contribute pixels, never script, CSS, paths or app settings.
function Read-LeafImage([string]$Path) {
  if (![IO.File]::Exists($Path) -or [IO.Path]::GetExtension($Path) -ine '.png') {
    throw '请选择从叶脉编辑器导出的 4K PNG。'
  }
  $stream=[IO.File]::OpenRead($Path)
  try {
    if ($stream.Length -lt 64 -or $stream.Length -gt 10485760) {throw 'PNG 文件须小于等于 10 MiB。'}
    $bytes=New-Object byte[] ([int]$stream.Length)
    $pos=0
    while ($pos -lt $bytes.Length) {
      $count=$stream.Read($bytes,$pos,$bytes.Length-$pos)
      if (!$count) { throw 'PNG 未读取完整。' }
      $pos+=$count
    }
  } finally { $stream.Dispose() }
  if ([BitConverter]::ToString($bytes,0,24) -cne '89-50-4E-47-0D-0A-1A-0A-00-00-00-0D-49-48-44-52-00-00-0F-00-00-00-08-70') {
    throw '画布尺寸须为 3840 × 2160 PNG，请先用 Studio.html 排版。'
  }
  Add-Type -AssemblyName System.Drawing
  $data=[IO.MemoryStream]::new($bytes,$false)
  try {
    $bmp=[Drawing.Image]::FromStream($data,$false,$true)
    try {
      if($bmp.Width -ne 3840 -or $bmp.Height -ne 2160 -or $bmp.RawFormat.Guid -ne [Drawing.Imaging.ImageFormat]::Png.Guid){
        throw '图片尺寸或文件类型不受支持。'
      }
      $tone=if($bmp.GetPixel(1920,1080).GetBrightness() -lt 0.5){'dark'}else{'light'}
    } finally {$bmp.Dispose()}
  } finally {$data.Dispose()}
  return [pscustomobject]@{Bytes=$bytes;Tone=$tone}
}

function Test-LeafFileBytes([string]$Path,[byte[]]$Data) {
  Assert-DreamSkinNoReparseComponents $Path
  if(![IO.File]::Exists($Path)){return $false}
  $reader=[IO.BinaryReader]::new([IO.File]::OpenRead($Path))
  try {
    return $reader.BaseStream.Length -eq $Data.Length -and
      [Linq.Enumerable]::SequenceEqual($reader.ReadBytes($Data.Length),$Data)
  } finally {$reader.Dispose()}
}

function Read-LeafTemplate([string]$Path) {
  Assert-DreamSkinNoReparseComponents $Path
  $bytes=[IO.File]::ReadAllBytes($Path)
  if(!$bytes.Length){throw "主题模板为空：$Path"}
  return ,$bytes
}

function New-LeafWrite([string]$Path,[switch]$CreateOnly) {
  Assert-DreamSkinNoReparseComponents $Path
  if([IO.Directory]::Exists($Path)){throw "文件路径已被文件夹占用：$Path"}
  # Remember absence before reading the source or staging any files.
  $before=[IO.FileInfo]::new($Path)
  if($CreateOnly -or !$before.Exists){$before=$null}
  return @{Path=$Path;Before=$before;Data=$null;Temp=$null;Backup=$null;Published=$false}
}

function New-LeafSibling([string]$Path) {
  $candidate=[IO.Path]::Combine([IO.Path]::GetDirectoryName($Path),[IO.Path]::GetRandomFileName())
  Assert-DreamSkinNoReparseComponents $candidate
  if([IO.File]::Exists($candidate) -or [IO.Directory]::Exists($candidate)){throw '临时路径已被占用。'}
  return $candidate
}

function Undo-LeafWrite($File) {
  if(!$File.Published -and !$File.Backup){return}
  if($File.Backup){
    Assert-DreamSkinNoReparseComponents $File.Backup
    if(!$File.Published -and ![IO.File]::Exists($File.Backup)){return}
  }
  Assert-DreamSkinNoReparseComponents $File.Path
  # ReplaceFile can fail after moving the original to the backup name.
  if(![IO.File]::Exists($File.Path)){
    if($File.Backup){[IO.File]::Move($File.Backup,$File.Path)}
    return
  }
  if(!$File.Published -or !(Test-LeafFileBytes $File.Path $File.Data)){
    throw "文件已被其他程序更改，未覆盖：$($File.Path) 备份：$($File.Backup)"
  }
  if($File.Backup){
    # Windows PowerShell 5.1 converts a null string argument to an empty path.
    $discard=New-LeafSibling $File.Path
    [IO.File]::Replace($File.Backup,$File.Path,$discard)
    $File.Temp=$discard
  }else{
    [IO.File]::Delete($File.Path)
  }
}

function Publish-LeafWrites([object[]]$Files,$Transaction=$null) {
  $ErrorActionPreference='Stop'
  $complete=$false
  $failure=$null
  try {
    foreach($file in $Files){
      $temp=New-LeafSibling $file.Path
      $stream=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
      $file.Temp=$temp
      try {$stream.Write($file.Data,0,$file.Data.Length)} finally {$stream.Dispose()}
    }
    foreach($file in $Files){
      Assert-DreamSkinNoReparseComponents $file.Temp
      Assert-DreamSkinNoReparseComponents $file.Path
      if($file.Before){
        $current=[IO.FileInfo]::new($file.Path)
        if(!$current.Exists -or $current.Length -ne $file.Before.Length -or
            $current.LastWriteTimeUtc -ne $file.Before.LastWriteTimeUtc){
          throw "文件已被其他程序更改：$($file.Path)"
        }
        $file.Backup=New-LeafSibling $file.Path
        [IO.File]::Replace($file.Temp,$file.Path,$file.Backup)
      }else{
        # Never replace a file that appeared during preparation.
        [IO.File]::Move($file.Temp,$file.Path)
      }
      $file.Published=$true
      $file.Temp=$null
    }
    $complete=$true
  } catch {
    $failure=$_.Exception.Message
    throw
  } finally {
    if($complete -and $Transaction){$Transaction.Files=$Files}
    else{Complete-LeafGroup $Files -Undo:(!$complete) -Failure $failure}
  }
}

function Complete-LeafGroup([object[]]$Files,[switch]$Undo,[string]$Failure) {
    $complete=!$Undo
    $issues=@()
    for($i=$Files.Count-1;$i -ge 0;$i--){
      $file=$Files[$i]
      if(!$complete){
        try {Undo-LeafWrite $file} catch {$issues+=$_.Exception.Message}
      }
      # A failed restore must leave its original backup available.
      $remove=if($complete){$file.Backup}else{$file.Temp}
      if($remove){
        try {
          Assert-DreamSkinNoReparseComponents $remove
          [IO.File]::Delete($remove)
        } catch {$issues+=$_.Exception.Message}
      }
    }
    if($complete -and $issues.Count){
      Write-Warning '保存成功，旧文件的临时副本未能完全清理。'
      return
    }
    if($issues.Count){
      if($failure){$issues=@($failure)+$issues}
      throw ('文件恢复或清理失败。'+($issues -join [Environment]::NewLine))
    }
}

function Write-LeafBytes([string]$Path,[byte[]]$Data,[switch]$CreateOnly) {
  $file=New-LeafWrite $Path -CreateOnly:$CreateOnly
  $file.Data=$Data
  Publish-LeafWrites @($file)
}

function Initialize-LeafTheme {
  param([string]$Root,[string]$Templates,[string]$ImageFile,[switch]$UseDefault,$Transaction=$null)
  $dir=Join-Path $Root 'active'
  $ErrorActionPreference='Stop'
  Assert-DreamSkinNoReparseComponents $dir
  $art=New-LeafWrite (Join-Path $dir 'background.png')
  $css=New-LeafWrite (Join-Path $dir 'theme.css')
  $json=New-LeafWrite (Join-Path $dir 'theme.json')
  $day=Join-Path $Templates 'background.png'
  if(!$ImageFile){
    $ImageFile=if(!$UseDefault -and $art.Before){$art.Path}else{$day}
  }
  Assert-DreamSkinNoReparseComponents $ImageFile
  $reuse=[IO.Path]::GetFullPath($ImageFile) -ieq [IO.Path]::GetFullPath($art.Path)
  $held=$null
  try {
    # Keep an existing user image stable while its descriptors are refreshed.
    if($reuse){$held=[IO.File]::OpenRead($art.Path)}
    $image=Read-LeafImage $ImageFile
    # Match paperStyle's byte comparison, including a cached default print.
    if($ImageFile -ieq $day -or (Test-LeafFileBytes $day $image.Bytes)){
      $night=Join-Path $Templates 'dark\background.png'
      Assert-DreamSkinNoReparseComponents $night
      if(![IO.File]::Exists($night)){throw '未找到内置夜间壁纸。'}
      $null=Read-LeafImage $night
    }
    $css.Data=Read-LeafTemplate (Join-Path $Templates ($image.Tone+'\theme.css'))
    $json.Data=Read-LeafTemplate (Join-Path $Templates 'theme.json')
    $files=@($css,$json)
    if(!$reuse){
      $art.Data=$image.Bytes
      $files=@($art)+$files
    }
    Assert-DreamSkinNoReparseComponents $dir
    [void][IO.Directory]::CreateDirectory($dir)
    Publish-LeafWrites $files $Transaction
    return $image.Tone
  } finally {if($held){$held.Dispose()}}
}
