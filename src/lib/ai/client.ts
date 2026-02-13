/**
 * ★ AI 레이어 진입점
 *
 * 모든 AI 호출은 이 파일을 통해서만 이루어져야 합니다.
 * actions / API route / 컴포넌트는 impl/local, impl/remote를 직접 import하지 않습니다.
 *
 * 전환: AI_GENERATE_IMPL=remote 이면 impl/remote 호출, 아니면 impl/local
 */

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
} from './schemas';

function shouldUseRemote(): boolean {
  return process.env.AI_GENERATE_IMPL === 'remote';
}

export async function generateContent(
  params: GenerateContentInput
): Promise<AIResult<GeneratedContentOutput>> {
  if (shouldUseRemote()) {
    const { remoteGenerate } = await import('./impl/remote');
    return remoteGenerate(params);
  }
  const { localGenerate } = await import('./impl/local');
  return localGenerate(params);
}

export async function searchRelevantDocs(
  params: { query: string; language?: string; topK?: number }
): Promise<SearchResult> {
  if (shouldUseRemote()) {
    const { remoteSearchRelevantDocs } = await import('./impl/remote');
    return remoteSearchRelevantDocs(params);
  }
  const { localSearchRelevantDocs } = await import('./impl/local');
  return localSearchRelevantDocs(params);
}

export async function validateContent(
  params: { content: string; type: 'generated' | 'user' }
): Promise<ValidationResult> {
  if (shouldUseRemote()) {
    const { remoteValidateContent } = await import('./impl/remote');
    return remoteValidateContent(params);
  }
  const { localValidateContent } = await import('./impl/local');
  return localValidateContent(params);
}

export async function getRecommendations(
  params: { userId: string; limit?: number }
): Promise<RecommendationsResult> {
  if (shouldUseRemote()) {
    const { remoteGetRecommendations } = await import('./impl/remote');
    return remoteGetRecommendations(params);
  }
  const { localGetRecommendations } = await import('./impl/local');
  return localGetRecommendations(params);
}

// ==========================================
// Curriculum AI Functions
// ==========================================

export async function assessLevel(
  params: AssessLevelInput
): Promise<AIResult<AssessmentQuestionsOutput>> {
  const { localAssessLevel } = await import('./impl/local');
  return localAssessLevel(params);
}

export async function analyzeAnswers(
  params: AnalyzeAnswersInput
): Promise<AIResult<LevelAssessmentResult>> {
  const { localAnalyzeAnswers } = await import('./impl/local');
  return localAnalyzeAnswers(params);
}

export async function generateCurriculum(
  params: GenerateCurriculumInput
): Promise<AIResult<CurriculumOutput>> {
  const { localGenerateCurriculum } = await import('./impl/local');
  return localGenerateCurriculum(params);
}

export async function refineCurriculum(
  params: RefineCurriculumInput
): Promise<AIResult<CurriculumOutput>> {
  const { localRefineCurriculum } = await import('./impl/local');
  return localRefineCurriculum(params);
}

// ==========================================
// v2: 분리된 2단계 콘텐츠 생성
// ==========================================

/** Phase 1: 교육적 추론 */
export async function generateReasoning(
  params: GenerateCurriculumContentInput
): Promise<AIResult<PedagogicalReasoningOutput>> {
  const { localGenerateReasoning } = await import('./impl/local');
  return localGenerateReasoning(params);
}

/** Phase 2: 섹션 콘텐츠 (rate limit 자동 재시도 포함) */
export async function generateSections(
  params: GenerateCurriculumContentInput,
  reasoning: PedagogicalReasoningOutput
): Promise<AIResult<SectionedContentOutput>> {
  const { localGenerateSections } = await import('./impl/local');
  return localGenerateSections(params, reasoning);
}
