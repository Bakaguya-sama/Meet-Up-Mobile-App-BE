export const PREFERENCE_SUGGESTION_TELEMETRY = Symbol(
  'PREFERENCE_SUGGESTION_TELEMETRY',
);

export interface PreferenceSuggestionTelemetryPort {
  recordSuggestion(input: {
    suggestionId: string;
    usedAi: boolean;
    outcome: 'proposal' | 'clarification' | 'manual_fallback';
    suggestedTagCount: number;
    durationMs: number;
    revision?: number;
    reason?: string;
    promptVersion?: string;
  }): void;
  recordConfirmation(input: {
    suggestionId?: string;
    usedAi: boolean;
    finalTagCount: number;
    editedTags?: boolean;
    durationMs?: number;
    revision?: number;
  }): void;
}
