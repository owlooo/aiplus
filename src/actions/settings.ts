'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { DEFAULT_TEACHING_METHOD, TEACHING_METHOD_VALUES, type TeachingMethod } from '@/lib/ai/teaching-methods';

const LEVELS = new Set(['beginner', 'intermediate', 'advanced']);
const GOAL_TYPES = new Set(['job', 'work', 'hobby', 'project']);
const LEARNING_STYLES = new Set(['concept_first', 'problem_solving', 'project_building']);

export async function updateUserSettings(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: '로그인이 필요합니다.' };
  }

  const name = (formData.get('name') as string | null)?.trim() || null;
  const goal = (formData.get('goal') as string | null)?.trim() || null;
  const background = (formData.get('background') as string | null)?.trim() || null;
  const rawLevel = (formData.get('level') as string | null) || 'beginner';
  const level = LEVELS.has(rawLevel) ? rawLevel : 'beginner';
  const rawTeachingMethod = (formData.get('preferredTeachingMethod') as string | null) || DEFAULT_TEACHING_METHOD;
  const preferredTeachingMethod: TeachingMethod = TEACHING_METHOD_VALUES.includes(rawTeachingMethod as TeachingMethod)
    ? (rawTeachingMethod as TeachingMethod)
    : DEFAULT_TEACHING_METHOD;
  const rawGoalType = (formData.get('goalType') as string | null) || 'hobby';
  const goalType = GOAL_TYPES.has(rawGoalType) ? rawGoalType : 'hobby';
  const rawWeeklyHours = Number.parseInt((formData.get('weeklyStudyHours') as string | null) || '5', 10);
  const weeklyStudyHours = Number.isFinite(rawWeeklyHours) ? Math.min(80, Math.max(1, rawWeeklyHours)) : 5;
  const rawLearningStyle = (formData.get('learningStyle') as string | null) || 'concept_first';
  const learningStyle = LEARNING_STYLES.has(rawLearningStyle) ? rawLearningStyle : 'concept_first';
  const interests = Array.from(
    new Set(
      (formData.getAll('interests') as string[])
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );

  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      name,
      updated_at: new Date().toISOString(),
    })
    .eq('id', user.id);

  if (profileError) {
    return { error: `프로필 저장 실패: ${profileError.message}` };
  }

  const baseLearnerPayload = {
    user_id: user.id,
    goal,
    background,
    level,
    interests,
    onboarding_completed: true,
    updated_at: new Date().toISOString(),
  };

  let { error: learnerError } = await supabase
    .from('learner_profiles')
    .upsert({
      ...baseLearnerPayload,
      preferred_teaching_method: preferredTeachingMethod,
      goal_type: goalType,
      weekly_study_hours: weeklyStudyHours,
      learning_style: learningStyle,
    }, { onConflict: 'user_id' });

  if (learnerError && /goal_type|weekly_study_hours|learning_style/.test(learnerError.message)) {
    const retry = await supabase
      .from('learner_profiles')
      .upsert({
        ...baseLearnerPayload,
        preferred_teaching_method: preferredTeachingMethod,
      }, { onConflict: 'user_id' });
    learnerError = retry.error;
  }

  if (learnerError && learnerError.message.includes('preferred_teaching_method')) {
    const retry = await supabase
      .from('learner_profiles')
      .upsert(baseLearnerPayload, { onConflict: 'user_id' });
    learnerError = retry.error;
  }

  if (learnerError) {
    return { error: `학습 프로필 저장 실패: ${learnerError.message}` };
  }

  revalidatePath('/settings');
  revalidatePath('/dashboard');
  revalidatePath('/curriculum/new');
  revalidatePath('/generate');

  return { success: true };
}
