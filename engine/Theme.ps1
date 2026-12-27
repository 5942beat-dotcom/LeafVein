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

function Write-LeafBytes([string]$Path,[byte[]]$Data,[switch]$CreateOnly) {
  Assert-DreamSkinNoReparseComponents $Path
  $tmp=$Path+'.'+[Guid]::NewGuid().ToString('N')+'.tmp'
  try {
    [IO.File]::WriteAllBytes($tmp,$Data)
    if(!$CreateOnly -and [IO.File]::Exists($Path)) {
      # Windows PowerShell 5.1 converts a null string argument to an empty
      # path. Use a sibling backup and release it only after replacement.
      $prior=$tmp+'.replaced'
      [IO.File]::Replace($tmp,$Path,$prior)
      [IO.File]::Delete($prior)
    } else { [IO.File]::Move($tmp,$Path) }
  } finally {
    if([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}
  }
}

function Initialize-LeafTheme {
  param([string]$Root,[string]$Templates,[string]$ImageFile,[switch]$UseDefault)
  $dir=Join-Path $Root 'active'
  $art=Join-Path $dir 'background.png'
  Assert-DreamSkinNoReparseComponents $dir
  Assert-DreamSkinNoReparseComponents $art
  $firstInstall=!$ImageFile -and !$UseDefault
  if (!$ImageFile) {
    $ImageFile=if(!$UseDefault -and [IO.File]::Exists($art)){$art}else{Join-Path $Templates 'background.png'}
  }
  $image=Read-LeafImage $ImageFile
  $json=[IO.File]::ReadAllBytes((Join-Path $Templates 'theme.json'))
  $css=[IO.File]::ReadAllBytes((Join-Path $Templates ($image.Tone+'\theme.css')))
  foreach($item in $art,(Join-Path $dir 'theme.css'),(Join-Path $dir 'theme.json')){
    Assert-DreamSkinNoReparseComponents $item
    if([IO.Directory]::Exists($item)){throw '主题文件路径已被文件夹占用。'}
  }
  [void][IO.Directory]::CreateDirectory($dir)
  # A user image never determines a path under the profile. Write the image
  # before its descriptor, so a first install cannot advertise a missing PNG.
  if($ImageFile -ine $art){Write-LeafBytes $art $image.Bytes -CreateOnly:$firstInstall}
  Write-LeafBytes (Join-Path $dir 'theme.css') $css
  Write-LeafBytes (Join-Path $dir 'theme.json') $json
  return $image.Tone
}
