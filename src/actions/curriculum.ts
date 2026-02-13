'use server';

import { createClient } from '@/lib/supabase/server';
import {
  assessLevel,
  analyzeAnswers,
  generateCurriculum,
  refineCurriculum,
  generateReasoning,
  generateSections,
} from '@/lib/ai/client';
import { calculateSchedule } from '@/lib/schedule';
import { DEFAULT_TEACHING_METHOD } from '@/lib/ai/teaching-methods';
import {
  classifyAIGenerationError,
  getUserFacingGenerationErrorMessage,
} from '@/lib/ai/errors';
import { insertAIGenerationLog } from './ai-logs';
import type {
  UserCurriculum,
  CurriculumItem,
  LevelAssessment,
} from '@/types';

function getTodayLocalDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

function clampScore(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function normalizeConceptTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .slice(0, 80);
}

function extractConceptTags(input: {
  itemTitle?: string | null;
  difficultConcepts?: string[];
}): string[] {
  const source = [
    input.itemTitle || '',
    ...(input.difficultConcepts || []),
  ];

  return Array.from(
    new Set(
      source
        .map((value) => normalizeConceptTag(value))
        .filter(Boolean)
    )
  ).slice(0, 10);
}

async function applyConceptStateSignal(
  supabase: SupabaseServerClient,
  params: {
    userId: string;
    conceptTags: string[];
    quizScore?: number | null;
    understandingRating?: number | null;
    difficultConcepts?: string[];
  }
) {
  if (params.conceptTags.length === 0) return;

  for (const conceptTag of params.conceptTags) {
    const { data: existing, error: readError } = await supabase
      .from('learner_concept_state')
      .select('*')
      .eq('user_id', params.userId)
      .eq('concept_tag', conceptTag)
      .single();

    if (readError && readError.message.includes('learner_concept_state')) {
      // 마이그레이션 전 하위 호환
      return;
    }

    const isNotFound = !existing;
    const row = isNotFound
      ? {
          mastery_score: 50,
          forgetting_risk: 10,
          confidence_score: 50,
          encounters: 0,
          correct_attempts: 0,
          wrong_attempts: 0,
        }
      : {
          mastery_score: Number(existing.mastery_score ?? 50),
          forgetting_risk: Number(existing.forgetting_risk ?? 10),
          confidence_score: Number(existing.confidence_score ?? 50),
          encounters: Number(existing.encounters ?? 0),
          correct_attempts: Number(existing.correct_attempts ?? 0),
          wrong_attempts: Number(existing.wrong_attempts ?? 0),
        };

    let masteryDelta = 0;
    let forgettingDelta = 0;
    let confidenceDelta = 0;
    let correctDelta = 0;
    let wrongDelta = 0;

    if (typeof params.quizScore === 'number') {
      if (params.quizScore < 50) {
        masteryDelta -= 20;
        forgettingDelta += 20;
        confidenceDelta -= 12;
        wrongDelta += 1;
      } else if (params.quizScore < 70) {
        masteryDelta -= 10;
        forgettingDelta += 12;
        confidenceDelta -= 6;
        wrongDelta += 1;
      } else if (params.quizScore < 85) {
        masteryDelta += 6;
        forgettingDelta -= 6;
        confidenceDelta += 5;
        correctDelta += 1;
      } else {
        masteryDelta += 12;
        forgettingDelta -= 12;
        confidenceDelta += 10;
        correctDelta += 1;
      }
    }

    if (typeof params.understandingRating === 'number') {
      if (params.understandingRating <= 2) {
        masteryDelta -= 12;
        forgettingDelta += 15;
        confidenceDelta -= 15;
      } else if (params.understandingRating === 3) {
        masteryDelta -= 4;
        forgettingDelta += 6;
        confidenceDelta -= 4;
      } else if (params.understandingRating >= 4) {
        masteryDelta += 8;
        forgettingDelta -= 6;
        confidenceDelta += 8;
      }
    }

    const difficultSet = new Set((params.difficultConcepts || []).map((item) => normalizeConceptTag(item)));
    if (difficultSet.has(conceptTag)) {
      masteryDelta -= 8;
      forgettingDelta += 10;
      confidenceDelta -= 8;
      wrongDelta += 1;
    }

    const payload = {
      user_id: params.userId,
      concept_tag: conceptTag,
      mastery_score: clampScore(row.mastery_score + masteryDelta),
      forgetting_risk: clampScore(row.forgetting_risk + forgettingDelta),
      confidence_score: clampScore(row.confidence_score + confidenceDelta),
      encounters: Math.max(0, row.encounters + 1),
      correct_attempts: Math.max(0, row.correct_attempts + correctDelta),
      wrong_attempts: Math.max(0, row.wrong_attempts + wrongDelta),
      last_seen_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { error: writeError } = await supabase
      .from('learner_concept_state')
      .upsert(payload, { onConflict: 'user_id,concept_tag' });

    if (writeError && writeError.message.includes('learner_concept_state')) {
      return;
    }
  }
}

// ==========================================
// CRUD
// ==========================================

export async function getUserCurriculums(): Promise<UserCurriculum[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from('user_curriculums')
    .select('*')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false });

  return (data || []) as UserCurriculum[];
}

export async function getCurriculum(id: string): Promise<UserCurriculum | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('user_curriculums')
    .select('*')
    .eq('id', id)
    .single();

  return data as UserCurriculum | null;
}

export async function getCurriculumItems(curriculumId: string): Promise<CurriculumItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('curriculum_items')
    .select('*')
    .eq('curriculum_id', curriculumId)
    .order('day_number')
    .order('order_in_day');

  return (data || []) as CurriculumItem[];
}

// ==========================================
// Step 1: 수준 진단 질문 생성
// ==========================================

export async function generateAssessmentQuestions(goal: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };
  const startedAt = Date.now();

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'assessment_questions',
    stage: 'start',
    status: 'started',
    metadata: { goal },
  });

  // learner profile에서 배경 정보 가져오기
  const { data: profile } = await supabase
    .from('learner_profiles')
    .select('background, interests')
    .eq('user_id', user.id)
    .single();

  const result = await assessLevel({
    goal,
    background: profile?.background || undefined,
    interests: profile?.interests || undefined,
  });

  if (!result.success || !result.data) {
    const errorCode = classifyAIGenerationError(result.error);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'assessment_questions',
      stage: 'generate',
      status: 'failed',
      errorCode,
      errorMessage: result.error || null,
      latencyMs: Date.now() - startedAt,
      metadata: { goal },
    });
    return { error: getUserFacingGenerationErrorMessage(errorCode, result.error) };
  }

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'assessment_questions',
    stage: 'generate',
    status: 'success',
    latencyMs: Date.now() - startedAt,
    metadata: {
      goal,
      questionCount: result.data.questions.length,
    },
  });

  return { success: true, questions: result.data.questions };
}

// ==========================================
// Step 2: 답변 분석 + 레벨 판정
// ==========================================

export async function submitAssessmentAndAnalyze(params: {
  goal: string;
  questions: LevelAssessment['questions'];
  answers: { question_id: number; selected: number }[];
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };
  const startedAt = Date.now();

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'assessment_analysis',
    stage: 'start',
    status: 'started',
    metadata: {
      goal: params.goal,
      questionCount: params.questions.length,
      answerCount: params.answers.length,
    },
  });

  const result = await analyzeAnswers({
    goal: params.goal,
    questions: params.questions,
    answers: params.answers,
  });

  if (!result.success || !result.data) {
    const errorCode = classifyAIGenerationError(result.error);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'assessment_analysis',
      stage: 'analyze',
      status: 'failed',
      errorCode,
      errorMessage: result.error || null,
      latencyMs: Date.now() - startedAt,
    });
    return { error: getUserFacingGenerationErrorMessage(errorCode, result.error) };
  }

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'assessment_analysis',
    stage: 'analyze',
    status: 'success',
    latencyMs: Date.now() - startedAt,
    metadata: {
      assessedLevel: result.data.level,
      weaknessCount: result.data.weaknesses.length,
      strengthCount: result.data.strengths.length,
    },
  });

  return { success: true, assessment: result.data };
}

// ==========================================
// Step 3: 커리큘럼 생성
// ==========================================

export async function generateNewCurriculum(params: {
  goal: string;
  level: string;
  strengths: string[];
  weaknesses: string[];
  teachingMethod?: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };
  const startedAt = Date.now();

  const { data: profile } = await supabase
    .from('learner_profiles')
    .select('*')
    .eq('user_id', user.id)
    .single();

  const teachingMethod = params.teachingMethod || profile?.preferred_teaching_method || DEFAULT_TEACHING_METHOD;
  const goalType = profile?.goal_type || 'hobby';
  const weeklyStudyHours = typeof profile?.weekly_study_hours === 'number' ? profile.weekly_study_hours : 5;
  const learningStyle = profile?.learning_style || 'concept_first';

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'curriculum_generate',
    stage: 'start',
    status: 'started',
    metadata: {
      goal: params.goal,
      level: params.level,
      teachingMethod,
      goalType,
      weeklyStudyHours,
      learningStyle,
    },
  });

  const result = await generateCurriculum({
    ...params,
    teachingMethod,
    background: profile?.background || undefined,
    interests: profile?.interests || undefined,
    goalType,
    weeklyStudyHours,
    learningStyle,
  });

  if (!result.success || !result.data) {
    const errorCode = classifyAIGenerationError(result.error);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'curriculum_generate',
      stage: 'generate',
      status: 'failed',
      errorCode,
      errorMessage: result.error || null,
      latencyMs: Date.now() - startedAt,
      metadata: {
        goal: params.goal,
        level: params.level,
      },
    });
    return { error: getUserFacingGenerationErrorMessage(errorCode, result.error) };
  }

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'curriculum_generate',
    stage: 'generate',
    status: 'success',
    latencyMs: Date.now() - startedAt,
    metadata: {
      title: result.data.title,
      topicCount: result.data.topics.length,
      totalHours: result.data.total_estimated_hours,
    },
  });

  return { success: true, curriculum: result.data };
}

// ==========================================
// Step 4: 대화로 조정
// ==========================================

export async function refineCurriculumChat(params: {
  currentCurriculum: {
    title: string;
    topics: { title: string; description: string; estimated_minutes: number }[];
    total_estimated_hours: number;
    summary: string;
  };
  chatHistory: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
}) {
  const result = await refineCurriculum(params);

  if (!result.success || !result.data) {
    return { error: result.error || '커리큘럼 수정에 실패했습니다.' };
  }

  return { success: true, curriculum: result.data };
}

// ==========================================
// Step 5: 일정 배분 + DB 저장 + 활성화
// ==========================================

export async function finalizeCurriculum(params: {
  goal: string;
  level: string;
  teachingMethod: string;
  dailyStudyMinutes: number;
  curriculum: {
    title: string;
    topics: { title: string; description: string; estimated_minutes: number }[];
    total_estimated_hours: number;
    summary: string;
  };
  assessmentData?: {
    questions: LevelAssessment['questions'];
    answers: LevelAssessment['answers'];
  };
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };

  // 알고리즘 기반 일정 배분 (AI 호출 없음)
  const scheduleResult = calculateSchedule(
    params.curriculum.topics.map(t => ({
      title: t.title,
      estimated_minutes: t.estimated_minutes,
    })),
    params.dailyStudyMinutes
  );

  // 커리큘럼 저장
  let { data: saved, error: saveError } = await supabase
    .from('user_curriculums')
    .insert({
      user_id: user.id,
      title: params.curriculum.title,
      goal: params.goal,
      assessed_level: params.level,
      teaching_method: params.teachingMethod,
      status: 'active',
      total_days: scheduleResult.totalDays,
      start_date: getTodayLocalDateString(),
    })
    .select()
    .single();

  if (saveError && saveError.message.includes('teaching_method')) {
    const retry = await supabase
      .from('user_curriculums')
      .insert({
        user_id: user.id,
        title: params.curriculum.title,
        goal: params.goal,
        assessed_level: params.level,
        status: 'active',
        total_days: scheduleResult.totalDays,
        start_date: getTodayLocalDateString(),
      })
      .select()
      .single();
    saved = retry.data;
    saveError = retry.error;
  }

  if (saveError || !saved) {
    return { error: '커리큘럼 저장에 실패했습니다.' };
  }

  // 커리큘럼 아이템 저장
  const items = params.curriculum.topics.map((topic, idx) => {
    const scheduleItem = scheduleResult.schedule.find(s => s.topic_index === idx);
    return {
      curriculum_id: saved.id,
      title: topic.title,
      description: topic.description,
      day_number: scheduleItem?.day_number || idx + 1,
      order_in_day: scheduleItem?.order_in_day || 1,
      status: 'not_started',
    };
  });

  await supabase.from('curriculum_items').insert(items);

  // 진단 데이터 저장
  if (params.assessmentData) {
    await supabase.from('level_assessments').insert({
      user_id: user.id,
      curriculum_id: saved.id,
      goal: params.goal,
      questions: params.assessmentData.questions,
      answers: params.assessmentData.answers,
      assessed_level: params.level,
    });
  }

  return { success: true, curriculumId: saved.id };
}

// ==========================================
// v2: 교육적 추론 + 섹션 기반 콘텐츠 생성
// ==========================================

export async function generateCurriculumLearningContent(params: {
  itemId: string;
  curriculumId: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };
  const requestStartedAt = Date.now();

  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'curriculum_learning_generate',
    stage: 'start',
    status: 'started',
    metadata: {
      itemId: params.itemId,
      curriculumId: params.curriculumId,
    },
  });

  // 현재 아이템
  const { data: item } = await supabase
    .from('curriculum_items')
    .select('*')
    .eq('id', params.itemId)
    .single();
  if (!item) return { error: '학습 항목을 찾을 수 없습니다.' };

  // 커리큘럼 정보
  const { data: curriculum } = await supabase
    .from('user_curriculums')
    .select('*')
    .eq('id', params.curriculumId)
    .single();
  if (!curriculum) return { error: '커리큘럼을 찾을 수 없습니다.' };

  // 전체 아이템 → 이전/이후 토픽 추출
  const { data: allItems } = await supabase
    .from('curriculum_items')
    .select('title, day_number, order_in_day')
    .eq('curriculum_id', params.curriculumId)
    .order('day_number')
    .order('order_in_day');

  const items = allItems || [];
  const currentIdx = items.findIndex(
    i => i.title === item.title && i.day_number === item.day_number
  );
  const prevTopics = items.slice(Math.max(0, currentIdx - 3), currentIdx).map(i => i.title);
  const nextTopics = items.slice(currentIdx + 1, currentIdx + 3).map(i => i.title);

  // 학습자 프로필
  const { data: learner } = await supabase
    .from('learner_profiles')
    .select('*')
    .eq('user_id', user.id)
    .single();

  let recentFeedback: { understanding_rating: number; difficult_concepts: string[] }[] = [];
  const { data: feedbackRows, error: feedbackError } = await supabase
    .from('learning_feedback')
    .select('understanding_rating, difficult_concepts')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(5);

  if (!feedbackError && feedbackRows) {
    recentFeedback = feedbackRows
      .filter((row) => typeof row.understanding_rating === 'number')
      .map((row) => ({
        understanding_rating: row.understanding_rating as number,
        difficult_concepts: Array.isArray(row.difficult_concepts)
          ? row.difficult_concepts.map((c) => String(c))
          : [],
      }));
  }

  let conceptFocus: {
    concept_tag: string;
    mastery_score: number;
    forgetting_risk: number;
    confidence_score: number;
  }[] = [];
  const { data: conceptRows, error: conceptError } = await supabase
    .from('learner_concept_state')
    .select('concept_tag, mastery_score, forgetting_risk, confidence_score')
    .eq('user_id', user.id)
    .order('forgetting_risk', { ascending: false })
    .limit(5);

  if (!conceptError && conceptRows) {
    conceptFocus = conceptRows
      .map((row) => ({
        concept_tag: String(row.concept_tag || '').trim(),
        mastery_score: Number(row.mastery_score ?? 0),
        forgetting_risk: Number(row.forgetting_risk ?? 0),
        confidence_score: Number(row.confidence_score ?? 0),
      }))
      .filter((row) => row.concept_tag.length > 0)
      .sort((a, b) => b.forgetting_risk - a.forgetting_risk || a.mastery_score - b.mastery_score)
      .slice(0, 4);
  }

  // 프로그래밍 언어 추론
  const language = inferLanguageServer(curriculum.goal, learner?.interests || []);
  const startTime = Date.now();

  const selectedTeachingMethod = curriculum.teaching_method || learner?.preferred_teaching_method || DEFAULT_TEACHING_METHOD;
  const aiInput = {
    topic: item.title,
    topicDescription: item.description || '',
    curriculumGoal: curriculum.goal,
    learnerLevel: learner?.level || curriculum.assessed_level,
    language,
    teachingMethod: selectedTeachingMethod,
    prevTopics,
    nextTopics,
    learningStyle: learner?.learning_style || 'concept_first',
    learnerFeedback: recentFeedback.length > 0 ? recentFeedback : undefined,
    learnerConceptFocus: conceptFocus.length > 0 ? conceptFocus : undefined,
  };

  // ---- Phase 1: 교육적 추론 (캐시 확인) ----
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let reasoning = (item as any).cached_reasoning;

  if (reasoning) {
    console.log(`[generateContent] Phase 1 캐시 사용 (이전 추론 결과 존재)`);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'curriculum_learning_generate',
      stage: 'reasoning_cache_hit',
      status: 'success',
      metadata: {
        itemId: params.itemId,
      },
    });
  } else {
    console.log(`[generateContent] Phase 1 시작: "${item.title}"`);
    const reasoningStartedAt = Date.now();
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'curriculum_learning_generate',
      stage: 'reasoning',
      status: 'started',
      metadata: {
        itemId: params.itemId,
      },
    });
    const reasoningResult = await generateReasoning(aiInput);

    if (!reasoningResult.success || !reasoningResult.data) {
      const errorCode = classifyAIGenerationError(reasoningResult.error);
      await insertAIGenerationLog(supabase, {
        userId: user.id,
        pipeline: 'curriculum_learning_generate',
        stage: 'reasoning',
        status: 'failed',
        errorCode,
        errorMessage: reasoningResult.error || null,
        latencyMs: Date.now() - reasoningStartedAt,
        metadata: {
          itemId: params.itemId,
        },
      });
      return { error: getUserFacingGenerationErrorMessage(errorCode, reasoningResult.error) };
    }

    reasoning = reasoningResult.data;

    // 추론 결과를 DB에 캐싱 (Phase 2 실패 대비)
    await supabase
      .from('curriculum_items')
      .update({ cached_reasoning: reasoning })
      .eq('id', params.itemId);

    console.log(`[generateContent] Phase 1 완료 + 캐싱됨`);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'curriculum_learning_generate',
      stage: 'reasoning',
      status: 'success',
      latencyMs: Date.now() - reasoningStartedAt,
      metadata: {
        itemId: params.itemId,
      },
    });
  }

  // ---- Phase 2: 섹션 콘텐츠 (자동 재시도 포함) ----
  console.log(`[generateContent] Phase 2 시작: 섹션 생성`);
  const sectionsStartedAt = Date.now();
  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'curriculum_learning_generate',
    stage: 'sections',
    status: 'started',
    metadata: {
      itemId: params.itemId,
      curriculumId: params.curriculumId,
    },
  });
  const sectionsResult = await generateSections(aiInput, reasoning);

  if (!sectionsResult.success || !sectionsResult.data) {
    console.error('[generateContent] Phase 2 실패:', sectionsResult.error);
    const errorCode = classifyAIGenerationError(sectionsResult.error);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'curriculum_learning_generate',
      stage: 'sections',
      status: 'failed',
      errorCode,
      errorMessage: sectionsResult.error || null,
      latencyMs: Date.now() - sectionsStartedAt,
      metadata: {
        itemId: params.itemId,
      },
    });
    const userMessage = getUserFacingGenerationErrorMessage(errorCode, sectionsResult.error);
    return { error: `${userMessage} (추론은 캐싱되어 빠르게 재시도됩니다.)` };
  }

  console.log(`[generateContent] Phase 2 완료, 총 AI: ${Date.now() - startTime}ms`);
  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'curriculum_learning_generate',
    stage: 'sections',
    status: 'success',
    latencyMs: Date.now() - sectionsStartedAt,
    metadata: {
      itemId: params.itemId,
      sectionCount: sectionsResult.data.sections.length,
    },
  });

  // ---- DB 저장 ----
  let { data: saved, error: saveError } = await supabase
    .from('generated_contents')
    .insert({
      user_id: user.id,
      language,
      topic: item.title,
      difficulty: learner?.level || curriculum.assessed_level,
      target_audience: curriculum.goal,
      teaching_method: selectedTeachingMethod,
      title: sectionsResult.data.title,
      content: '',
      code_examples: [],
      quiz: [],
      sections: sectionsResult.data.sections,
      reasoning,
      content_version: 2,
    })
    .select()
    .single();

  if (saveError && saveError.message.includes('teaching_method')) {
    const retry = await supabase
      .from('generated_contents')
      .insert({
        user_id: user.id,
        language,
        topic: item.title,
        difficulty: learner?.level || curriculum.assessed_level,
        target_audience: curriculum.goal,
        title: sectionsResult.data.title,
        content: '',
        code_examples: [],
        quiz: [],
        sections: sectionsResult.data.sections,
        reasoning,
        content_version: 2,
      })
      .select()
      .single();
    saved = retry.data;
    saveError = retry.error;
  }

  if (saveError || !saved) {
    console.error('[generateContent] DB 저장 실패:', saveError?.message);
    await insertAIGenerationLog(supabase, {
      userId: user.id,
      pipeline: 'curriculum_learning_generate',
      stage: 'save',
      status: 'failed',
      errorCode: 'db_error',
      errorMessage: saveError?.message || 'unknown db error',
      metadata: {
        itemId: params.itemId,
      },
    });
    return { error: '콘텐츠 저장에 실패했습니다.' };
  }

  // 아이템에 콘텐츠 연결 + 캐시 클리어
  await supabase
    .from('curriculum_items')
    .update({ content_id: saved.id, status: 'in_progress', cached_reasoning: null })
    .eq('id', params.itemId);

  console.log(`[generateContent] 완료: contentId=${saved.id}, 총 ${Date.now() - startTime}ms`);
  await insertAIGenerationLog(supabase, {
    userId: user.id,
    pipeline: 'curriculum_learning_generate',
    stage: 'complete',
    status: 'success',
    latencyMs: Date.now() - requestStartedAt,
    metadata: {
      itemId: params.itemId,
      curriculumId: params.curriculumId,
      contentId: saved.id,
    },
  });
  return { success: true, contentId: saved.id };
}

// 서버 사이드 언어 추론
function inferLanguageServer(goal: string, interests: string[]): string {
  const langMap: Record<string, string[]> = {
    Python: ['python', '파이썬', 'ai', '챗봇', '데이터', '머신러닝', '딥러닝', 'django', 'flask'],
    JavaScript: ['javascript', '자바스크립트', 'react', 'next', 'node', '웹', 'frontend', '프론트엔드'],
    TypeScript: ['typescript', '타입스크립트'],
    Java: ['java', '자바', 'spring', '안드로이드', 'android'],
    'C++': ['c++', '알고리즘', '자료구조', '코딩테스트'],
    Swift: ['swift', 'ios', '아이폰'],
    Kotlin: ['kotlin', '코틀린'],
  };

  const text = `${goal} ${interests.join(' ')}`.toLowerCase();
  for (const [lang, keywords] of Object.entries(langMap)) {
    if (keywords.some(kw => text.includes(kw))) return lang;
  }
  return 'Python';
}

// ==========================================
// 학습 진행
// ==========================================

export async function updateCurriculumItemStatus(params: {
  itemId: string;
  status: 'not_started' | 'in_progress' | 'completed';
  contentId?: string;
  quizScore?: number;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };

  const { data: existingItem } = await supabase
    .from('curriculum_items')
    .select('id, curriculum_id, content_id, title')
    .eq('id', params.itemId)
    .single();

  if (!existingItem) return { error: '학습 항목을 찾을 수 없습니다.' };

  const { data: ownCurriculum } = await supabase
    .from('user_curriculums')
    .select('id')
    .eq('id', existingItem.curriculum_id)
    .eq('user_id', user.id)
    .single();

  if (!ownCurriculum) return { error: '권한이 없습니다.' };

  const update: Record<string, unknown> = { status: params.status };
  if (params.status === 'completed') update.completed_at = new Date().toISOString();
  if (params.contentId) update.content_id = params.contentId;

  const { error } = await supabase
    .from('curriculum_items')
    .update(update)
    .eq('id', params.itemId);

  if (error) return { error: error.message };

  const progressContentId = params.contentId || existingItem.content_id || null;
  if (progressContentId) {
    await supabase
      .from('learning_progress')
      .insert({
        user_id: user.id,
        content_id: progressContentId,
        status: params.status,
        quiz_score: typeof params.quizScore === 'number' ? params.quizScore : null,
        completed_at: params.status === 'completed' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      });
  }

  if (params.status === 'completed') {
    await applyConceptStateSignal(supabase, {
      userId: user.id,
      conceptTags: extractConceptTags({ itemTitle: existingItem.title }),
      quizScore: typeof params.quizScore === 'number' ? params.quizScore : null,
    });
  }

  // 완료 시 → 커리큘럼 전체 완료 여부 체크
  if (params.status === 'completed') {
    const { data: item } = await supabase
      .from('curriculum_items')
      .select('curriculum_id')
      .eq('id', params.itemId)
      .single();

    if (item) {
      const { data: allItems } = await supabase
        .from('curriculum_items')
        .select('status')
        .eq('curriculum_id', item.curriculum_id);

      const allCompleted = allItems?.every(i => i.status === 'completed');
      if (allCompleted) {
        await supabase
          .from('user_curriculums')
          .update({ status: 'completed', updated_at: new Date().toISOString() })
          .eq('id', item.curriculum_id);
      }
    }
  }

  return { success: true };
}

export async function submitCurriculumLearningFeedback(params: {
  curriculumId: string;
  itemId: string;
  contentId: string;
  understandingRating: number;
  difficultConcepts: string[];
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };

  const rating = Math.min(5, Math.max(1, Number(params.understandingRating) || 3));
  const difficultConcepts = Array.from(
    new Set(params.difficultConcepts.map((item) => item.trim()).filter(Boolean))
  ).slice(0, 10);

  const { data: ownCurriculum } = await supabase
    .from('user_curriculums')
    .select('id')
    .eq('id', params.curriculumId)
    .eq('user_id', user.id)
    .single();
  if (!ownCurriculum) return { error: '권한이 없습니다.' };

  const { data: itemRow } = await supabase
    .from('curriculum_items')
    .select('title')
    .eq('id', params.itemId)
    .single();

  const { error } = await supabase
    .from('learning_feedback')
    .insert({
      user_id: user.id,
      curriculum_id: params.curriculumId,
      item_id: params.itemId,
      content_id: params.contentId,
      understanding_rating: rating,
      difficult_concepts: difficultConcepts,
    });

  if (error && error.message.includes('learning_feedback')) {
    // 마이그레이션 전 하위 호환: 피드백 테이블이 없으면 UX를 막지 않음
    return { success: true };
  }

  if (error) return { error: error.message };

  const { error: progressError } = await supabase
    .from('learning_progress')
    .update({
      understanding_rating: rating,
      difficult_concepts: difficultConcepts,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', user.id)
    .eq('content_id', params.contentId);

  if (progressError && !/understanding_rating|difficult_concepts/.test(progressError.message)) {
    return { error: progressError.message };
  }

  await applyConceptStateSignal(supabase, {
    userId: user.id,
    conceptTags: extractConceptTags({
      itemTitle: itemRow?.title || null,
      difficultConcepts,
    }),
    understandingRating: rating,
    difficultConcepts,
  });

  return { success: true };
}

export async function submitCurriculumAssessmentAttempt(params: {
  curriculumId: string;
  itemId: string;
  contentId: string;
  attemptType: 'full' | 'wrong_only' | 'variant';
  totalQuestions: number;
  correctCount: number;
  wrongQuestionIndexes: number[];
  explanations: string[];
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: '로그인이 필요합니다.' };

  const { data: ownCurriculum } = await supabase
    .from('user_curriculums')
    .select('id')
    .eq('id', params.curriculumId)
    .eq('user_id', user.id)
    .single();
  if (!ownCurriculum) return { error: '권한이 없습니다.' };

  const { data: itemRow } = await supabase
    .from('curriculum_items')
    .select('title')
    .eq('id', params.itemId)
    .single();

  const totalQuestions = Math.max(0, Math.min(50, Math.round(Number(params.totalQuestions) || 0)));
  const correctCount = Math.max(0, Math.min(totalQuestions, Math.round(Number(params.correctCount) || 0)));
  const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const wrongQuestionIndexes = Array.from(
    new Set(
      (params.wrongQuestionIndexes || [])
        .map((n) => Math.max(0, Math.round(Number(n) || 0)))
    )
  ).slice(0, 20);
  const explanations = (params.explanations || [])
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, 20);

  const { error } = await supabase
    .from('assessment_attempts')
    .insert({
      user_id: user.id,
      curriculum_id: params.curriculumId,
      item_id: params.itemId,
      content_id: params.contentId,
      attempt_type: params.attemptType,
      total_questions: totalQuestions,
      correct_count: correctCount,
      score,
      wrong_question_indexes: wrongQuestionIndexes,
      explanations,
    });

  if (error && error.message.includes('assessment_attempts')) {
    // 마이그레이션 전 하위 호환
    return { success: true };
  }
  if (error) return { error: error.message };

  await applyConceptStateSignal(supabase, {
    userId: user.id,
    conceptTags: extractConceptTags({ itemTitle: itemRow?.title || null }),
    quizScore: score,
  });

  return { success: true };
}

export async function getCurriculumItem(itemId: string): Promise<CurriculumItem | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('curriculum_items')
    .select('*')
    .eq('id', itemId)
    .single();

  return data as CurriculumItem | null;
}

// ==========================================
// 커리큘럼 상태 관리
// ==========================================

export async function updateCurriculumStatus(
  curriculumId: string,
  status: 'active' | 'paused' | 'completed'
) {
  const supabase = await createClient();
  await supabase
    .from('user_curriculums')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', curriculumId);
}

export async function deleteCurriculum(curriculumId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { error: '로그인이 필요합니다.' };
  }

  const { error } = await supabase
    .from('user_curriculums')
    .delete()
    .eq('id', curriculumId)
    .eq('user_id', user.id);

  if (error) {
    return { error: error.message };
  }

  return { success: true };
}
