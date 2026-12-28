import type { RecommendationPlaceSnapshot } from '../../domain/recommendation-run';
import type { AiExplanationLanguage } from './ai-explanation-prompt.builder';

export interface ExplanationPoint {
  text: string;
  factKeys: string[];
}

export function buildExplanationPoints(
  place: RecommendationPlaceSnapshot,
  language: AiExplanationLanguage,
): ExplanationPoint[] {
  const vi = language === 'vi';
  const facts = new Map(
    place.explanation.facts.map(({ key, value }) => [key, value]),
  );
  const average = facts.get('avgEtaSeconds');
  const maximumFact = facts.get('maxEtaSeconds');
  const maximum =
    validSeconds(maximumFact) &&
    (!validSeconds(average) || maximumFact >= average)
      ? maximumFact
      : undefined;
  const range = place.etaRangeSeconds;
  const points: ExplanationPoint[] = [];
  if (validSeconds(maximum) && maximum < 60) {
    points.push({
      text: vi
        ? 'Mọi người dự kiến mất chưa đến một phút để đến đây.'
        : 'Everyone is expected to get here in under a minute.',
      factKeys: ['maxEtaSeconds'],
    });
  } else if (validSeconds(average)) {
    const time = formatTravelTime(average, language);
    const farthest = validSeconds(maximum) && maximum - average > 600;
    const uneven = validSeconds(range) && range > 600;
    const similar =
      validSeconds(range) &&
      range <= 180 &&
      validSeconds(maximum) &&
      maximum >= average &&
      maximum - average <= range + 1;
    const averageText = vi
      ? `Cả nhóm dự kiến mất trung bình ${time} để đến đây.`
      : `The group is expected to take ${time} to get here on average.`;
    points.push({
      text: farthest
        ? vi
          ? `Cả nhóm mất trung bình ${time}, nhưng có người cần tới ${formatTravelTime(maximum, language)}.`
          : `The group takes ${time} on average, but someone may need ${formatTravelTime(maximum, language)}.`
        : averageText,
      factKeys: farthest
        ? ['avgEtaSeconds', 'maxEtaSeconds']
        : ['avgEtaSeconds'],
    });
    if (
      !farthest &&
      (similar || (uneven && validSeconds(maximum) && maximum >= average))
    ) {
      points.push({
        text: similar
          ? vi
            ? 'Thời gian di chuyển của mọi người khá đồng đều.'
            : 'Travel times are similar across the group.'
          : vi
            ? 'Thời gian di chuyển chênh lệch giữa các thành viên.'
            : 'Travel times vary across the group.',
        factKeys: ['avgEtaSeconds', 'maxEtaSeconds'],
      });
    }
  } else if (validSeconds(maximum)) {
    points.push({
      text: vi
        ? `Người đi lâu nhất dự kiến mất ${formatTravelTime(maximum, language)}.`
        : `The longest trip is expected to take ${formatTravelTime(maximum, language)}.`,
      factKeys: ['maxEtaSeconds'],
    });
  }

  const closing = facts.get('secondsUntilClose');
  const opening = facts.get('scheduledOpeningStatus');
  if (opening !== 'CLOSED' && facts.get('closingStatus') === 'CLOSING_SOON') {
    const hasTime = validSeconds(closing) && closing > 0;
    const time = hasTime ? formatTravelTime(closing, language) : '';
    points.push({
      text: hasTime
        ? vi
          ? `Địa điểm dự kiến đóng cửa ${time} sau giờ hẹn.`
          : `This place is expected to close ${time} after the meetup starts.`
        : vi
          ? 'Địa điểm dự kiến đóng cửa không lâu sau giờ hẹn.'
          : 'This place is expected to close shortly after the meetup starts.',
      factKeys: hasTime
        ? ['closingStatus', 'secondsUntilClose']
        : ['closingStatus'],
    });
  } else if (
    opening === 'OPEN' ||
    opening === 'CLOSED' ||
    opening === 'UNKNOWN'
  ) {
    const text = {
      OPEN: vi
        ? 'Địa điểm dự kiến mở cửa vào giờ hẹn.'
        : 'This place is expected to be open at the meeting time.',
      CLOSED: vi
        ? 'Địa điểm dự kiến không mở cửa vào giờ hẹn.'
        : 'This place is expected to be closed at the meeting time.',
      UNKNOWN: vi
        ? 'Bạn có thể kiểm tra giờ mở cửa trước khi chốt.'
        : 'You may want to check the opening hours before deciding.',
    };
    points.push({ text: text[opening], factKeys: ['scheduledOpeningStatus'] });
  }
  return points;
}

export function validSeconds(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function formatTravelTime(
  seconds: number,
  language: AiExplanationLanguage,
): string {
  const vi = language === 'vi';
  if (seconds < 60) return vi ? 'chưa đến một phút' : 'under a minute';
  const minutes = Math.round(seconds / 60);
  const minuteText = (value: number) =>
    vi ? `${value} phút` : `${value} minute${value === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  const duration = hours
    ? `${hours} ${vi ? 'giờ' : hours === 1 ? 'hour' : 'hours'}${remaining ? ` ${minuteText(remaining)}` : ''}`
    : minuteText(minutes);
  return `${vi ? 'khoảng' : 'about'} ${duration}`;
}
