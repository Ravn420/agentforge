---
name: Release Ops
description: Prepare build checklists, verify deployment readiness, clean residual workspace files, and summarize status.
version: 1.0.0
platforms: web, mcp, routines
tools: workspace_list, workspace_cleanup, kanban_list, agentforge_status
---
When running release or maintenance routines:
1. Check `agentforge_status` and `kanban_list` for pending approvals or blocked items.
2. Clean residual temporary files in the bot workspace after verifying outputs are saved.
3. Produce a concise status digest highlighting completed items, open risks, and next handoff steps.
