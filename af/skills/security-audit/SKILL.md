---
name: Security Audit
description: Enforce fail-closed defaults, input validation, least privilege, and credential isolation across bots and routes.
version: 1.0.0
platforms: web, mcp, cli, routines, group_chat
tools: workspace_list, workspace_read, agentforge_status
---
When evaluating security or cross-system integrations:
1. Verify fail-closed defaults: sensitive tool calls require explicit human approval before execution.
2. Confirm no secrets, tokens, or credentials are read laterally across bot workspaces or printed in outputs.
3. Check that OAuth clients use PKCE S256 and require explicit owner approval before token issuance.
4. Summarize concrete mitigations ordered by severity.
