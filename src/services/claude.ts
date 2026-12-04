// Claude calls with the user's own Anthropic key. Model comes from Settings (default claude-opus-5).
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { pref, secret } from './settings';

let client: Anthropic | null = null;
let clientKey: string | null = null;

function getClient(): Anthropic {
  const key = secret('anthropic');
  if (!key) throw new Error('Anthropic anahtarı yok. Ayarlar > Modeller ve anahtarlar.');
  if (!client || clientKey !== key) {
    // A personal app holding its owner's key on their own phone.
    client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
    clientKey = key;
  }
  return client;
}

type Effort = 'low' | 'medium' | 'high';

async function send(system: string, user: string, effort: Effort, schema?: Record<string, unknown>): Promise<string> {
  const model = pref.model();
  const params: MessageCreateParamsNonStreaming = {
    model,
    max_tokens: 16000,
    system,
    messages: [{ role: 'user', content: user }],
  };
  const outputConfig: NonNullable<MessageCreateParamsNonStreaming['output_config']> = {};
  if (!model.startsWith('claude-haiku')) outputConfig.effort = effort;
  if (schema) outputConfig.format = { type: 'json_schema', schema };
  if (Object.keys(outputConfig).length) params.output_config = outputConfig;
  if (model === 'claude-opus-5') {
    // Safety classifiers can decline; let the API rerun on its recommended fallback instead.
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  const res: BetaMessage = await getClient().beta.messages.create(params);
  if (res.stop_reason === 'refusal') throw new Error('Claude bu isteği yanıtlamadı.');
  return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
}

export async function askJson<T>(system: string, user: string, schema: Record<string, unknown>, effort: Effort = 'low'): Promise<T> {
  return JSON.parse(await send(system, user, effort, schema)) as T;
}

export function askText(system: string, user: string, effort: Effort = 'medium'): Promise<string> {
  return send(system, user, effort);
}

export async function verifyAnthropicKey(key: string): Promise<boolean> {
  try {
    await new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true }).models.list({ limit: 1 });
    return true;
  } catch {
    return false;
  }
}
