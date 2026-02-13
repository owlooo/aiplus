'use client';

import { FormEvent, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { generateAndSaveContent } from '@/actions/generate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Sparkles, BookOpen, Target } from 'lucide-react';
import { TEACHING_METHOD_OPTIONS, DEFAULT_TEACHING_METHOD } from '@/lib/ai/teaching-methods';

const LANGUAGES = [
  { value: 'Python', label: 'Python' },
  { value: 'JavaScript', label: 'JavaScript' },
  { value: 'TypeScript', label: 'TypeScript' },
  { value: 'Java', label: 'Java' },
  { value: 'C++', label: 'C++' },
  { value: 'Go', label: 'Go' },
  { value: 'Rust', label: 'Rust' },
  { value: 'Swift', label: 'Swift' },
  { value: 'Kotlin', label: 'Kotlin' },
  { value: 'SQL', label: 'SQL' },
];

const DIFFICULTIES = [
  { value: 'beginner', label: '초급' },
  { value: 'intermediate', label: '중급' },
  { value: 'advanced', label: '고급' },
];

interface GenerateFormProps {
  initialValues?: {
    language?: string;
    topic?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    targetAudience?: string;
    teachingMethod?: string;
  };
  preferredTeachingMethod?: string;
}

export function GenerateForm({ initialValues, preferredTeachingMethod }: GenerateFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const initialTeachingMethod = initialValues?.teachingMethod || preferredTeachingMethod || DEFAULT_TEACHING_METHOD;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLockRef.current) return;

    submitLockRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData(event.currentTarget);
      const result = await generateAndSaveContent(formData);

      if (result.error) {
        setError(result.error);
        setLoading(false);
        submitLockRef.current = false;
        return;
      }

      if (result.contentId) {
        router.replace(`/history/${result.contentId}`);
        router.refresh();
        return;
      }

      setError('생성은 완료됐지만 결과 페이지로 이동하지 못했습니다. 다시 시도해주세요.');
      setLoading(false);
      submitLockRef.current = false;
    } catch {
      setError('콘텐츠 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
      setLoading(false);
      submitLockRef.current = false;
    }
  }

  return (
    <div className="px-4 md:px-8 py-6 max-w-2xl">
      <div className="mb-6">
        <h2 className="text-xl font-bold">AI 콘텐츠 생성</h2>
        <p className="text-muted-foreground text-sm mt-1">
          학습하고 싶은 주제를 입력하면 AI가 맞춤 콘텐츠를 만들어줍니다.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            <CardTitle className="text-base">생성 설정</CardTitle>
          </div>
          <CardDescription>
            주제, 언어, 난이도, 교육법을 선택하세요. AI가 맞춤형 학습 콘텐츠를 생성합니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-error/10 text-error text-sm p-3 rounded-lg">
                {error}
              </div>
            )}

            <Select
              id="language"
              name="language"
              label="프로그래밍 언어"
              options={LANGUAGES}
              defaultValue={initialValues?.language || 'Python'}
              required
            />

            <Input
              id="topic"
              name="topic"
              label="학습 주제"
              placeholder="예: 변수와 자료형, 재귀 함수, REST API 설계"
              defaultValue={initialValues?.topic || ''}
              required
            />

            <Select
              id="difficulty"
              name="difficulty"
              label="난이도"
              options={DIFFICULTIES}
              defaultValue={initialValues?.difficulty || 'beginner'}
              required
            />

            <Input
              id="targetAudience"
              name="targetAudience"
              label="대상"
              placeholder="예: 프로그래밍 초보자, CS 전공 학생, 백엔드 개발자"
              defaultValue={initialValues?.targetAudience || ''}
              required
            />

            <Select
              id="teachingMethod"
              name="teachingMethod"
              label="교육법"
              options={TEACHING_METHOD_OPTIONS}
              defaultValue={initialTeachingMethod}
              required
            />

            {/* 예시 카드 */}
            <div className="bg-muted rounded-lg p-4">
              <p className="text-xs font-medium text-muted-foreground mb-2">생성 예시</p>
              <div className="space-y-2 text-sm">
                <div className="flex items-start gap-2">
                  <BookOpen className="w-4 h-4 text-primary mt-0.5" />
                  <span>마크다운 형식의 상세한 설명</span>
                </div>
                <div className="flex items-start gap-2">
                  <Target className="w-4 h-4 text-primary mt-0.5" />
                  <span>실행 가능한 코드 예제 1~3개</span>
                </div>
                <div className="flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-primary mt-0.5" />
                  <span>4지선다 퀴즈 2~3문제</span>
                </div>
              </div>
            </div>

            <Button type="submit" className="w-full" size="lg" loading={loading}>
              <Sparkles className="w-4 h-4 mr-2" />
              콘텐츠 생성하기
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
