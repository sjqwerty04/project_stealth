import { readSkill } from './readSkill.js';
import { PROMPTS } from './prompts.js';

export function resolveSystem(body: { skill?: unknown; promptId?: unknown }): { system: string } | { error: string } {
  if (typeof body.skill === 'string' && body.skill.trim()) {
    const system = readSkill(body.skill.trim());
    if (!system) return { error: 'unknown skill' };
    return { system };
  }
  if (typeof body.promptId === 'string' && body.promptId.trim()) {
    const system = PROMPTS[body.promptId.trim()];
    if (!system) return { error: 'unknown prompt' };
    return { system };
  }
  return { error: 'skill or promptId is required' };
}
