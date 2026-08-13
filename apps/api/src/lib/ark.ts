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
  const baseURL = headerBaseUrl || envBaseURL || 'https://ark.cn-beijing.volces.com/api/v3';
  const isOllama = /11434/.test(baseURL);
  const apiKey = headerKey || envApiKey || (isOllama ? 'ollama' : undefined);
  const model = headerModel || envModel;

  if (!apiKey) {
    throw new Error('API Key not configured. Set it in the extension Settings page, or set ARK_API_KEY in .env.');
  }
  if (!model) {
    throw new Error('Model not configured. Set it in the extension Settings page (or pick the Ollama preset), or set ARK_MODEL in .env.');
  }

  return {
    client: new OpenAI({ apiKey, baseURL }),
    model,
  };
}
