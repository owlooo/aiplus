import { google } from '@ai-sdk/google';
import { generateObject } from 'ai';
import { z } from 'zod';
import type {
  GenerateContentInput,
  GeneratedContentOutput,
  AIResult,
  SearchResult,
  ValidationResult,
  RecommendationsResult,
  AssessLevelInput,
  AssessmentQuestionsOutput,
  AnalyzeAnswersInput,
  LevelAssessmentResult,
  GenerateCurriculumInput,
  CurriculumOutput,
  RefineCurriculumInput,
  GenerateCurriculumContentInput,
  PedagogicalReasoningOutput,
  SectionedContentOutput,
} from '../schemas';
import {
  GeneratedContentSchema,
  AssessmentQuestionsOutputSchema,
  LevelAssessmentResultSchema,
  CurriculumOutputSchema,
  PedagogicalReasoningSchema,
  SectionedContentOutputSchema,
} from '../schemas';
import {
  createContentPrompt,
  createAssessmentPrompt,
  createAnalyzeAnswersPrompt,
  createCurriculumPrompt,
  createRefineCurriculumPrompt,
  createReasoningPrompt,
  createSectionsPrompt,
} from '../prompts';

/**
 * 로컬 AI 구현체 — Vercel AI SDK + Gemini
 */

const MODEL = google('gemini-3-flash-preview');

const RelaxedGeneratedContentSchema = z.object({
  title: z.union([z.string(), z.number()]).optional(),
  content: z.string().optional(),
  code_examples: z.array(
    z.object({
      title: z.union([z.string(), z.number()]).optional(),
      code: z.string().optional(),
      explanation: z.string().optional(),
      language: z.string().optional(),
    })
  ).optional(),
  quiz: z.array(
    z.object({
      question: z.string().optional(),
      options: z.array(z.union([z.string(), z.number()])).optional(),
      correct_answer: z.union([z.number(), z.string()]).optional(),
      explanation: z.string().optional(),
    })
  ).optional(),
});

function fallbackExampleCode(language: string, topic: string): string {
  if (language.toLowerCase().includes('python')) {
    return `# ${topic} 기본 예제\n\ndef main():\n    print("Hello, ${topic}")\n\nif __name__ == "__main__":\n    main()`;
  }
  if (language.toLowerCase().includes('javascript') || language.toLowerCase().includes('typescript')) {
    return `// ${topic} 기본 예제\nfunction main() {\n  console.log("Hello, ${topic}");\n}\n\nmain();`;
  }
  return `// ${topic} 기본 예제\nfunction main() {\n  // TODO: ${topic} 핵심 로직 구현\n}\n\nmain();`;
}

function normalizeGeneratedContent(
  raw: z.infer<typeof RelaxedGeneratedContentSchema>,
  input: GenerateContentInput
): GeneratedContentOutput {
  const title = String(raw.title ?? '').trim() || `${input.topic} 학습 가이드`;
  const content = (raw.content || '').trim() || `## ${input.topic}\n\n${input.targetAudience}를 위한 핵심 개념을 정리합니다.`;

  const normalizedExamples = (raw.code_examples || [])
    .slice(0, 3)
    .map((example, idx) => ({
      title: String(example.title ?? '').trim() || `${input.topic} 예제 ${idx + 1}`,
      code: (example.code || '').trim() || fallbackExampleCode(input.language, input.topic),
      explanation: (example.explanation || '').trim() || `${input.topic} 개념을 코드로 확인하는 예제입니다.`,
      language: (example.language || '').trim() || input.language,
    }))
    .filter((example) => example.code.length > 0);

  if (normalizedExamples.length === 0) {
    normalizedExamples.push({
      title: `${input.topic} 기본 예제`,
      code: fallbackExampleCode(input.language, input.topic),
      explanation: `${input.topic} 핵심 흐름을 빠르게 확인하는 기본 예제입니다.`,
      language: input.language,
    });
  }

  const normalizedQuiz = (raw.quiz || [])
    .slice(0, 3)
    .map((quiz, idx) => ({
      question: (quiz.question || '').trim() || `${input.topic} 핵심 개념을 묻는 문제 ${idx + 1}`,
      options: toOptions(quiz.options),
      correct_answer: toCorrectAnswer(quiz.correct_answer),
      explanation: (quiz.explanation || '').trim() || `${input.topic}의 개념/예제를 근거로 정답을 확인하세요.`,
    }));

  while (normalizedQuiz.length < 2) {
    const idx = normalizedQuiz.length + 1;
    normalizedQuiz.push({
      question: idx === 1
        ? `${input.topic}의 핵심 개념으로 가장 적절한 설명은 무엇인가요?`
        : `${input.topic} 코드 실행 결과/동작을 설명한 것으로 가장 적절한 것은 무엇인가요?`,
      options: ['핵심 개념을 정확히 설명함', '부분적으로만 맞음', '핵심과 무관함', '오해를 포함함'],
      correct_answer: 0,
      explanation: `${input.topic} 학습 내용과 예제에 근거해 개념과 동작을 연결해서 판단해야 합니다.`,
    });
  }

  return {
    title,
    content,
    code_examples: normalizedExamples,
    quiz: normalizedQuiz.slice(0, 3),
  };
}

function validateGeneratedContentQuality(
  output: GeneratedContentOutput
): { ok: boolean; reason?: string } {
  const contentLength = output.content.replace(/\s+/g, ' ').trim().length;
  if (contentLength < 120) {
    return { ok: false, reason: `본문 길이가 너무 짧습니다(${contentLength}자).` };
  }
  if (output.code_examples.length < 1) {
    return { ok: false, reason: '코드 예제가 1개 이상 필요합니다.' };
  }
  if (output.quiz.length < 2) {
    return { ok: false, reason: '퀴즈 문항이 2개 이상 필요합니다.' };
  }
  for (let i = 0; i < output.quiz.length; i++) {
    const q = output.quiz[i];
    if (!q.question.trim()) {
      return { ok: false, reason: `${i + 1}번째 퀴즈 질문이 비어 있습니다.` };
    }
    if (!q.explanation.trim()) {
      return { ok: false, reason: `${i + 1}번째 퀴즈 해설이 비어 있습니다.` };
    }
    if (q.options.length !== 4 || q.options.some((option) => !option.trim())) {
      return { ok: false, reason: `${i + 1}번째 퀴즈 선택지는 비어있지 않은 4개여야 합니다.` };
    }
  }
  const hasAppliedQuestion = output.quiz.some((q) =>
    /(코드|출력|실행|응용|상황|적용)/i.test(`${q.question} ${q.explanation}`)
  );
  if (!hasAppliedQuestion) {
    return { ok: false, reason: '응용/코드 기반 퀴즈가 포함되어야 합니다.' };
  }
  return { ok: true };
}

function isSchemaMismatchError(message: string): boolean {
  const raw = message.toLowerCase();
  return raw.includes('no object generated')
    || raw.includes('did not match schema')
    || raw.includes('schema');
}

export async function localGenerate(
  input: GenerateContentInput
): Promise<AIResult<GeneratedContentOutput>> {
  const basePrompt = createContentPrompt(input);
  const maxQualityRetries = 1;
  let lastReason = '';

  for (let qualityAttempt = 0; qualityAttempt <= maxQualityRetries; qualityAttempt++) {
    const qualityHint = qualityAttempt === 0
      ? ''
      : `\n\n이전 응답 품질 문제: ${lastReason || '품질 기준 미달'}\n아래를 보완해 다시 생성하세요.\n- 퀴즈 2~3개, 4지선다, 해설 필수\n- 최소 1개는 코드/응용형 문제\n- 본문은 충분히 구체적으로 작성`;
    const prompt = `${basePrompt}${qualityHint}`;

    try {
      const object = await withRateLimitRetry('Generate', async () => {
        const { object } = await generateObject({
          model: MODEL,
          schema: GeneratedContentSchema,
          prompt,
          maxRetries: 0,
        });
        return object;
      }, 1);

      const quality = validateGeneratedContentQuality(object);
      if (quality.ok) {
        return { success: true, data: object };
      }

      lastReason = quality.reason || '품질 기준 미달';
      console.warn(`[localGenerate] 품질 검증 실패 (${qualityAttempt + 1}/${maxQualityRetries + 1}): ${lastReason}`);
      if (qualityAttempt === maxQualityRetries) {
        return { success: false, error: `QUALITY_VALIDATION_FAILED: ${lastReason}` };
      }
      continue;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('[localGenerate] strict schema error:', message);

      if (!isSchemaMismatchError(message)) {
        return { success: false, error: message };
      }

      try {
        const relaxed = await withRateLimitRetry('GenerateFallback', async () => {
          const { object } = await generateObject({
            model: MODEL,
            schema: RelaxedGeneratedContentSchema,
            prompt: `${prompt}\n\n중요: 반드시 JSON 객체 하나만 출력하세요.`,
            maxRetries: 0,
          });
          return object;
        }, 1);

        const normalized = normalizeGeneratedContent(relaxed, input);
        const validated = GeneratedContentSchema.safeParse(normalized);
        if (!validated.success) {
          const reason = validated.error.issues.map((issue) => issue.message).join(', ');
          lastReason = `스키마 보정 실패: ${reason}`;
          if (qualityAttempt === maxQualityRetries) {
            return { success: false, error: `QUALITY_VALIDATION_FAILED: ${lastReason}` };
          }
          continue;
        }

        const quality = validateGeneratedContentQuality(validated.data);
        if (quality.ok) {
          return { success: true, data: validated.data };
        }

        lastReason = quality.reason || '품질 기준 미달';
        if (qualityAttempt === maxQualityRetries) {
          return { success: false, error: `QUALITY_VALIDATION_FAILED: ${lastReason}` };
        }
      } catch (fallbackError) {
        const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : 'Unknown error';
        console.error('[localGenerate] relaxed fallback error:', fallbackMessage);
        if (qualityAttempt === maxQualityRetries) {
          return { success: false, error: fallbackMessage };
        }
      }
    }
  }

  return { success: false, error: 'QUALITY_VALIDATION_FAILED: unknown' };
}

export async function localSearchRelevantDocs(
  params: { query: string; language?: string; topK?: number }
): Promise<SearchResult> {
  void params;
  // 1단계: RAG 스텁 — 빈 배열 반환
  return { chunks: [] };
}

export async function localValidateContent(
  params: { content: string; type: 'generated' | 'user' }
): Promise<ValidationResult> {
  void params;
  // 1단계: 가드레일 스텁 — 항상 OK
  return { ok: true };
}

export async function localGetRecommendations(
  params: { userId: string; limit?: number }
): Promise<RecommendationsResult> {
  void params;
  // 1단계: 규칙 기반 추천 스텁 — client.ts에서 DB 기반 규칙으로 대체 예정
  return { items: [] };
}

// ==========================================
// Curriculum AI 구현
// ==========================================

const RelaxedAssessmentQuestionsSchema = z.object({
  questions: z.array(
    z.object({
      id: z.union([z.number(), z.string()]).optional(),
      question: z.string().optional(),
      options: z.array(z.union([z.string(), z.number()])).optional(),
      correct_answer: z.union([z.number(), z.string()]).optional(),
      difficulty: z.string().optional(),
      topic_area: z.string().optional(),
    })
  ).min(1),
});

function normalizeDifficulty(value: unknown): 'easy' | 'medium' | 'hard' {
  const raw = String(value ?? '').toLowerCase().trim();
  if (raw.includes('hard') || raw.includes('상')) return 'hard';
  if (raw.includes('medium') || raw.includes('mid') || raw.includes('중')) return 'medium';
  return 'easy';
}

function toQuestionId(value: unknown, fallback: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function toCorrectAnswer(value: unknown): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, n));
}

function toOptions(value: unknown): string[] {
  const arr = Array.isArray(value) ? value : [];
  const normalized = arr
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);

  const unique = Array.from(new Set(normalized));
  while (unique.length < 4) {
    unique.push(`선택지 ${unique.length + 1}`);
  }
  return unique.slice(0, 4);
}

function normalizeAssessmentQuestions(
  raw: z.infer<typeof RelaxedAssessmentQuestionsSchema>,
  goal: string
) {
  const questions = raw.questions.slice(0, 8).map((q, idx) => ({
    id: toQuestionId(q.id, idx + 1),
    question: (q.question || '').trim() || `문항 ${idx + 1}`,
    options: toOptions(q.options),
    correct_answer: toCorrectAnswer(q.correct_answer),
    difficulty: normalizeDifficulty(q.difficulty),
    topic_area: (q.topic_area || '').trim() || '핵심 개념',
  }));

  // id 충돌 방지
  const seen = new Set<number>();
  for (let i = 0; i < questions.length; i++) {
    let id = questions[i].id;
    while (seen.has(id)) id += 1;
    questions[i].id = id;
    seen.add(id);
  }

  // 최소 문항 수(5개) 보장
  const fallbackDifficulties: Array<'easy' | 'medium' | 'hard'> = ['easy', 'easy', 'medium', 'medium', 'hard'];
  while (questions.length < 5) {
    const idx = questions.length;
    questions.push({
      id: idx + 1,
      question: `"${goal}" 학습에 필요한 핵심 개념을 고르세요. (${idx + 1})`,
      options: ['개념 정의', '무작위 암기', '문맥 없는 최적화', '관련 없는 기술'],
      correct_answer: 0,
      difficulty: fallbackDifficulties[idx] || 'medium',
      topic_area: '학습 전략',
    });
  }

  return { questions };
}

function normalizeTopicTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, '').replace(/[^\p{L}\p{N}]/gu, '');
}

function normalizeCurriculumOutput(
  input: GenerateCurriculumInput,
  output: CurriculumOutput
): CurriculumOutput {
  const seen = new Set<string>();
  const topics: CurriculumOutput['topics'] = [];

  for (const topic of output.topics) {
    const rawTitle = String(topic.title || '').trim();
    if (!rawTitle) continue;

    const key = normalizeTopicTitle(rawTitle);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const rawDescription = String(topic.description || '').trim();
    const description = rawDescription.length > 0
      ? rawDescription
      : `${rawTitle}를 학습하고 간단한 실습 과제로 이해를 검증합니다.`;

    const estimatedMinutes = Math.max(30, Math.min(180, Math.round(Number(topic.estimated_minutes) || 60)));
    topics.push({
      title: rawTitle,
      description,
      estimated_minutes: estimatedMinutes,
    });
  }

  const minimumTopics = input.level === 'beginner' ? 8 : input.level === 'intermediate' ? 10 : 12;
  while (topics.length < minimumTopics) {
    const idx = topics.length + 1;
    topics.push({
      title: `실전 과제 ${idx}`,
      description: `${input.goal} 목표와 연결된 미니 프로젝트를 구현하고 결과를 점검합니다.`,
      estimated_minutes: 90,
    });
  }

  const hasPractice = topics.some((t) => /(실습|프로젝트|과제|구현|practice|project)/i.test(t.title + ' ' + t.description));
  if (!hasPractice) {
    topics.splice(Math.max(1, Math.floor(topics.length * 0.6)), 0, {
      title: '중간 실전 프로젝트',
      description: '지금까지 배운 내용을 통합해 작동하는 결과물을 만들고 검증합니다.',
      estimated_minutes: 120,
    });
  }

  const totalMinutes = topics.reduce((sum, t) => sum + t.estimated_minutes, 0);
  return {
    title: output.title,
    summary: output.summary,
    topics,
    total_estimated_hours: Math.max(1, Math.round((totalMinutes / 60) * 10) / 10),
  };
}

export async function localAssessLevel(
  input: AssessLevelInput
): Promise<AIResult<AssessmentQuestionsOutput>> {
  try {
    const { object } = await generateObject({
      model: MODEL,
      schema: AssessmentQuestionsOutputSchema,
      prompt: createAssessmentPrompt(input),
    });
    return { success: true, data: object };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[localAssessLevel] strict schema error:', message);

    // 1차 생성이 스키마 불일치로 실패하는 경우를 대비한 완화 폴백
    try {
      const { object: relaxed } = await generateObject({
        model: MODEL,
        schema: RelaxedAssessmentQuestionsSchema,
        prompt: `${createAssessmentPrompt(input)}\n\n반드시 JSON 객체 하나만 출력하세요.`,
      });

      const normalized = normalizeAssessmentQuestions(relaxed, input.goal);
      const validated = AssessmentQuestionsOutputSchema.safeParse(normalized);

      if (!validated.success) {
        const reason = validated.error.issues.map((i) => i.message).join(', ');
        return { success: false, error: `진단 질문 형식 보정 실패: ${reason}` };
      }

      return { success: true, data: validated.data };
    } catch (fallbackError) {
      const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : 'Unknown error';
      console.error('[localAssessLevel] fallback error:', fallbackMessage);
      return { success: false, error: fallbackMessage };
    }
  }
}

export async function localAnalyzeAnswers(
  input: AnalyzeAnswersInput
): Promise<AIResult<LevelAssessmentResult>> {
  try {
    const { object } = await generateObject({
      model: MODEL,
      schema: LevelAssessmentResultSchema,
      prompt: createAnalyzeAnswersPrompt(input),
    });
    return { success: true, data: object };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[localAnalyzeAnswers] Error:', message);
    return { success: false, error: message };
  }
}

export async function localGenerateCurriculum(
  input: GenerateCurriculumInput
): Promise<AIResult<CurriculumOutput>> {
  try {
    const { object } = await generateObject({
      model: MODEL,
      schema: CurriculumOutputSchema,
      prompt: createCurriculumPrompt(input),
    });
    const normalized = normalizeCurriculumOutput(input, object);
    const validated = CurriculumOutputSchema.safeParse(normalized);
    if (!validated.success) {
      const reason = validated.error.issues.map((i) => i.message).join(', ');
      return { success: false, error: `커리큘럼 품질 보정 실패: ${reason}` };
    }
    return { success: true, data: validated.data };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[localGenerateCurriculum] Error:', message);
    return { success: false, error: message };
  }
}

export async function localRefineCurriculum(
  input: RefineCurriculumInput
): Promise<AIResult<CurriculumOutput>> {
  try {
    const { object } = await generateObject({
      model: MODEL,
      schema: CurriculumOutputSchema,
      prompt: createRefineCurriculumPrompt(input),
    });
    return { success: true, data: object };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[localRefineCurriculum] Error:', message);
    return { success: false, error: message };
  }
}

// ==========================================
// v2: 분리된 2단계 콘텐츠 생성
// ==========================================

function createTimeout(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('quota') || msg.includes('rate') || msg.includes('429') || msg.includes('Quota exceeded');
}

function validateSectionedContentQuality(output: SectionedContentOutput): { ok: boolean; reason?: string } {
  const checkSections = output.sections.filter((section) => section.type === 'check');
  if (checkSections.length < 2) {
    return { ok: false, reason: `check 섹션이 ${checkSections.length}개입니다. 최소 2개가 필요합니다.` };
  }

  for (let i = 0; i < checkSections.length; i++) {
    const section = checkSections[i];
    if (!section.question.trim()) {
      return { ok: false, reason: `${i + 1}번째 check 섹션에 question이 비어 있습니다.` };
    }
    if (!section.explanation.trim()) {
      return { ok: false, reason: `${i + 1}번째 check 섹션에 explanation이 비어 있습니다.` };
    }
    const options = section.options.map((option) => option.trim());
    if (options.length !== 4 || options.some((option) => option.length === 0)) {
      return { ok: false, reason: `${i + 1}번째 check 섹션의 options는 비어있지 않은 4개여야 합니다.` };
    }
    if (section.correct_answer < 0 || section.correct_answer > 3) {
      return { ok: false, reason: `${i + 1}번째 check 섹션의 correct_answer가 0~3 범위를 벗어났습니다.` };
    }
  }

  const appliedQuestionExists = checkSections.some((section) =>
    /(응용|상황|실전|코드|적용|버그|출력|다음)/i.test(`${section.question} ${section.explanation}`)
  );
  if (!appliedQuestionExists) {
    return { ok: false, reason: '응용/상황 기반 check 문제가 포함되지 않았습니다.' };
  }

  return { ok: true };
}

/** 에러 메시지에서 "retry in X.XXs" 파싱 → 대기 시간(ms) 반환 */
function parseRetryDelay(error: unknown): number {
  const msg = error instanceof Error ? error.message : String(error);
  const match = msg.match(/retry in (\d+\.?\d*)/i);
  if (match) {
    return Math.ceil(parseFloat(match[1]) * 1000) + 2000; // 파싱값 + 2초 버퍼
  }
  return 15_000; // 기본 15초
}

/** rate limit 대응 자동 재시도 래퍼 */
async function withRateLimitRetry<T>(
  label: string,
  fn: () => Promise<T>,
  maxRetries: number = 2
): Promise<T> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (isRateLimitError(error) && attempt < maxRetries) {
        const delayMs = parseRetryDelay(error);
        console.log(`[v2] ${label} rate limit → ${Math.round(delayMs / 1000)}초 대기 후 재시도 (${attempt + 1}/${maxRetries})...`);
        await sleep(delayMs);
        continue;
      }
      throw error;
    }
  }
  throw new Error('최대 재시도 초과');
}

/** Phase 1: 교육적 추론 생성 */
export async function localGenerateReasoning(
  input: GenerateCurriculumContentInput
): Promise<AIResult<PedagogicalReasoningOutput>> {
  console.log('[v2] Phase 1 시작: 교육적 추론 생성...');
  const t1 = Date.now();
  const timeout = createTimeout(120_000); // 재시도 포함 2분

  try {
    const object = await withRateLimitRetry('Phase 1', async () => {
      const { object } = await generateObject({
        model: MODEL,
        schema: PedagogicalReasoningSchema,
        prompt: createReasoningPrompt(input),
        abortSignal: timeout.signal,
        maxRetries: 0, // SDK 내부 재시도 끄기 (할당량 낭비 방지)
      });
      return object;
    });
    timeout.clear();
    console.log(`[v2] Phase 1 완료 (${Date.now() - t1}ms)`);
    return { success: true, data: object };
  } catch (error) {
    timeout.clear();
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[v2] Phase 1 실패:', message);
    return { success: false, error: `추론 생성 실패: ${message}` };
  }
}

/** Phase 2: 섹션 콘텐츠 생성 */
export async function localGenerateSections(
  input: GenerateCurriculumContentInput,
  reasoning: PedagogicalReasoningOutput
): Promise<AIResult<SectionedContentOutput>> {
  console.log('[v2] Phase 2 시작: 섹션 콘텐츠 생성...');
  const t2 = Date.now();
  const timeout = createTimeout(180_000); // 재시도 포함 3분

  try {
    const maxQualityRetries = 2;
    for (let qualityAttempt = 0; qualityAttempt <= maxQualityRetries; qualityAttempt++) {
      const object = await withRateLimitRetry('Phase 2', async () => {
        const { object } = await generateObject({
          model: MODEL,
          schema: SectionedContentOutputSchema,
          prompt: createSectionsPrompt(input, reasoning),
          abortSignal: timeout.signal,
          maxRetries: 0, // SDK 내부 재시도 끄기
        });
        return object;
      });

      const quality = validateSectionedContentQuality(object);
      if (quality.ok) {
        timeout.clear();
        console.log(`[v2] Phase 2 완료 (${Date.now() - t2}ms), 섹션 수: ${object.sections.length}`);
        return { success: true, data: object };
      }

      console.warn(
        `[v2] Phase 2 품질 검증 실패 (${qualityAttempt + 1}/${maxQualityRetries + 1}): ${quality.reason}`
      );

      if (qualityAttempt === maxQualityRetries) {
        throw new Error(`섹션 품질 기준 미달: ${quality.reason}`);
      }
    }

    throw new Error('섹션 품질 검증에 실패했습니다.');
  } catch (error) {
    timeout.clear();
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[v2] Phase 2 실패:', message);
    return { success: false, error: `콘텐츠 생성 실패: ${message}` };
  }
}
