$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting Andaaz Se Backend (http://127.0.0.1:8000)..." -ForegroundColor Yellow
$backendProc = Start-Process -FilePath "$Root\.venv\Scripts\python.exe" `
    -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory "$Root\backend" `
    -PassThru

Write-Host "Starting Andaaz Se Frontend (http://localhost:5173)..." -ForegroundColor Cyan
$frontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev" `
    -WorkingDirectory "$Root\frontend" `
    -PassThru

Write-Host ""
Write-Host "Andaaz Se is running!" -ForegroundColor Green
Write-Host "  Frontend Studio: http://localhost:5173"
Write-Host "  Backend API Docs: http://127.0.0.1:8000/docs"
Write-Host "Press Ctrl+C or close both windows to stop."

try {
    Wait-Process -Id $frontendProc.Id
} finally {
    if (!$backendProc.HasExited) { Stop-Process -Id $backendProc.Id -Force }
}
