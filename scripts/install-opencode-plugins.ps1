# Target OS: Windows (PowerShell)
param(
    [ValidateSet("global", "project")]
    [string]$Mode = "global"
)

$PluginDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

if ($Mode -eq "project") {
    $ConfigDir = Join-Path (Get-Location) ".opencode"
} else {
    $ConfigDir = "$env:APPDATA\opencode"
    if (-not (Test-Path $ConfigDir)) {
        $ConfigDir = "$env:USERPROFILE\.config\opencode"
    }
}

Write-Host "Installing opencode plugins to: $ConfigDir"

$Dirs = @("agents", "commands", "skills", "tools")
foreach ($Dir in $Dirs) {
    $null = New-Item -ItemType Directory -Force -Path (Join-Path $ConfigDir $Dir)
}

Copy-Item -Force "$PluginDir\plugins\spec-refiner\assets\agents\spec-refiner.md" (Join-Path $ConfigDir "agents\")
Copy-Item -Force "$PluginDir\plugins\spec-refiner\assets\commands\refine.md" (Join-Path $ConfigDir "commands\")
Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\commands\tdd.md" (Join-Path $ConfigDir "commands\")
Copy-Item -Force "$PluginDir\plugins\build-workflow\assets\commands\build.md" (Join-Path $ConfigDir "commands\")

Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\agents\implementer.md" (Join-Path $ConfigDir "agents\")
Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\agents\refactorer.md" (Join-Path $ConfigDir "agents\")
Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\agents\test-reviewer.md" (Join-Path $ConfigDir "agents\")
Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\agents\test-writer.md" (Join-Path $ConfigDir "agents\")

$SkillDir = Join-Path $ConfigDir "skills\tdd-workflow"
$null = New-Item -ItemType Directory -Force -Path $SkillDir
Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\skills\tdd-workflow\SKILL.md" (Join-Path $SkillDir "SKILL.md")

Copy-Item -Force "$PluginDir\plugins\pr-agent\assets\agents\pr-agent.md" (Join-Path $ConfigDir "agents\")
Copy-Item -Force "$PluginDir\plugins\pr-agent\assets\commands\pr.md" (Join-Path $ConfigDir "commands\")
Copy-Item -Force "$PluginDir\plugins\pr-agent\assets\tools\*.ts" (Join-Path $ConfigDir "tools\")

Copy-Item -Force "$PluginDir\plugins\tdd-workflow\assets\tools\*.ts" (Join-Path $ConfigDir "tools\")

Write-Host "All files copied."

$ToolFiles = Get-ChildItem (Join-Path $ConfigDir "tools\*.ts") -ErrorAction SilentlyContinue
if ($ToolFiles) {
    $PkgJson = Join-Path $ConfigDir "package.json"
    if (-not (Test-Path $PkgJson)) {
        @'
{
  "name": "opencode-tools",
  "private": true,
  "type": "module",
  "dependencies": {
    "@opencode-ai/plugin": "latest"
  }
}
'@ | Set-Content -Path $PkgJson
    }
    if (Get-Command bun -ErrorAction SilentlyContinue) {
        Push-Location $ConfigDir
        bun install
        Pop-Location
    } elseif (Get-Command npm -ErrorAction SilentlyContinue) {
        Push-Location $ConfigDir
        npm install
        Pop-Location
    } else {
        Write-Warning "No package manager found. Install bun or npm to compile tool files."
    }
}

Write-Host "Done! opencode plugins installed to $ConfigDir"
