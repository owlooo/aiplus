export type AIGenerationErrorCode =
  | 'schema_mismatch'
  | 'rate_limited'
  | 'timeout'
  | 'quality_failed'
  | 'empty_output'
  | 'provider_error'
  | 'db_error'
  | 'unknown';

function normalizeMessage(message?: string | null): string {
  return String(message || '').toLowerCase();
}

export function classifyAIGenerationError(message?: string | null): AIGenerationErrorCode {
  const m = normalizeMessage(message);

  if (m.includes('quality_validation_failed') || m.includes('품질 기준') || m.includes('quality')) {
    return 'quality_failed';
  }
  if (m.includes('no object generated') || m.includes('did not match schema') || m.includes('schema')) {
    return 'schema_mismatch';
  }
  if (m.includes('429') || m.includes('rate') || m.includes('quota')) {
    return 'rate_limited';
  }
  if (m.includes('abort') || m.includes('timed out') || m.includes('timeout')) {
    return 'timeout';
  }
  if (m.includes('empty') || m.includes('blank') || m.includes('no content')) {
    return 'empty_output';
  }
  if (m.includes('db ') || m.includes('database') || m.includes('save') || m.includes('insert')) {
    return 'db_error';
  }
  if (m.length > 0) {
    return 'provider_error';
  }
  return 'unknown';
}

export function getUserFacingGenerationErrorMessage(
  code: AIGenerationErrorCode,
  fallback?: string | null
): string {
  switch (code) {
    case 'schema_mismatch':
      return 'AI 응답 형식을 자동 복구하려 했지만 실패했습니다. 잠시 후 다시 시도해주세요.';
    case 'rate_limited':
      return '요청이 몰려 생성이 지연되고 있습니다. 잠시 후 다시 시도해주세요.';
    case 'timeout':
      return '생성 시간이 길어져 중단되었습니다. 잠시 후 다시 시도해주세요.';
    case 'quality_failed':
      return '생성 결과가 학습 품질 기준을 충족하지 못해 저장하지 않았습니다. 다시 생성해주세요.';
    case 'empty_output':
      return '생성 결과가 비어 있어 다시 시도해 주세요.';
    case 'provider_error':
      return fallback?.trim() || 'AI 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';
    case 'db_error':
      return '생성은 되었지만 저장 중 문제가 발생했습니다. 다시 시도해주세요.';
    case 'unknown':
    default:
      return fallback?.trim() || '콘텐츠 생성에 실패했습니다. 잠시 후 다시 시도해주세요.';
  }
}
