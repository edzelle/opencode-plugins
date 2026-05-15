@echo off
setlocal enabledelayedexpansion

REM Target OS: Windows (cmd.exe)
REM Uninstall script for opencode plugins

pushd "%~dp0.." && set "PLUGIN_DIR=!CD!" && popd

set "MODE=global"
set "FORCE="
for %%a in (%*) do (
    if /I "%%a"=="--force" (set FORCE=1) else if /I "%%a"=="project" (set MODE=project) else if /I "%%a"=="global" (set MODE=global)
)

if /I "%MODE%"=="project" (
    set "CONFIG_DIR=%CD%\.opencode"
) else (
    set "CONFIG_DIR=%USERPROFILE%\.config\opencode"
)

if not exist "%CONFIG_DIR%" (
    echo No opencode plugin directory found at: %CONFIG_DIR%
    echo Nothing to uninstall.
    exit /b 0
)

if not defined FORCE (
    echo This will remove opencode plugins from: %CONFIG_DIR%
    set /p CONFIRM="Continue? (y/N): "
    if /I not "!CONFIRM!"=="y" (
        echo Aborted.
        exit /b 1
    )
)

set "HAD_ERROR=0"

echo.
echo Removing plugin files...

del /f /q "%CONFIG_DIR%\agents\spec-refiner.md" 2>nul && echo   - agents\spec-refiner.md || (echo   ERROR: agents\spec-refiner.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\agents\pr-agent.md" 2>nul && echo   - agents\pr-agent.md || (echo   ERROR: agents\pr-agent.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\commands\refine.md" 2>nul && echo   - commands\refine.md || (echo   ERROR: commands\refine.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\commands\pr.md" 2>nul && echo   - commands\pr.md || (echo   ERROR: commands\pr.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\commands\tdd.md" 2>nul && echo   - commands\tdd.md || (echo   ERROR: commands\tdd.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\commands\build.md" 2>nul && echo   - commands\build.md || (echo   ERROR: commands\build.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\agents\implementer.md" 2>nul && echo   - agents\implementer.md || (echo   ERROR: agents\implementer.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\agents\refactorer.md" 2>nul && echo   - agents\refactorer.md || (echo   ERROR: agents\refactorer.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\agents\test-reviewer.md" 2>nul && echo   - agents\test-reviewer.md || (echo   ERROR: agents\test-reviewer.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\agents\test-writer.md" 2>nul && echo   - agents\test-writer.md || (echo   ERROR: agents\test-writer.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\skills\tdd-workflow\SKILL.md" 2>nul && echo   - skills\tdd-workflow\SKILL.md || (echo   ERROR: skills\tdd-workflow\SKILL.md & set HAD_ERROR=1)
del /f /q "%CONFIG_DIR%\tools\*.ts" 2>nul && echo   - tools\*.ts || (echo   ERROR: tools\*.ts & set HAD_ERROR=1)

echo.
echo Removing npm/bun artifacts...

if exist "%CONFIG_DIR%\node_modules" (
    rmdir /s /q "%CONFIG_DIR%\node_modules" && echo   - node_modules\ || (echo   ERROR: node_modules\ & set HAD_ERROR=1)
)
for %%f in (package.json package-lock.json bun.lock) do (
    if exist "%CONFIG_DIR%\%%f" (
        del /f /q "%CONFIG_DIR%\%%f" && echo   - %%f || (echo   ERROR: %%f & set HAD_ERROR=1)
    )
)

echo.
echo Cleaning up empty directories...

for %%d in ("%CONFIG_DIR%\skills\tdd-workflow" "%CONFIG_DIR%\skills" "%CONFIG_DIR%\tools" "%CONFIG_DIR%\commands" "%CONFIG_DIR%\agents") do (
    if exist "%%~d" (
        set "empty=1"
        for /f %%e in ('dir "%%~d" /b /a 2^>nul') do set "empty=0"
        if !empty!==1 (
            rmdir "%%~d" 2>nul && echo   - %%~nxd
        )
    )
)

set "empty=1"
for /f %%e in ('dir "%CONFIG_DIR%" /b /a 2^>nul') do set "empty=0"
if !empty!==1 (
    rmdir "%CONFIG_DIR%" 2>nul && echo   - %CONFIG_DIR%
)

if "!HAD_ERROR!"=="1" (
    echo.
    echo Uninstall completed with errors.
    exit /b 1
)

echo.
echo Uninstall complete.
exit /b 0
