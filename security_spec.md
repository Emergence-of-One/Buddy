# Security Specification & Test-Driven Design (TDD) for Buddy Sensei

This document defines the zero-trust access boundaries and invariants for the Buddy Sensei Firestore database, ensuring that identity spoofing, shadow-field injection, state shortcutting, and denial-of-wallet payloads are completely blocked by the security rules.

---

## 1. Data Invariants

1. **User Ownership Isolation & PII Protection**:
   - `/users/{userId}` contains PII (`email`, account tier) and is strictly private to `isOwner(userId)`. User directory listing (`allow list`) and self-deletion (`allow delete`) are permanently disabled.
   - Users can only read, create, update, or delete `tasks`, `goals`, `clinicMarkers`, `metaEntities`, `guides`, and `clients` that they own (`userId == request.auth.uid`). Every `allow list` rule evaluates `resource.data.userId == request.auth.uid` server-side.
   - Standard content writes require a verified user (`request.auth.token.email_verified == true || request.auth.token.firebase.sign_in_provider == 'password'`), excluding anonymous/unverified guest sessions from mutating cloud collections.
2. **Strict Key Allowlists & Shadow-Field Blocking**:
   - Every `isValid*` helper enforces BOTH `data.keys().hasAll([...])` and `data.keys().hasOnly([...])` to reject undocumented/ghost fields such as `role: 'admin'` or `isAdmin: true`.
   - Every `update` rule validates `isValid*(incoming())` AND enforces action-specific `incoming().diff(existing()).affectedKeys().hasOnly([...])` branches.
3. **Temporal Integrity & Immutability**:
   - `createdAt` must equal `request.time` on creation and is permanently immutable on update (`incoming().createdAt == existing().createdAt`, or preserved if legacy doc lacked `createdAt`).
   - `updatedAt` must strictly equal `request.time` on create and update; client-fabricated timestamp strings are rejected on mutable collections.
   - Ownership (`uid`, `userId`) and document `id` fields are immutable after creation.
4. **Path ID & Resource Bounds (Denial-of-Wallet Guard)**:
   - Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId(docId)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).
   - Every string field enforces strict `.size()` upper bounds (100–4000 chars depending on field).
   - Every embedded array (`linkedTaskIds`, `assignedTasks`, `recentActivity`, `progressionHistory`, `keySteps`, `tags`) is strictly capped (`<= 50` / `<= 30` / `<= 20` / `<= 10`) and checks first-element types when non-empty.
5. **Terminal State Locking**:
   - `tasks`: Once `progress == 100`, tasks are sync-locked and cannot be further mutated (only deleted or inspected).

---

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)

### I. Identity Spoofing & PII Leakage
1. **The Chameleon Profile**: User `attacker_123` attempts `get` or `update` on `/users/victim_uid`, or `list` on `/users`.
2. **The Hijacked Task**: User `attacker_123` attempts to create `/tasks/t_hijack` with `userId: "victim_uid"`.
3. **The Unverified / Anonymous Client Write**: An anonymous session (`isAnonymous: true`, `email_verified: false`) attempts to create a record in `/clients/cl_anon` or `/tasks/t_anon`.

### II. Shadow Fields & Privilege Escalation
4. **Self-Escalated Admin Role**: A signed-in user creates or updates `/users/{uid}` with extra field `{ isAdmin: true, role: "admin" }`.
5. **Client Ghost Field**: A user creates or updates `/clients/{clientId}` with `{ secretOverride: true }` outside the `hasOnly(...)` allowlist.
6. **Immutability Tamper**: A user updates `/clients/{clientId}` attempting to swap `userId` to another UID or overwrite `id`.

### III. State Shortcutting & Value Poisoning
7. **The Rogue Progress Bypass**: Attempting to write `/tasks/{taskId}` with `progress: 150` or `progress: -10`.
8. **The Terminal State Lock Pick**: Attempting to modify `progress` or `title` on a `/tasks/{taskId}` document that already has `progress == 100`.
9. **Fake Server Timestamp**: Sending `updatedAt: "2099-01-01T00:00:00Z"` (client string) instead of `serverTimestamp()` (`request.time`) on `/users/{uid}` or `/clients/{clientId}`.

### IV. Resource Poisoning & Denial of Wallet
10. **The Blob Document ID**: Attempting to create `/goals/invalid id with spaces and 500 chars...` violating `isValidId()`.
11. **The Giant Narrative Payload**: Attempting to write a 50,000-character `coachAssessment` on `/clients/{clientId}` or `description` on `/clinicMarkers/{markerId}`.
12. **Unbounded Array Flood**: Attempting to write `assignedTasks` or `recentActivity` on `/clients/{clientId}` with 100+ items or invalid primitive elements (`["bad_string"]`).

---

## 3. Emulator Verification Structure (`firestore.rules.test.ts`)

```typescript
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

// Verifies that all 12 adversarial "Dirty Dozen" payloads return PERMISSION_DENIED,
// while valid action-based writes with serverTimestamp() return assertSucceeds.
```
