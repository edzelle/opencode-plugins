import { tool } from "@opencode-ai/plugin";
import { existsSync, readFileSync, mkdirSync, appendFileSync } from "fs";
import { join } from "path";

interface Failure {
  file: string;
  line: number;
  message: string;
}

interface ParsedFailures {
  failures: Failure[];
  groups: { file: string; count: number; lines: number[] }[];
  total: number;
  source: string;
}

const STATE_DIR = ".opencode/tdd-workflow";

function getStateDir(projectDir: string): string {
  return join(projectDir, STATE_DIR);
}

function getLastTestRun(projectDir: string): string | null {
  const stateDir = getStateDir(projectDir);
  const stateFile = join(stateDir, "state.jsonl");
  if (!existsSync(stateFile)) return null;

  const content = readFileSync(stateFile, "utf-8");
  const lines = content.trim().split("\n").filter(Boolean);

  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const event = JSON.parse(lines[i]);
      if (event.type === "test_result" && event.rawOutput) {
        return event.rawOutput as string;
      }
    } catch {}
  }

  return null;
}

export default tool({
  description: `Parse raw test output into structured failure objects. Extracts file paths, line numbers, and error messages. Groups failures by file for easier triage.`,
  args: {
    rawOutput: tool.schema.string().optional().describe("Raw test output to parse. If not provided, uses the most recent test run output from state."),
    fromLastRun: tool.schema.boolean().optional().describe("Pull raw output from the most recent test run stored in state."),
  },
  async execute(args, context) {
    const projectDir = context.worktree || context.directory || process.cwd();
    let rawOutput = args.rawOutput;

    if (!rawOutput && args.fromLastRun) {
      const stored = getLastTestRun(projectDir);
      if (!stored) {
        return { failures: [], groups: [], total: 0, source: "No previous test run found in state." };
      }
      rawOutput = stored;
    }

    if (!rawOutput) {
      return { failures: [], groups: [], total: 0, source: "No raw output provided. Pass rawOutput or use fromLastRun." };
    }

    const failures: Failure[] = [];
    const lines = rawOutput.split("\n");

    let currentFile = "";
    for (const line of lines) {
      if (line.startsWith("  at ")) continue;
      if (line.startsWith("    at ")) continue;

      const fileLine = line.match(/(?:File|file):\s*(.+\.(?:cs|ts|tsx|js|jsx|py|rs|go))/);
      if (fileLine) currentFile = fileLine[1].trim();

      const errorMessage = line.match(/^\s*(?:Error|FAIL|FAILED|×)\s*(.+)/);
      if (errorMessage) {
        failures.push({
          file: currentFile,
          line: 0,
          message: errorMessage[1].trim(),
        });
      }

      const numberedError = line.match(/(.+\.(?:cs|ts|tsx|js|jsx|py|rs|go))\((\d+)\)\s*:\s*error/);
      if (numberedError) {
        failures.push({
          file: numberedError[1],
          line: parseInt(numberedError[2]),
          message: line.trim(),
        });
      }

      const failWithLine = line.match(/(.+\.(?:cs|ts|tsx|js|jsx|py|rs|go)):(\d+)/);
      if (failWithLine && (line.includes("fail") || line.includes("error") || line.includes("Error"))) {
        failures.push({
          file: failWithLine[1],
          line: parseInt(failWithLine[2]),
          message: line.trim(),
        });
      }
    }

    const groupsMap = new Map<string, { count: number; lines: number[] }>();
    for (const f of failures) {
      if (!groupsMap.has(f.file)) {
        groupsMap.set(f.file, { count: 0, lines: [] });
      }
      const group = groupsMap.get(f.file)!;
      group.count++;
      if (f.line > 0) group.lines.push(f.line);
    }

    const groups = Array.from(groupsMap.entries()).map(([file, data]) => ({
      file,
      count: data.count,
      lines: data.lines,
    }));

    return {
      failures,
      groups,
      total: failures.length,
      source: args.fromLastRun ? "last_test_run" : "provided_input",
    };
  },
});
