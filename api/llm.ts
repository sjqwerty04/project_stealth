import type { VercelRequest, VercelResponse } from '@vercel/node';
import { resolveSystem } from './_lib/llmRoute.js';
import { callXai, XaiConfigError } from './_lib/xai.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { prompt, skill, promptId, maxTokens, reasoningEffort } = req.body || {};

  if (!prompt) {
    return res.status(400).json({ error: 'prompt is required' });
  }

  const resolved = resolveSystem({ skill, promptId });
  if ('error' in resolved) {
    return res.status(400).json({ error: resolved.error });
  }

  try {
    const text = await callXai({
      messages: [{ role: 'user', content: prompt }],
      system: resolved.system,
      maxTokens: typeof maxTokens === 'number' ? maxTokens : 4096,
      reasoningEffort: reasoningEffort !== undefined ? reasoningEffort : 'medium',
    });
    return res.status(200).json({ text: text || null });
  } catch (error: any) {
    if (error instanceof XaiConfigError) {
      console.error('XAI_API_KEY not set in environment');
      return res.status(500).json({ error: 'XAI_API_KEY not configured' });
    }
    console.error('Grok proxy error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error' });
  }
}
