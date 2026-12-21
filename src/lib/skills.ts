/** Skill names the server loads. The markdown stays out of the client bundle. */
export const SKILL_NAMES = [
  'movie-hook',
  'taste-insight',
  'onboarding-ai',
  'movie-chat',
  'search-intent',
  'your-selects',
  'selects-profile',
] as const;

export type SkillName = (typeof SKILL_NAMES)[number];
