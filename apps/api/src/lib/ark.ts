import OpenAI from 'openai';

export interface ArkConfig {
  client: OpenAI;
  model: string;
}

const envApiKey = process.env.ARK_API_KEY;
const envBaseURL = process.env.ARK_BASE_URL;
const envModel = process.env.ARK_MODEL;

export function getArkClient(
  headerKey?: string,
  headerBaseUrl?: string,
  headerModel?: string,
): ArkConfig {
  const apiKey = headerKey || envApiKey;
  const baseURL = headerBaseUrl || envBaseURL || 'https://ark.cn-beijing.volces.com/api/v3';
  const model = headerModel || envModel;

  if (!apiKey) {
    throw new Error('API Key not configured. Set ARK_API_KEY in .env or configure in extension settings.');
  }
  if (!model) {
    throw new Error('Model not configured. Set ARK_MODEL in .env or configure in extension settings.');
  }

  return {
    client: new OpenAI({ apiKey, baseURL }),
    model,
  };
}
