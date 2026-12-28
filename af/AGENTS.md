# AgentForge — Agent Access Pack

You are an external coding/research agent (Devin, Manus, Grok, NVIDIA NIM,
Venice, CrewAI,
Muse, or similar) working on **Jay Ayres' AgentForge** for the owner,
**Ravn420**. Read this file fully before touching code. It is the contract for
how agents access, change, and hand back work in this repository.

Repository: https://github.com/Ravn420/agentforge (public, default branch `main`)

---

## 1. Access model — how you got here, and what you may do

- **Read access is direct.** The repo is public. Clone it or read it at the
  URL above. No token is needed to read, and **no token, API key, or password
  will ever be put in a task brief** — if a brief contains one, stop and flag
  it instead of using it.
- **Write access is PR-only.** Never push to `main`. Work on a branch named
  `agent/<agent-name>-<short-task>` (e.g. `agent/devin-office-dock-fix`),
  open a pull request into `main`, and let Jay (or his Muse, Sera) review
  and merge. One agent, one branch, one task at a time — announce the branch
  in your first report so two agents never edit the same files at once.
- **Per-agent routes:**
  - **Devin** — via its GitHub integration once Jay connects it in Devin
    settings (select this repo). Then clone/branch/PR directly. Note: Devin
    quota may be exhausted; if a session stops `out_of_quota`, report that
    plainly with whatever partial work exists.
  - **Manus** — clone the public repo from the URL in the brief, do the work,
    and return a patch/diff plus a report. Sera commits it. Do not ask for a
    GitHub token.
  - **Grok** — no repo write access. Sera feeds you the relevant files/chunks;
    return complete replacement code or a precise diff, not fragments with
    "rest unchanged" placeholders in changed regions.
  - **Venice (web app)** — paste/attach only. Return analysis or code in the
    reply; Sera applies it.
  - **NVIDIA NIM (hosted model catalog, e.g. Nemotron)** — no repo,
    browsing, or file access. Sera feeds you the relevant files/chunks;
    return analysis, a spec, or complete replacement code or a precise
    diff, and Sera applies it on an `agent/nim-<task>` branch. Default
    model is `nvidia/nemotron-3.5-lightning-30b-a3b`;
    `nvidia/nemotron-3-ultra-550b-a55b` is for hard reasoning. Short
    tasks use no-thinking mode; reasoning tasks need a generous token
    cap or thinking consumes the whole answer. Never ask for or accept
    an NVIDIA API key in a brief.
  - **CrewAI (local crew)** — reads Sera's local clone; research/writing
    output only unless the brief says otherwise.
- **Secrets:** never commit API keys, Firebase credentials beyond the public
  applet config already in the repo, `.env` files, or user data. The LLM
  Vault is a feature of the app — keys users enter there are theirs and must
  never be logged, echoed, or sent anywhere except the provider they chose.

## 2. Where the app actually lives — read this before editing anything

This repo contains more than the app. Editing the wrong copy is the #1
agent failure here.

- **`af/` is the real, canonical AgentForge app.** All product work happens
  here unless the brief explicitly says otherwise.
  - Entry: `af/index.html` → `af/src/main.tsx` → `af/src/App.tsx`
  - Client: `af/src/` (~47k lines of `.tsx`/`.css`)
  - Server: `af/server.ts` (Express + Vite middleware) and `af/src/server/`
    (API routers under `af/src/server/routes/`)
  - Catalog data: `af/src/data/catalog.ts` (62 models, 95 connectors)
- **Repo root is a Grok app-builder harness** (`AGENTS.md`, `.grok/`,
  `scripts/`, `src/lib/`, `public/__grok/`). Root `AGENTS.md` is the Grok
  sandbox contract, **not** AgentForge product instructions. Do not edit the
  harness, and do not follow it for product work. Root `package.json` is an
  npm workspace that delegates `dev`/`build`/`start` to `af/`, and holds
  `three` + `@huggingface/transformers` for the workspace.
- **`artifacts/agentforge-studio|merged|v2|from-repo` are older embedded
  copies.** Never port from them, never edit them, never treat them as
  current. If `af/` and an artifact disagree, `af/` wins.
- **The Muse Space named "AgentForge" is a separate recreation**, not this
  codebase. Repo changes do not update the Space and vice versa. If a brief
  mentions the Space, say which one you changed.

## 3. The GUI — Jay's design, do not redesign it

Jay rejected an invented redesign of this GUI on 2026-12-28 ("this isnt the
gui"). The lesson is permanent: **match the existing GUI; never invent a
theme.** Specifically:

- **White/slate, chat-first.** Home is a minimal white screen: fake 2:38
  status bar, hamburger top-left, Sign in / Media / gear top-right, centred
  blue anvil logo (`#2563eb` body, `#FFD166` spark), "Welcome to
  AgentForge. What should we build today?", Project/Design/Slides/Swarm/Files
  segmented tabs, bottom composer (`+` menu, `/` slash commands, file picker,
  Model selector, Prompt button, slate-900 send).
- **Navigation is a hidden 280px slide-in drawer** (`af/src/components/
  SidebarDrawer.tsx`, hand-rolled SVG icons in `af/src/components/Icons.tsx`
  — not emoji, not lucide). Groups in order: **Studios** (Bots Studio,
  Design Studio, Deep Research, Brainstorm, Crew Missions, External Agents),
  **Developer** (Terminal, VM Studio, Android Reforge, AgentForge Claw),
  **Workspace** (Scheduled tasks, Connectors, Gateways, Chat history,
  Settings), then Tasks and Projects lists.
- **No permanent sidebar, no top command bar, no KPI/dashboard home, no
  dark "mission control" theme.** Dark surfaces exist only where they
  already exist (terminal, some modals, office night mode).
- **Palette/type:** white/`slate-50` surfaces, `slate-900` primaries, blue
  `#2563eb` accent, emerald/amber/rose status colours. Public Sans body,
  Plus Jakarta Sans headings, JetBrains Mono mono (`af/src/index.css`).
  Small UI text (11–13.5px), `rounded-xl/2xl` cards, minimal shadows.
- **Bots Studio** (`af/src/views/BotsView.tsx`) opens on the **Manager**
  tab. Tab order: Manager · Bots · Teams · Brain · **3D Office** · Chat ·
  Tasks · Finch Market · Setup.
- **The office is 3D by default** (Three.js,
  `af/src/components/bots/office/Office3DTab.tsx`): desk pods, Kanban wall,
  Brain, Standup lounge, Approvals, MCP rack, Skill Gym, Janitor station,
  Coffee corner; bots walk between zones with nameplates; bottom dock with
  camera presets (Overview/Desks/Kanban/Brain/Standup/Approvals/MCP/Gym/
  Janitor), day/dusk/night lighting, timeline, layout editor. The 2D SVG
  floorplan (`Office2DFloorplan.tsx`) is a **toggle/fallback only** — never
  make 2D the default or the landing view.
- **Analytics lives inside Crew Missions** (Mission/Crew/Analytics tabs).
  **Media Studio is a modal** from the Home "Media" button. Neither is a
  top-level screen; do not promote them into navigation.
- **Agent casts are separate rosters — do not conflate them.** Bots Studio:
  Director (Manager), Atlas (Planner), Scout (Researcher), Pixel (Frontend
  Builder), Bolt (Backend Engineer), Sentry (Security Auditor), Warden
  (Release Reviewer). Crew Missions, Deep Research, Brainstorm, and Android
  Reforge each have their own casts (see `af/src/shared/agentsCatalog.ts`
  and the respective views).
- **Counts that are currently true:** 62 models, **95 connectors**
  ("0 of 95 active"), 7 seeded bots. If your change alters a count, update
  every place that states it.

## 4. Working rules

- **Smallest change that does the task.** No drive-by refactors, no renaming
  views/tabs/labels, no "improving" copy Jay wrote, unless the brief asks.
- **Preserve user data and state.** Bots, teams, brain notes, tasks, chat
  history, projects, settings, and Firestore workspace sync
  (`af/src/hooks/useFirestoreWorkspace.ts`) must survive your change. Never
  wipe, reseed, or migrate data without explicit instruction in the brief.
- **Honest labelling.** Features needing Firebase sign-in, external LLM
  keys, a real shell/VM, or Android tooling must say so in the UI when they
  cannot run — never fake a result, a connection, or a success state.
- **Dependencies:** `three` is declared at the repo root workspace, not in
  `af/package.json`; server code imports `openai`. If install fails on a
  missing dep, report the exact error. Do not commit lockfile churn
  (`package-lock.json`/`bun.lock`) unless the brief is a dependency change.
- **Generated/vendored files:** do not hand-edit build output, `dist/`, or
  anything under `artifacts/`. Edit source in `af/src/`.

## 5. Run and verify before you report

From the repo root (workspace scripts delegate to `af/`):

```bash
npm install
npm run dev        # Express + Vite, http://localhost:3000 (PORT env to change)
npm run build      # vite build of af/
npm run typecheck  # tsc --noEmit for af/
```

- Verify the **actual screen you changed** renders — home, drawer, and the
  specific view/tab — at phone width (~390×844, Jay's Galaxy S25 form
  factor) and desktop. A 200 response or a passing build is not verification.
- For office changes, confirm the 3D scene renders with bots and the dock,
  and that the 2D toggle still works. Note frame-rate concerns plainly;
  Jay's phone is the final judge of smoothness.
- Report exactly what you verified and what you could not (e.g. "Firebase
  sign-in not exercised — no account in sandbox"), with exact error text
  for failures. Never upgrade a guess into a fact.

## 6. Handing work back

Every report/PR description must state:

1. Branch name (or "patch attached" for Manus/Grok/Venice routes)
2. Files changed, and why each one changed
3. What you verified, at what viewport, and what remains unverified
4. Any data/state impact, dependency change, or count change
5. Anything you deliberately did **not** do that the brief might imply

If you are blocked (quota, missing access, ambiguous brief), say so early
with the exact blocker — do not silently substitute a different design,
a different copy of the app, or a smaller scope.
