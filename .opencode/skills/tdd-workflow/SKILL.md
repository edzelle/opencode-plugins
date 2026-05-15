---
name: tdd-workflow
description: "TDD workflow: analyze spec against existing code -> RED phase -> GREEN iteration loop -> REFACTOR. Default 5 iterations."
metadata:
  workflow: tdd
  max-iterations: "5 (configurable per run via --max-iterations N)"
---

# TDD Workflow: ANALYZE → RED → GREEN → REFACTOR

Use this workflow when implementing a feature using test-driven development. Output a **progress marker** at each phase transition so the user can track what's happening.

This workflow can handle **partially implemented features**. When a spec is provided, it analyzes what already exists in the codebase and only targets what's missing.

You may receive a specific spec file path to use (e.g., from /tdd command). If not provided, look for `spec.md` at the project root as fallback.

## Workflow Phases

### Phase 1: Locate and read feature spec

**[PROGRESS] Locating feature specification...**

Determine which spec to use:

1. If a spec file path was explicitly provided (direct argument from the caller):
   - Try to read that exact file
   - If it doesn't exist, use `glob` to search for it (e.g., `specs/*{name}*`)
   - If found, read it as the feature specification
2. If no explicit spec path was provided:
   - Check for `specs/` directory and list available specs with `glob("specs/*.md")`
   - If multiple specs exist, report them and ask which to use
   - Check for `spec.md` at the project root as fallback
3. If no spec file found at all:
   - Use the raw feature description from the user
   - Output: "[PROGRESS] No spec file found, using raw feature description"

Output: "[PROGRESS] Using spec: {file path}" or "[PROGRESS] No spec file found, using raw description"

The feature description (from spec or raw input) is used as input for all subsequent phases.

### Phase 2: Analyze spec vs. existing code

**[PROGRESS] Analyzing spec against existing code...**

Read the feature description (from spec file or raw input) and analyze each piece of functionality against the existing codebase.

**For each acceptance criterion or behavior described:**
1. Search the codebase for relevant code (class names, method names, types, files)
2. Check if the code exists and what state it's in
3. Classify into one of three categories:

| Category | Definition | What exists |
|---|---|---|
| **IMPLEMENTED** | Code exists with real logic | Full implementation, tests likely pass |
| **STUBBED** | Method/class exists but body is empty or throws NotImplementedException | Signatures only, no real logic |
| **MISSING** | No code found at all | Nothing exists |

**How to classify:**
- Use `glob` to find relevant files by name patterns from the spec
- Use `grep` to search for class/method/type names from the spec
- Use `read` to inspect found files and check if methods have real bodies vs. stubs (throw NotImplementedException, return default/null, empty blocks)

**[PROGRESS] Spec coverage analysis complete.**
Output the coverage report in this format:

```
## Coverage Report
### IMPLEMENTED (skip)
- {item description} - {file:line} - already done

### STUBBED (needs implementation)
- {item description} - {file:line} - signature exists, needs real logic

### MISSING (needs stubs + implementation)
- {item description} - nothing found
```

### Phase 3: Detect Existing Tests

1. **[PROGRESS] Detecting existing tests...** - Scan the project for test files that might relate to the remaining work items (STUBBED and MISSING only)
2. If relevant tests are found for STUBBED or MISSING items:
   - Read and analyze them to understand what they test
   - Spawn @test-reviewer to evaluate if they need refactoring
   - If refactoring needed, update the test files directly
3. If no relevant tests exist for the remaining work, proceed to Phase 4
4. Output: "[PROGRESS] Found X test files for unimplemented items" or "[PROGRESS] No existing tests for remaining work, generating new ones"

### Phase 4: Test Generation (RED)

1. **[PROGRESS] Phase 4: Generating tests (RED)...** - Using the coverage report, construct a focused feature description of ONLY the STUBBED and MISSING items
2. **Spawn @test-writer** with:
   - **For MISSING items**: full feature description — it will create stubs + failing tests
   - **For STUBBED items**: description of what needs implementing, plus the existing stub file locations so it only creates tests, NOT new stubs
   - Include the coverage report as context so test-writer knows what already exists
3. **Spawn @test-reviewer** to verify the generated tests
   - If the review FAILS, send feedback to @test-writer and loop
   - If the review PASSES, proceed
4. **Call `validate-red`** to confirm tests fail against current code
   - If `red: false` is returned, the tests are not proper TDD tests (they pass without implementation). Abort and report.
   - If `red: true`, proceed to Phase 5.

### Phase 5: Implementation Loop (GREEN)

Run an iteration loop with configurable max iterations (default: 5, set via `--max-iterations N`):

**[PROGRESS] Phase 5: Implementation loop starting (max {N} iterations)...**

For each iteration:
1. **[PROGRESS] Iteration {i}/{N}: Creating checkpoint...** - Call `checkpoint` with action="create"
2. **[PROGRESS] Iteration {i}/{N}: Spawning implementer...** - Spawn @implementer with:
   - The failing test files and failure details
   - The coverage report so it knows which items are STUBBED (needs real implementation) vs MISSING (stubs exist from test-writer)
   - Previous attempt summaries (on re-iterations)
3. **[PROGRESS] Iteration {i}/{N}: Running tests...** - Call `run-tests` to check the result
4. **Call `evaluate-progress`** with the test result and current iteration number

**Stop conditions:**
| Verdict | Action |
|---|---|
| `GREEN` | All tests pass. Exit loop, proceed to Phase 6. |
| `PROGRESS` | Fewer failures than before. Continue to next iteration. |
| `STAGNATION` | Same failures for 3+ consecutive runs. **Abort**. Report which failures are blocking. |
| `REGRESSION` | More failures than before. **Rollback** via `checkpoint({action:"rollback"})` and try a different approach. If regression persists, abort. |

### Phase 6: Refactor

1. **[PROGRESS] Phase 6: Refactoring...** - Spawn @refactorer with the implementation files and test files
2. **Call `run-tests`** to verify all tests still pass after refactoring
3. If tests fail after refactoring, revert refactoring changes and skip Phase 6

### Completion

**[PROGRESS] Workflow complete. Generating summary...**

Report to the user:
```
## TDD Workflow Summary
- Spec file: {path to spec file or "none"}
- Feature: {feature description}
- Coverage report: {IMPLEMENTED: N, STUBBED: N, MISSING: N}
- New tests written: {file list}
- Items implemented: {list}
- Iterations: {N}
- Result: SUCCESS | FAILURE
- Details: {summary of what was built}
```
