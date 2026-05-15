---
description: "Create a draft GitHub PR from local changes. Detects changed files from git history. Spec file context is optional."
agent: build
---
Spawn @pr-agent with this information: $ARGUMENTS

Tell the pr-agent to follow its process:
1. Validate git remote and determine the feature name
2. Examine the git working tree and detect changed files from git history
3. Create a feature branch (feat/<feature-name>)
4. Stage all detected changed files (plus spec file if available)
5. Present the planned commit and ask the user for confirmation
6. On confirmation: commit, push, and create a draft PR via the GitHub API
7. Report the PR URL or any failures along the way

The pr-agent will handle GitHub authentication via OAuth device flow (GITHUB_CLIENT_ID) or GITHUB_TOKEN env var.
