$ErrorActionPreference = 'Stop'

$src = 'C:\Users\Seungjong\.claude'
$dst = 'C:\Users\Seungjong\Documents\obsidian\회사용\04_Archive\claude\.claude-archive.zip'

# 통째 제외 디렉토리 (~/.claude 바로 아래)
$excludeRel = @('_archived', 'plugins', 'file-history', 'shell-snapshots')
$excludeFiles = @('.credentials.json')

# projects/<slug>/ 안에서 memory/만 포함, 나머지(jsonl·subagents·tool-results·...)는 제외
$projectsDir = Join-Path $src 'projects'

$dstDir = Split-Path $dst -Parent
if (-not (Test-Path $dstDir)) {
    New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
    Write-Host "[info] 대상 폴더 생성: $dstDir"
}

if (Test-Path $dst) {
    Remove-Item $dst -Force
    Write-Host "[info] 기존 파일 제거: $dst"
}

$srcFull = (Resolve-Path $src).Path
$excludeFulls = $excludeRel | ForEach-Object { (Join-Path $srcFull $_) + [System.IO.Path]::DirectorySeparatorChar }
$excludeFilesFull = $excludeFiles | ForEach-Object { (Join-Path $srcFull $_) }
$projectsFull = (Join-Path $srcFull 'projects') + [System.IO.Path]::DirectorySeparatorChar

# projects/<slug>/memory/만 통과하도록 판정 함수
function Test-IncludeFile {
    param([string]$full)

    # 통째 제외 디렉토리
    foreach ($ex in $excludeFulls) {
        if ($full.StartsWith($ex, [System.StringComparison]::OrdinalIgnoreCase)) { return $false }
    }
    # 통째 제외 파일
    foreach ($ex in $excludeFilesFull) {
        if ([string]::Equals($full, $ex, [System.StringComparison]::OrdinalIgnoreCase)) { return $false }
    }
    # projects/<slug>/ 안이면 memory/ 만 포함
    if ($full.StartsWith($projectsFull, [System.StringComparison]::OrdinalIgnoreCase)) {
        $relFromProjects = $full.Substring($projectsFull.Length)
        $parts = $relFromProjects -split '[\\/]'
        if ($parts.Length -lt 2) { return $false }
        $secondSeg = $parts[1]
        if ($secondSeg -ieq 'memory') { return $true }
        return $false
    }
    return $true
}

# 제외 폴더 크기 로깅
foreach ($rel in $excludeRel) {
    $exDir = Join-Path $src $rel
    if (Test-Path $exDir) {
        $exSize = (Get-ChildItem $exDir -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
        Write-Host ("[info] 제외 폴더 {0} 크기: {1} MB" -f $rel, [Math]::Round($exSize/1MB,1))
    }
}

# projects/<slug>/ 안 memory/ 포함 사이즈 로깅
if (Test-Path $projectsDir) {
    $memoryTotal = 0
    $cacheTotal = 0
    Get-ChildItem $projectsDir -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object {
        $slugDir = $_.FullName
        $memDir = Join-Path $slugDir 'memory'
        if (Test-Path $memDir) {
            $memSize = (Get-ChildItem $memDir -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
            $memoryTotal += [int64]$memSize
        }
        Get-ChildItem $slugDir -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'memory' } | ForEach-Object {
            if ($_.PSIsContainer) {
                $sz = (Get-ChildItem $_.FullName -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
                $cacheTotal += [int64]$sz
            } else {
                $cacheTotal += [int64]$_.Length
            }
        }
    }
    Write-Host ("[info] projects/<slug>/memory/ 포함 사이즈: {0} MB" -f [Math]::Round($memoryTotal/1MB,1))
    Write-Host ("[info] projects/<slug>/ 안 cache 제외 사이즈: {0} MB" -f [Math]::Round($cacheTotal/1MB,1))
}

Write-Host "[info] 파일 수집 중..."
$files = Get-ChildItem -Path $src -Recurse -Force -File -ErrorAction SilentlyContinue | Where-Object {
    Test-IncludeFile $_.FullName
}

$totalCount = $files.Count
$totalBytes = ($files | Measure-Object Length -Sum).Sum
Write-Host ("[info] 포함 파일 수: {0}, 총 크기: {1} MB" -f $totalCount, [Math]::Round($totalBytes/1MB,1))

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zipStream = [System.IO.File]::Open($dst, [System.IO.FileMode]::Create)
$zip = New-Object System.IO.Compression.ZipArchive($zipStream, [System.IO.Compression.ZipArchiveMode]::Create)

try {
    $i = 0
    $skipped = 0
    foreach ($f in $files) {
        $i++
        $rel = $f.FullName.Substring($srcFull.Length).TrimStart('\','/')
        $entryName = $rel -replace '\\','/'
        $entryStream = $null
        $fileStream = $null
        try {
            $entry = $zip.CreateEntry($entryName, [System.IO.Compression.CompressionLevel]::Optimal)
            $entryStream = $entry.Open()
            $fileStream = [System.IO.File]::Open($f.FullName, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
            $fileStream.CopyTo($entryStream)
        } catch {
            $skipped++
            Write-Host ("[warn] 건너뜀: {0} ({1})" -f $rel, $_.Exception.Message)
        } finally {
            # 소스 열기 실패로 항목 스트림이 열린 채 남으면 다음 CreateEntry가 연쇄 실패한다 — 항상 닫는다
            if ($fileStream) { $fileStream.Dispose() }
            if ($entryStream) { $entryStream.Dispose() }
        }
        if ($i % 1000 -eq 0) {
            Write-Host ("[progress] {0}/{1}" -f $i, $totalCount)
        }
    }
    Write-Host ("[info] 처리: {0}, 건너뜀: {1}" -f ($i - $skipped), $skipped)
} finally {
    $zip.Dispose()
    $zipStream.Dispose()
}

$zipInfo = Get-Item $dst
Write-Host ("[done] {0} ({1} MB)" -f $zipInfo.FullName, [Math]::Round($zipInfo.Length/1MB,1))
