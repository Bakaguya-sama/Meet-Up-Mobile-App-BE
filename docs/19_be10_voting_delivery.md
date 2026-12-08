# BE-10 vote and finalize delivery

**Đổi giờ và mở đợt mới (9.3).** Bình chọn giờ rảnh có deadline và dữ liệu riêng. Khi đổi giờ trước khi chốt quán, kiểm tra thêm revision lịch để phát hiện cả đổi đi rồi đổi về cùng giờ. Khi host bắt đầu lại, phiếu giờ gắn với poll mới và các run cũ chỉ để xem lại. Lượt gợi ý mới chỉ tạo khi host yêu cầu sau khi input sẵn sàng. Vòng chọn quán mới dùng `runId` mới và mỗi meetup chỉ có tối đa một run hiệu lực. [Các bước và exit gate](13_implementation_plan.md#93-lưu-giờ-mới-cập-nhật-gợi-ý-và-bắt-đầu-lại)

## API

- `POST /api/v1/meetups` and `PATCH /api/v1/meetups/:meetupId` accept optional `voteDeadlineAt` as ISO-8601 with an explicit offset. It must be in the future and no later than `scheduledAt`. Sending `null` on PATCH clears the deadline. If unset, there is no automatic deadline; the organizer may finalize manually.
- `PUT /api/v1/meetups/:meetupId/recommendation-runs/:runId/vote` accepts `{ "recommendationPlaceId": "uuid" }`. Only accepted members may vote. Repeating the same vote is idempotent. A different vote replaces the member’s previous vote in that run.
- `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/finalize` is organizer-only. An optional `recommendationPlaceId` explicitly selects a displayed candidate; without it, at least one vote is required and the deterministic vote winner is selected. Before a configured deadline, every accepted participant must have voted before finalization is allowed.

A completed, active run with a single displayed candidate still accepts votes and requires an explicit organizer finalization. An explicit `recommendationPlaceId` allows finalization without votes when the current deadline rule permits it. A configured deadline still requires every accepted participant to vote before early finalization. E3 adaptive search keeps these rules.

Candidate IDs are `recommendation_places.id`. The recommendation context exposes only completed runs and persisted top-K candidates. A run whose `scheduledAtSnapshot` differs from the current meetup schedule is rejected for voting and finalization.

## Persistence and events

The unique `(run_id, meetup_participant_id)` index enforces one vote per member per run. Composite foreign keys ensure the vote, meetup, run, candidate, and participant all refer to the same context. Meetup root locking serializes vote replacement and finalization. State changes and outbox rows share a PostgreSQL transaction.

- `VoteUpdated.v1`: `meetupId`, `runId`, `placeId` (recommendation place ID), and the resulting `voteCount`.
- `MeetupFinalized.v1`: `meetupId`, `runId`, `placeId`, `canonicalCandidateKey`, and `scheduledAt`.

Realtime vote events go to accepted meetup members. Finalization is sent to realtime and push recipients after commit. Event payloads contain no member location, preference, or ranking utility details.

## Bước 4 closure evidence — 13/11/2026

`test/chat-favorites-admin.integration-spec.ts` sends concurrent first/change votes to PostgreSQL thật, verifies one active vote per `(meetup, participant)`, rejects wrong run/context/deadline/actor, and reads persisted outbox records. `test/recommendation-runs.e2e-spec.ts` finalizes a displayed run then reads it as two participants: ETA/selected snapshot remains shared, viewer feature remains actor-specific, and GET creates no provider call, run or member-feature row. The full integration suite passed 4/30 twice and E2E suite 8/72 twice.
