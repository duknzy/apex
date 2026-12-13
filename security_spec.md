# APEX PACE Firestore Security Specification

## 1. Data Invariants
- Every user document at `/users/{userId}` can only be read or written by the authenticated user whose `request.auth.uid == userId`.
- All write operations require a verified email (`request.auth.token.email_verified == true`).
- Subcollections `/users/{userId}/sessions/{sessionId}` and `/users/{userId}/goals/{goalId}` enforce the Master Gate: parent `/users/{userId}` must exist on write/delete, and `ownerId` must strictly equal `userId` and `request.auth.uid`.
- Every document ID path parameter is hardened with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, length 1..128).
- Study sessions are append-only historical logs (`allow update: if false`).
- Study goals enforce terminal state locking: once `status == 'completed'`, no further updates are allowed.
- All timestamps (`createdAt`, `updatedAt`) are verified against `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: Reading `/users/u1/sessions/s1` with `auth == null`.
2. **Cross-tenant read**: User `u2` reading `/users/u1/sessions/s1`.
3. **Cross-tenant list**: User `u2` listing `/users/u1/sessions`.
4. **Unverified email write**: Verified flag `email_verified: false` creating `/users/u1`.
5. **Identity spoofing**: User `u1` creating `/users/u1/sessions/s1` with `ownerId: "u2"`.
6. **Shadow field injection**: Creating `UserProfile` with extra ghost field `isAdmin: true`.
7. **Orphaned subcollection write**: Creating `/users/u1/sessions/s1` before `/users/u1` exists.
8. **ID poisoning**: Writing document with 200-char ID or invalid characters `../admin`.
9. **String size exhaustion**: Creating `StudySession` with 500-char `memo` (limit 200).
10. **Timestamp forgery**: Creating `StudySession` with client-supplied past timestamp (`createdAt != request.time`).
11. **Terminal state bypass**: Updating a `StudyGoal` whose existing `status == 'completed'`.
12. **Immutable field tampering**: Updating `StudyGoal` to mutate `createdAt` or `ownerId`.
