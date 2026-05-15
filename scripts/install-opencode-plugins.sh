#!/usr/bin/env bash
# Target OS: macOS / Linux
set -euo pipefail

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:-global}"

case "$MODE" in
  global)
    if [[ -n "${XDG_CONFIG_HOME:-}" ]]; then
      CONFIG_DIR="$XDG_CONFIG_HOME/opencode"
    elif [[ "$OSTYPE" == msys* || "$OSTYPE" == cygwin* ]]; then
      CONFIG_DIR="${APPDATA}/opencode"
    else
      CONFIG_DIR="$HOME/.config/opencode"
    fi
    ;;
  project)
    CONFIG_DIR="$(pwd)/.opencode"
    mkdir -p "$CONFIG_DIR"
    ;;
  *)
    echo "Usage: $0 [global|project]"
    echo "  global  – install to system-wide opencode config (default)"
    echo "  project – install to .opencode/ in current directory"
    exit 1
    ;;
esac

echo "Installing opencode plugins to: $CONFIG_DIR"

mkdir -p "$CONFIG_DIR"/{agents,commands,skills,tools}

cp "$PLUGIN_DIR/plugins/spec-refiner/assets/agents/spec-refiner.md" "$CONFIG_DIR/agents/"
cp "$PLUGIN_DIR/plugins/spec-refiner/assets/commands/refine.md" "$CONFIG_DIR/commands/"
cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/commands/tdd.md" "$CONFIG_DIR/commands/"
cp "$PLUGIN_DIR/plugins/build-workflow/assets/commands/build.md" "$CONFIG_DIR/commands/"

cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/agents/implementer.md" "$CONFIG_DIR/agents/"
cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/agents/refactorer.md" "$CONFIG_DIR/agents/"
cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/agents/test-reviewer.md" "$CONFIG_DIR/agents/"
cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/agents/test-writer.md" "$CONFIG_DIR/agents/"

mkdir -p "$CONFIG_DIR/skills/tdd-workflow"
cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/skills/tdd-workflow/SKILL.md" "$CONFIG_DIR/skills/tdd-workflow/"

cp "$PLUGIN_DIR/plugins/pr-agent/assets/agents/pr-agent.md" "$CONFIG_DIR/agents/"
cp "$PLUGIN_DIR/plugins/pr-agent/assets/commands/pr.md" "$CONFIG_DIR/commands/"
cp "$PLUGIN_DIR/plugins/pr-agent/assets/tools"/*.ts "$CONFIG_DIR/tools/"

cp "$PLUGIN_DIR/plugins/tdd-workflow/assets/tools"/*.ts "$CONFIG_DIR/tools/"

echo "All files copied."

if ls "$CONFIG_DIR/tools"/*.ts &>/dev/null 2>&1; then
  if [ ! -f "$CONFIG_DIR/package.json" ]; then
    cat > "$CONFIG_DIR/package.json" << 'EOF'
{
  "name": "opencode-tools",
  "private": true,
  "type": "module",
  "dependencies": {
    "@opencode-ai/plugin": "latest"
  }
}
EOF
  fi
  if command -v bun &>/dev/null; then
    cd "$CONFIG_DIR" && bun install
  elif command -v npm &>/dev/null; then
    cd "$CONFIG_DIR" && npm install
  else
    echo "WARNING: No package manager found. Install bun or npm to compile tool files."
  fi
fi

echo "Done! opencode plugins installed to $CONFIG_DIR"
