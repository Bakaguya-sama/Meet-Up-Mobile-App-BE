import {
  applyPreferenceExtraction,
  validatePreferenceExtraction,
  type PreferenceDraftState,
} from './preference-draft';

const initial: PreferenceDraftState = {
  preferences: [],
  effectivePreferences: [],
  budgetVnd: null,
  budgetAction: 'keep',
  travelMode: 'DRIVE',
  travelModeAction: 'keep',
  pendingBudgetQuestion: 'none',
  hasChanges: false,
  question: 'none',
};
const keepBudget = { action: 'keep', amountVnd: null, evidence: '' };
const tags = new Set([2]);
const extraction = (travelMode?: object, transcript: string | null = null) => ({
  preferences: [],
  budget: keepBudget,
  clarification: 'none',
  transcript,
  ...(travelMode && { travelMode }),
});

describe('AI vehicle draft', () => {
  it('updates from the actor quote in a transcript and retains the proposal across turns', () => {
    const audio = 'Mình chọn ô tô, à đổi sang xe máy';
    const set = validatePreferenceExtraction(
      extraction(
        { action: 'set', mode: 'TWO_WHEELER', evidence: 'đổi sang xe máy' },
        audio,
      ),
      tags,
    );
    const state = applyPreferenceExtraction(initial, set);
    expect(state).toMatchObject({
      travelMode: 'TWO_WHEELER',
      travelModeAction: 'set',
      hasChanges: true,
    });
    const category = validatePreferenceExtraction(
      {
        ...extraction(),
        preferences: [
          {
            activityTagId: 2,
            operation: 'set',
            level: 'high',
            evidence: 'ca phe',
          },
        ],
      },
      tags,
      'Minh thich ca phe',
    );
    expect(applyPreferenceExtraction(state, category)).toMatchObject({
      travelMode: 'TWO_WHEELER',
      travelModeAction: 'set',
    });
  });

  it('preserves clear through unrelated input and accepts a legacy reply with no new field', () => {
    const message = 'Xóa lựa chọn phương tiện đã lưu';
    const clear = validatePreferenceExtraction(
      extraction({ action: 'clear', mode: null, evidence: message }),
      tags,
      message,
    );
    const state = applyPreferenceExtraction(initial, clear);
    const keep = validatePreferenceExtraction(
      extraction(),
      tags,
      'Chua biet di xe gi',
    );
    expect(applyPreferenceExtraction(state, keep)).toMatchObject({
      travelMode: null,
      travelModeAction: 'clear',
    });
  });

  it.each([
    { action: 'set', mode: 'BUS', evidence: 'Đi xe buýt' },
    { action: 'set', mode: 'DRIVE', evidence: 'Mình đi ô tô' },
    { action: 'keep', mode: 'DRIVE', evidence: '' },
    { action: 'clear', mode: 'DRIVE', evidence: 'Đi xe buýt' },
  ])('rejects malformed or unsupported proposals (%j)', (value) => {
    expect(() =>
      validatePreferenceExtraction(extraction(value), tags, 'Đi xe buýt'),
    ).toThrow();
  });
});
