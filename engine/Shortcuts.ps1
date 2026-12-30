# Loaded by the shortcut manager or after explicit opt-in on first launch.
function Test-LeafOriginalContext($Context){
  [bool]($Context -and $Context.PSObject.Properties['Original'] -and $Context.Original)
}

function Assert-LeafOriginalPackage([string]$BaseDir){
  if(!$BaseDir){throw '无法确定本机原版入口目录。'}
  foreach($rel in 'engine\Desktop.ps1','engine\Native.ps1','engine\scripts\native-pipe.mjs','engine\scripts\native-session.mjs','native-preferences.json'){
    $item=Join-Path $BaseDir $rel
    Assert-DreamSkinNoReparseComponents $item
    if(![IO.File]::Exists($item)){
      throw '此目录未包含本机原版入口所需组件，无法管理 Original 快捷方式。'
    }
  }
}

function Get-LeafShortcutContext {
  param([switch]$Original)
  $baseDir=Split-Path -Parent $PSScriptRoot
  if($Original){Assert-LeafOriginalPackage $baseDir}
  $exe=$null
  try {
    $app=Get-DreamSkinCodexInstall
    Assert-DreamSkinCodexDirectLaunchTarget $app
    if($app.AppUserModelId -ceq 'OpenAI.Codex_2p2nqsd0c76g0!App' -and
       (Get-AuthenticodeSignature -LiteralPath $app.Executable).Status -eq 'Valid'){
      $exe=$app.Executable
    }
  } catch { } # An existing LeafVein link can still be removed without the app.
  [pscustomobject]@{
    Original=[bool]$Original
    Desktop=[Environment]::GetFolderPath('DesktopDirectory')
    Programs=[Environment]::GetFolderPath('Programs')
    Startup=[Environment]::GetFolderPath('Startup','DoNotVerify')
    Store=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LeafVein\shortcuts-v1'
    Launcher=Join-Path $baseDir 'Start.cmd'
    Executable=$exe
  }
}

function Get-LeafLinkDigest([byte[]]$Bytes){
  $sha=[Security.Cryptography.SHA256]::Create()
  try { [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','') }
  finally { $sha.Dispose() }
}

function Read-LeafLinkFile($Path,$Limit=1048576){
  Assert-DreamSkinNoReparseComponents $Path
  $file=Get-Item -LiteralPath $Path -Force -ErrorAction Stop
  if($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]'System,Hidden,Offline,ReadOnly') -or
     $file.Length -lt 1 -or $file.Length -gt $Limit){throw '文件不属于可管理的普通快捷方式或备份。'}
  return ,([IO.File]::ReadAllBytes($Path))
}

function Get-LeafLinkDescription($Context){
  if(Test-LeafOriginalContext $Context){return 'LeafVein · ChatGPT 原版配置'}
  return 'LeafVein · 叶脉主题'
}

function Get-LeafLinkTarget($Context,[switch]$Legacy){
  # Launcher remains the stable package identity for existing v1 backups.
  $isOriginal=Test-LeafOriginalContext $Context
  $dir=[IO.Path]::GetDirectoryName($Context.Launcher)
  if($isOriginal){Assert-LeafOriginalPackage $dir}
  elseif(!$Legacy){
    $portable=Join-Path $dir 'LeafVein.exe'
    Assert-DreamSkinNoReparseComponents $portable
    if([IO.File]::Exists($portable)){
      return [pscustomobject]@{Target=$portable; Arguments=''; Entry=$portable; WindowStyle=1}
    }
    if([IO.File]::Exists((Join-Path $dir 'runtime\node.exe'))){throw '未找到叶脉启动器，请重新解压完整包。'}
  }
  $entry=Join-Path $dir 'engine\Desktop.ps1'
  Assert-DreamSkinNoReparseComponents $entry
  if([IO.File]::Exists($entry)){
    $hostPath=Join-Path ([Environment]::GetFolderPath('System')) 'WindowsPowerShell\v1.0\powershell.exe'
    if(![IO.File]::Exists($hostPath)){throw '找不到 Windows PowerShell。'}
    $mode=if($isOriginal){' -Action Original'}else{''}
    return [pscustomobject]@{
      Target=$hostPath; Arguments='-NoLogo -NoProfile -STA -WindowStyle Hidden -File "'+$entry+'"'+$mode
      Entry=$entry; WindowStyle=7
    }
  }
  if($isOriginal){throw '本机试用启动脚本不存在。'}
  [pscustomobject]@{Target=$Context.Launcher;Arguments='';Entry=$Context.Launcher;WindowStyle=1}
}

# Only the package family is case-insensitive. Do not accept variations in
# the shell command, quoting, app ID, or any additional command arguments.
function Test-LeafStoreLinkId([string]$Value,[string]$Prefix='',[string]$Suffix=''){
  $family='OpenAI.Codex_2p2nqsd0c76g0'
  $end='!App'+$Suffix
  return ($Value.Length -eq ($Prefix.Length+$family.Length+$end.Length) -and
    $Value.StartsWith($Prefix,[StringComparison]::Ordinal) -and
    $Value.EndsWith($end,[StringComparison]::Ordinal) -and
    [string]::Equals($Value.Substring($Prefix.Length,$family.Length),$family,[StringComparison]::OrdinalIgnoreCase))
}

function Get-LeafLinkType($Context,$Path,[string]$ManagedPath){
  $isOriginal=Test-LeafOriginalContext $Context
  $link=(New-Object -ComObject WScript.Shell).CreateShortcut($Path)
  $target=[string]$link.TargetPath
  $arg=[string]$link.Arguments
  if($link.Description -ceq (Get-LeafLinkDescription $Context) -or
     (!$isOriginal -and $link.Description -ceq 'LeafVein · 叶脉独立主题窗口')){
    if(!$isOriginal -and $target -ieq $Context.Launcher -and !$arg){return 'LeafVein'}
    $spec=Get-LeafLinkTarget $Context
    if($target -ieq $spec.Target -and $arg -ceq $spec.Arguments){return 'LeafVein'}
    if(!$isOriginal -and $spec.Target -like '*\LeafVein.exe'){
      $old=Get-LeafLinkTarget $Context -Legacy
      if($target -ieq $old.Target -and $arg -ceq $old.Arguments){return 'LeafVein'}
    }
    return
  }
  $prefix='shell:AppsFolder\'
  $shell=New-Object -ComObject Shell.Application
  $item=$shell.Namespace([IO.Path]::GetDirectoryName($Path)).ParseName([IO.Path]::GetFileName($Path))
  $identity=$item.ExtendedProperty('System.AppUserModel.ID')
  if($identity -and !(Test-LeafStoreLinkId $identity)){return}
  if(!$target -and !$arg){
    # Native AppsFolder links use a PIDL. WScript reports an empty TargetPath.
    $parsed=$item.ExtendedProperty('System.Link.TargetParsingPath')
    if((Test-LeafStoreLinkId $parsed) -or (Test-LeafStoreLinkId $parsed $prefix)){return 'AppsFolder'}
  } elseif($target -ieq (Join-Path ([Environment]::GetFolderPath('Windows')) 'explorer.exe') -and
           ((Test-LeafStoreLinkId $arg $prefix) -or (Test-LeafStoreLinkId $arg ('"'+$prefix) '"'))){
    return 'AppsFolder'
  } elseif($Context.Executable -and $target -ieq $Context.Executable -and !$arg){
    return 'Store'
  } elseif($ManagedPath -and !$arg -and $target -match '\A[A-Za-z]:\\(?:[^\\/:]+\\)*app\\ChatGPT\.exe\z'){
    # A v1 managed link uses the verified executable at replacement time as
    # its icon. Only the digest-checked owner's link can corroborate an old
    # direct target. This classification never authorizes restoring its bytes.
    $icon=[string]((New-Object -ComObject WScript.Shell).CreateShortcut($ManagedPath)).IconLocation
    if($icon -match ('\A'+[regex]::Escape($target)+',\s*0\z')){return 'PreviousStore'}
  }
}

function Get-LeafShortcut($Context,[string]$Key){
  # Do not take a path from the renderer, dialog, or backup. No recursive search.
  if($Key -cnotmatch '^(Desktop|Programs)-(ChatGPT|Codex)$' -and $Key -cne 'Desktop-LeafVein'){
    throw '仅支持桌面和开始菜单顶层的指定入口。'
  }
  $area,$name=$Key.Split('-')
  $dedicated=$Key -ceq 'Desktop-LeafVein'
  if($dedicated){$name='ChatGPT · 叶脉'}
  $folder=$Context.$area
  $location=if($area -eq 'Desktop'){'桌面'}else{'开始菜单'}
  $record=Join-Path $Context.Store "$Key.json"
  $row=[pscustomobject]@{
    Key=$Key; Label="$location  /  $name"; Action='Blocked'; Reason=''
    Path=''; Record=$record; Digest=''; RecordDigest=''; Original=$null
  }
  try {
    if(Test-LeafOriginalContext $Context){
      Assert-LeafOriginalPackage ([IO.Path]::GetDirectoryName([string]$Context.Launcher))
    }
    if(!$folder -or ![IO.Directory]::Exists($folder) -or !$Context.Startup -or
       ($folder.TrimEnd('\')+'\').StartsWith($Context.Startup.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){
      throw '系统目录不可用，或指向登录启动目录。'
    }
    $row.Path=Join-Path $folder "$name.lnk"
    Assert-DreamSkinNoReparseComponents $row.Path
    Assert-DreamSkinNoReparseComponents $record
    if(Test-Path -LiteralPath $record){
      $data=Read-LeafLinkFile $record 2097152
      $row.RecordDigest=Get-LeafLinkDigest $data
      $saved=[Text.Encoding]::UTF8.GetString($data) | ConvertFrom-Json -ErrorAction Stop
      if($saved.Version -ne 1){
        throw '管理记录版本不受支持，已保留原备份。'
      }
      if($saved.Path -ine $row.Path){
        throw '快捷方式位置与原记录不一致，已保留原备份。请回到原位置核对并还原。'
      }
      if($saved.Launcher -ine $Context.Launcher){
        $oldDir=if($saved.Launcher){[IO.Path]::GetDirectoryName([string]$saved.Launcher)}else{''}
        $actionName=if($dedicated){'移除'}else{'还原'}
        if($oldDir){
          throw ('此入口当前由旧目录管理，叶脉不会自动改写。请先打开旧目录的 Shortcut.cmd '+$actionName+'旧入口，再回到当前版本设置。'+[Environment]::NewLine+'旧目录：'+$oldDir)
        }
        throw ('此入口当前由其他叶脉目录管理，叶脉不会自动改写。请先回原目录运行 Shortcut.cmd '+$actionName+'旧入口。')
      }
      if(![IO.File]::Exists($row.Path)){throw '入口已被移走或删除，原备份已保留。'}
      $row.Digest=Get-LeafLinkDigest (Read-LeafLinkFile $row.Path)
      if($row.Digest -cne $saved.Digest -or (Get-LeafLinkType $Context $row.Path) -cne 'LeafVein'){
        if($row.Digest -ceq $saved.Digest){
          $existingDesc=[string]((New-Object -ComObject WScript.Shell).CreateShortcut($row.Path)).Description
          $isOriginal=Test-LeafOriginalContext $Context
          if($isOriginal -and $existingDesc -cin 'LeafVein · 叶脉独立主题窗口','LeafVein · 叶脉主题'){
            throw '此入口当前由独立版管理，原版模式不会接管或修改它。请先在独立版 Shortcut.cmd 中还原或移除。'
          }
          if(!$isOriginal -and $existingDesc -ceq 'LeafVein · ChatGPT 原版配置'){
            throw '此入口当前由原版配置模式管理，独立版不会接管或修改它。请先在原版快捷方式设置中还原或移除。'
          }
        }
        throw '入口已被改动，叶脉不会覆盖或删除它。'
      }
      if($dedicated){
        $row.Action='Remove'
      } else {
        $row.Original=[Convert]::FromBase64String($saved.Original)
        if(!$row.Original.Length -or (Get-LeafLinkDigest $row.Original) -cne $saved.OriginalDigest){
          throw '原快捷方式备份校验失败，已保留现场。'
        }
        $row.Action='Restore'
      }
      return $row
    }
    $exists=Test-Path -LiteralPath $row.Path
    if(!$exists -and !$dedicated){return}
    if($exists -and $dedicated){throw '已有同名文件，无法确认归属，叶脉不会覆盖它。'}
    if(!$Context.Executable){throw '无法验证商店版 ChatGPT 的安装与签名。'}
    if($exists){
      $row.Original=Read-LeafLinkFile $row.Path
      $row.Digest=Get-LeafLinkDigest $row.Original
      if((Get-LeafLinkType $Context $row.Path) -notin 'Store','AppsFolder'){
        throw '此入口的目标或参数不符合要求，已跳过。'
      }
    }
    Assert-DreamSkinNoReparseComponents $Context.Launcher
    if(![IO.File]::Exists($Context.Launcher)){throw '找不到叶脉发行目录中的 Start.cmd。'}
    $row.Action=if($dedicated){'Create'}else{'Replace'}
  } catch {
    $row.Reason=$_.Exception.Message
  }
  return $row
}

function Get-LeafShortcuts($Context){
  foreach($key in 'Desktop-ChatGPT','Desktop-Codex','Programs-ChatGPT','Programs-Codex','Desktop-LeafVein'){
    Get-LeafShortcut $Context $key
  }
}

function Assert-LeafShortcutRecordDigest($Row,[string]$Path){
  if((Get-LeafLinkDigest (Read-LeafLinkFile $Path 2097152)) -cne $Row.RecordDigest){
    throw '操作期间管理记录已改变，已保留该记录。'
  }
}

function Invoke-LeafShortcut($Context,$Selection,[switch]$OfferStoreRecovery,[string]$ConfirmedStoreExecutable){
  # Re-read the fixed slot after confirmation, even if the dialog has stayed open.
  $row=Get-LeafShortcut $Context $Selection.Key
  if(!$row -or $row.Action -notin 'Create','Replace','Remove','Restore' -or $row.Action -cne $Selection.Action -or
     $row.Path -ine $Selection.Path -or $row.Digest -cne $Selection.Digest -or $row.RecordDigest -cne $Selection.RecordDigest){
    throw '入口或备份已改变。请重新打开快捷方式设置。'
  }
  $recover=$PSBoundParameters.ContainsKey('ConfirmedStoreExecutable')
  if($recover -and ($row.Action -cne 'Restore' -or !$ConfirmedStoreExecutable -or
      $Context.Executable -ine $ConfirmedStoreExecutable)){
    throw '商店安装或所选入口已改变，请重新核对后确认。'
  }
  $install=$row.Action -in 'Create','Replace'
  $temp=Join-Path ([IO.Path]::GetDirectoryName($row.Path)) ("LeafVein-"+[Guid]::NewGuid().ToString('N')+".lnk")
  $hold="$temp.held"
  $staged=$committed=$ownRecord=$false
  try {
    if($install){
      $spec=Get-LeafLinkTarget $Context
      $link=(New-Object -ComObject WScript.Shell).CreateShortcut($temp)
      $link.TargetPath=$spec.Target
      $link.Arguments=$spec.Arguments
      $link.WindowStyle=$spec.WindowStyle
      $link.WorkingDirectory=[IO.Path]::GetDirectoryName($Context.Launcher)
      $link.IconLocation="$($Context.Executable),0"
      $link.Description=Get-LeafLinkDescription $Context
      $link.Save()
      if((Get-LeafLinkType $Context $temp) -cne 'LeafVein'){throw '无法校验新快捷方式。'}
      $saved=@{
        Version=1; Path=$row.Path; Launcher=$Context.Launcher; Digest=Get-LeafLinkDigest (Read-LeafLinkFile $temp)
        OriginalDigest=$row.Digest; Original=if($row.Original){[Convert]::ToBase64String($row.Original)}else{''}
      }
      $bytes=[Text.Encoding]::UTF8.GetBytes(($saved | ConvertTo-Json -Compress))
      [void][IO.Directory]::CreateDirectory($Context.Store)
      Assert-DreamSkinNoReparseComponents $row.Record
      $stream=[IO.File]::Open($row.Record,'CreateNew','Write','None')
      $ownRecord=$true
      try {$stream.Write($bytes,0,$bytes.Length); $stream.Flush($true)} finally {$stream.Dispose()}
    } elseif($row.Action -eq 'Restore'){
      [IO.File]::WriteAllBytes($temp,$row.Original)
      $type=Get-LeafLinkType $Context $temp -ManagedPath $row.Path
      if($type -in 'Store','PreviousStore' -and (!$Context.Executable -or ![IO.File]::Exists($Context.Executable))){
        throw '无法验证当前商店版 ChatGPT 的安装与签名，已保留原入口和备份。'
      }
      if($type -ceq 'PreviousStore'){
        # Get-LeafShortcutContext only supplies Executable after checking this
        # exact application ID, the registered Store package and its signature.
        $entry='shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!App'
        if(!$recover){
          if(!$OfferStoreRecovery){throw '备份指向旧版 ChatGPT.exe，需要另行确认恢复商店入口。'}
          return [pscustomobject]@{Entry=$entry;Executable=$Context.Executable}
        }
        # Discard the inspection copy. Never carry forward the old target,
        # working directory, arguments or other properties of the backup.
        [IO.File]::Delete($temp)
        $link=(New-Object -ComObject WScript.Shell).CreateShortcut($temp)
        $link.TargetPath=Join-Path ([Environment]::GetFolderPath('Windows')) 'explorer.exe'
        $link.Arguments=$entry
        $link.IconLocation="$($Context.Executable),0"
        $link.Description='ChatGPT'
        $link.Save()
        $newDigest=Get-LeafLinkDigest (Read-LeafLinkFile $temp)
        if((Get-LeafLinkType $Context $temp) -cne 'AppsFolder'){throw '无法校验新的商店入口，已停止还原。'}
      } elseif($recover -or $type -notin 'Store','AppsFolder'){
        throw '无法核实备份中的原入口，已停止还原。'
      }
    }
    if($row.Action -ne 'Create'){
      # Stage on the same volume. Never overwrite a file that appeared after confirmation.
      [IO.File]::Move($row.Path,$hold)
      $staged=$true
      if((Get-LeafLinkDigest (Read-LeafLinkFile $hold)) -cne $row.Digest){throw '操作期间快捷方式已改变，已停止操作。'}
    }
    if($recover){
      # Keep the complete v1 record byte-for-byte, outside the fixed active
      # slot. A failed publication must put both the record and link back.
      $archive=Join-Path $Context.Store ($row.Key+'.original-'+[Guid]::NewGuid().ToString('N')+'.json')
      Assert-DreamSkinNoReparseComponents $archive
      Assert-LeafShortcutRecordDigest $row $row.Record
      [IO.File]::Move($row.Record,$archive)
      try {
        Assert-LeafShortcutRecordDigest $row $archive
        if((Get-LeafLinkDigest (Read-LeafLinkFile $temp)) -cne $newDigest){throw '新的商店入口已改变，已停止还原。'}
        [IO.File]::Move($temp,$row.Path)
      } catch {
        try {[IO.File]::Move($archive,$row.Record)}
        catch {throw "无法放回管理记录，原备份保留在 $archive"}
        throw
      }
    } elseif($row.Action -ne 'Remove'){[IO.File]::Move($temp,$row.Path)}
    $committed=$true
    if($staged){[IO.File]::Delete($hold)}
    if($recover){return $archive}
    if(!$install){
      Assert-LeafShortcutRecordDigest $row $row.Record
      [IO.File]::Delete($row.Record)
    }
  } finally {
    if(!$committed){
      if($staged){
        try {[IO.File]::Move($hold,$row.Path)}
        catch {throw "原位置已被占用，文件保留在 $hold"}
      }
      if($ownRecord){[IO.File]::Delete($row.Record)}
      if([IO.File]::Exists($temp)){[IO.File]::Delete($temp)}
    }
  }
}

# First launch may only create the separate desktop entry. Never replace or
# retarget an existing link, even if the user already owns the filename.
function Add-LeafDesktopShortcut($Context){
  $item=Get-LeafShortcut $Context 'Desktop-LeafVein'
  if($item.Action -eq 'Remove'){return} # Already points to this package.
  if($item.Action -ne 'Create'){throw $item.Reason}
  Invoke-LeafShortcut $Context $item
}
