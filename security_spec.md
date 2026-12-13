# Security Specification — خانواده من (My Family)

## 1. Data Invariants
1. No user may read or list any family, tree node, memory, media payload, or comment unless they have an active membership document at `/families/{familyId}/members/{request.auth.uid}`.
2. A user can only join `/families/{familyId}/members/{uid}` with role `creator` if they are atomically creating `/families/{familyId}` (`getAfter(...)` has `creatorId == request.auth.uid`), OR with role `editor` if they present a valid, active `/invites/{inviteCode}` matching `familyId`.
3. Every `users/{userId}` and `users/{userId}/memberships/{familyId}` document is strictly isolated to `request.auth.uid == userId`.
4. All document IDs (`familyId`, `personId`, `memoryId`, `mediaId`, `commentId`, `inviteCode`) must match `^[a-zA-Z0-9_-]+$` and `<= 128` chars.
5. `parentIds` on `TreePerson` is strictly bounded to `<= 2` elements, and if non-empty, element 0 must be a valid string ID.
6. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
7. Author/creator ownership fields (`creatorId`, `authorId`, `addedBy`, `createdBy`) must match `request.auth.uid` on create and remain immutable on update.
8. Every write requires `request.auth.token.email_verified == true`, **except** accounts whose `email` ends in the app's internal username domain `@mykhandan.family`. Those are username/password accounts created by this app: Firebase Auth only accepts e-mail-shaped identifiers, so a bare username is stored as `<username>@mykhandan.family`, an address that is not deliverable and therefore can never be e-mail verified. The exception is a string-suffix check on the token's own `email` claim (not a client-supplied field) and grants no additional privilege beyond what `isSignedIn()` already allows.
   - If `USERNAME_DOMAIN` in `src/services/authService.ts` changes, the regex inside `isAppUsernameAccount()` in `firestore.rules` and `DRAFT_firestore.rules` must be changed in the same commit.

## 2. Dirty Dozen Attack Payloads
1. **Unverified Email Write**: Creating a family with `email_verified: false` on a real e-mail address (not `@mykhandan.family`) -> `PERMISSION_DENIED`.
2. **Self-Assigned Creator Role on Join**: Joining an existing family with `role: "creator"` -> `PERMISSION_DENIED`.
3. **Joining Without Valid Invite**: Creating `/families/fam1/members/attacker` without an active invite -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Creating a `TreePerson` with an unexpected `isAdmin: true` field -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Memory**: Creating a `Memory` with `authorId: "victimUid"` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating a `TreePerson` with 500-char or invalid-char `personId` -> `PERMISSION_DENIED`.
7. **Unbounded Array Attack**: Creating a `TreePerson` with `parentIds` having 5 entries -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Spoofing**: Creating a `Memory` with client-provided `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
9. **Cross-Family Media Exfiltration**: Reading `/families/famOther/media/m1` while not a member of `famOther` -> `PERMISSION_DENIED`.
10. **Invite Scraping via List**: Calling `list` on `/invites` without filtering by `createdBy == request.auth.uid` -> `PERMISSION_DENIED`.
11. **PII / Membership List Snooping**: Reading `/users/victimUid/memberships/fam1` as another user -> `PERMISSION_DENIED`.
12. **Media Mutation Attack**: Updating an immutable `/families/fam1/media/m1` document -> `PERMISSION_DENIED`.
