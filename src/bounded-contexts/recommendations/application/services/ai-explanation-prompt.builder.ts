import type { AiExplanationPrompt } from '../ports/ai-explanation.port';

export const AI_EXPLANATION_PROMPT_VERSIONS = ['v1'] as const;
export type AiExplanationPromptVersion =
  (typeof AI_EXPLANATION_PROMPT_VERSIONS)[number];

export type AiExplanationLanguage = 'vi' | 'en';

export function normalizeAiExplanationLanguage(
  raw?: string,
): AiExplanationLanguage {
  if (typeof raw === 'string' && raw.trim().toLowerCase().startsWith('vi')) {
    return 'vi';
  }
  return 'en';
}

export interface AiExplanationPromptFacts {
  rank: number;
  summaryCode: string;
  facts: Array<{
    key: string;
    value: string | number;
    unit?: string;
    source: string;
  }>;
  warnings: string[];
  language?: AiExplanationLanguage;
}

/**
 * Builds reviewed, versioned Gemini input from already-redacted aggregate facts.
 * Configuration selects a version; it never injects arbitrary prompt text.
 */
export class AiExplanationPromptBuilder {
  constructor(private readonly version: AiExplanationPromptVersion = 'v1') {}

  build(input: AiExplanationPromptFacts): AiExplanationPrompt {
    const allowedFactKeys = input.facts.map((fact) => fact.key);
    const languageName =
      input.language === 'vi'
        ? 'Vietnamese'
        : input.language === 'en'
          ? 'English'
          : undefined;
    const baseInstruction = systemInstructionFor(this.version);
    return {
      systemInstruction: languageName
        ? `${baseInstruction} Write text in ${languageName}.`
        : baseInstruction,
      userPrompt: JSON.stringify({
        promptVersion: this.version,
        ...(languageName ? { language: languageName } : {}),
        rank: input.rank,
        summaryCode: input.summaryCode,
        facts: input.facts,
        warnings: input.warnings,
      }),
      allowedFactKeys,
    };
  }
}

function systemInstructionFor(version: AiExplanationPromptVersion): string {
  switch (version) {
    case 'v1':
      return [
        'You are a recommendation explanation formatter.',
        'Write only from the supplied structured facts and warnings.',
        'Do not add people, locations, scores, estimates, claims, or facts absent from the input.',
        'Return JSON with text and factKeys; factKeys must identify every supplied fact used.',
      ].join(' ');
  }
}
