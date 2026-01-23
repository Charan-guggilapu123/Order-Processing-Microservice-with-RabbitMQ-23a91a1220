# Script to run tests
$ScriptDir = $PSScriptRoot
Set-Location $ScriptDir

Write-Output "Running Unit Tests (Order Processor)..."
Push-Location order-processor-service
# Remove existing node_modules to ensure clean install (optional, but good for reproducibility)
# Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue
npm install
npm test
Pop-Location

Write-Output "Installing Test Dependencies (Integration)..."
Push-Location tests
npm install
Pop-Location

Write-Output "Waiting for Docker Services to be Ready..."
# Simple wait, in CI/CD you'd poll health endpoints
Start-Sleep -Seconds 10

Write-Output "Running Integration Tests..."
Push-Location tests
npm test
Pop-Location

