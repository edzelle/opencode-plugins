import { tool } from "@opencode-ai/plugin";
import { existsSync, readFileSync } from "fs";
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

type Verdict = "GREEN" | "PROGRESS" | "STAGNATION" | "REGRESSION";

interface ProgressReport {
  verdict: Verdict;
  details: string;
  previousFailureCount: number;
  currentFailureCount: number;
  iterationsInState: number;
  failuresChanged: string[];
  failuresRemoved: string[];
  failuresAdded: string[];
}

const STATE_DIR = ".opencode/tdd-workflow";

function readStateEvents(projectDir: string): any[] {
  const stateFile = join(projectDir, STATE_DIR, "state.jsonl");
  if (!existsSync(stateFile)) return [];

  const content = readFileSync(stateFile, "utf-8");
  return content
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function getLastTestResults(events: any[], count: number): TestResult[] {
  const results: TestResult[] = [];
  for (let i = events.length - 1; i >= 0 && results.length < count; i--) {
    if (events[i].type === "test_result") {
      results.unshift(events[i] as unknown as TestResult);
    }
  }
  return results;
}

function failureSignature(f: Failure): string {
  return `${f.file}::${f.line}::${f.message.split("\n")[0]}`;
}

export default tool({
  description: `Evaluate whether implementation is making progress. Compares current test results against previous iterations. Returns a verdict: GREEN (all pass), PROGRESS (fewer failures), STAGNATION (same failures repeatedly), or REGRESSION (more failures).`,
  args: {
    currentResult: tool.schema.any().describe("Current test result object from run-tests tool."),
    iteration: tool.schema.number().optional().describe("Current iteration number."),
    stagnationThreshold: tool.schema.number().optional().describe("Number of consecutive identical failure sets before declaring stagnation (default: 3)."),
  },
  async execute(args, context) {
    const projectDir = context.worktree || context.directory || process.cwd();
    const current = args.currentResult as TestResult;
    const threshold = args.stagnationThreshold || 3;

    if (!current) {
      return {
        verdict: "STAGNATION",
        details: "No current test result provided.",
        previousFailureCount: 0,
        currentFailureCount: 0,
        iterationsInState: 0,
        failuresChanged: [],
        failuresRemoved: [],
        failuresAdded: [],
      };
    }

    if (current.exitCode === 0 && current.failed === 0) {
      return {
        verdict: "GREEN",
        details: `All ${current.passed} tests passing.`,
        previousFailureCount: 0,
        currentFailureCount: 0,
        iterationsInState: 0,
        failuresChanged: [],
        failuresRemoved: [],
        failuresAdded: [],
      };
    }

    const events = readStateEvents(projectDir);
    const previousResults = getLastTestResults(events, 2);

    if (previousResults.length < 2) {
      return {
        verdict: "PROGRESS",
        details: "First iteration with failures. No previous results to compare.",
        previousFailureCount: 0,
        currentFailureCount: current.failed,
        iterationsInState: 0,
        failuresChanged: [],
        failuresRemoved: [],
        failuresAdded: current.failures.map((f) => f.message),
      };
    }

    const prev = previousResults[previousResults.length - 2];
    const currentSigs = new Set(current.failures.map(failureSignature));
    const prevSigs = new Set(prev.failures.map(failureSignature));

    const removed = prev.failures.filter((f) => !currentSigs.has(failureSignature(f)));
    const added = current.failures.filter((f) => !prevSigs.has(failureSignature(f)));
    const common = current.failures.filter((f) => prevSigs.has(failureSignature(f)));

    const previousCount = prev.failed;
    const currentCount = current.failed;

    if (currentCount === 0) {
      return {
        verdict: "GREEN",
        details: `All tests passing after ${args.iteration || "?"} iterations.`,
        previousFailureCount: previousCount,
        currentFailureCount: 0,
        iterationsInState: 0,
        failuresChanged: [],
        failuresRemoved: removed.map((f) => f.message),
        failuresAdded: [],
      };
    }

    if (currentCount < previousCount) {
      return {
        verdict: "PROGRESS",
        details: `Failures reduced from ${previousCount} to ${currentCount}. Fixed: ${removed.length}, Remaining: ${common.length}, New: ${added.length}.`,
        previousFailureCount: previousCount,
        currentFailureCount: currentCount,
        iterationsInState: 0,
        failuresChanged: [],
        failuresRemoved: removed.map((f) => f.message),
        failuresAdded: added.map((f) => f.message),
      };
    }

    if (currentCount > previousCount) {
      return {
        verdict: "REGRESSION",
        details: `Failures increased from ${previousCount} to ${currentCount}. Previously passing tests now failing.`,
        previousFailureCount: previousCount,
        currentFailureCount: currentCount,
        iterationsInState: 0,
        failuresChanged: [],
        failuresRemoved: removed.map((f) => f.message),
        failuresAdded: added.map((f) => f.message),
      };
    }

    let stagnationCount = 0;
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i].type === "test_result") {
        const r = events[i] as unknown as TestResult;
        const rSigs = new Set(r.failures.map(failureSignature));
        const sigsEqual = currentSigs.size === rSigs.size && [...currentSigs].every((s) => rSigs.has(s));
        if (sigsEqual) {
          stagnationCount++;
        } else {
          break;
        }
      }
    }

    if (stagnationCount >= threshold) {
      return {
        verdict: "STAGNATION",
        details: `Same ${currentCount} failure(s) for ${stagnationCount} consecutive runs. No implementation progress detected.`,
        previousFailureCount: previousCount,
        currentFailureCount: currentCount,
        iterationsInState: stagnationCount,
        failuresChanged: [],
        failuresRemoved: [],
        failuresAdded: [],
      };
    }

    return {
      verdict: "STAGNATION",
      details: `Same ${currentCount} failure(s) persisting. Stagnation threshold not yet reached (${stagnationCount}/${threshold}).`,
      previousFailureCount: previousCount,
      currentFailureCount: currentCount,
      iterationsInState: stagnationCount,
      failuresChanged: [],
      failuresRemoved: [],
      failuresAdded: [],
    };
  },
});
