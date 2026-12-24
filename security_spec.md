# Security Specification — Logistics Movement Portal (Firestore)

## Access Model
This portal authenticates employees via their company Employee ID against the synced `users` roster without requiring Google Sign-in popups for drivers or store managers. Firestore rules enforce strict schema validation, path ID hardening, payload size limits, immutable creation fields, and key allowlists on every write.

Note: Users should review and harden these rules (e.g., enabling Firebase Auth) before exposing the database on the public internet.

## Data Invariants
1. Every document ID in `/tickets/{ticketId}`, `/notifications/{notificationId}`, `/settings/{settingId}`, and `/users_roster/{employeeId}` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
2. Every ticket must include `id`, `ticketNumber`, `origin`, `destination`, `cartons`, `status`, `createdAt`, `createdBy` and must only use allowed keys and bounded sizes.
3. Ticket `status` and `workflowStage` must belong to their strict enum allowlists.
4. Ticket `stageLogs` list size must be bounded (`<= 100`).
5. Ticket `id`, `ticketNumber`, and `createdAt` are immutable once created.
6. Every notification must include `id`, `title`, `message`, `createdAt`, `read` with strict types and bounded lengths.
7. Passwords are NEVER stored inside `/users_roster/{employeeId}` or `/settings/users_roster_*` (blocked via `hasOnly` allowlist).
8. `/user_credentials/{employeeId}` never stores plaintext passwords (enforces 64-char lowercase hex SHA-256 `passwordHash` + bounded `passwordSalt`), locks `employeeId` to the document ID, and disables collection `list` queries (`allow list: if false`).

## Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Ticket with invalid ID containing spaces/symbols (`bad id!`)
2. Ticket with shadow/ghost field (`isAdminOverride: true`)
3. Ticket with invalid status (`status: "hacked"`)
4. Ticket with negative or non-numeric cartons (`cartons: -5`)
5. Ticket with oversized remarks (`remarks: "x".repeat(5000)`)
6. Ticket with unbounded `stageLogs` (`stageLogs` length > 60)
7. Ticket update modifying immutable `ticketNumber`
8. Notification with invalid `read: "yes"` (non-boolean)
9. Notification with shadow field (`secret: "123"`)
10. Notification with oversized `message` (> 600 chars)
11. Credential document with plaintext password or non-SHA256 `passwordHash`, or `list` query on `/user_credentials`
12. Write to unknown collection `/admin_secrets/doc1` (blocked by default-deny catch-all)
