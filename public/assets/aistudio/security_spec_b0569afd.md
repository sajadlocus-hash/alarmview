# Security Specification — Crypto Trade Excel & Community Feed

## 1. Data Invariants
1. **Strict Ownership (Private Journal)**: Every document in `/users/{userId}`, `/users/{userId}/accounts/{accountId}`, `/users/{userId}/accounts/{accountId}/trades/{tradeId}`, and `/users/{userId}/bookmarks/{postId}` must carry `ownerId == request.auth.uid` and `ownerId == userId`, readable and writable solely by the authenticated, email-verified owner.
2. **Owner-Only Community Publishing**:
   - Only the verified bootstrapped website owner (`regnallucxr@gmail.com` with `email_verified == true`) or an admin registered in `/admins/{uid}` (written exclusively by the bootstrapped owner) may create, edit, publish/unpublish, archive, or delete documents in `/community_posts/{postId}` or upload/delete media via `/api/community/upload-image` and Firebase Storage `/community_posts/{ownerId}/{fileName}`.
   - Regular visitors and regular signed-in users can NEVER create, edit, or delete posts, change categories/status, upload images, or self-assign entries in `/admins/{uid}`.
3. **Public Published Read & Draft Isolation**:
   - Visitors may read/list `/community_posts/{postId}` ONLY where `status == 'published'`.
   - `draft` and `archived` posts are strictly unreadable by non-owners (`PERMISSION_DENIED`).
4. **Atomic Engagement Counters (Likes & Comments)**:
   - Visitors cannot arbitrarily mutate `likesCount` or `commentsCount` on `/community_posts/{postId}`.
   - Liking/unliking requires an atomic batch modifying `/community_posts/{postId}/likes/{request.auth.uid}` and changing `likesCount` by exactly `+1` or `-1` on a `published` post.
   - Commenting requires `status == 'published'` and `commentsEnabled == true`, verified `authorId == request.auth.uid`, and an atomic batch creating `/community_posts/{postId}/comments/{commentId}` while incrementing `commentsCount` by `+1` and setting `lastCommentId == commentId`.
5. **Relational Integrity, Immutability & Volumetric Bounds**:
   - Document IDs match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
   - `imageUrl` strictly matches `^(https://[^\s]+|/api/community/media/[a-f0-9\-]+\.(png|jpg|webp|gif))?$` to block `javascript:` and `data:` payloads.
   - `createdAt == request.time` on create; `updatedAt == request.time` on create/update; `ownerId`, `authorId`, `createdAt` are immutable.
   - No ghost fields (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant User Spoof**: User B (`uid_B`) attempts `setDoc(/users/uid_A, { ownerId: 'uid_A', ... })`. Expected: `PERMISSION_DENIED`.
2. **Regular Visitor Creates Community Post**: Verified non-owner user (`visitor@example.com`) attempts `setDoc(/community_posts/p_1, { ... })`. Expected: `PERMISSION_DENIED`.
3. **Unverified Owner Email Spoof**: Attacker signs in with `email: 'regnallucxr@gmail.com'` and `email_verified: false` and attempts to create/edit a post. Expected: `PERMISSION_DENIED`.
4. **Self-Assigned Admin Escalation**: Regular user attempts `setDoc(/admins/uid_visitor, { uid: 'uid_visitor', role: 'admin', ... })`. Expected: `PERMISSION_DENIED`.
5. **Non-Owner Edits or Deletes Published Post**: Regular user attempts `updateDoc(/community_posts/p_1, { title: 'Hacked', category: 'Notes' })` or `deleteDoc(/community_posts/p_1)`. Expected: `PERMISSION_DENIED`.
6. **Draft Post Leak / Scraping**: Regular visitor attempts `getDoc(/community_posts/draft_1)` or `list` query without `status == 'published'`. Expected: `PERMISSION_DENIED`.
7. **Arbitrary LikesCount Tampering (Non-Atomic)**: Verified visitor attempts `updateDoc(/community_posts/p_1, { likesCount: 99999 })` without an atomic `likes/{uid}` write. Expected: `PERMISSION_DENIED`.
8. **XSS `javascript:` Image URL Injection**: Owner/attacker attempts to store `imageUrl: 'javascript:alert(1)'` or `data:text/html,...`. Expected: `PERMISSION_DENIED`.
9. **Comment on Comments-Disabled Post**: Verified visitor attempts to create a comment on a post with `commentsEnabled: false` or `status: 'draft'`. Expected: `PERMISSION_DENIED`.
10. **Comment Author Spoofing**: Visitor A (`uid_A`) attempts to post a comment with `authorId: 'uid_owner'` or delete Visitor B's comment. Expected: `PERMISSION_DENIED`.
11. **Ghost Field Injection ("Shadow Update")**: User A updates a trade or post with `{ ...validFields, isAdmin: true }`. Expected: `PERMISSION_DENIED`.
12. **Client-Spoofed Timestamp / ID Poisoning**: User attempts to create a post/trade with `createdAt: '2020-01-01'` or 300-char document ID. Expected: `PERMISSION_DENIED`.
