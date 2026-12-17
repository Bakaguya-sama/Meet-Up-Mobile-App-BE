# Backend contract — Meetup leave and Moments

This document records the backend contract added for implementation-plan items 9.6–9.9. The Android screens and device-level exit gates remain owned by the mobile implementation.

## 9.6 — leave after a venue is selected

`POST /api/v1/meetups/{meetupId}/leave` remains the command. An accepted non-organizer can leave while the meetup is `inviting`, `choosing`, or `selected`. The organizer must cancel instead. Closed meetups reject a new leave command; repeating a command for a member already marked `left` is idempotent, including after the meetup closes. The chosen place and recommendation snapshot are not changed.

The existing `MeetupMemberChanged.v1` outbox event is committed with the membership change and sent to the organizer and the leaving account's user room. Location reads and writes continue to check current membership on each request and each socket fan-out. Friend-scoped location sharing keeps its independent privacy setting. Reminder delivery resolves current accepted recipients immediately before sending, so a former member is excluded. Invite-link acceptance already rejects a participant whose status is `left`.

## Moments API

All routes require a signed-in user and return `Cache-Control: no-store`.

| Method and path                                       | Purpose                                                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /moments/capabilities`                           | Limits, allowed photo/video MIME types, URL lifetime, and video rollback flag.                                 |
| `GET /meetups/{meetupId}/moments?cursor=&limit=20`    | Stable cursor-paginated album for current accepted members of a selected or finished meetup.                   |
| `POST /meetups/{meetupId}/moments`                    | Multipart create with `clientRequestId`, optional `content`, optional `audience`, and repeated `files` fields. |
| `GET /moments/feed?cursor=&limit=20`                  | Friend-audience posts from currently accepted friends.                                                         |
| `GET /moments/{postId}`                               | Direct-link detail under the same current membership/friendship policy.                                        |
| `PUT /moments/{postId}/audience`                      | Author changes audience to `members` or `friends`; membership is rechecked.                                    |
| `PUT /moments/{postId}/status`                        | Author publishes or hides the post; current accepted meetup membership is required.                            |
| `PATCH /moments/{postId}`                             | Author edits text content; current accepted meetup membership is required.                                     |
| `POST /moments/{postId}/attachments`                  | Author appends photo/video files using repeated `files` fields.                                                |
| `DELETE /moments/{postId}/attachments/{attachmentId}` | Author removes one attachment; deletion is queued for retry cleanup.                                           |
| `DELETE /moments/{postId}`                            | Author soft-deletes the post and queues asset cleanup.                                                         |
| `PUT` / `DELETE /moments/{postId}/like`               | Idempotent one-like-per-user reaction.                                                                         |
| `GET` / `POST /moments/{postId}/comments`             | Cursor-paginated comments and comment creation.                                                                |
| `PATCH /moments/comments/{commentId}`                 | Comment author edits their own comment.                                                                        |
| `POST /moments/comments/{commentId}/replies`          | Creates a one-level reply to a top-level comment.                                                              |
| `PUT` / `DELETE /moments/comments/{commentId}/like`   | Idempotent one-like-per-user comment reaction.                                                                 |
| `DELETE /moments/comments/{commentId}`                | Comment author or post author may remove a comment.                                                            |
| `GET /moments/attachments/{attachmentId}/url`         | Rechecks access before issuing a five-minute authenticated Cloudinary URL.                                     |
| `GET /moments/attachments/{attachmentId}/thumbnail`   | Rechecks access and proxies the authenticated Cloudinary poster; the provider URL is not returned.             |

Post creation is deduplicated by `(authorId, clientRequestId)` and a content hash. The server validates file signature, declared MIME type, and extension. One post accepts up to five files, photos up to 10 MiB each, videos up to 20 MiB each, and 50 MiB total. Supported formats are JPEG, PNG, WebP, MP4, and WebM. Videos must be at most 60 seconds; duration is taken from Cloudinary's upload response. A post is inserted only after all uploads succeed. Failed uploads and deletion enqueue Cloudinary assets for retry cleanup. Media keys are never returned to clients.

For a mixed photo/video post, append each file to multipart field `files` (the exact field name; do not use `files[]`). The order of repeated `files` fields is preserved. Creation is synchronous and atomic from the client's perspective: a successful response contains the ready post and its ordered attachment metadata; a failed response contains no visible partial post. The client should retry an ambiguous network failure with the same `clientRequestId` and identical content/files. Reusing that ID with different content returns `409`; a completed retry returns the existing post. Retry with the same ID is allowed after an upload failure because no post was committed.

Moment creation is limited to five requests per 60 seconds by the API throttler. Upload limits are enforced before persistence: five files maximum, 20 MiB per individual upload, 10 MiB per photo, 20 MiB per video, and 50 MiB across the post.

Attachment metadata contains `id`, `position`, `kind`, `mimeType`, `bytes`, `durationSeconds`, and `thumbnailAvailable`. It deliberately omits storage keys and provider URLs. To play a video (or display a protected original), request `GET /moments/attachments/{attachmentId}/url`; the response contains a five-minute URL and `expiresAt`. Renew the URL after expiry. For a video poster, request `GET /moments/attachments/{attachmentId}/thumbnail`; this endpoint returns JPEG bytes, not a Cloudinary URL. Both endpoints recheck current album/friend access on every request. The app should show upload progress locally, then show the post only after create succeeds; on failure it can retry with the same request ID. There is no asynchronous processing state or status-polling endpoint in this release.

Audience defaults to `members`. `friends` grants feed, detail, comment, reaction, and media access only while the author and viewer remain accepted friends. A block or unfriend removes that grant because only the current `accepted` relationship qualifies. Feed cards omit meetup identifiers and meetup details. Album access still requires current accepted membership; `left` and `removed` members cannot list it or request media URLs.

Comment policy for this release: a comment author or the post author can delete it. There is no report endpoint in this backend release.

## Video rollout note

Video upload is disabled by default. Set `MOMENTS_VIDEO_ENABLED=true` only when enabling the 9.9 rollout. When enabled, the backend uploads the original authenticated asset and eagerly creates a 640×360 JPEG poster before the post is committed as ready. The API proxies poster bytes only after checking current membership/friendship; it never returns the stored Cloudinary poster URL. Thumbnail responses are streamed with a 2 MiB cap and checked as JPEG before returning. Upload/thumbnail creation is synchronous, so a processing failure rejects the whole post and queues uploaded assets for cleanup; no asynchronous transcoding callback is used. Android playback, retry, and permission exit gates still need device verification.

## Persistence

Migration `1792450000000-create-moments` creates the private post, attachment, reaction, comment, and durable media-cleanup tables. Migration `1792460000000-extend-moments-interactions` adds reply and comment-reaction persistence. Migration `1792470000000-add-moment-publication-status` adds the independent `published`/`hidden` state. Membership and friendship are read through their bounded contexts' public readers. Moments does not add post/media state to the Meetup aggregate.

## Post edits and publication

The author must still be an accepted meetup member to change a post. `PATCH /moments/{postId}` replaces the text and accepts an empty string when at least one attachment remains. `POST /moments/{postId}/attachments` adds files using repeated multipart fields named `files` and applies the creation limits, including the video rollout flag. `DELETE /moments/{postId}/attachments/{attachmentId}` removes one attachment and queues durable media cleanup. A post must retain text or at least one file.

`PUT /moments/{postId}/audience` sets members or friends. `PUT /moments/{postId}/status` sets published or hidden independently of audience. The author's meetup album includes their own hidden posts while they remain an accepted member. They can open the detail or media and set status back to published. Other viewers cannot see hidden posts in their album or by direct links or media URLs. Friend feeds only show published posts.

## Comment access and writes

Comment lists and interactions require a ready, published post that the caller can view. Access is based on the post author, the post audience, and current meetup membership or friendship. Friendship with a commenter grants no additional access. The comment author can edit. The comment author and post author can delete. A readable comment with insufficient edit or moderation rights returns 403 `MOMENT_FORBIDDEN`. An inaccessible post, missing comment, or deleted comment targeted by a write returns 404 `MOMENT_NOT_FOUND`. A reply must target an active root comment. Replying to a reply returns 400 `MOMENT_INPUT_INVALID`.

Mutations lock the post before the comment and recheck publication and active comment state inside the PostgreSQL transaction. Comment creation and the corresponding outbox writes commit together. Reactions use one row per comment/user pair. PUT and DELETE of a reaction can be retried while the target remains accessible and active. Creating a comment or reply has no idempotency key.

## Deleted comments and pagination

Deleting a comment sets `deleted_at` and clears its content in `moment_comments`. Content is stored as an empty string to satisfy the `NOT NULL` constraint. Replies keep their original `parent_comment_id`. Deleted replies are omitted. A deleted root appears as a placeholder only while it has a live reply. A placeholder has the original ID, `isDeleted` set to true, null content and author fields, and no visible reactions or actions. A live reply retains its usual read, edit, delete and reaction permissions.

Pages sort by `created_at` and ID in descending order. `nextCursor` follows the last item in `items` and preserves database timestamp precision. `parentPlaceholders` supplies deleted parents referenced by replies on the page when those parents are absent from its `items`. This array uses no page slots, and the client merges it with `items` by ID. `commentCount` counts active roots and replies only.

## Comment notification

`MomentCommentCreated.v1` is written for the post author on a new root comment and for the root comment author on a reply, unless that recipient is also the actor. Realtime uses `moment:comment-created` and push uses `moment.comment` or `moment.comment_reply`. Clients refetch the post and its comments using identifiers. Payloads exclude comment text. Editing, deleting and reacting create no comment notification.

The interaction migration adds a self-reference on `moment_comments` and the `moment_comment_reactions` table. The publication migration adds `moment_posts.publication_status` with published as the default for existing and new rows. The two migration class names are retained for compatibility with existing migration ledgers. TypeORM distinguishes the names even when a timestamp is shared with another migration.
