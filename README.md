# AI+ Education MVP

Next.js + Supabase 기반 맞춤형 학습/커리큘럼 서비스입니다.

## 1) 로컬 실행

```bash
npm ci
cp .env.example .env
npm run dev
```

브라우저에서 `http://localhost:3000` 접속.

## 2) 필수 환경변수

`.env.example` 기준:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`
- `AI_GENERATE_IMPL` (`local` 또는 `remote`)
- `FASTAPI_URL` (`AI_GENERATE_IMPL=remote`일 때)

## 3) Vercel 배포

이 프로젝트는 `vercel.json`이 포함되어 있어 바로 배포 가능합니다.

### 대시보드(권장)

1. Vercel에서 Git 리포지토리 Import
2. Framework: `Next.js` 확인
3. Environment Variables에 위 필수 값 등록
4. Deploy

### CLI 배포

```bash
# 최초 1회 프로젝트 연결 + 환경변수 pull
npm run vercel:pull

# Vercel 환경 기준으로 빌드
npm run vercel:build

# Preview 배포
npm run vercel:deploy

# Production 배포
npm run vercel:deploy:prod
```

## 4) Supabase 마이그레이션

배포 전에 최신 마이그레이션이 반영되어야 합니다.

- `supabase/migrations/006_teaching_method.sql`
- `supabase/migrations/007_learning_preferences.sql`
- `supabase/migrations/008_personalization_feedback.sql`
- `supabase/migrations/009_ai_generation_logs.sql`

사용 중인 Supabase 워크플로우에 맞게 SQL 적용 또는 CLI 마이그레이션 실행 후 배포하세요.

## 5) GitHub Actions 자동 배포 (main -> production)

`main` 브랜치에 push하면 Vercel production 배포가 자동 실행됩니다.

- 워크플로우 파일: `.github/workflows/vercel-production.yml`

GitHub Repository Secrets에 아래 3개를 추가하세요.

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

값 확인 방법:

1. `vercel login`
2. 프로젝트 루트에서 `vercel link`
3. 생성되는 `.vercel/project.json`에서 `orgId`, `projectId` 확인
4. 토큰은 Vercel 계정 Settings > Tokens에서 발급
