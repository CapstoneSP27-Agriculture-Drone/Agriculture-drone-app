param(
    [switch]$Force
)

$ErrorActionPreference = "Stop"

$modelsDir = Join-Path $PSScriptRoot "..\models"
if (-not (Test-Path $modelsDir)) {
    New-Item -ItemType Directory -Path $modelsDir -Force | Out-Null
}

$models = @(
    @{
        Name    = "face_detection_yunet_2023mar.onnx"
        Url     = "https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
        MinSize = 100KB
    },
    @{
        Name    = "face_recognition_sface_2021dec.onnx"
        Url     = "https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx"
        MinSize = 30MB
    }
)

foreach ($m in $models) {
    $dest = Join-Path $modelsDir $m.Name
    if (-not $Force -and (Test-Path $dest)) {
        $existingSize = (Get-Item $dest).Length
        if ($existingSize -ge $m.MinSize) {
            Write-Host "[OK] Da co $($m.Name) ($([Math]::Round($existingSize / 1MB, 2)) MB) - bo qua. Dung -Force de tai lai."
            continue
        }
        Write-Host "[WARN] File $($m.Name) khong du dung luong ($existingSize bytes), dang tai lai..."
    }

    Write-Host "[DOWNLOAD] $($m.Name)..."
    Invoke-WebRequest -Uri $m.Url -OutFile $dest -UseBasicParsing
    $size = (Get-Item $dest).Length
    if ($size -lt $m.MinSize) {
        Remove-Item $dest -Force -ErrorAction SilentlyContinue
        throw "Tai file $($m.Name) that bai (dung luong qua nho: $size bytes)."
    }
    Write-Host "[DONE] $($m.Name) ($([Math]::Round($size / 1MB, 2)) MB)"
}

Write-Host "Hoan tat! Thu muc model: $((Resolve-Path $modelsDir).Path)"
