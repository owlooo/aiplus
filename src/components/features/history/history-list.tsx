'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Clock, ArrowRight, FileText, AlertTriangle, Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { HistoryContentItem } from '@/types';
import { getTeachingMethodLabel, TEACHING_METHOD_OPTIONS } from '@/lib/ai/teaching-methods';

interface HistoryListProps {
  contents: HistoryContentItem[];
}

const difficultyLabels: Record<string, string> = {
  beginner: '초급',
  intermediate: '중급',
  advanced: '고급',
};

const progressLabels: Record<string, string> = {
  not_started: '미시작',
  in_progress: '학습 중',
  completed: '완료',
};

function buildGenerateLink(item: HistoryContentItem): string {
  const params = new URLSearchParams();
  params.set('language', item.language);
  params.set('topic', item.topic);
  params.set('difficulty', item.difficulty);
  params.set('targetAudience', item.target_audience || '프로그래밍 학습자');
  params.set('teachingMethod', item.teaching_method || 'socratic');
  return `/generate?${params.toString()}`;
}

export function HistoryList({ contents }: HistoryListProps) {
  const [query, setQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [reviewOnly, setReviewOnly] = useState(false);

  const languageOptions = useMemo(() => {
    const values = Array.from(new Set(contents.map((item) => item.language)));
    return [{ value: 'all', label: '모든 언어' }, ...values.map((v) => ({ value: v, label: v }))];
  }, [contents]);

  const difficultyOptions = [
    { value: 'all', label: '모든 난이도' },
    { value: 'beginner', label: '초급' },
    { value: 'intermediate', label: '중급' },
    { value: 'advanced', label: '고급' },
  ];

  const methodOptions = [
    { value: 'all', label: '모든 교육법' },
    ...TEACHING_METHOD_OPTIONS,
  ];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contents.filter((item) => {
      const matchesQuery = q.length === 0 || `${item.title} ${item.topic} ${item.target_audience}`.toLowerCase().includes(q);
      const matchesLanguage = languageFilter === 'all' || item.language === languageFilter;
      const matchesDifficulty = difficultyFilter === 'all' || item.difficulty === difficultyFilter;
      const matchesMethod = methodFilter === 'all' || item.teaching_method === methodFilter;
      const matchesReview = !reviewOnly || item.needs_review;
      return matchesQuery && matchesLanguage && matchesDifficulty && matchesMethod && matchesReview;
    });
  }, [contents, difficultyFilter, languageFilter, methodFilter, query, reviewOnly]);

  const reviewItems = useMemo(
    () => contents.filter((item) => item.needs_review).sort((a, b) => b.review_score - a.review_score).slice(0, 5),
    [contents]
  );

  const startedCount = contents.filter((item) => item.progress_status && item.progress_status !== 'not_started').length;
  const completedCount = contents.filter((item) => item.progress_status === 'completed').length;

  if (contents.length === 0) {
    return (
      <div className="px-4 md:px-8 py-12 text-center">
        <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h2 className="text-xl font-semibold">아직 기록이 없습니다</h2>
        <p className="text-muted-foreground mt-2">
          첫 콘텐츠를 만들어 학습 기록을 시작하세요.
        </p>
        <Link
          href="/generate"
          className="inline-flex items-center gap-1 text-primary font-medium mt-4 hover:underline"
        >
          콘텐츠 생성하러 가기 <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-8 py-6 max-w-5xl">
      <div className="mb-6">
        <h2 className="text-xl font-bold">학습 기록 & 복습 허브</h2>
        <p className="text-muted-foreground text-sm mt-1">
          다시 봐야 할 콘텐츠를 먼저 확인하고, 바로 복습하거나 재생성하세요.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <Card>
          <CardContent>
            <p className="text-2xl font-bold">{contents.length}</p>
            <p className="text-xs text-muted-foreground">누적 생성 콘텐츠</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold text-warning">{reviewItems.length}</p>
            <p className="text-xs text-muted-foreground">복습 필요 콘텐츠</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold">{completedCount}/{startedCount || 0}</p>
            <p className="text-xs text-muted-foreground">완료/시작한 학습</p>
          </CardContent>
        </Card>
      </div>

      {reviewItems.length > 0 && (
        <Card className="mb-6 border-warning/30">
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning" />
              <CardTitle className="text-base">지금 복습하면 좋은 콘텐츠</CardTitle>
            </div>
            <CardDescription>
              점수가 낮거나 오랫동안 다시 보지 않은 콘텐츠를 모아두었습니다.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {reviewItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-warning/5 border border-warning/20">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{item.title}</p>
                    <p className="text-xs text-muted-foreground mt-1 truncate">
                      {item.review_reason} {item.review_score > 0 ? `(총 ${item.review_score}점)` : ''}
                    </p>
                  </div>
                  <Link href={`/history/${item.id}`}>
                    <Button size="sm">복습하기</Button>
                  </Link>
                </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="mb-6">
        <CardContent className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              id="history-search"
              placeholder="제목, 주제, 대상 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Select id="history-language" options={languageOptions} value={languageFilter} onChange={(e) => setLanguageFilter(e.target.value)} />
            <Select id="history-difficulty" options={difficultyOptions} value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value)} />
            <Select id="history-method" options={methodOptions} value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} />
            <Button variant={reviewOnly ? 'primary' : 'secondary'} onClick={() => setReviewOnly((prev) => !prev)}>
              복습 필요만 보기
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="text-sm text-muted-foreground">
              조건에 맞는 기록이 없습니다. 검색어나 필터를 조정해보세요.
            </CardContent>
          </Card>
        ) : (
          filtered.map((item) => (
            <Card key={item.id} className="mb-3">
              <CardContent>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{item.title}</p>
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <Badge variant="primary">{item.language}</Badge>
                      <Badge>{difficultyLabels[item.difficulty] || item.difficulty}</Badge>
                      {item.teaching_method && <Badge>{getTeachingMethodLabel(item.teaching_method)}</Badge>}
                      {item.progress_status && <Badge>{progressLabels[item.progress_status] || item.progress_status}</Badge>}
                      {item.quiz_score !== null && <Badge variant={item.quiz_score >= 70 ? 'success' : 'warning'}>{item.quiz_score}점</Badge>}
                      {item.needs_review && <Badge variant="warning">복습 {item.review_score}점</Badge>}
                    </div>
                    <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        생성: {new Date(item.created_at).toLocaleDateString('ko-KR')}
                      </span>
                      {item.last_studied_at && (
                        <span>마지막 학습: {new Date(item.last_studied_at).toLocaleDateString('ko-KR')}</span>
                      )}
                    </div>
                    {item.review_factors.length > 0 && (
                      <p className="text-xs text-muted-foreground mt-1 truncate">
                        근거: {item.review_factors.slice(0, 2).join(', ')}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <Link href={`/history/${item.id}`}>
                      <Button size="sm">상세 보기</Button>
                    </Link>
                    <Link href={buildGenerateLink(item)}>
                      <Button size="sm" variant="ghost">다시 생성</Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
