export type MomentAudience = 'members' | 'friends';

export const MOMENT_LIMITS = {
  attachments: 5,
  photoBytes: 10 * 1024 * 1024,
  videoBytes: 20 * 1024 * 1024,
  totalBytes: 50 * 1024 * 1024,
  videoDurationSeconds: 60,
  textLength: 2000,
  commentLength: 1000,
  pageSize: 30,
  mediaUrlTtlSeconds: 5 * 60,
} as const;

export function canViewMoment(input: {
  isAcceptedMeetupMember: boolean;
  audience: MomentAudience;
  isAcceptedFriend: boolean;
}): boolean {
  return (
    input.isAcceptedMeetupMember ||
    (input.audience === 'friends' && input.isAcceptedFriend)
  );
}
