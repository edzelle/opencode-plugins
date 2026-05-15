@echo off
setlocal enabledelayedexpansion

REM Target OS: Windows (cmd.exe)

pushd "%~dp0.." && set "PLUGIN_DIR=!CD!" && popd
set "MODE=global"
for %%a in (%*) do (
    if /I "%%a"=="project" (set MODE=project) else if /I "%%a"=="global" (set MODE=global)
)

if /I "%MODE%"=="project" (
    set "CONFIG_DIR=%CD%\.opencode"
    if not exist "%CONFIG_DIR%" mkdir "%CONFIG_DIR%"
) else (
    set "CONFIG_DIR=%USERPROFILE%\.config\opencode"
)

echo Installing opencode plugins to: %CONFIG_DIR%

set "HAD_ERROR=0"

for %%d in (agents commands skills tools) do (
    if not exist "%CONFIG_DIR%\%%d" (
        mkdir "%CONFIG_DIR%\%%d" || (echo   ERROR: creating %%d directory & set HAD_ERROR=1)
    )
)

copy /Y "%PLUGIN_DIR%\plugins\spec-refiner\assets\agents\spec-refiner.md" "%CONFIG_DIR%\agents\" >nul || (echo   ERROR: spec-refiner.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\spec-refiner\assets\commands\refine.md" "%CONFIG_DIR%\commands\" >nul || (echo   ERROR: refine.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\commands\tdd.md" "%CONFIG_DIR%\commands\" >nul || (echo   ERROR: tdd.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\build-workflow\assets\commands\build.md" "%CONFIG_DIR%\commands\" >nul || (echo   ERROR: build.md & set HAD_ERROR=1)

copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\agents\implementer.md" "%CONFIG_DIR%\agents\" >nul || (echo   ERROR: implementer.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\agents\refactorer.md" "%CONFIG_DIR%\agents\" >nul || (echo   ERROR: refactorer.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\agents\test-reviewer.md" "%CONFIG_DIR%\agents\" >nul || (echo   ERROR: test-reviewer.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\agents\test-writer.md" "%CONFIG_DIR%\agents\" >nul || (echo   ERROR: test-writer.md & set HAD_ERROR=1)

if not exist "%CONFIG_DIR%\skills\tdd-workflow" mkdir "%CONFIG_DIR%\skills\tdd-workflow" || (echo   ERROR: creating skills\tdd-workflow directory & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\skills\tdd-workflow\SKILL.md" "%CONFIG_DIR%\skills\tdd-workflow\" >nul || (echo   ERROR: SKILL.md & set HAD_ERROR=1)

copy /Y "%PLUGIN_DIR%\plugins\pr-agent\assets\agents\pr-agent.md" "%CONFIG_DIR%\agents\" >nul || (echo   ERROR: pr-agent.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\pr-agent\assets\commands\pr.md" "%CONFIG_DIR%\commands\" >nul || (echo   ERROR: pr.md & set HAD_ERROR=1)
copy /Y "%PLUGIN_DIR%\plugins\pr-agent\assets\tools\create-github-pr.ts" "%CONFIG_DIR%\tools\" >nul || (echo   ERROR: create-github-pr.ts & set HAD_ERROR=1)

copy /Y "%PLUGIN_DIR%\plugins\tdd-workflow\assets\tools\*.ts" "%CONFIG_DIR%\tools\" >nul || (echo   ERROR: tools\*.ts & set HAD_ERROR=1)

if "!HAD_ERROR!"=="1" (
    echo.
    echo Install completed with errors.
    exit /b 1
)

echo All files copied.

if exist "%CONFIG_DIR%\tools\*.ts" (
    if not exist "%CONFIG_DIR%\package.json" (
        echo { > "%CONFIG_DIR%\package.json"
        echo   "name": "opencode-tools", >> "%CONFIG_DIR%\package.json"
        echo   "private": true, >> "%CONFIG_DIR%\package.json"
        echo   "type": "module", >> "%CONFIG_DIR%\package.json"
        echo   "dependencies": { >> "%CONFIG_DIR%\package.json"
        echo     "@opencode-ai/plugin": "latest" >> "%CONFIG_DIR%\package.json"
        echo   } >> "%CONFIG_DIR%\package.json"
        echo } >> "%CONFIG_DIR%\package.json"
    )
    where bun >nul 2>nul
    if not errorlevel 1 (
        pushd "%CONFIG_DIR%"
        call bun install || set HAD_ERROR=1
        popd
    ) else (
        where npm >nul 2>nul
        if not errorlevel 1 (
            pushd "%CONFIG_DIR%"
            call npm install || set HAD_ERROR=1
            popd
        ) else (
            echo WARNING: No package manager found. Install bun or npm to compile tool files.
        )
    )
)

echo Done. opencode plugins installed to %CONFIG_DIR%
exit /b 0
