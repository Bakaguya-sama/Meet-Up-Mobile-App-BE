export const MOMENTS_CONFIG = Symbol('MOMENTS_CONFIG');

export interface MomentsConfigPort {
  videoEnabled(): boolean;
}
