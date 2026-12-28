# Agent access — start here

External agents (Devin, Manus, Grok, NVIDIA NIM, Venice, CrewAI,
Claude) working on AgentForge for the owner, **Ravn420**:

1. **The app is in [`af/`](af/).** Read **[`af/AGENTS.md`](af/AGENTS.md)**
   fully before touching code — it is the access pack: how you may read and
   write, where the real GUI lives, Jay's design rules, and how to verify
   and hand work back.
2. **Repo-root `AGENTS.md` is the Grok app-builder harness contract**, not
   AgentForge product instructions. Do not follow it for product work and do
   not edit the harness (`.grok/`, `scripts/`, `src/lib/`, `public/__grok/`).
3. **`artifacts/agentforge-*` are older embedded copies.** Never edit or
   port from them; `af/` is canonical.
4. **Read access is direct** (public repo, no token in briefs, ever).
   **Write access is PR-only** on `agent/<agent-name>-<short-task>`
   branches. Never push to `main`.
