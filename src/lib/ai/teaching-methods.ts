export const TEACHING_METHOD_VALUES = [
  'socratic',
  'direct_instruction',
  'problem_based',
  'project_based',
] as const;

export type TeachingMethod = (typeof TEACHING_METHOD_VALUES)[number];

export const DEFAULT_TEACHING_METHOD: TeachingMethod = 'socratic';

export const TEACHING_METHOD_OPTIONS: { value: TeachingMethod; label: string }[] = [
  { value: 'socratic', label: '소크라테스식 (질문 유도)' },
  { value: 'direct_instruction', label: '직접 설명형 (핵심 먼저)' },
  { value: 'problem_based', label: '문제 해결형 (시나리오 중심)' },
  { value: 'project_based', label: '프로젝트형 (만들며 학습)' },
];

export function getTeachingMethodLabel(method: string): string {
  const found = TEACHING_METHOD_OPTIONS.find((item) => item.value === method);
  return found?.label ?? '기본 학습법';
}

export function getTeachingMethodGuideline(method: TeachingMethod): string {
  switch (method) {
    case 'direct_instruction':
      return '직접 설명형: 핵심 개념을 명확히 설명하고, 바로 따라 할 수 있는 절차와 체크리스트를 제공합니다.';
    case 'problem_based':
      return '문제 해결형: 실제 문제 상황을 먼저 제시하고, 문제 분석 -> 해결 전략 -> 구현 순서로 진행합니다.';
    case 'project_based':
      return '프로젝트형: 작은 결과물을 만드는 흐름으로 구성하고, 단계별 산출물과 확장 과제를 제공합니다.';
    case 'socratic':
    default:
      return '소크라테스식: 질문을 통해 사고를 유도하고, 학습자가 스스로 개념을 도출하도록 돕습니다.';
  }
}
