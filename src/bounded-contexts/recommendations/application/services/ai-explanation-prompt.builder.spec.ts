import { AiExplanationPromptBuilder } from './ai-explanation-prompt.builder';

describe('AiExplanationPromptBuilder', () => {
  it('builds a versioned structured prompt from aggregate facts only', () => {
    const prompt = new AiExplanationPromptBuilder('v1').build({
      rank: 1,
      summaryCode: 'FAIR_PARETO_RANKED',
      facts: [
        { key: 'avgEtaSeconds', value: 600, unit: 'SECOND', source: 'ROUTES' },
      ],
      warnings: ['OPENING_UNKNOWN'],
    });

    expect(prompt.systemInstruction).toContain('supplied structured facts');
    expect(prompt.allowedFactKeys).toEqual(['avgEtaSeconds']);
    expect(prompt.userPrompt).toContain('"promptVersion":"v1"');
    expect(prompt.userPrompt).not.toMatch(
      /latitude|longitude|memberFeatures|token/i,
    );
  });

  it('appends output language directive when language is specified without altering base instructions', () => {
    const base = new AiExplanationPromptBuilder('v1').build({
      rank: 1,
      summaryCode: 'FAIR_PARETO_RANKED',
      facts: [
        { key: 'avgEtaSeconds', value: 600, unit: 'SECOND', source: 'ROUTES' },
      ],
      warnings: [],
    });
    const viPrompt = new AiExplanationPromptBuilder('v1').build({
      rank: 1,
      summaryCode: 'FAIR_PARETO_RANKED',
      facts: [
        { key: 'avgEtaSeconds', value: 600, unit: 'SECOND', source: 'ROUTES' },
      ],
      warnings: [],
      language: 'vi',
    });
    const enPrompt = new AiExplanationPromptBuilder('v1').build({
      rank: 1,
      summaryCode: 'FAIR_PARETO_RANKED',
      facts: [
        { key: 'avgEtaSeconds', value: 600, unit: 'SECOND', source: 'ROUTES' },
      ],
      warnings: [],
      language: 'en',
    });

    expect(viPrompt.systemInstruction).toContain(base.systemInstruction);
    expect(viPrompt.systemInstruction).toContain('Write text in Vietnamese.');
    expect(viPrompt.userPrompt).toContain('"language":"Vietnamese"');
    expect(enPrompt.systemInstruction).toContain(base.systemInstruction);
    expect(enPrompt.systemInstruction).toContain('Write text in English.');
    expect(enPrompt.userPrompt).toContain('"language":"English"');
  });
});
