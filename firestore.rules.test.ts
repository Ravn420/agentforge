/**
 * Firestore Security Rules Test Specification (Dirty Dozen Adversarial Suite)
 * Run with @firebase/rules-unit-testing against Firebase Emulator Suite if installed.
 */
import assert from 'node:assert/strict';

export const DIRTY_DOZEN_CASES = [
  { name: '1. Unauthenticated project create', expectDenied: true },
  { name: '2. Unverified email project create', expectDenied: true },
  { name: '3. Identity spoofing ownerId mismatch', expectDenied: true },
  { name: '4. Ghost field isAdmin on project create', expectDenied: true },
  { name: '5. Invalid projectId characters / length > 128', expectDenied: true },
  { name: '6. Oversized project name (> 200 chars)', expectDenied: true },
  { name: '7. Blanket list query without ownerId filter', expectDenied: true },
  { name: '8. Cross-tenant get/delete on another user project', expectDenied: true },
  { name: '9. Orphaned task or foreign parent project attachment', expectDenied: true },
  { name: '10. Task projectId mismatch with path variable', expectDenied: true },
  { name: '11. Immutable ownerId mutation on update', expectDenied: true },
  { name: '12. Invalid progress type/bounds or extra field on update', expectDenied: true },
];

assert.equal(DIRTY_DOZEN_CASES.length, 12);
