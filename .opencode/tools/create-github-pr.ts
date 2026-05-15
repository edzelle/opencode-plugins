import { tool } from "@opencode-ai/plugin";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "fs";
import { join } from "path";

const GITHUB_API = "https://api.github.com";
const GITHUB_LOGIN = "https://github.com";
const LABEL_NAME = "automatically-generated";
const LABEL_COLOR = "0366d6";
const CREDENTIALS_FILE = "github-credentials.json";
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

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

async function githubFetch(
  url: string,
  token: string,
  method: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: any; text: string }> {
  try {
    const resp = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "opencode-pr-agent",
        "Content-Type": body ? "application/json" : "",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await resp.text();
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { ok: resp.ok, status: resp.status, data, text };
  } catch (error: any) {
    return { ok: false, status: 0, data: null, text: error.message || String(error) };
  }
}

async function plainPost(url: string, body: Record<string, string>): Promise<{ ok: boolean; data: any; status: number }> {
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    return { ok: resp.ok, data, status: resp.status };
  } catch (error: any) {
    return { ok: false, data: { error: "network_error", error_description: error.message }, status: 0 };
  }
}

function parseOwnerRepo(remoteUrl: string): { owner: string; repo: string } | null {
  const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?/);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

function credsPath(projectDir: string): string {
  const dir = join(projectDir, ".opencode");
  return join(dir, CREDENTIALS_FILE);
}

function ensureCredsGitIgnored(projectDir: string): void {
  const gitignorePath = join(projectDir, ".opencode", ".gitignore");
  if (!existsSync(gitignorePath)) return;
  const content = readFileSync(gitignorePath, "utf-8");
  if (!content.split("\n").some(line => line.trim() === CREDENTIALS_FILE)) {
    appendFileSync(gitignorePath, `\n${CREDENTIALS_FILE}\n`);
  }
}

function getCachedToken(projectDir: string): string | null {
  try {
    const path = credsPath(projectDir);
    if (!existsSync(path)) return null;
    const raw = readFileSync(path, "utf-8");
    const creds = JSON.parse(raw);
    return creds.token || null;
  } catch {
    return null;
  }
}

function cacheToken(token: string, projectDir: string): void {
  const path = credsPath(projectDir);
  const dir = join(projectDir, ".opencode");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(path, JSON.stringify({ token, cachedAt: new Date().toISOString() }, null, 2));
  ensureCredsGitIgnored(projectDir);
}

async function validateToken(token: string): Promise<boolean> {
  const resp = await githubFetch(`${GITHUB_API}/user`, token, "GET");
  return resp.ok;
}

async function initiateDeviceFlow(clientId: string): Promise<{
  success: boolean;
  deviceCode?: string;
  userCode?: string;
  verificationUri?: string;
  interval?: number;
  error?: string;
}> {
  const resp = await plainPost(`${GITHUB_LOGIN}/login/device/code`, {
    client_id: clientId,
    scope: "repo, pull-requests",
  });

  if (!resp.ok) {
    return { success: false, error: resp.data?.error_description || `HTTP ${resp.status}: ${JSON.stringify(resp.data)}` };
  }

  return {
    success: true,
    deviceCode: resp.data.device_code,
    userCode: resp.data.user_code,
    verificationUri: resp.data.verification_uri,
    interval: resp.data.interval || 5,
  };
}

async function pollForToken(clientId: string, deviceCode: string, interval: number): Promise<string> {
  const startTime = Date.now();
  let currentInterval = interval;

  while (Date.now() - startTime < POLL_TIMEOUT_MS) {
    await new Promise(resolve => setTimeout(resolve, currentInterval * 1000));

    const resp = await plainPost(`${GITHUB_LOGIN}/login/oauth/access_token`, {
      client_id: clientId,
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });

    if (resp.data.access_token) {
      return resp.data.access_token;
    }

    switch (resp.data.error) {
      case "authorization_pending":
        continue;
      case "slow_down":
        currentInterval = resp.data.interval || currentInterval + 5;
        continue;
      case "expired_token":
        throw new Error("Device code expired. Run the PR command again to start a new authentication flow.");
      case "access_denied":
        throw new Error("Authorization was denied. You can run the PR command again to retry.");
      default:
        if (resp.data.error) {
          throw new Error(`Authorization error: ${resp.data.error} - ${resp.data.error_description || ""}`);
        }
    }
  }

  throw new Error("Authentication timed out after 5 minutes. Run the PR command again to retry.");
}

async function resolveToken(projectDir: string): Promise<{ token: string; source: string } | null> {
  if (process.env.GITHUB_TOKEN) {
    const valid = await validateToken(process.env.GITHUB_TOKEN);
    if (valid) {
      return { token: process.env.GITHUB_TOKEN, source: "GITHUB_TOKEN" };
    }
    console.error("[pr-agent] Warning: GITHUB_TOKEN is set but invalid/expired. Trying other methods...");
  }

  const cached = getCachedToken(projectDir);
  if (cached) {
    const valid = await validateToken(cached);
    if (valid) {
      return { token: cached, source: "cached token" };
    }
    console.error("[pr-agent] Cached GitHub token is invalid/expired. Re-authenticating...");
  }

  if (process.env.GITHUB_CLIENT_ID) {
    console.error("[pr-agent] Initiating GitHub OAuth device flow...");
    const init = await initiateDeviceFlow(process.env.GITHUB_CLIENT_ID);
    if (!init.success) {
      console.error(`[pr-agent] Failed to initiate device flow: ${init.error}`);
      return null;
    }

    console.error("");
    console.error("  ┌──────────────────────────────────────────────────────────┐");
    console.error("  │                                                          │");
    console.error(`  │  Visit: ${init.verificationUri}             │`);
    console.error(`  │  Code:  ${init.userCode}                   │`);
    console.error("  │                                                          │");
    console.error("  └──────────────────────────────────────────────────────────┘");
    console.error("");
    console.error("[pr-agent] Waiting for browser authorization... (timeout: 5 minutes)");

    try {
      const token = await pollForToken(process.env.GITHUB_CLIENT_ID, init.deviceCode!, init.interval!);
      cacheToken(token, projectDir);
      console.error("[pr-agent] Authorization successful. Token cached for future use.");
      return { token, source: "OAuth device flow" };
    } catch (err: any) {
      console.error(`[pr-agent] ${err.message}`);
      return null;
    }
  }

  return null;
}

export default tool({
  description: `Creates a draft GitHub Pull Request. Supports OAuth device flow (via GITHUB_CLIENT_ID) or GITHUB_TOKEN env var. Auto-creates '${LABEL_NAME}' label if missing.`,
  args: {
    branchName: tool.schema
      .string()
      .describe("Feature branch name to create the PR from (e.g., feat/lru-cache)"),
    prTitle: tool.schema
      .string()
      .describe("PR title in conventional commit format (e.g., feat: lru-cache)"),
    prBody: tool.schema
      .string()
      .describe("PR body in markdown — summary of changes and details"),
  },
  async execute(args, context) {
    const projectDir = context.worktree || context.directory || process.cwd();

    const resolved = await resolveToken(projectDir);
    if (!resolved) {
      return {
        success: false,
        message:
          "No GitHub authentication available.\n\n" +
          "To authenticate, set one of these environment variables:\n\n" +
          "  1. GITHUB_CLIENT_ID — Create a GitHub OAuth App at\n" +
          "     https://github.com/settings/developers, then set the Client ID.\n" +
          "     The app needs no callback URL (device flow).\n\n" +
          "  2. GITHUB_TOKEN — Create a personal access token at\n" +
          "     https://github.com/settings/tokens with 'repo' and 'pull-requests' scopes.",
      };
    }

    const token = resolved.token;

    const remoteResult = runGit(["remote", "get-url", "origin"], projectDir);
    if (remoteResult.exitCode !== 0 || !remoteResult.stdout) {
      return {
        success: false,
        message:
          "Could not determine the git remote URL. " +
          "Ensure a remote named 'origin' exists (run: git remote add origin <url>).",
      };
    }

    const ownerRepo = parseOwnerRepo(remoteResult.stdout);
    if (!ownerRepo) {
      return {
        success: false,
        message:
          `Could not parse GitHub owner/repo from remote URL: "${remoteResult.stdout}". ` +
          "Only GitHub.com remotes are supported (HTTPS or SSH format).",
      };
    }

    const apiBase = `${GITHUB_API}/repos/${ownerRepo.owner}/${ownerRepo.repo}`;

    const labelResp = await githubFetch(`${apiBase}/labels/${encodeURIComponent(LABEL_NAME)}`, token, "GET");
    if (labelResp.status === 404) {
      const createLabel = await githubFetch(`${apiBase}/labels`, token, "POST", {
        name: LABEL_NAME,
        color: LABEL_COLOR,
        description: "Pull requests automatically generated by the OpenCode build workflow",
      });
      if (!createLabel.ok) {
        console.error(
          `[pr-agent] Warning: Could not create label '${LABEL_NAME}': ${createLabel.status} ${createLabel.text}`,
        );
      }
    } else if (!labelResp.ok && labelResp.status !== 404) {
      console.error(
        `[pr-agent] Warning: Could not check label '${LABEL_NAME}': ${labelResp.status} ${labelResp.text}`,
      );
    }

    const prResp = await githubFetch(`${apiBase}/pulls`, token, "POST", {
      title: args.prTitle,
      body: args.prBody,
      head: args.branchName,
      base: "main",
      draft: true,
    });

    if (!prResp.ok) {
      return {
        success: false,
        message:
          `Failed to create pull request (${prResp.status}). ` +
          (prResp.data?.errors
            ? prResp.data.errors.map((e: any) => e.message).join("; ")
            : prResp.text),
      };
    }

    const issueNumber = prResp.data.number;
    await githubFetch(`${apiBase}/issues/${issueNumber}/labels`, token, "POST", {
      labels: [LABEL_NAME],
    });

    return {
      success: true,
      message: `Draft PR created: ${prResp.data.html_url}`,
      prUrl: prResp.data.html_url,
      prNumber: issueNumber,
    };
  },
});
