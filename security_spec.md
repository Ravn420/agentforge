# Security Specification — AgentForge Firestore Rules

## 1. Data Invariants
1. **Default Deny**: Every unmatched Firestore path is denied (`allow read, write: if false`).
2. **Authentication & Verification**: All writes require an authenticated Firebase user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`), which Google OAuth provides automatically.
3. **Identity Integrity**: Every `project`, `task`, `design`, and `modelPrompt` document MUST have `ownerId == request.auth.uid`. Users may only read, list, update, or delete records they own.
4. **Master Gate Relational Sync**: A `task` under `/projects/{projectId}/tasks/{taskId}` cannot be created unless the parent `/projects/{projectId}` document exists (`exists(...)`) and is owned by `request.auth.uid` (`get(...).data.ownerId == request.auth.uid`), and `incoming().projectId == projectId`.
5. **Immutable Keys**: `id`, `ownerId`, (for tasks) `projectId`, and (for modelPrompts) `modelId` are immutable once created.
6. **Strict Schema & Bounds**: Unknown fields ("ghost fields") are rejected via `keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update; all IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars); strings have strict `.size()` limits (`name`/`title` <= 200, `status` <= 500, `projectScanSummary` <= 1000, `implementedPath` <= 300, `modelId` <= 200, `systemPrompt` <= 16000, `provider` <= 64, `label` <= 120); `progress` is a number in `[0, 100]`; `pages` is a non-empty list of maps (`1..20`) and `components` is a list of maps (`<= 50`).
7. **Secure List Queries**: `allow list` strictly evaluates `resource.data.ownerId == request.auth.uid` without delegating filtering to the client.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Project Create**: `{ id: "p_1", name: "Test", ownerId: "anon" }` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Create**: `{ id: "p_1", name: "Test", ownerId: "uid1" }` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Project/Design/ModelPrompt Create**: User `uid1` sends `{ id: "p_1", name: "Hijack", ownerId: "uid2" }` -> `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Write on Create**: User `uid1` sends `{ id: "p_1", name: "Test", ownerId: "uid1", isAdmin: true }` -> `PERMISSION_DENIED`.
5. **ID Poisoning on Path**: User `uid1` attempts create at `/projects/bad$id!with*chars` or >128 chars -> `PERMISSION_DENIED`.
6. **Oversized String / Denial-of-Wallet**: User `uid1` sends `name` > 200 chars or `systemPrompt` > 16000 chars -> `PERMISSION_DENIED`.
7. **Blanket List Query**: User `uid1` runs `getDocs(collection(db, "projects"))`, `designs`, or `modelPrompts` without `where("ownerId", "==", "uid1")` -> `PERMISSION_DENIED`.
8. **Cross-Tenant Read/Delete**: User `uid2` attempts `get` or `delete` on another user's `project`, `design`, or `modelPrompt` -> `PERMISSION_DENIED`.
9. **Orphaned Task / Foreign Parent Attachment**: User `uid2` attempts to create `/projects/p_uid1/tasks/t_1` with `ownerId: "uid2"` -> `PERMISSION_DENIED` (Master Gate checks parent `ownerId`).
10. **ProjectId Mismatch**: User `uid1` attempts to create `/projects/p_1/tasks/t_1` with `{ projectId: "p_other" }` -> `PERMISSION_DENIED`.
11. **Immutable Owner / ModelId Mutation on Update**: User `uid1` attempts to update `ownerId` to `"uid2"` or mutate `modelId` on `modelPrompt` -> `PERMISSION_DENIED`.
12. **Out-of-Range / Wrong-Type Update**: User `uid1` updates task `progress` to `150`, sends empty `pages: []` on a design, or sends non-boolean `enabled` on `modelPrompt` -> `PERMISSION_DENIED`.
