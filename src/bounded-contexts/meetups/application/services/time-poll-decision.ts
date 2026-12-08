import { createHash } from 'node:crypto';
import type { TimePollDecision } from '../../domain/aggregates/meetup.aggregate';

export interface TimePollDeadlineAdjustments {
  invitationDeadlineAt?: Date;
  voteDeadlineAt?: Date | null;
}

export interface TimePollDecisionInput extends TimePollDeadlineAdjustments {
  optionId: string;
}

export function timePollDecision(
  input: TimePollDecisionInput,
  earlyPreferenceRound?: number,
): TimePollDecision {
  const optionId = input.optionId.toLowerCase();
  const payload = {
    optionId,
    invitationDeadlineAt: input.invitationDeadlineAt?.toISOString(),
    voteDeadlineAt:
      input.voteDeadlineAt === null
        ? null
        : input.voteDeadlineAt?.toISOString(),
    // Keep the existing fingerprint for normal finalization.
    ...(earlyPreferenceRound !== undefined && {
      action: 'close-early',
      expectedRound: earlyPreferenceRound,
    }),
  };
  return {
    ...input,
    optionId,
    requestHash: createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex'),
  };
}
