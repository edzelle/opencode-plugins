import { tool } from "@opencode-ai/plugin";
import { appendFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

const STATE_DIR = ".opencode/tdd-workflow";

function persistEvent(projectDir: string, event: Record<string, unknown>): void {
  const stateDir = join(projectDir, STATE_DIR);
  const stateFile = join(stateDir, "state.jsonl");

  if (!existsSync(stateDir)) {
    mkdirSync(stateDir, { recursive: true });
  }

  const entry = JSON.stringify({ ...event, ts: new Date().toISOString() }) + "\n";
  appendFileSync(stateFile, entry);
}

export default tool({
  description: `Validate RED state: run tests BEFORE any implementation code is written. Confirms the TDD requirement that tests fail first. If all tests pass, the feature may already be implemented or tests are not valid TDD tests.`,
  args: {
    command: tool.schema.string().optional().describe("Override test command. If not provided, auto-detects framework."),
    files: tool.schema.array(tool.schema.string()).optional().describe("Specific test files to run."),
    timeout: tool.schema.number().optional().describe("Timeout in milliseconds (default: 120000)."),
  },
  async execute(args, context) {
    const projectDir = context.worktree || context.directory || process.cwd();

    persistEvent(projectDir, { type: "phase", phase: "RED_VALIDATE" });

    const framework = args.command || undefined;

    const runTestsTool = await import("./run-tests");

    const result = await runTestsTool.default.execute(
      {
        command: args.command,
        files: args.files,
        timeout: args.timeout,
      },
      context
    );

    persistEvent(projectDir, {
      type: "test_result",
      phase: "RED_VALIDATE",
      exitCode: result.exitCode,
      passed: result.passed,
      failed: result.failed,
      failures: result.failures,
      rawOutput: result.rawOutput,
    });

    if (result.exitCode === 0 && result.failed === 0) {
      return {
        red: false,
        message: `ALL ${result.passed} TESTS PASSED. RED state not achieved. Either:\n1. The feature may already be implemented\n2. The tests may not be testing new functionality\n3. Tests may be incorrectly written\n\nReview the tests and ensure they properly test unimplemented behavior before proceeding.`,
        passed: result.passed,
        failed: result.failed,
        failures: result.failures,
        rawOutput: result.rawOutput,
      };
    }

    const failureSummary = result.failures
      ?.slice(0, 5)
      .map((f: any) => `  - ${f.file}:${f.line} ${f.message.split("\n")[0]}`)
      .join("\n");

    return {
      red: true,
      message: `RED state confirmed. ${result.failed} test(s) failing, ${result.passed} passing.\n\nFirst ${Math.min(5, result.failures?.length || 0)} failure(s):\n${failureSummary}\n\nProceed to implementation phase.`,
      passed: result.passed,
      failed: result.failed,
      failures: result.failures || [],
      rawOutput: result.rawOutput,
    };
  },
});
