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
5. Report back with the file path and key decisions

Use the format: `/refine feature-name: description here`
Or just: `/refine description here` (agent will ask for a name)
