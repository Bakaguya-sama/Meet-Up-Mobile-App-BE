import { createHash } from 'node:crypto';
import type { RecommendationPlaceSnapshot } from '../../domain/recommendation-run';
import type {
  AiExplanationCache,
  AiExplanationProvider,
  AiExplanationValue,
} from '../ports/ai-explanation.port';
import { buildExplanationPoints } from './ai-explanation-context';
import {
  AiExplanationPromptBuilder,
  type AiExplanationLanguage,
} from './ai-explanation-prompt.builder';

const CONTENT_VERSION = 'plain-language-v3';
export class AiExplanationService {
  constructor(
    private readonly provider: AiExplanationProvider,
    private readonly cache: AiExplanationCache,
    private readonly options: {
      enabled: boolean;
      ttlSeconds: number;
      model: string;
      provider?: string;
      promptVersion?: string;
      schemaVersion?: string;
    },
    private readonly prompts = new AiExplanationPromptBuilder(),
  ) {}

  async explain(
    run: { id: string; configVersion: string },
    place: RecommendationPlaceSnapshot,
    language: AiExplanationLanguage = 'en',
  ) {
    const points = buildExplanationPoints(place, language);
    const fallback = {
      text:
        points.map(({ text }) => text).join(' ') ||
        (language === 'vi'
          ? 'Hiện chưa có đủ thông tin để giải thích thêm. Bạn có thể xem chi tiết địa điểm trước khi quyết định.'
          : 'There is little information to explain this suggestion. You can check the place details before deciding.'),
      factKeys: [...new Set(points.flatMap(({ factKeys }) => factKeys))],
      source: 'rule_fallback' as const,
    };
    if (!points.length) return fallback;
    const options = [fallback.text];
    if (points.length > 1) {
      const last = points[points.length - 1];
      if (
        last.factKeys.some(
          (key) => key === 'scheduledOpeningStatus' || key === 'closingStatus',
        )
      ) {
        options.push(
          [last, ...points.slice(0, -1)].map(({ text }) => text).join(' '),
        );
      }
    }
    const allowedTexts = options.filter((text) => text.length <= 300);
    if (!allowedTexts.length) return fallback;
    const key = createHash('sha256')
      .update(
        JSON.stringify({
          runId: run.id,
          candidate: place.canonicalCandidateKey,
          rank: place.rank,
          configVersion: run.configVersion,
          provider: this.options.provider ?? 'google-gemini',
          model: this.options.model,
          promptVersion: this.options.promptVersion ?? 'ai-explanation-v1',
          schemaVersion: this.options.schemaVersion ?? 'ai-explanation-v1',
          contentVersion: CONTENT_VERSION,
          language,
          points,
        }),
      )
      .digest('hex');
    try {
      const cached = await this.cache.get(key);
      if (valid(cached, allowedTexts, fallback.factKeys))
        return {
          text: cached.text.trim(),
          factKeys: fallback.factKeys,
          source: 'ai' as const,
        };
      if (cached) await this.cache.remove(key).catch(() => undefined);
      if (!this.options.enabled) return fallback;
      const value = await this.provider.generate(
        this.prompts.build(allowedTexts, fallback.factKeys, language),
      );
      if (!valid(value, allowedTexts, fallback.factKeys)) return fallback;
      const cleaned = {
        text: value.text.trim(),
        factKeys: fallback.factKeys,
      };
      await this.cache.set(key, cleaned, this.options.ttlSeconds);
      return { ...cleaned, source: 'ai' as const };
    } catch {
      return fallback;
    }
  }
}

function valid(
  value: AiExplanationValue | null,
  allowedTexts: readonly string[],
  factKeys: readonly string[],
): value is AiExplanationValue {
  return (
    !!value &&
    typeof value.text === 'string' &&
    allowedTexts.includes(value.text.trim()) &&
    Array.isArray(value.factKeys) &&
    value.factKeys.length === factKeys.length &&
    factKeys.every((key) => value.factKeys.includes(key))
  );
}
