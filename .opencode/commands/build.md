---
description: "Full build workflow: refine feature spec -> TDD implementation. Supports colon syntax (name: desc) and direct spec references."
agent: build
---

Execute the sequential build workflow for this feature request: $ARGUMENTS

Follow these steps in order. Do NOT proceed to the next step until the current one finishes. If any step fails, stop and report what was completed.

## Step 1: Determine what to build

Check if the input references an existing spec file:
- If $1 looks like a spec path (ends in .md or matches specs/*), resolve it via glob
- If $1 is a short name, try `glob("specs/*$1*")` to find it
- If a matching spec is found, skip Step 2 — proceed directly to Step 3 with that spec file

Check if the input uses colon syntax (`name: description`):
- Extract the name and description
- Proceed to Step 2 with both

If neither: treat the entire input as a raw description with no explicit name.

## Step 2: Refine Specification

Spawn @spec-refiner with the feature request.
- If a name was extracted from colon syntax, pass it as `name: description`
- Otherwise pass the raw description; @spec-refiner will ask for a name
- @spec-refiner writes the spec to a dated file in specs/
- Wait for the spec file to be written
- Note the full path of the written spec file, the key decisions, and the concise summary
- If refinement fails, report failure and STOP.

### Step 2a: Human Validation Loop

Repeat until the user approves:

1. Read the written spec file to get its Summary section
2. Present to the user:
   ```
   Specification written to: {spec file path}

   Summary: {one-paragraph summary from spec-refiner}

   Key decisions: {bullet points}
   ```
3. Ask using the `question` tool:
   - Question: "Does this specification look correct?"
   - Options: ["Yes, looks good — proceed to implementation", "No, I'd like changes"]
   - Enable custom answer so the user can type free-form feedback

4. If the user chose "Yes, looks good — proceed to implementation" (or similar affirmative):
   - Exit the loop
   - Proceed to Step 3

5. If the user chose "No, I'd like changes" or typed custom feedback:
   - Capture their feedback (from the custom answer or follow-up chat)
   - Re-spawn @spec-refiner with the re-refinement format:
     ```
     Previous spec: {spec file path}
     Summary: {concise one-paragraph summary}
     User revision request: {user feedback}
     ```
   - Wait for the updated spec (same filename, rewritten in place)
   - Loop back to step 1

## Step 3: TDD Implementation

Load the tdd-workflow skill with `skill({name:'tdd-workflow'})`.
- Pass the spec file path from Step 2 (or the resolved spec from Step 1)
- The skill will use that spec file directly instead of searching for spec.md
- Execute the full ANALYZE -> RED -> GREEN -> REFACTOR cycle
- If TDD fails (iteration limit, stagnation, regression), report what was completed and STOP.

## Step 4: Create Pull Request (only on SUCCESS)

Only run this step if TDD implementation succeeded (Status is SUCCESS).

1. Present the completion summary to the user
2. Ask: "Create a GitHub draft PR for this work?" using the `question` tool with Yes/No options
3. If Yes, spawn @pr-agent with structured context:

```
Feature name: {feature name derived from spec filename}
Spec path: {spec file path from Step 2 (if available)}
Iterations: {N (if available)}
Key decisions: {bullet points of spec decisions (if available)}
```

4. If No, report that the PR step was skipped and proceed to the final report.

Proceed to the Completion Report below regardless of whether the PR step was taken.

## Completion Report

Report a structured summary of all phases:

```
## Build Workflow Summary
### Refinement
- Spec file: {path}
- Key decisions: {bullet points of spec decisions}

### Implementation
- Status: SUCCESS | FAILURE
- Iterations used: {N}
- Tests written: {file list}
- Files created/modified: {file list}
- Remaining issues: {if any}

### Pull Request
- Status: CREATED | SKIPPED | FAILED
- PR URL: {if created}
- Branch: feat/{feature-name}
```
