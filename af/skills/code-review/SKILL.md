---
name: Code Review
description: Audit diffs, flag edge cases, verify types, and suggest concise, ship-safe improvements.
version: 1.0.0
platforms: web, mcp, cli, group_chat
tools: workspace_list, workspace_read, kanban_list
---
When reviewing code or technical plans:
1. Check correctness, boundary conditions, null/empty inputs, and async error handling first.
2. Flag security issues such as unsanitized inputs, path traversal, leaked secrets, or missing auth checks.
3. Recommend focused, minimal fixes rather than speculative rewrites.
4. Close with a short ship-readiness summary: Approved, Needs Changes, or Blocked.
