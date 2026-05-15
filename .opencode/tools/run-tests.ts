import { tool } from "@opencode-ai/plugin";
import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";

interface Failure {
  file: string;
  line: number;
  message: string;
}

interface TestResult {
  exitCode: number;
  passed: number;
  failed: number;
  duration: number;
  failures: Failure[];
  rawOutput: string;
  framework: string;
}

interface TestFramework {
  name: string;
  command: string;
  args: string[];
  jsonOutput: boolean;
}

function detectFramework(projectDir: string): TestFramework | null {
  let files: string[];
  try {
    files = readdirSync(projectDir);
  } catch {
    return null;
  }

  const hasAnyCsproj = files.some((f) => f.endsWith(".csproj"));
  const hasAnySln = files.some((f) => f.endsWith(".sln"));
  if (hasAnyCsproj || hasAnySln) {
    return { name: "dotnet", command: "dotnet", args: ["test", "--verbosity", "normal"], jsonOutput: false };
  }

  if (files.includes("package.json")) {
    try {
      const pkg = JSON.parse(readFileSync(join(projectDir, "package.json"), "utf-8"));
      const deps = { ...pkg.devDependencies, ...pkg.dependencies };
      if (deps.vitest) return { name: "vitest", command: "npx", args: ["vitest", "run", "--reporter=json"], jsonOutput: true };
      if (deps.jest) return { name: "jest", command: "npx", args: ["jest", "--json"], jsonOutput: true };
    } catch {}
  }

  const pythonFiles = ["pyproject.toml", "setup.py", "setup.cfg", "requirements.txt", "Pipfile"];
  if (files.some((f) => pythonFiles.includes(f))) {
    return { name: "pytest", command: "python3", args: ["-m", "pytest", "--json-report"], jsonOutput: true };
  }

  if (files.includes("Cargo.toml")) {
    return { name: "cargo", command: "cargo", args: ["test", "--no-fail-fast"], jsonOutput: false };
  }

  if (files.includes("go.mod")) {
    return { name: "go", command: "go", args: ["test", "./...", "-json"], jsonOutput: true };
  }

  return null;
}

function parseJestOutput(raw: string, exitCode: number): TestResult {
  try {
    const data = JSON.parse(raw);
    const failures: Failure[] = [];
    for (const suite of data.testResults || []) {
      for (const assertion of suite.assertionResults || []) {
        if (assertion.status === "failed") {
          const msg = assertion.failureMessages?.[0] || "";
          const lineMatch = msg.match(/:(\d+):(\d+)/);
          failures.push({
            file: suite.name || assertion.file || "",
            line: lineMatch ? parseInt(lineMatch[1]) : 0,
            message: msg.split("\n").slice(0, 4).join("\n"),
          });
        }
      }
    }
    return {
      exitCode,
      passed: data.numPassedTests || 0,
      failed: data.numFailedTests || 0,
      duration: (data.testResults || []).reduce((acc: number, r: any) => acc + (r.endTime - r.startTime || 0), 0),
      failures,
      rawOutput: raw,
      framework: "jest",
    };
  } catch {
    return parseTextOutput(raw, exitCode, "jest");
  }
}

function parseVitestOutput(raw: string, exitCode: number): TestResult {
  try {
    const failures: Failure[] = [];
    let passed = 0;
    let failed = 0;

    for (const line of raw.split("\n").filter(Boolean)) {
      try {
        const data = JSON.parse(line);
        if (data.type === "test:pass") passed++;
        if (data.type === "test:fail") {
          failed++;
          failures.push({
            file: data.file || data.filepath || "",
            line: data.location?.line || 0,
            message: data.error?.message || data.error?.stack?.split("\n").slice(0, 3).join("\n") || "Unknown failure",
          });
        }
      } catch {}
    }

    return { exitCode, passed, failed, duration: 0, failures, rawOutput, framework: "vitest" };
  } catch {
    return parseTextOutput(raw, exitCode, "vitest");
  }
}

function parseGoTestOutput(raw: string, exitCode: number): TestResult {
  const failures: Failure[] = [];
  let passed = 0;
  let failed = 0;

  for (const line of raw.split("\n")) {
    try {
      const data = JSON.parse(line);
      if (data.Action === "pass" && data.Test) passed++;
      if (data.Action === "fail" && data.Test) {
        failed++;
        failures.push({
          file: data.Package || "",
          line: 0,
          message: `${data.Package}.${data.Test}: FAIL`,
        });
      }
    } catch {}
  }

  return { exitCode, passed, failed, duration: 0, failures, rawOutput, framework: "go" };
}

function parseTextOutput(raw: string, exitCode: number, framework: string): TestResult {
  const failures: Failure[] = [];
  let passed = 0;
  let failed = 0;
  const lines = raw.split("\n");

  let currentFile = "";
  for (const line of lines) {
    if (line.startsWith("  at ")) continue;

    const failedTest = line.match(/^\s+×\s+(.+)/);
    if (failedTest) {
      failed++;
      failures.push({ file: currentFile, line: 0, message: failedTest[1] });
    }

    const passedTest = line.match(/^\s+√\s+(.+)/);
    if (passedTest) passed++;

    const dotnetFail = line.match(/FAILED\s+(.+)/);
    if (dotnetFail) {
      failed++;
      failures.push({ file: dotnetFail[1], line: 0, message: line });
    }

    const fileLine = line.match(/^\s*File:\s+(.+)/);
    if (fileLine) currentFile = fileLine[1];

    if (line.includes("passed") && line.includes("failed")) {
      const p = line.match(/(\d+)\s+passed/);
      const f = line.match(/(\d+)\s+failed/);
      if (p) passed = Math.max(passed, parseInt(p[1]));
      if (f) failed = Math.max(failed, parseInt(f[1]));
    }
  }

  return { exitCode, passed, failed, duration: 0, failures, rawOutput: raw, framework };
}

function parseTestOutput(framework: TestFramework, stdout: string, stderr: string, exitCode: number): TestResult {
  const output = stdout || stderr;

  switch (framework.name) {
    case "jest":
      return parseJestOutput(output, exitCode);
    case "vitest":
      return parseVitestOutput(output, exitCode);
    case "go":
      return parseGoTestOutput(output, exitCode);
    default:
      return parseTextOutput(output, exitCode, framework.name);
  }
}

export default tool({
  description: `Run tests for the current project. Auto-detects test framework (dotnet, jest, vitest, pytest, cargo, go). Returns structured results including pass/fail counts and individual failure details. Use this after implementing code to check if tests pass.`,
  args: {
    command: tool.schema.string().optional().describe("Override the full test command string. If not provided, auto-detects from project files."),
    files: tool.schema.array(tool.schema.string()).optional().describe("Specific test files to run (globs supported)."),
    timeout: tool.schema.number().optional().describe("Timeout in milliseconds (default: 120000)."),
  },
  async execute(args, context) {
    const projectDir = context.worktree || context.directory || process.cwd();

    let framework: TestFramework;
    if (args.command) {
      const parts = args.command.trim().split(/\s+/);
      framework = { name: "custom", command: parts[0], args: parts.slice(1), jsonOutput: false };
    } else {
      const detected = detectFramework(projectDir);
      if (!detected) {
        return {
          exitCode: -1,
          passed: 0,
          failed: 0,
          duration: 0,
          failures: [{ file: "", line: 0, message: "No test framework detected. Supported: dotnet, jest, vitest, pytest, cargo, go." }],
          rawOutput: "",
          framework: "unknown",
        };
      }
      framework = detected;
    }

    const cmdArgs = [...framework.args];
    if (args.files && args.files.length > 0) {
      cmdArgs.push(...args.files);
    }

    try {
      const proc = Bun.spawnSync([framework.command, ...cmdArgs], {
        cwd: projectDir,
        timeout: args.timeout || 120000,
        env: { ...process.env },
      });

      const stdout = proc.stdout.toString();
      const stderr = proc.stderr.toString();
      const result = parseTestOutput(framework, stdout, stderr, proc.exitCode);

      return result;
    } catch (error: any) {
      return {
        exitCode: -1,
        passed: 0,
        failed: 0,
        duration: 0,
        failures: [{ file: "", line: 0, message: error.message || String(error) }],
        rawOutput: String(error),
        framework: framework.name,
      };
    }
  },
});
