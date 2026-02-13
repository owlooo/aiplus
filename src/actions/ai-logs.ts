'use server';

import { createClient } from '@/lib/supabase/server';
import { classifyAIGenerationError, type AIGenerationErrorCode } from '@/lib/ai/errors';

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

interface AIGenerationLogInput {
  userId: string;
  pipeline: string;
  stage: string;
  status: 'started' | 'success' | 'failed';
  latencyMs?: number | null;
  errorCode?: AIGenerationErrorCode | null;
  errorMessage?: string | null;
  metadata?: Record<string, unknown>;
}

export async function insertAIGenerationLog(
  supabase: SupabaseServerClient,
  input: AIGenerationLogInput
) {
  const resolvedCode = input.errorCode
    || (input.status === 'failed' ? classifyAIGenerationError(input.errorMessage) : null);

  const { error } = await supabase
    .from('ai_generation_logs')
    .insert({
      user_id: input.userId,
      pipeline: input.pipeline,
      stage: input.stage,
      status: input.status,
      error_code: resolvedCode,
      error_message: input.errorMessage || null,
      latency_ms: typeof input.latencyMs === 'number' ? Math.max(0, Math.round(input.latencyMs)) : null,
      metadata: input.metadata || {},
    });

  if (error && error.message.includes('ai_generation_logs')) {
    // 마이그레이션 적용 전 하위 호환
    return;
  }

  if (error) {
    console.error('[ai_generation_logs] insert 실패:', error.message);
  }
}
