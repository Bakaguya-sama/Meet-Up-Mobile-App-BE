import type { AiExplanationPrompt } from '../ports/ai-explanation.port';

export const AI_EXPLANATION_PROMPT_VERSIONS = ['v1'] as const;
export type AiExplanationPromptVersion =
  (typeof AI_EXPLANATION_PROMPT_VERSIONS)[number];
export type AiExplanationLanguage = 'vi' | 'en';

export function normalizeAiExplanationLanguage(
  raw?: string,
): AiExplanationLanguage {
  return raw?.trim().toLowerCase().startsWith('vi') ? 'vi' : 'en';
}

export class AiExplanationPromptBuilder {
  constructor(private readonly version: AiExplanationPromptVersion = 'v1') {}

  build(
    options: readonly string[],
    factKeys: readonly string[],
    language: AiExplanationLanguage,
  ): AiExplanationPrompt {
    const languageName = language === 'vi' ? 'Vietnamese' : 'English';
    return {
      systemInstruction: [
        'Help a group of friends decide whether to meet at this place.',
        'Choose the supplied paragraph that puts the most useful information first.',
        'Prefer a closing-time concern or an uncertain opening status first when that affects the meetup.',
        'Copy the chosen paragraph verbatim. Keep its facts, qualifications, and language intact.',
        'Return JSON with text and factKeys. Copy the complete supplied list of factKeys.',
        `Write text in ${languageName}.`,
      ].join(' '),
      userPrompt: JSON.stringify({
        promptVersion: this.version,
        language: languageName,
        options,
        factKeys,
      }),
      allowedFactKeys: [...factKeys],
    };
  }
}
