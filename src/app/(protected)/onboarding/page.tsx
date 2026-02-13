'use client';

import { useState } from 'react';
import { saveOnboarding } from '@/actions/onboarding';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { GraduationCap, Target, Code2, BarChart3, ArrowRight, ArrowLeft } from 'lucide-react';
import { DEFAULT_TEACHING_METHOD, TEACHING_METHOD_OPTIONS } from '@/lib/ai/teaching-methods';

const LANGUAGES = [
  'Python', 'JavaScript', 'TypeScript', 'Java', 'C++', 'Go', 'Rust', 'Swift', 'Kotlin', 'SQL',
];

const GOALS = [
  { value: '취업 준비', icon: '💼', desc: '개발자 취업을 목표로 학습' },
  { value: '스킬업', icon: '📈', desc: '현업에서 실력 향상' },
  { value: '취미/교양', icon: '🎯', desc: '관심 분야 탐구' },
  { value: '프로젝트', icon: '🚀', desc: '사이드 프로젝트 개발' },
];

const GOAL_TYPE_OPTIONS = [
  { value: 'job', label: '취업 준비' },
  { value: 'work', label: '실무 역량 강화' },
  { value: 'hobby', label: '취미/교양' },
  { value: 'project', label: '프로젝트 완성' },
];

const LEARNING_STYLE_OPTIONS = [
  { value: 'concept_first', label: '개념 우선형' },
  { value: 'problem_solving', label: '문제 해결형' },
  { value: 'project_building', label: '만들면서 학습형' },
];

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState('');
  const [background, setBackground] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [level, setLevel] = useState('beginner');
  const [preferredTeachingMethod, setPreferredTeachingMethod] = useState(DEFAULT_TEACHING_METHOD);
  const [goalType, setGoalType] = useState('hobby');
  const [weeklyStudyHours, setWeeklyStudyHours] = useState('5');
  const [learningStyle, setLearningStyle] = useState('concept_first');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleInterest = (lang: string) => {
    setInterests((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  };

  async function handleSubmit() {
    setLoading(true);
    setError(null);
    const formData = new FormData();
    formData.set('goal', goal);
    formData.set('background', background);
    formData.set('level', level);
    formData.set('preferredTeachingMethod', preferredTeachingMethod);
    formData.set('goalType', goalType);
    formData.set('weeklyStudyHours', weeklyStudyHours);
    formData.set('learningStyle', learningStyle);
    interests.forEach((i) => formData.append('interests', i));

    const result = await saveOnboarding(formData);
    if (result?.error) {
      setError(result.error);
      setLoading(false);
    }
  }

  const steps = [
    // Step 0: 학습 목표
    <div key="goal" className="space-y-4">
      <div className="flex items-center gap-2 text-primary mb-2">
        <Target className="w-5 h-5" />
        <span className="text-sm font-medium">Step 1 / 5</span>
      </div>
      <h2 className="text-xl font-bold">학습 목표가 무엇인가요?</h2>
      <div className="grid grid-cols-2 gap-3">
        {GOALS.map((g) => (
          <button
            key={g.value}
            type="button"
            onClick={() => setGoal(g.value)}
            className={`p-4 rounded-xl border text-left transition-all ${
              goal === g.value
                ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                : 'border-border hover:border-primary/30'
            }`}
          >
            <span className="text-2xl">{g.icon}</span>
            <p className="font-medium mt-2">{g.value}</p>
            <p className="text-xs text-muted-foreground mt-1">{g.desc}</p>
          </button>
        ))}
      </div>
    </div>,

    // Step 1: 배경
    <div key="background" className="space-y-4">
      <div className="flex items-center gap-2 text-primary mb-2">
        <GraduationCap className="w-5 h-5" />
        <span className="text-sm font-medium">Step 2 / 5</span>
      </div>
      <h2 className="text-xl font-bold">프로그래밍 배경을 알려주세요</h2>
      <Input
        id="background"
        placeholder="예: 비전공자, 6개월 독학 / CS 전공, 인턴 경험 있음"
        value={background}
        onChange={(e) => setBackground(e.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        맞춤형 콘텐츠 생성에 활용됩니다. 자유롭게 작성하세요.
      </p>
    </div>,

    // Step 2: 관심 언어
    <div key="interests" className="space-y-4">
      <div className="flex items-center gap-2 text-primary mb-2">
        <Code2 className="w-5 h-5" />
        <span className="text-sm font-medium">Step 3 / 5</span>
      </div>
      <h2 className="text-xl font-bold">관심있는 프로그래밍 언어는?</h2>
      <p className="text-sm text-muted-foreground">여러 개 선택할 수 있어요</p>
      <div className="flex flex-wrap gap-2">
        {LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => toggleInterest(lang)}
            className={`px-4 py-2 rounded-full text-sm font-medium border transition-all ${
              interests.includes(lang)
                ? 'border-primary bg-primary text-white'
                : 'border-border hover:border-primary/30'
            }`}
          >
            {lang}
          </button>
        ))}
      </div>
    </div>,

    // Step 3: 레벨
    <div key="level" className="space-y-4">
      <div className="flex items-center gap-2 text-primary mb-2">
        <BarChart3 className="w-5 h-5" />
        <span className="text-sm font-medium">Step 4 / 5</span>
      </div>
      <h2 className="text-xl font-bold">현재 실력 수준은?</h2>
      <div className="space-y-3">
        {[
          { value: 'beginner', label: '초급', desc: '프로그래밍을 처음 배우거나, 기초 문법을 학습 중' },
          { value: 'intermediate', label: '중급', desc: '기본 문법은 알지만, 프로젝트 경험이 부족' },
          { value: 'advanced', label: '고급', desc: '실무 경험이 있고, 심화 주제에 관심' },
        ].map((l) => (
          <button
            key={l.value}
            type="button"
            onClick={() => setLevel(l.value)}
            className={`w-full p-4 rounded-xl border text-left transition-all ${
              level === l.value
                ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                : 'border-border hover:border-primary/30'
            }`}
          >
            <p className="font-medium">{l.label}</p>
            <p className="text-sm text-muted-foreground mt-1">{l.desc}</p>
          </button>
        ))}
      </div>
    </div>,

    // Step 4: 선호 교수법
    <div key="teaching-method" className="space-y-4">
      <div className="flex items-center gap-2 text-primary mb-2">
        <GraduationCap className="w-5 h-5" />
        <span className="text-sm font-medium">Step 5 / 5</span>
      </div>
      <h2 className="text-xl font-bold">어떤 학습 방식이 더 편한가요?</h2>
      <p className="text-sm text-muted-foreground">
        기본값으로 저장되며, 생성/커리큘럼 화면에서 언제든 변경할 수 있어요.
      </p>
      <div className="space-y-3">
        {TEACHING_METHOD_OPTIONS.map((method) => (
          <button
            key={method.value}
            type="button"
            onClick={() => setPreferredTeachingMethod(method.value)}
            className={`w-full p-4 rounded-xl border text-left transition-all ${
              preferredTeachingMethod === method.value
                ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                : 'border-border hover:border-primary/30'
            }`}
          >
            <p className="font-medium">{method.label}</p>
          </button>
        ))}
      </div>

      <div className="pt-2 space-y-3">
        <Select
          id="goalType"
          label="목표 유형"
          value={goalType}
          onChange={(e) => setGoalType(e.target.value)}
          options={GOAL_TYPE_OPTIONS}
        />

        <Input
          id="weeklyStudyHours"
          type="number"
          min={1}
          max={80}
          label="주당 학습 가능 시간(시간)"
          value={weeklyStudyHours}
          onChange={(e) => setWeeklyStudyHours(e.target.value)}
          placeholder="예: 5"
        />

        <Select
          id="learningStyle"
          label="선호 학습 스타일"
          value={learningStyle}
          onChange={(e) => setLearningStyle(e.target.value)}
          options={LEARNING_STYLE_OPTIONS}
        />
      </div>
    </div>,
  ];

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <Card>
        <CardHeader>
          <CardTitle className="text-center">맞춤 학습 설정</CardTitle>
          <CardDescription className="text-center">
            몇 가지 질문으로 최적의 학습 경로를 만들어드려요
          </CardDescription>
        </CardHeader>

        {/* Progress indicator */}
        <div className="flex gap-2 mb-6">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`flex-1 h-1.5 rounded-full transition-colors ${
                i <= step ? 'bg-primary' : 'bg-muted'
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="bg-error/10 text-error text-sm p-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {steps[step]}

        <div className="flex justify-between mt-8">
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              <ArrowLeft className="w-4 h-4 mr-1" />
              이전
            </Button>
          ) : (
            <div />
          )}

          {step < steps.length - 1 ? (
            <Button
              onClick={() => setStep(step + 1)}
              disabled={step === 0 && !goal}
            >
              다음
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={handleSubmit} loading={loading}>
              시작하기
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
