# This binds the ordered, compact JSON array emitted by whispers.mjs for
# 03,05,...,21.mp3. It contains no media. A preview never inherits approval.
function Assert-LeafPortraitAudio([string]$Renderer, [string]$Edition, [bool]$Required) {
    $fields=[regex]::Matches($Renderer,'"portraitJa"\s*:')
    if (!$fields.Count -and !$Required) { return }
    $reject='检测到仅供本机试听的连点日配，或发行录音缺失、顺序或内容不符。'
    if ($Edition -cne 'voice' -or $fields.Count -ne 1) { throw $reject }
    $start=$fields[0].Index+$fields[0].Length
    $end=$Renderer.IndexOf(']', $start)
    if ($end -lt $start -or $end-$start -gt 2MB -or $Renderer[$start] -ne '[') { throw $reject }
    $array=$Renderer.Substring($start, $end-$start+1)
    $digest=[Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($array))
    if ([Convert]::ToHexString($digest) -ine '9176bf2458fc17460b04a31350e907927e068127bf2cd58e13ede6090cb08041') {
        throw $reject
    }
}
