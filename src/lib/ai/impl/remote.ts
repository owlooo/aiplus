import type {
  GenerateContentInput,
  GeneratedContentOutput,
  AIResult,
  SearchResult,
  ValidationResult,
  RecommendationsResult,
} from '../schemas';

const FASTAPI_URL = process.env.FASTAPI_URL || 'http://localhost:8000';

/**
 * 원격 AI 구현체 — FastAPI 서버 호출 (2단계용 스텁)
 */

export async function remoteGenerate(
  input: GenerateContentInput
): Promise<AIResult<GeneratedContentOutput>> {
  try {
    const res = await fetch(`${FASTAPI_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`Remote API error: ${res.status}`);
    const data = await res.json();
    return { success: true, data };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Remote error';
    return { success: false, error: message };
  }
}

export async function remoteSearchRelevantDocs(
  params: { query: string; language?: string; topK?: number }
): Promise<SearchResult> {
  try {
    const res = await fetch(`${FASTAPI_URL}/api/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) throw new Error(`Remote API error: ${res.status}`);
    return await res.json();
  } catch {
    return { chunks: [] };
  }
}

export async function remoteValidateContent(
  params: { content: string; type: 'generated' | 'user' }
): Promise<ValidationResult> {
  try {
    const res = await fetch(`${FASTAPI_URL}/api/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) throw new Error(`Remote API error: ${res.status}`);
    return await res.json();
  } catch {
    return { ok: true };
  }
}

export async function remoteGetRecommendations(
  params: { userId: string; limit?: number }
): Promise<RecommendationsResult> {
  try {
    const res = await fetch(`${FASTAPI_URL}/api/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) throw new Error(`Remote API error: ${res.status}`);
    return await res.json();
  } catch {
    return { items: [] };
  }
}
