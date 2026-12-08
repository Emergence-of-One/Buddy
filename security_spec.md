# Security Specification & Test-Driven Design (TDD) for Buddy Sensei

This document defines the zero-trust access boundaries and invariants for Buddy Sensei Firestore database, ensuring that identity spoofing, value poisoning, state shortcutting, and memory-exhaustion payloads are completely blocked by the rule fortress.

---

## 1. Data Invariants

1. **User Ownership Isolation**:
   - A user can only read and write their own User Profile matching their auth UID.
   - A user can only read, create, update, or delete `tasks`, `clinicMarkers`, and `metaEntities` that they own (`userId == request.auth.uid`). No public viewing of other users' homework or raw analytics is allowed.
2. **Key Sufficiency & Shadows**:
   - Complete document creations must supply exact keys (no extra fields or hidden flags allowed).
3. **Temporal Sanity**:
   - All `createdAt` records are permanently immutable.
   - All `updatedAt` update timestamps must strictly align with the server timestamp `request.time`.
4. **Data Size Bounds**:
   - String values must not exceed safe thresholds (e.g. 500 characters) to protect against large payloads / wallet denial attacks.

---

## 2. The "Dirty Dozen" Payloads

Here are 12 JSON payloads designed to violate the security invariants. Each of these must be blocked, returning `PERMISSION_DENIED`:

### I. Identity Spoofing Attacks
1. **The Chameleon profile**: User `attacker_123` attempts to create or update profile `/users/victim_uid` with victim's info.
2. **The Hijacked Task**: User `attacker_123` tries to create/update `/tasks/task_abc` where `userId` is set to `victim_uid`.
3. **The Proxy Marker**: User `attacker_123` tries to save a clinic marker `/clinicMarkers/mark_xyz` claiming `userId` is `victim_uid`.

### II. State Shortcutting & RBAC Escalation
4. **Self-Escalated Admin**: An unverified, non-admin user attempts to set an `isAdmin` or `role: 'admin'` field in their user profile or tasks collection.
5. **The Rogue Progress Bypass**: A player tries to set a task's progress to `150` percent or a negative number.
6. **Task Hijack update**: Player edits someone else's task's priority or title.

### III. System Integrity & Value Poisoning
7. **The Terminal State Lock Pick**: Trying to update or modify a task once it is completed/synchronized at `100%` progress or labeled with a terminal synchronization marker.
8. **The Immutable Creator Hack**: Attempting to alter the immutable `createdAt` timestamp of a task on update.
9. **Fake Server Time**: Trying to set `updatedAt` to a client-fabricated date in the future instead of `request.time`.

### IV. Resource Poisoning & Denial of Wallet
10. **The Blob ID**: Attempting to write a document with an ID containing non-alphanumeric junk characters or an enormous size (e.g., a 2KB document ID).
11. **The Giant String**: Attempting to set a title, task description, or clinic marker narrative consisting of a 1MB string.
12. **Junk Array Field**: Writing a giant array of 1000 items on local structures.

---

## 3. Test Rules Target Draft (Pre-validation block)

Our test suite (conceptualized in `firestore.rules.test.ts`) would execute these test cases with the emulator, verifying absolute coverage.

```typescript
// Conceptual test structure inside firestore.rules.test.ts
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

// Test execution checks that all 12 "Dirty Dozen" test cases return PERMISSION_DENIED.
```
