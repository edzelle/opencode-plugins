import { tool } from "@opencode-ai/plugin";
import { existsSync, mkdirSync, appendFileSync } from "fs";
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

function runGit(args: string[], projectDir: string): { exitCode: number; stdout: string; stderr: string } {
  try {
    const proc = Bun.spawnSync(["git", ...args], {
      cwd: projectDir,
      env: { ...process.env },
    });
    return {
      exitCode: proc.exitCode,
      stdout: proc.stdout.toString().trim(),
      stderr: proc.stderr.toString().trim(),
    };
  } catch (error: any) {
    return { exitCode: -1, stdout: "", stderr: error.message || String(error) };
  }
}

function sanitizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

export default tool({
  description: `Create or rollback git checkpoints for safe iteration. Uses temporary branches (tdd-wip/*) so you can experiment fearlessly. 'create' saves the current state as a checkpoint branch. 'rollback' reverts to the last checkpoint.`,
  args: {
    action: tool.schema.enum(["create", "rollback"]).describe("'create' saves a checkpoint branch. 'rollback' reverts to the last checkpoint."),
    label: tool.schema.string().optional().describe("Label for the checkpoint (e.g., 'iteration-3-attempt-1'). Auto-generated if not provided."),
    iteration: tool.schema.number().optional().describe("Iteration number for auto-generating label."),
    attempt: tool.schema.number().optional().describe("Attempt number for auto-generating label."),
    feature: tool.schema.string().optional().describe("Feature name for checkpoint branch naming."),
  },
  async execute(args, context) {
    const projectDir = context.worktree || context.directory || process.cwd();

    if (!existsSync(join(projectDir, ".git"))) {
      return { success: false, message: "Not a git repository. Checkpoints require git." };
    }

    if (args.action === "create") {
      const currentBranch = runGit(["rev-parse", "--abbrev-ref", "HEAD"], projectDir);
      if (currentBranch.exitCode !== 0) {
        return { success: false, message: `Failed to get current branch: ${currentBranch.stderr}` };
      }

      const featureSlug = sanitizeLabel(args.feature || "feature");
      const iterLabel = args.label || `iter-${args.iteration || 0}-att-${args.attempt || 0}`;
      const branchName = `tdd-wip/${featureSlug}-${sanitizeLabel(iterLabel)}`;

      const branchExists = runGit(["rev-parse", "--verify", branchName], projectDir);
      if (branchExists.exitCode === 0) {
        const del = runGit(["branch", "-D", branchName], projectDir);
        if (del.exitCode !== 0) {
          return { success: false, message: `Failed to delete existing checkpoint branch: ${del.stderr}` };
        }
      }

      const createBranch = runGit(["branch", branchName], projectDir);
      if (createBranch.exitCode !== 0) {
        return { success: false, message: `Failed to create checkpoint branch: ${createBranch.stderr}` };
      }

      const diff = runGit(["diff", "HEAD", "--stat"], projectDir);

      persistEvent(projectDir, {
        type: "checkpoint_create",
        branch: branchName,
        sourceBranch: currentBranch.stdout,
        label: args.label || iterLabel,
        iteration: args.iteration,
        attempt: args.attempt,
      });

      return {
        success: true,
        message: `Checkpoint created on branch '${branchName}'. Run rollback to revert.`,
        branch: branchName,
        sourceBranch: currentBranch.stdout,
        changesSummary: diff.stdout,
      };
    }

    if (args.action === "rollback") {
      const currentBranch = runGit(["rev-parse", "--abbrev-ref", "HEAD"], projectDir);
      if (currentBranch.exitCode !== 0) {
        return { success: false, message: `Failed to get current branch: ${currentBranch.stderr}` };
      }

      const featureSlug = sanitizeLabel(args.feature || "feature");
      const iterLabel = args.label || "";
      const searchPattern = `tdd-wip/${featureSlug}-${sanitizeLabel(iterLabel)}`;

      let targetBranch: string;
      if (iterLabel) {
        targetBranch = searchPattern;
      } else {
        const branches = runGit(["branch", "--list", `tdd-wip/${featureSlug}-*`], projectDir);
        if (branches.exitCode !== 0 || !branches.stdout) {
          return { success: false, message: `No checkpoint branches found for '${featureSlug}'.` };
        }
        const branchList = branches.stdout.split("\n").map((b) => b.replace(/^\s*\*?\s*/, "")).filter(Boolean);
        if (branchList.length === 0) {
          return { success: false, message: `No checkpoint branches found for '${featureSlug}'.` };
        }
        targetBranch = branchList[branchList.length - 1];
      }

      const branchCheck = runGit(["rev-parse", "--verify", targetBranch], projectDir);
      if (branchCheck.exitCode !== 0) {
        return { success: false, message: `Checkpoint branch '${targetBranch}' not found.` };
      }

      const stashResult = runGit(["stash"], projectDir);

      const checkoutResult = runGit(["checkout", targetBranch], projectDir);
      if (checkoutResult.exitCode !== 0) {
        return { success: false, message: `Failed to checkout checkpoint: ${checkoutResult.stderr}` };
      }

      const currentFiles = runGit(["diff", "--name-only", currentBranch.stdout, targetBranch], projectDir);

      const switchBack = runGit(["checkout", currentBranch.stdout], projectDir);
      if (switchBack.exitCode !== 0) {
        return { success: false, message: `CRITICAL: Checkpoint checked out but failed to return to ${currentBranch.stdout}. Error: ${switchBack.stderr}` };
      }

      const cherryPickResult = runGit(["cherry-pick", "--no-commit", targetBranch], projectDir);
      if (cherryPickResult.exitCode !== 0) {
        runGit(["cherry-pick", "--abort"], projectDir);
        return { success: false, message: `Failed to apply checkpoint changes: ${cherryPickResult.stderr}` };
      }

      const delBranch = runGit(["branch", "-D", targetBranch], projectDir);

      persistEvent(projectDir, {
        type: "checkpoint_rollback",
        branch: targetBranch,
        sourceBranch: currentBranch.stdout,
        label: args.label || "",
      });

      const filesApplied = currentFiles.stdout.split("\n").filter(Boolean);

      return {
        success: true,
        message: `Rolled back to checkpoint '${targetBranch}'. Changes applied to ${filesApplied.length} file(s).`,
        filesChanged: filesApplied,
        checkpointBranch: targetBranch,
      };
    }

    return { success: false, message: "Invalid action. Use 'create' or 'rollback'." };
  },
});
