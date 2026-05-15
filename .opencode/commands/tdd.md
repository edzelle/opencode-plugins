---
description: "Run TDD workflow: analyze spec -> RED -> GREEN -> REFACTOR. Optionally pass a spec file path or short name."
agent: build
---
Check the first argument to determine what to implement.

If $1 is a reference to a spec file (full path like specs/lru-cache.md or short name like lru-cache):
- Use `glob("specs/*$1*")` or `glob("$1")` to resolve the spec file
- Load the tdd-workflow skill with `skill({name:"tdd-workflow"})` and tell it to use that spec file

If no spec reference:
- Load the tdd-workflow skill with `skill({name:"tdd-workflow"})`
- Use the raw description: $ARGUMENTS

Follow the skill instructions step by step:
0. Resolve spec file path
1. Check for spec.md (or use the provided spec file)
2. Analyze spec vs. existing code
3. Detect existing tests
4. Generate tests for remaining work (RED)
5. Implementation iteration loop (default 5 iterations)
6. Refactor
7. Report SUCCESS or FAILURE with a summary

Output [PROGRESS] markers at each step so the user sees what's happening.

Use --max-iterations N if specified to override the default 5-iteration limit.
