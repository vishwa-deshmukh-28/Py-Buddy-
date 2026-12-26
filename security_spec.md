# PyBuddy Firestore Security Specification

## 1. Data Invariants
1. Every `/users/{userId}` document belongs exclusively to the verified user whose `request.auth.uid == userId`. No user can read, list, create, update, or delete another user's profile.
2. Every `/users/{userId}/mistakes/{mistakeKey}` document requires the parent `/users/{userId}` document to exist with `uid == request.auth.uid`, and its `ownerId` must strictly match `userId` and `request.auth.uid`.
3. Every `/users/{userId}/snippets/{snippetId}` document requires the parent `/users/{userId}` document to exist with `uid == request.auth.uid`, and its `ownerId` must strictly match `userId` and `request.auth.uid`.
4. All document IDs (`userId`, `mistakeKey`, `snippetId`) match `^[a-zA-Z0-9_\-]+$` and are bounded to `<= 128` characters.
5. `uid`, `ownerId`, `key`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. No unverified email accounts (`email_verified != true`) may read or write any document.
7. No shadow/ghost fields are permitted on create (`hasAll` + `hasOnly`) or update (`affectedKeys().hasOnly(...)`).
8. All numeric counters and string lengths are strictly bounded (`practicedCount`/`resolvedCount`/`count`/`resolved` in `0..1000000`, `code` `<= 20000` chars, `title` `<= 80` chars, `displayName` `<= 100` chars).

## 2. The "Dirty Dozen" Malicious Payloads (All Must Fail with `PERMISSION_DENIED`)
1. **Unauthenticated read**: `GET /users/alice` with `auth: null`.
2. **Cross-user profile read**: `GET /users/alice` signed in as `bob`.
3. **Unverified email write**: `SET /users/bob` with `auth: { uid: "bob", token: { email_verified: false } }`.
4. **UID spoofing on create**: `SET /users/bob` with `{ uid: "alice", displayName: "Bob", practicedCount: 1, resolvedCount: 0, theme: "light", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }`.
5. **Shadow/ghost field injection on create**: `SET /users/bob` adding `role: "admin"` or `isPro: true`.
6. **Client-forged timestamp on create**: `SET /users/bob` with `createdAt: new Date("2020-01-01")`.
7. **Immutable field tampering on update**: `UPDATE /users/bob` changing `uid` or `createdAt`.
8. **Value poisoning on update**: `UPDATE /users/bob` setting `theme: "rainbow"` or `practicedCount: -5` or `practicedCount: "abc"`.
9. **Orphaned subcollection write**: `SET /users/ghost/mistakes/missing-colon` before `/users/ghost` exists.
10. **ID poisoning**: `SET /users/bob/snippets/<200-char-invalid-id$!>` with invalid characters/length.
11. **Oversized code payload**: `SET /users/bob/snippets/s1` with `code` longer than 20,000 characters.
12. **Blanket list query**: `LIST /users` or `LIST /users/alice/snippets` signed in as `bob`.
