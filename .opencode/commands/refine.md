---
description: "Refine a feature request into a precise specification. Use name: description format to name your spec. Writes to specs/ directory."
agent: build
---
Spawn @spec-refiner with this feature request: $ARGUMENTS

Tell the spec-refiner to follow its process:
1. Determine the feature name (from colon syntax or by asking)
2. Analyze the request for ambiguity
3. Ask clarifying questions (use `question` tool for structured choices, chat for open-ended)
4. Write the refined spec to the specs/ directory with a dated sequential filename (specs/YYYY-MM-DD_NNN_name.md)
5. Report back with the file path, key decisions, and a concise one-paragraph summary of the spec

Wait for @spec-refiner to return. Note the spec file path, key decisions, and summary.

## Step 6: Human Validation Loop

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
   - Options: ["Yes, looks good — proceed", "No, I'd like changes"]
   - Enable custom answer so the user can type free-form feedback

4. If the user chose "Yes, looks good — proceed" (or similar affirmative):
   - Exit the loop
   - Report success with the spec file path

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

After approval, return the final spec file path and key decisions.

Use the format: `/refine feature-name: description here`
Or just: `/refine description here` (agent will ask for a name)
