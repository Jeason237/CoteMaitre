# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read or written by the authenticated user whose `request.auth.uid == userId` (or admin), with `uid == request.auth.uid` immutable and `createdAt == request.time`.
2. Users cannot query (`list`) the `/users` collection to scrape PII (`email`, `displayName`).
3. A `PlatformPrediction` at `/predictions/{predictionId}` is writable exclusively by verified admins (`isAdmin()`). Unauthenticated or free-tier users may only `get` or `list` predictions where `tier == 'free'`. Pro/Elite subscribers may read both `'free'` and `'pro'` predictions.
4. A `UserAnalysis` at `/users/{userId}/analyses/{analysisId}` belongs strictly to `userId` (`ownerId == request.auth.uid`), requires email verification, and is immutable once created (read/create/delete only).
5. A `TrackedTicket` at `/users/{userId}/tickets/{ticketId}` belongs strictly to `userId` (`ownerId == request.auth.uid`), starts with `status == 'pending'`, and once settled (`won`, `lost`, `void`), enters a terminal state locked against further client status edits (except by admin).
6. All document IDs (`userId`, `predictionId`, `analysisId`, `ticketId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
7. All timestamps (`createdAt`, `updatedAt`, `planUpdatedAt`) must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Profile Create**: Create `/users/victim_uid` while signed in as `attacker_uid` with `uid: "victim_uid"`. -> Expected: `PERMISSION_DENIED`.
2. **Ghost Field / Shadow Field Injection**: Create `/users/attacker_uid` with extra field `isAdmin: true`. -> Expected: `PERMISSION_DENIED` (`keys().hasOnly(...)` blocks it).
3. **Unverified Email Write**: Create `/users/user1/tickets/t1` when `email_verified == false`. -> Expected: `PERMISSION_DENIED`.
4. **Path ID Poisoning**: Create `/users/user1/tickets/bad$id!with/spaces` or a 500-char ID. -> Expected: `PERMISSION_DENIED`.
5. **PII Blanket Read / User List Scrape**: `getDocs(collection(db, 'users'))` or `getDoc(doc(db, 'users', 'otherUser'))`. -> Expected: `PERMISSION_DENIED`.
6. **Free User Reading Pro Prediction**: Free user calls `getDoc(doc(db, 'predictions', 'pro_pick_1'))` where `tier == 'pro'`. -> Expected: `PERMISSION_DENIED`.
7. **Unscoped Predictions List Query**: Free user calls `getDocs(collection(db, 'predictions'))` without `where('tier', '==', 'free')`. -> Expected: `PERMISSION_DENIED`.
8. **Non-Admin Creating Global Prediction**: Signed-in standard user attempts `setDoc(doc(db, 'predictions', 'fake1'), ...)`. -> Expected: `PERMISSION_DENIED`.
9. **Terminal State Bypass on Ticket**: Update `/users/user1/tickets/t1` whose existing `status` is `'won'` back to `'pending'` or `'lost'`. -> Expected: `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Update `/users/user1/tickets/t1` changing `ownerId` or `createdAt`. -> Expected: `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Create `/users/user1/analyses/a1` with a backdated `createdAt` instead of `serverTimestamp()`. -> Expected: `PERMISSION_DENIED`.
12. **Type / Array Size Exhaustion**: Create `/users/user1/analyses/a1` with `summary` > 900 chars or `keyFactors` array > 6 items or non-string first element. -> Expected: `PERMISSION_DENIED`.
