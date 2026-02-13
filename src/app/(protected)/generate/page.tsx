import { TopBar } from '@/components/layout/top-bar';
import { GenerateForm } from '@/components/features/generate/generate-form';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_TEACHING_METHOD } from '@/lib/ai/teaching-methods';

interface GeneratePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function GeneratePage({ searchParams }: GeneratePageProps) {
  const params = (await searchParams) || {};
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let preferredTeachingMethod = DEFAULT_TEACHING_METHOD;
  let learnerLevel = 'beginner';
  if (user) {
    const { data: learner } = await supabase
      .from('learner_profiles')
      .select('*')
      .eq('user_id', user.id)
      .single();
    preferredTeachingMethod = learner?.preferred_teaching_method || DEFAULT_TEACHING_METHOD;
    learnerLevel = learner?.level || 'beginner';
  }

  const pick = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const audienceMap: Record<string, string> = {
    beginner: '프로그래밍 초보자',
    intermediate: '프로그래밍 기본기를 갖춘 중급 학습자',
    advanced: '실무 경험이 있는 개발자',
  };

  const initialValues = {
    language: pick('language') || undefined,
    topic: pick('topic') || undefined,
    difficulty: (pick('difficulty') as 'beginner' | 'intermediate' | 'advanced' | undefined) || undefined,
    targetAudience: pick('targetAudience') || audienceMap[learnerLevel] || undefined,
    teachingMethod: pick('teachingMethod') || undefined,
  };

  return (
    <>
      <TopBar title="콘텐츠 생성" />
      <GenerateForm
        initialValues={initialValues}
        preferredTeachingMethod={preferredTeachingMethod}
      />
    </>
  );
}
