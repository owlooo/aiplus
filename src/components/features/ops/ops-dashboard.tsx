'use client';

import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import type { AIOpsMetrics } from '@/actions/analytics';

interface OpsDashboardProps {
  metrics: AIOpsMetrics;
}

function latencyLabel(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return '-';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function OpsDashboard({ metrics }: OpsDashboardProps) {
  return (
    <div className="px-4 md:px-8 py-6 max-w-6xl">
      <div className="mb-6">
        <h2 className="text-xl font-bold">AI 운영 지표</h2>
        <p className="text-sm text-muted-foreground mt-1">
          최근 {metrics.days}일 기준 생성 안정성, 추천 전환, 평가 재도전 흐름을 확인합니다.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Card>
          <CardContent>
            <p className="text-2xl font-bold">{metrics.totalRuns}</p>
            <p className="text-xs text-muted-foreground">총 AI 실행 수</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold">{metrics.failureRate}%</p>
            <p className="text-xs text-muted-foreground">실패율</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold">{latencyLabel(metrics.avgLatencyMs)}</p>
            <p className="text-xs text-muted-foreground">평균 지연</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold">{metrics.recommendation.totalEvents}</p>
            <p className="text-xs text-muted-foreground">추천 이벤트 수</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">파이프라인 안정성</CardTitle>
          </CardHeader>
          <CardContent>
            {metrics.pipelines.length === 0 ? (
              <p className="text-sm text-muted-foreground">수집된 데이터가 없습니다.</p>
            ) : (
              <div className="space-y-2">
                {metrics.pipelines.map((pipeline) => (
                  <div key={pipeline.pipeline} className="rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{pipeline.pipeline}</p>
                      <Badge variant={pipeline.failureRate >= 15 ? 'warning' : 'success'}>
                        실패율 {pipeline.failureRate}%
                      </Badge>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground flex flex-wrap gap-3">
                      <span>실행 {pipeline.total}</span>
                      <span>성공 {pipeline.success}</span>
                      <span>실패 {pipeline.failed}</span>
                      <span>평균 {latencyLabel(pipeline.avgLatencyMs)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">주요 실패 코드</CardTitle>
          </CardHeader>
          <CardContent>
            {metrics.errorCodes.length === 0 ? (
              <p className="text-sm text-muted-foreground">실패 로그가 없습니다.</p>
            ) : (
              <div className="space-y-2">
                {metrics.errorCodes.slice(0, 8).map((error) => (
                  <div key={error.errorCode} className="flex items-center justify-between text-sm rounded-lg border border-border px-3 py-2">
                    <span className="font-mono text-xs">{error.errorCode}</span>
                    <Badge variant="warning">{error.count}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">추천 전환 퍼널</CardTitle>
          </CardHeader>
          <CardContent>
            {metrics.recommendation.bySurface.length === 0 ? (
              <p className="text-sm text-muted-foreground">추천 이벤트가 없습니다.</p>
            ) : (
              <div className="space-y-2">
                {metrics.recommendation.bySurface.map((surface) => (
                  <div key={surface.surface} className="rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{surface.surface}</p>
                      <Badge>{surface.clickThroughRate}% CTR</Badge>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground flex flex-wrap gap-3">
                      <span>노출 {surface.impressions}</span>
                      <span>클릭 {surface.clicks}</span>
                      <span>시작 {surface.starts}</span>
                      <span>완료 {surface.completes}</span>
                      <span>완료율 {surface.completionRate}%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">평가 재도전 지표</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">총 평가 시도</p>
                <p className="text-xl font-semibold">{metrics.assessment.totalAttempts}</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">평균 점수</p>
                <p className="text-xl font-semibold">{metrics.assessment.avgScore}점</p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">오답 재도전 / 변형 문제 시도</p>
                <p className="text-sm font-medium">
                  {metrics.assessment.wrongOnlyAttempts}회 / {metrics.assessment.variantAttempts}회
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
