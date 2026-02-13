'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateContent } from '@/lib/ai/client';
import { GenerateContentInputSchema } from '@/lib/ai/schemas';
import { DEFAULT_TEACHING_METHOD } from '@/lib/ai/teaching-methods';
import {
  classifyAIGenerationError,
  getUserFacingGenerationErrorMessage,
} from '@/lib/ai/errors';
import { insertAIGenerationLog } from './ai-logs';

export async function generateAndSaveContent(formData: FormData) {
  const supabase = await createClient();
  const requestStartedAt = Date.now();

  // 인증 확인
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { error: '로그인이 필요합니다.' };
  }

  // 입력 파싱 & 검증
  const rawInput = {
    language: formData.get('language') as string,
    topic: formData.get('topic') as string,
    difficulty: formData.get('difficulty') as string,
    targetAudience: formData.get('targetAudience') as string,
    teachingMethod: (formData.get('teachingMethod') as string) || DEFAULT_TEACHING_METHOD,
  };

  const parsed = GenerateContentInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'content_generate',
      stage: 'validate_input',
      status: 'failed',
      errorCode: 'provider_error',
      errorMessage: parsed.error.issues.map((e) => e.message).join(', '),
    });
    return { error: parsed.error.issues.map((e) => e.message).join(', ') };
  }

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'content_generate',
    stage: 'generate_start',
    status: 'started',
    metadata: {
      language: parsed.data.language,
      topic: parsed.data.topic,
      difficulty: parsed.data.difficulty,
      teachingMethod: parsed.data.teachingMethod,
    },
  });

  // AI 생성 (client 경유)
  const generateStartedAt = Date.now();
  const result = await generateContent(parsed.data);
  if (!result.success || !result.data) {
    const errorCode = classifyAIGenerationError(result.error);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'content_generate',
      stage: 'generate',
      status: 'failed',
      errorCode,
      errorMessage: result.error || null,
      latencyMs: Date.now() - generateStartedAt,
      metadata: {
        language: parsed.data.language,
        topic: parsed.data.topic,
      },
    });
    return { error: getUserFacingGenerationErrorMessage(errorCode, result.error) };
  }

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'content_generate',
    stage: 'generate',
    status: 'success',
    latencyMs: Date.now() - generateStartedAt,
    metadata: {
      title: result.data.title,
      quizCount: result.data.quiz.length,
      codeExampleCount: result.data.code_examples.length,
    },
  });

  // DB 저장
  let { data: saved, error: saveError } = await supabase
    .from('generated_contents')
    .insert({
      user_id: user.id,
      language: parsed.data.language,
      topic: parsed.data.topic,
      difficulty: parsed.data.difficulty,
      target_audience: parsed.data.targetAudience,
      teaching_method: parsed.data.teachingMethod,
      title: result.data.title,
      content: result.data.content,
      code_examples: result.data.code_examples,
      quiz: result.data.quiz,
    })
    .select()
    .single();

  if (saveError && saveError.message.includes('teaching_method')) {
    const retry = await supabase
      .from('generated_contents')
      .insert({
        user_id: user.id,
        language: parsed.data.language,
        topic: parsed.data.topic,
        difficulty: parsed.data.difficulty,
        target_audience: parsed.data.targetAudience,
        title: result.data.title,
        content: result.data.content,
        code_examples: result.data.code_examples,
        quiz: result.data.quiz,
      })
      .select()
      .single();
    saved = retry.data;
    saveError = retry.error;
  }

  if (saveError) {
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'content_generate',
      stage: 'save',
      status: 'failed',
      errorCode: 'db_error',
      errorMessage: saveError.message,
      metadata: {
        topic: parsed.data.topic,
      },
    });
    return { error: '콘텐츠 저장에 실패했습니다.' };
  }

  // 토픽에 콘텐츠 연결 (topicId가 있으면) — RLS 우회 필요
  const topicId = formData.get('topicId') as string | null;
  if (topicId && saved.id) {
    const adminClient = createAdminClient();
    await adminClient
      .from('topics')
      .update({ content_id: saved.id })
      .eq('id', topicId);
  }

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'content_generate',
    stage: 'complete',
    status: 'success',
    latencyMs: Date.now() - requestStartedAt,
    metadata: {
      contentId: saved.id,
      topicId: topicId || null,
    },
  });

  return { success: true, contentId: saved.id };
}
