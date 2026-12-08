import type { PreferenceLevel } from '../../domain/aggregates/meetup.aggregate';

export const PROFILE_PREFERENCE_FALLBACK = Symbol(
  'PROFILE_PREFERENCE_FALLBACK',
);

export interface ProfilePreferenceTag {
  activityTagId: number;
  tagCode: string;
  displayName: string;
  level: PreferenceLevel;
}

export interface ActivityTagItem {
  id: number;
  code: string;
  displayName: string;
  isActive: boolean;
  parentActivityTagId?: number;
  aliases?: string[];
}

export interface ProfilePreferenceFallbackPort {
  withStablePreferences?<T>(work: () => Promise<T>): Promise<T>;
  getActiveTags(): Promise<ActivityTagItem[]>;
  getProfilePreference(userId: string): Promise<ProfilePreferenceTag[] | null>;
}
