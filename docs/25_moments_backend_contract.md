# Backend contract — Meetup leave and Moments

This document records the backend contract added for implementation-plan items 9.6–9.9. The Android screens and device-level exit gates remain owned by the mobile implementation.

## 9.6 — leave after a venue is selected

`POST /api/v1/meetups/{meetupId}/leave` remains the command. An accepted non-organizer can leave while the meetup is `inviting`, `choosing`, or `selected`. The organizer must cancel instead. Closed meetups reject a new leave command; repeating a command for a member already marked `left` is idempotent, including after the meetup closes. The chosen place and recommendation snapshot are not changed.

The existing `MeetupMemberChanged.v1` outbox event is committed with the membership change and sent to the organizer and the leaving account's user room. Location reads and writes continue to check current membership on each request and each socket fan-out. Friend-scoped location sharing keeps its independent privacy setting. Reminder delivery resolves current accepted recipients immediately before sending, so a former member is excluded. Invite-link acceptance already rejects a participant whose status is `left`.

## Moments API

All routes require a signed-in user and return `Cache-Control: no-store`.

| Method and path                                     | Purpose                                                                                            |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET /moments/capabilities`                         | Limits, allowed photo/video MIME types, URL lifetime, and video rollback flag.                     |
| `GET /meetups/{meetupId}/moments?cursor=&limit=20`  | Stable cursor-paginated album for current accepted members of a selected or finished meetup.       |
| `POST /meetups/{meetupId}/moments`                  | Multipart create with `clientRequestId`, optional `content`, optional `audience`, and repeated `files` fields. |
| `GET /moments/feed?cursor=&limit=20`                | Friend-audience posts from currently accepted friends.                                             |
| `GET /moments/{postId}`                             | Direct-link detail under the same current membership/friendship policy.                            |
| `PUT /moments/{postId}/audience`                    | Author changes audience to `members` or `friends`; membership is rechecked.                        |
| `DELETE /moments/{postId}`                          | Author soft-deletes the post and queues asset cleanup.                                             |
| `PUT` / `DELETE /moments/{postId}/like`             | Idempotent one-like-per-user reaction.                                                             |
| `GET` / `POST /moments/{postId}/comments`           | Cursor-paginated comments and comment creation.                                                    |
| `DELETE /moments/comments/{commentId}`              | Comment author or post author may remove a comment.                                                |
| `GET /moments/attachments/{attachmentId}/url`       | Rechecks access before issuing a five-minute authenticated Cloudinary URL.                         |
| `GET /moments/attachments/{attachmentId}/thumbnail` | Rechecks access and proxies the authenticated Cloudinary poster; the provider URL is not returned. |

Post creation is deduplicated by `(authorId, clientRequestId)` and a content hash. The server validates file signature, declared MIME type, and extension. One post accepts up to five files, photos up to 10 MiB each, videos up to 20 MiB each, and 50 MiB total. Supported formats are JPEG, PNG, WebP, MP4, and WebM. Videos must be at most 60 seconds; duration is taken from Cloudinary's upload response. A post is inserted only after all uploads succeed. Failed uploads and deletion enqueue Cloudinary assets for retry cleanup. Media keys are never returned to clients.

For a mixed photo/video post, append each file to multipart field `files` (the exact field name; do not use `files[]`). The order of repeated `files` fields is preserved. Creation is synchronous and atomic from the client's perspective: a successful response contains the ready post and its ordered attachment metadata; a failed response contains no visible partial post. The client should retry an ambiguous network failure with the same `clientRequestId` and identical content/files. Reusing that ID with different content returns `409`; a completed retry returns the existing post. Retry with the same ID is allowed after an upload failure because no post was committed.

Moment creation is limited to five requests per 60 seconds by the API throttler. Upload limits are enforced before persistence: five files maximum, 20 MiB per individual upload, 10 MiB per photo, 20 MiB per video, and 50 MiB across the post.

Attachment metadata contains `id`, `position`, `kind`, `mimeType`, `bytes`, `durationSeconds`, and `thumbnailAvailable`. It deliberately omits storage keys and provider URLs. To play a video (or display a protected original), request `GET /moments/attachments/{attachmentId}/url`; the response contains a five-minute URL and `expiresAt`. Renew the URL after expiry. For a video poster, request `GET /moments/attachments/{attachmentId}/thumbnail`; this endpoint returns JPEG bytes, not a Cloudinary URL. Both endpoints recheck current album/friend access on every request. The app should show upload progress locally, then show the post only after create succeeds; on failure it can retry with the same request ID. There is no asynchronous processing state or status-polling endpoint in this release.

Audience defaults to `members`. `friends` grants feed, detail, comment, reaction, and media access only while the author and viewer remain accepted friends. A block or unfriend removes that grant because only the current `accepted` relationship qualifies. Feed cards omit meetup identifiers and meetup details. Album access still requires current accepted membership; `left` and `removed` members cannot list it or request media URLs.

Comment policy for this release: a comment author or the post author can delete it. There is no report endpoint in this backend release.

## Video rollout note

Video upload is disabled by default. Set `MOMENTS_VIDEO_ENABLED=true` only when enabling the 9.9 rollout. When enabled, the backend uploads the original authenticated asset and eagerly creates a 640×360 JPEG poster before the post is committed as ready. The API proxies poster bytes only after checking current membership/friendship; it never returns the stored Cloudinary poster URL. Thumbnail responses are streamed with a 2 MiB cap and checked as JPEG before returning. Upload/thumbnail creation is synchronous, so a processing failure rejects the whole post and queues uploaded assets for cleanup; no asynchronous transcoding callback is used. Android playback, retry, and permission exit gates still need device verification.

## Persistence

Migration `1792450000000-create-moments` creates the private post, attachment, reaction, comment, and durable media-cleanup tables. Membership and friendship are read through their bounded contexts' public readers. Moments does not add post/media state to the Meetup aggregate.
