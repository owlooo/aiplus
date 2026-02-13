'use server';

import { createClient } from '@/lib/supabase/server';

interface PipelineMetric {
  pipeline: string;
  total: number;
  success: number;
  failed: number;
  failureRate: number;
  avgLatencyMs: number;
}

interface ErrorMetric {
  errorCode: string;
  count: number;
}

interface RecommendationMetric {
  surface: string;
  impressions: number;
  clicks: number;
  starts: number;
  completes: number;
  clickThroughRate: number;
  completionRate: number;
}

export interface AIOpsMetrics {
  days: number;
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  failureRate: number;
  avgLatencyMs: number;
  pipelines: PipelineMetric[];
  errorCodes: ErrorMetric[];
  recommendation: {
    totalEvents: number;
    bySurface: RecommendationMetric[];
  };
  assessment: {
    totalAttempts: number;
    avgScore: number;
    wrongOnlyAttempts: number;
    variantAttempts: number;
  };
}

function toPercent(value: number): number {
  return Math.round(value * 1000) / 10;
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, n) => sum + n, 0) / values.length);
}

function emptyMetrics(days: number): AIOpsMetrics {
  return {
    days,
    totalRuns: 0,
    successRuns: 0,
    failedRuns: 0,
    failureRate: 0,
    avgLatencyMs: 0,
    pipelines: [],
    errorCodes: [],
    recommendation: {
      totalEvents: 0,
      bySurface: [],
    },
    assessment: {
      totalAttempts: 0,
      avgScore: 0,
      wrongOnlyAttempts: 0,
      variantAttempts: 0,
    },
  };
}

export async function getAIOpsMetrics(days = 7): Promise<AIOpsMetrics> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return emptyMetrics(days);

  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: logs, error: logsError }, { data: recommendationEvents, error: recommendationError }, { data: attempts, error: attemptsError }] = await Promise.all([
    supabase
      .from('ai_generation_logs')
      .select('pipeline, status, error_code, latency_ms, created_at')
      .eq('user_id', user.id)
      .gte('created_at', from),
    supabase
      .from('recommendation_events')
      .select('surface, action_type, created_at')
      .eq('user_id', user.id)
      .gte('created_at', from),
    supabase
      .from('assessment_attempts')
      .select('attempt_type, score, created_at')
      .eq('user_id', user.id)
      .gte('created_at', from),
  ]);

  const logRows = logsError ? [] : (logs || []);
  const recommendationRows = recommendationError ? [] : (recommendationEvents || []);
  const attemptRows = attemptsError ? [] : (attempts || []);

  const totalRuns = logRows.length;
  const successRuns = logRows.filter((row) => row.status === 'success').length;
  const failedRuns = logRows.filter((row) => row.status === 'failed').length;
  const latencies = logRows
    .map((row) => Number(row.latency_ms))
    .filter((value) => Number.isFinite(value) && value >= 0);

  const pipelineMap = new Map<string, {
    total: number;
    success: number;
    failed: number;
    latencies: number[];
  }>();

  for (const row of logRows) {
    const key = String(row.pipeline || 'unknown');
    const existing = pipelineMap.get(key) || { total: 0, success: 0, failed: 0, latencies: [] };
    existing.total += 1;
    if (row.status === 'success') existing.success += 1;
    if (row.status === 'failed') existing.failed += 1;
    const latency = Number(row.latency_ms);
    if (Number.isFinite(latency) && latency >= 0) existing.latencies.push(latency);
    pipelineMap.set(key, existing);
  }

  const pipelines: PipelineMetric[] = Array.from(pipelineMap.entries())
    .map(([pipeline, metric]) => ({
      pipeline,
      total: metric.total,
      success: metric.success,
      failed: metric.failed,
      failureRate: metric.total > 0 ? toPercent(metric.failed / metric.total) : 0,
      avgLatencyMs: avg(metric.latencies),
    }))
    .sort((a, b) => b.total - a.total);

  const errorMap = new Map<string, number>();
  for (const row of logRows) {
    if (row.status !== 'failed') continue;
    const code = String(row.error_code || 'unknown');
    errorMap.set(code, (errorMap.get(code) || 0) + 1);
  }
  const errorCodes: ErrorMetric[] = Array.from(errorMap.entries())
    .map(([errorCode, count]) => ({ errorCode, count }))
    .sort((a, b) => b.count - a.count);

  const recommendationMap = new Map<string, {
    impressions: number;
    clicks: number;
    starts: number;
    completes: number;
  }>();
  for (const row of recommendationRows) {
    const surface = String(row.surface || 'unknown');
    const actionType = String(row.action_type || '');
    const existing = recommendationMap.get(surface) || {
      impressions: 0,
      clicks: 0,
      starts: 0,
      completes: 0,
    };
    if (actionType === 'impression') existing.impressions += 1;
    if (actionType === 'click') existing.clicks += 1;
    if (actionType === 'start') existing.starts += 1;
    if (actionType === 'complete') existing.completes += 1;
    recommendationMap.set(surface, existing);
  }

  const bySurface: RecommendationMetric[] = Array.from(recommendationMap.entries())
    .map(([surface, metric]) => ({
      surface,
      impressions: metric.impressions,
      clicks: metric.clicks,
      starts: metric.starts,
      completes: metric.completes,
      clickThroughRate: metric.impressions > 0 ? toPercent(metric.clicks / metric.impressions) : 0,
      completionRate: metric.starts > 0 ? toPercent(metric.completes / metric.starts) : 0,
    }))
    .sort((a, b) => (b.impressions + b.clicks) - (a.impressions + a.clicks));

  const avgScore = avg(
    attemptRows
      .map((row) => Number(row.score))
      .filter((value) => Number.isFinite(value))
  );

  const wrongOnlyAttempts = attemptRows.filter((row) => row.attempt_type === 'wrong_only').length;
  const variantAttempts = attemptRows.filter((row) => row.attempt_type === 'variant').length;

  return {
    days,
    totalRuns,
    successRuns,
    failedRuns,
    failureRate: totalRuns > 0 ? toPercent(failedRuns / totalRuns) : 0,
    avgLatencyMs: avg(latencies),
    pipelines,
    errorCodes,
    recommendation: {
      totalEvents: recommendationRows.length,
      bySurface,
    },
    assessment: {
      totalAttempts: attemptRows.length,
      avgScore,
      wrongOnlyAttempts,
      variantAttempts,
    },
  };
}
