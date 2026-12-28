import { AiExplanationPromptBuilder } from './ai-explanation-prompt.builder';

describe('AiExplanationPromptBuilder', () => {
  it.each([
    ['vi', 'Vietnamese'],
    ['en', 'English'],
  ] as const)('sends concise evidence and requests %s', (language, name) => {
    const options = ['Travel takes about 10 minutes.'];
    const factKeys = ['avgEtaSeconds'];
    const prompt = new AiExplanationPromptBuilder('v1').build(
      options,
      factKeys,
      language,
    );
    expect(prompt.systemInstruction).toContain(`Write text in ${name}.`);
    expect(prompt.allowedFactKeys).toEqual(['avgEtaSeconds']);
    expect(JSON.parse(prompt.userPrompt)).toEqual({
      promptVersion: 'v1',
      language: name,
      options,
      factKeys,
    });
  });
});
