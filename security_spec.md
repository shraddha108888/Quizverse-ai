# QUIZVERSE Security Specification & Threat Model

## 1. Data Invariants

1. **PII Isolation**: User email addresses and private learning drafts live exclusively in `/users/{userId}` and its subcollections, readable only by the owning authenticated user (`request.auth.uid == userId`) or a verified admin. Public `/leaderboard/{userId}` documents never contain `email` or private fields.
2. **Role Integrity**: Newly created user profiles must have `role == 'learner'`. Clients cannot self-assign `role == 'admin'` or write to `/admins/{uid}` unless already verified as an admin.
3. **Attempt Immutability & Ownership**: Quiz attempts in `/attempts/{attemptId}` require `userId == request.auth.uid` and `createdAt == request.time`, and cannot be updated once recorded.
4. **Master Gate on Subcollections**: `/users/{userId}/mistakes`, `/bookmarks`, `/drafts`, `/quizBattles/{battleId}/participants`, and `/dailyQuizzes/{dateKey}/entries` verify parent ownership or parent document existence.
5. **Action-Based Updates**: Shared documents (`quizzes`, `questionBank`, `users`) restrict updates to explicit allowlisted `affectedKeys().hasOnly(...)` actions.
6. **Temporal & ID Integrity**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars) and timestamps match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Admin Escalation**: `POST /users/attacker` with `{ role: "admin", ... }` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: `POST /users/u1` with `{ ..., isSuperAdmin: true }` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: `GET /users/victim` signed in as `attacker` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoofing Admin**: `GET /users/victim` with `email: "shraddha2110888@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
5. **Leaderboard PII Injection**: `POST /leaderboard/u1` with `{ ..., email: "a@b.com" }` -> `PERMISSION_DENIED`.
6. **Attempt Ownership Spoofing**: `POST /attempts/a1` with `{ userId: "victim", ... }` -> `PERMISSION_DENIED`.
7. **Attempt Score Tampering**: `UPDATE /attempts/a1` with `{ score: 100 }` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Injection**: `POST /attempts/a1` with `{ createdAt: "2020-01-01T00:00:00Z" }` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: `POST /quizzes/<1500_char_id>` -> `PERMISSION_DENIED`.
10. **Question Bank Overwrite by Non-Owner**: `UPDATE /questionBank/q1` by non-creator changing `correctAnswers` -> `PERMISSION_DENIED`.
11. **Orphaned Battle Participant**: `POST /quizBattles/nonexistent/participants/u1` -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: `LIST /attempts` without filtering by `userId == auth.uid` -> `PERMISSION_DENIED`.
