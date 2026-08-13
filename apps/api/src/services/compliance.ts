// 合规审查服务：对AI生成的Prompt进行合规检查和修复

import type { BilingualResult, GenerationMode, ComplianceResult } from '@aigc/shared';
import { getArkClient } from '../lib/ark.js';
import { loadTemplate } from '../prompts/template-loader.js';
import { logger } from '../lib/logger.js';
import type { GenerationContext } from './generation.js';

const FALLBACK_RESULT: ComplianceResult = {
  risk_level: 'low',
  issues: [],
  revised: { zh: { prompt: '', negative: '', params: '' }, en: { prompt: '', negative: '', params: '' } },
  summary: '合规审查跳过',
};

function parseComplianceResult(raw: string, original: BilingualResult): ComplianceResult | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed.risk_level && parsed.revised) return parsed as ComplianceResult;
  } catch {
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      try {
        const parsed = JSON.parse(match[1].trim());
        if (parsed.risk_level && parsed.revised) return parsed as ComplianceResult;
      } catch { /* ignore */ }
    }
  }
  return null;
}

export async function reviewCompliance(
  result: BilingualResult,
  mode: GenerationMode,
  ctx: GenerationContext,
): Promise<ComplianceResult> {
  const traceId = `compliance_${Date.now()}`;

  try {
    const systemPrompt = loadTemplate('system-compliance');
    if (!systemPrompt) {
      logger.warn({ traceId }, 'compliance template not found, skipping');
      return { ...FALLBACK_RESULT, revised: result };
    }

    const userMessage = JSON.stringify(result, null, 2);

    const { client, model } = getArkClient(ctx.apiKey, ctx.apiBaseUrl, ctx.apiModel);

    const response = await client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      stream: false,
    });

    const content = response.choices?.[0]?.message?.content;
    if (!content) {
      logger.warn({ traceId }, 'compliance: empty response');
      return { ...FALLBACK_RESULT, revised: result };
    }

    const parsed = parseComplianceResult(content, result);
    if (!parsed) {
      logger.warn({ traceId }, 'compliance: failed to parse result');
      return { ...FALLBACK_RESULT, revised: result };
    }

    logger.info({ traceId, risk_level: parsed.risk_level, issue_count: parsed.issues.length }, 'compliance.done');
    return parsed;
  } catch (err) {
    logger.error({ traceId, err }, 'compliance.error');
    return { ...FALLBACK_RESULT, revised: result };
  }
}
