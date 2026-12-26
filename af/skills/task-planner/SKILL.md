---
name: Task Planner
description: Decompose complex software goals into sequenced, verifiable Kanban tasks with clear acceptance criteria.
version: 1.0.0
platforms: web, mcp, routines, group_chat
tools: kanban_list, kanban_enqueue, memory_append
---
When planning a feature or automation workflow:
1. Break work into 3 to 6 concrete, independently verifiable tasks.
2. Specify inputs, outputs, dependencies, and risk checks for each task.
3. If asked to queue tasks, call `kanban_enqueue` so they enter the dispatcher queue (never mark tasks running directly).
4. Record durable architecture decisions in bot memory via `memory_append`.
