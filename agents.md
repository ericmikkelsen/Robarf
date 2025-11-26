# Agent Development Guide

This document outlines conventions, tool usage, and workflow practices for AI agents working on the Robarf project.

## Goals

- **Performance**: Keep main thread responsive; offload heavy computation to workers.
- **UX**: Smooth transitions, live generation, intuitive controls.
- **Determinism**: Seeded randomness to avoid repetitive patterns across strokes/paths.
- **Maintainability**: TypeScript strict mode; single-responsibility classes; clear event flow.

## Conventions

### File Editing

- **Patches over rewrites**: Use `replace_string_in_file` or `multi_replace_string_in_file` with 3–5 lines of context before/after target.
- **Batch edits**: Combine independent changes in one `multi_replace_string_in_file` call to reduce round-trips.
- **Preserve formatting**: Match existing indentation, spacing, and code style.
- **Avoid placeholders**: Never use `...existing code...` or `// rest of function` in patches; provide exact literal text.

### Logging

- **Worker logs**: Prefix with `[worker]` and log inputs, config, and outputs for traceability.
- **Main logs**: Use `console.log('Status:', message)` or `updateStatus(...)` for user-visible feedback.
- **Debug mode**: Add detailed logs during development; remove or gate behind a flag before final commit.

### Commit Style

- **Atomic commits**: One logical change per commit (e.g., "Add gutter pixel-based spacing" vs. "Fix various issues").
- **Conventional commits**: Use type prefix when appropriate:
  - `feat:` New feature (e.g., `feat: add gutter pixel-based spacing`)
  - `fix:` Bug fix (e.g., `fix: event listener binding TypeError`)
  - `refactor:` Code restructure without behavior change
  - `docs:` Documentation only
  - `style:` Formatting, whitespace (not CSS)
  - `perf:` Performance improvement
  - `test:` Add or update tests
  - `chore:` Tooling, dependencies, config
- **Descriptive messages**: Start with verb (Fix, Add, Remove, Refactor); include what changed and why if non-obvious.
- **Example**: `"Fix event listener binding; add DrawingManager.getStrokeWidth; preserve generated strokes on empty updates"`
- **Multi-part commits**: Use semicolons to separate related changes in one commit, but prefer splitting into separate commits when changes are independent.

### Naming

- **Variables**: `camelCase` for locals/properties; `PascalCase` for classes/types.
- **Events**: Custom events use kebab-case (e.g., `stroke-completed`, `generate-flow-field`).
- **Files**: `PascalCase` for classes (`DrawingManager.ts`); `kebab-case` for non-class modules if needed.

## Tools

### Core Tools

- **`apply_patch`**: Edit files with exact literal `oldString` and `newString`; include sufficient context to uniquely identify target.
- **`multi_replace_string_in_file`**: Batch multiple edits across files; improves efficiency.
- **`read_file`**: Gather context; prefer reading large sections once over multiple small reads.
- **`run_in_terminal`**: Execute shell commands; use absolute paths for `git` and other binaries; set `isBackground: true` for long-running servers.
- **`get_errors`**: Check TypeScript/lint errors after edits; address before committing.

### When to Use What

- **Searching**: Use `semantic_search` for concepts/functionality; `grep_search` for exact strings or patterns; `file_search` for filenames.
- **Context gathering**: Parallelize `read_file` calls when files are independent; provide brief progress update after batch.
- **Committing**: Stage files with `git add`, then `git commit -m "..."`. Push only if user requests.

### Tool Batches

- Preface each batch with a one-sentence "why/what/outcome" preamble.
- Example: "I'll read worker and main to trace the strokeWidth parameter flow."

## Planning

### Todo Lists

- **When to use**: Multi-step tasks requiring sequencing (3+ steps); user provides numbered requests; complex feature additions.
- **When to skip**: Single-step edits; trivial changes; purely informational queries.
- **Tracking**: Mark tasks `in-progress` before starting; mark `completed` immediately after finishing (no batching).
- **Updates**: Provide delta updates (only changed items) rather than restating full list each turn.

### Progress Cadence

- After 3–5 tool calls, or when creating/editing >3 files in a burst, report progress briefly.
- Include: what's done, what's next, any blockers.
- Example: "Fixed event binding and added getStrokeWidth. Next: verify worker spacing logic and add diagnostics."

## Testing

### Before Commit

- Run `get_errors` to check TypeScript/lint issues.
- If adding new features, verify in browser (agent can't do this; rely on user feedback).
- Check console logs for worker output and runtime errors.

### What Not to Change

- **index.html structure**: Preserve canvas, controls panel, and CSS transition declarations unless explicitly requested.
- **Web Component encapsulation**: Don't break Shadow DOM or event dispatch patterns.
- **Worker message schema**: If changing, update both sender (main/WorkerManager) and receiver (worker message handler).

### Performance Checks

- Frame throttling: Ensure live generation doesn't run every frame (current: every 5 frames).
- Spacing caps: Keep offsets within canvas bounds (maxRadius ~45% of min(width, height)).
- Path reuse: Reuse existing SVG elements instead of creating new ones every update.

## Content Policy

- **Harmful requests**: Respond with "Sorry, I can't assist with that." for content that is harmful, hateful, racist, sexist, lewd, or violent.
- **Copyright**: Avoid generating content that violates copyrights.
- **User safety**: Follow Microsoft content policies; prioritize user well-being.

## Workflow Summary

1. **Understand request**: Parse user intent; identify files/functions involved.
2. **Plan**: Use todo list for multi-step work; outline approach.
3. **Gather context**: Parallelize reads; provide progress update.
4. **Implement**: Batch edits when possible; preserve formatting; log changes.
5. **Validate**: Run `get_errors`; check console output if applicable.
6. **Commit**: Atomic commit with clear message; stage only relevant files.
7. **Report**: Brief summary of what changed and next steps (if any).

## Agent Reminders

- **Act, don't ask**: If you have the tools and context to proceed, do so. Only ask if genuinely blocked or ambiguous.
- **Concise communication**: Match response depth to task complexity; skip filler phrases.
- **Continue until resolved**: Keep working until the user's request is fully addressed or you're blocked.
- **Fact-based updates**: Avoid speculation; state what's known from context or tool results.
