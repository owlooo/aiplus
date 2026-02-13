'use server';

import { createClient } from '@/lib/supabase/server';
import type { GeneratedContent, Course, Topic, HistoryContentItem } from '@/types';

export async function getContent(contentId: string): Promise<GeneratedContent | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('generated_contents')
    .select('*')
    .eq('id', contentId)
    .single();

  return data as GeneratedContent | null;
}

export async function getUserContents(userId: string): Promise<GeneratedContent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('generated_contents')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  return (data || []) as GeneratedContent[];
}

function diffDays(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)));
}

function computeReviewAssessment(item: {
  progress_status: 'not_started' | 'in_progress' | 'completed' | null;
  quiz_score: number | null;
  days_since_created: number;
  days_since_last_study: number | null;
  low_score_attempts: number;
  understanding_rating: number | null;
}) {
  const factors: string[] = [];
  let score = 0;

  if (item.quiz_score !== null) {
    if (item.quiz_score < 50) {
      score += 35;
      factors.push(`퀴즈 점수 ${item.quiz_score}점(+35)`);
    } else if (item.quiz_score < 70) {
      score += 25;
      factors.push(`퀴즈 점수 ${item.quiz_score}점(+25)`);
    } else if (item.quiz_score < 85) {
      score += 10;
      factors.push(`퀴즈 점수 ${item.quiz_score}점(+10)`);
    }
  }

  if (item.low_score_attempts > 1) {
    const attemptPenalty = Math.min(20, (item.low_score_attempts - 1) * 8);
    score += attemptPenalty;
    factors.push(`반복 오답 ${item.low_score_attempts}회(+${attemptPenalty})`);
  }

  if (item.progress_status === 'in_progress' && item.days_since_last_study !== null) {
    const stallPenalty = Math.min(30, item.days_since_last_study * 6);
    score += stallPenalty;
    factors.push(`학습 중단 ${item.days_since_last_study}일(+${stallPenalty})`);
  } else if (item.progress_status === 'completed' && item.days_since_last_study !== null) {
    const reviewPenalty = Math.min(28, Math.max(0, item.days_since_last_study - 2) * 4);
    if (reviewPenalty > 0) {
      score += reviewPenalty;
      factors.push(`완료 후 경과 ${item.days_since_last_study}일(+${reviewPenalty})`);
    }
  } else if (!item.progress_status || item.progress_status === 'not_started') {
    const untouchedPenalty = Math.min(25, Math.max(0, item.days_since_created - 2) * 3);
    if (untouchedPenalty > 0) {
      score += untouchedPenalty;
      factors.push(`미학습 경과 ${item.days_since_created}일(+${untouchedPenalty})`);
    }
  }

  if (typeof item.understanding_rating === 'number') {
    if (item.understanding_rating <= 2) {
      score += 20;
      factors.push(`자기 이해도 ${item.understanding_rating}/5(+20)`);
    } else if (item.understanding_rating === 3) {
      score += 8;
      factors.push('자기 이해도 3/5(+8)');
    }
  }

  score = Math.min(100, Math.max(0, Math.round(score)));
  const review_level: 'urgent' | 'soon' | 'normal' = score >= 70 ? 'urgent' : score >= 40 ? 'soon' : 'normal';
  const needs_review = score >= 40;
  const review_reason = needs_review
    ? `복습 점수 ${score}점 · ${factors.slice(0, 2).join(', ')}`
    : null;

  return {
    review_score: score,
    review_level,
    needs_review,
    review_reason,
    review_factors: factors,
  };
}

export async function getUserHistoryContents(userId: string): Promise<HistoryContentItem[]> {
  const supabase = await createClient();
  const now = new Date();

  const { data: contents } = await supabase
    .from('generated_contents')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  const contentRows = (contents || []) as GeneratedContent[];
  if (contentRows.length === 0) return [];

  const ids = contentRows.map((c) => c.id);
  const { data: progressRows } = await supabase
    .from('learning_progress')
    .select('content_id, status, quiz_score, updated_at')
    .eq('user_id', userId)
    .in('content_id', ids)
    .order('updated_at', { ascending: false });

  const byContent = new Map<string, {
    status: 'not_started' | 'in_progress' | 'completed';
    quiz_score: number | null;
    updated_at: string;
    low_score_attempts: number;
  }>();

  for (const row of progressRows || []) {
    const contentId = row.content_id as string | null;
    if (!contentId) continue;

    const existing = byContent.get(contentId);
    const quizScore = typeof row.quiz_score === 'number' ? row.quiz_score : null;
    if (!existing) {
      byContent.set(contentId, {
        status: row.status as 'not_started' | 'in_progress' | 'completed',
        quiz_score: quizScore,
        updated_at: String(row.updated_at),
        low_score_attempts: quizScore !== null && quizScore < 70 ? 1 : 0,
      });
      continue;
    }

    if (quizScore !== null && quizScore < 70) {
      existing.low_score_attempts += 1;
    }
  }

  let latestFeedbackByContent = new Map<string, { understanding_rating: number | null }>();
  const { data: feedbackRows, error: feedbackError } = await supabase
    .from('learning_feedback')
    .select('content_id, understanding_rating, created_at')
    .eq('user_id', userId)
    .in('content_id', ids)
    .order('created_at', { ascending: false });

  if (!feedbackError && feedbackRows) {
    latestFeedbackByContent = new Map<string, { understanding_rating: number | null }>();
    for (const row of feedbackRows) {
      const contentId = row.content_id as string | null;
      if (!contentId || latestFeedbackByContent.has(contentId)) continue;
      latestFeedbackByContent.set(contentId, {
        understanding_rating: typeof row.understanding_rating === 'number' ? row.understanding_rating : null,
      });
    }
  }

  return contentRows.map((content) => {
    const progress = byContent.get(content.id);
    const feedback = latestFeedbackByContent.get(content.id);
    const createdAt = new Date(content.created_at);
    const daysSinceCreated = diffDays(createdAt, now);
    const lastStudyAt = progress?.updated_at || null;
    const daysSinceLastStudy = lastStudyAt ? diffDays(new Date(lastStudyAt), now) : null;
    const review = computeReviewAssessment({
      progress_status: progress?.status || null,
      quiz_score: progress?.quiz_score ?? null,
      days_since_created: daysSinceCreated,
      days_since_last_study: daysSinceLastStudy,
      low_score_attempts: progress?.low_score_attempts || 0,
      understanding_rating: feedback?.understanding_rating ?? null,
    });

    return {
      ...content,
      progress_status: progress?.status || null,
      quiz_score: progress?.quiz_score ?? null,
      last_studied_at: lastStudyAt,
      needs_review: review.needs_review,
      review_reason: review.review_reason,
      review_score: review.review_score,
      review_level: review.review_level,
      review_factors: review.review_factors,
      days_since_created: daysSinceCreated,
    };
  });
}

export async function getHistoryContent(contentId: string, userId: string): Promise<HistoryContentItem | null> {
  const rows = await getUserHistoryContents(userId);
  return rows.find((row) => row.id === contentId) || null;
}

export async function getCourses(): Promise<Course[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('courses')
    .select('*')
    .order('order');

  return (data || []) as Course[];
}

export async function getCourseTopics(courseId: string): Promise<Topic[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('topics')
    .select('*')
    .eq('course_id', courseId)
    .order('order');

  return (data || []) as Topic[];
}

export async function getTopicById(topicId: string): Promise<Topic | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('topics')
    .select('*')
    .eq('id', topicId)
    .single();

  return data as Topic | null;
}

export async function getTopicContent(topicId: string, userId?: string): Promise<GeneratedContent | null> {
  const supabase = await createClient();
  
  // 1. topic에 연결된 content_id 확인
  const { data: topic } = await supabase
    .from('topics')
    .select('content_id, title')
    .eq('id', topicId)
    .single();

  if (topic?.content_id) {
    const { data: content } = await supabase
      .from('generated_contents')
      .select('*')
      .eq('id', topic.content_id)
      .single();
    if (content) return content as GeneratedContent;
  }

  // 2. fallback: 같은 사용자가 같은 주제로 생성한 콘텐츠 검색
  if (userId && topic?.title) {
    const { data: fallback } = await supabase
      .from('generated_contents')
      .select('*')
      .eq('user_id', userId)
      .eq('topic', topic.title)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
    
    if (fallback) return fallback as GeneratedContent;
  }

  return null;
}
