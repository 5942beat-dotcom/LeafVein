# Private verification outputs only. Never sweep an existing build or a sibling directory.
function Assert-LeafVerificationDirectory([string]$Path) {
  for($p=[IO.DirectoryInfo]::new($Path); $p; $p=$p.Parent){
    if($p.Exists -and ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){
      throw "Linked path in verification directory: $p"
    }
  }
}

function New-LeafVerification([string]$Base) {
  Assert-LeafVerificationDirectory $Base
  $id=[guid]::NewGuid().ToString('N')
  $folder=Join-Path $Base "check-$id"
  $null=New-Item -ItemType Directory -Path $folder -ErrorAction Stop
  Assert-LeafVerificationDirectory $folder
  $owner=Join-Path $folder '.check-owner'
  $file=[IO.File]::Open($owner,'CreateNew','Write','None')
  try{$file.Write([Text.Encoding]::ASCII.GetBytes($id),0,32)}finally{$file.Dispose()}
  [pscustomobject]@{Base=$Base;Folder=$folder;Id=$id;Start=(Get-Date -Format o)}
}

function Complete-LeafVerification {
  param($Run,[string]$Name,[string[]]$Manifest,[string[]]$Checksums,[switch]$OneClick,[switch]$Keep)
  if(!('LeafVein.Tests.VerificationFiles' -as [type])){Add-Type -Path "$PSScriptRoot\VerificationFiles.cs"}
  $folder=$Run.Folder
  if($Run.Id -cnotmatch '^[a-f0-9]{32}$' -or $folder -cne (Join-Path $Run.Base "check-$($Run.Id)") -or
     $Name -cnotmatch '^LeafVein-[0-9A-Za-z.+-]+-win-x64$'){throw 'Unexpected verification path'}
  Assert-LeafVerificationDirectory $folder
  $owner=Join-Path $folder '.check-owner'
  if([IO.File]::ReadAllText($owner) -cne $Run.Id){throw 'Verification owner mismatch'}

  # Only the exact names in this invocation's build manifest can be removed.
  $paths=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  $dirs=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach($relative in $Manifest){
    if($relative -match '(^|/)\.{0,2}(/|$)|[:\\]' -or !$paths.Add("$Name/$relative")){throw "Unexpected entry: $relative"}
    for($p=[IO.Path]::GetDirectoryName("$Name/$relative");$p;$p=[IO.Path]::GetDirectoryName($p)){
      [void]$dirs.Add($p.Replace('\','/'))
    }
  }
  foreach($leaf in @('.check-owner','SHA256SUMS','Studio.html',"$Name.zip")){[void]$paths.Add($leaf)}
  if($OneClick){[void]$paths.Add("$Name.exe")}
  $folders=[Collections.Generic.List[IO.DirectoryInfo]]::new()
  $folders.Add([IO.DirectoryInfo]::new($folder))
  $files=[Collections.Generic.List[IO.FileInfo]]::new()
  for($i=0;$i -lt $folders.Count;$i++){
    foreach($item in $folders[$i].EnumerateFileSystemInfos()){
      $rel=[IO.Path]::GetRelativePath($folder,$item.FullName).Replace('\','/')
      if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or !$item.FullName.StartsWith($folder+'\',[StringComparison]::Ordinal)){
        throw "Linked or outside verification entry: $item"
      }
      if($item -is [IO.DirectoryInfo]){
        if(!$dirs.Remove($rel)){throw "Unexpected verification directory: $rel"}
        $folders.Add($item)
      }else{
        if(!$paths.Remove($rel) -or $item.IsReadOnly -or (Get-Item -LiteralPath $item.FullName -Force).LinkType -or
           @(Get-Item -LiteralPath $item.FullName -Stream * -Force).Count -ne 1){throw "Unexpected verification file: $rel"}
        $files.Add($item)
      }
    }
  }
  if($paths.Count -or $dirs.Count){throw 'Missing verification files or directories'}

  $locks=[Collections.Generic.List[Microsoft.Win32.SafeHandles.SafeFileHandle]]::new()
  $handles=@{}
  $identities=@{}
  try{
    foreach($d in $folders){
      $locks.Add([LeafVein.Tests.VerificationFiles]::Lock($d.FullName,$true,$d.FullName -cne $folder -and !$Keep))
    }
    foreach($file in $files){
      $inputHandle=[IO.File]::OpenHandle($file.FullName)
      try{$identities[$file.FullName]=[LeafVein.Tests.VerificationFiles]::Identity($inputHandle,$file.FullName,$false)}
      finally{$inputHandle.Dispose()}
    }
    $argsCheck=@('-Directory',(Join-Path $folder $Name))
    if($OneClick){$argsCheck+='-CheckEmbedded'}
    $check=& "$env:windir\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File "$PSScriptRoot\..\tests\portable.test.ps1" @argsCheck
    if($LASTEXITCODE -ne 0 -or 'PASS portable package validation' -notin $check){throw 'Portable verification failed'}
    if($OneClick -and 'PASS embedded ZIP validation' -notin $check){throw 'One-click verification failed'}

    # Validate the bytes and remove only through these same handles.
    foreach($file in $files){
      $rel=[IO.Path]::GetRelativePath($folder,$file.FullName).Replace('\','/')
      $handle=[LeafVein.Tests.VerificationFiles]::Lock($file.FullName,$false,!$Keep)
      try{
        if([LeafVein.Tests.VerificationFiles]::Identity($handle,$file.FullName,$false) -cne $identities[$file.FullName]){
          throw "File replaced during verification: $rel"
        }
        $handles[$rel]=[IO.FileStream]::new($handle,[IO.FileAccess]::Read)
      }catch{$handle.Dispose();throw}
    }
    $digests=[ordered]@{}
    foreach($rel in $handles.Keys){
      $digests[$rel]=(Get-FileHash -InputStream $handles[$rel] -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    foreach($key in '.check-owner','SHA256SUMS'){
      $stream=$handles[$key]
      $stream.Position=0
      $reader=[IO.StreamReader]::new($stream,[Text.Encoding]::UTF8,$false,1024,$true)
      try{$content=$reader.ReadToEnd()}finally{$reader.Dispose()}
      $expectedText=if($key -eq '.check-owner'){$Run.Id}else{($Checksums -join [char]10)+[char]10}
      if($content -cne $expectedText){throw "Changed verification metadata: $key"}
    }
    foreach($line in $Checksums){
      if($line -cnotmatch '^([0-9a-f]{64})  (.+)$' -or $digests[$Matches[2]] -cne $Matches[1]){throw "Changed artifact: $line"}
    }
    if($digests['Studio.html'] -cne $digests["$Name/Studio.html"]){throw 'Studio copy mismatch'}
    $expected=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach($entry in $Manifest){[void]$expected.Add("$Name/$entry")}
    $handles["$Name.zip"].Position=0
    $zip=[IO.Compression.ZipArchive]::new($handles["$Name.zip"],[IO.Compression.ZipArchiveMode]::Read,$true)
    try{
      foreach($entry in $zip.Entries){
        if(!$expected.Remove($entry.FullName)){throw "Unexpected ZIP member: $($entry.FullName)"}
        $stream=$entry.Open()
        try{$value=(Get-FileHash -InputStream $stream -Algorithm SHA256).Hash.ToLowerInvariant()}finally{$stream.Dispose()}
        if($value -cne $digests[$entry.FullName]){throw "ZIP mismatch: $($entry.FullName)"}
      }
      if($expected.Count){throw 'Missing ZIP members'}
    }finally{$zip.Dispose()}

    $report=[ordered]@{name=$Name;started=$Run.Start;verified=Get-Date -Format o;kept=[bool]$Keep
      zipEntries=$Manifest.Count;checks=@($check);sha256=$digests}
    $receipt=Join-Path $folder 'verification.json'
    $stream=[IO.File]::Open($receipt,'CreateNew','Write','None')
    try{
      $bytes=[Text.Encoding]::UTF8.GetBytes(($report|ConvertTo-Json -Depth 4))
      $stream.Write($bytes,0,$bytes.Length)
    }finally{$stream.Dispose()}
    if(!$Keep){
      # All expected files and directories are still open. An extra entry means keep the run.
      $total=0
      foreach($d in $folders){$total+=$d.GetFileSystemInfos().Count}
      if($total -ne $files.Count+$folders.Count){throw 'Verification directory changed'}
      foreach($stream in $handles.Values){[LeafVein.Tests.VerificationFiles]::Remove($stream.SafeFileHandle)}
      foreach($stream in $handles.Values){$stream.Dispose()}
      for($i=$locks.Count-1;$i -gt 0;$i--){
        [LeafVein.Tests.VerificationFiles]::Remove($locks[$i])
        $locks[$i].Dispose()
      }
    }
  }finally{
    foreach($stream in $handles.Values){$stream.Dispose()}
    foreach($h in $locks){$h.Dispose()}
  }
  "VERIFIED=$receipt"
}
