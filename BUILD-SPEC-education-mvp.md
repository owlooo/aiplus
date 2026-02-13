# 교육 플랫폼 MVP 빌드 스펙 — 통합 지시문
  
> **방향:** 생성기가 아니라 **교육 사이트**. 경로·진도·다음 추천이 보이는 학습 플랫폼 MVP.

---

## 1. 제품 정의

### 1.1 한 줄
**“사용자 수준·배경에 맞춘, 순서 있는 코딩 학습 + AI 콘텐츠 생성.”**

### 1.2 정체성
- **교육 플랫폼** (학습 사이트). “한 번 던져주는 생성기”가 아님.
- 학습 경로·진도·“다음에 할 것” 추천이 반드시 보여야 함.
- 맞춤형 = (1) 설명 방식(비유/톤) + (2) 난이도 + (3) 순서(경로) + (4) 복습/다음 단계.

### 1.3 MVP 범위 (포함)
- 온보딩(목표·배경·관심 언어·레벨)
- 대시보드: “오늘 할 일” 1개 이상, 남은 생성 횟수, 최근 학습
- 학습 경로: 최소 1개 코스(토픽 순서 고정)
- 학습 세션: 콘텐츠 보기 → 퀴즈 → 결과 → 진도 저장
- 다음 추천: 규칙 기반(코스 다음 토픽, 완료/미완료 기반)
- 콘텐츠 생성: 주제·언어·난이도·대상 입력 → AI 생성 → 저장·학습에 편입
- 생성·RAG·가드레일·추천은 **전부 client 레이어 경유** (나중에 FastAPI 교체 가능)

### 1.4 MVP 범위 (미포함)
- 결제·구독·크레딧 (추후 추가)
- Cron(일일 리셋 등) — 필요 시 나중에
- 모델 기반 추천·품질 스코어링 (2단계)

---

## 2. 기술 스택

| 구분 | 선택 |
|------|------|
| 프레임워크 | Next.js 16 (App Router), React 19, TypeScript |
| DB·인증 | Supabase (PostgreSQL + Auth) |
| 스타일 | Tailwind CSS |
| AI | Vercel AI SDK + Claude(또는 OpenAI). **모든 AI 호출은 `src/lib/ai/client` 한 겹으로만** |
| 배포 | Vercel |

---

## 3. 폴더 구조 (새 프로젝트 기준)

```
프로젝트 루트/
  src/
    app/
      (auth)/
        login/
        register/
        layout.tsx
      (marketing)/
        page.tsx          # 랜딩
        pricing/
        layout.tsx
      (protected)/
        layout.tsx        # 로그인 필수, 공통 헤더/네비
        dashboard/        # 대시보드 (오늘 할 일, 진도, 빠른 시작)
        onboarding/       # 최초 1회: 목표·배경·관심 언어
        learn/            # 학습
          page.tsx        # 경로 목록 또는 “이어하기”
          [topicId]/      # 토픽별 학습 세션 (콘텐츠 + 퀴즈)
        generate/         # 콘텐츠 생성 (직접 주제 입력)
        history/          # 생성/학습 기록
          [id]/
        settings/
      api/
        auth/callback/
        ai/stream/        # 스트리밍 필요 시
    actions/
      auth.ts
      progress.ts         # 진도 저장·조회
      recommend.ts        # 다음 추천 (규칙)
      generate.ts         # 생성 요청 → client 호출 → DB 저장
      content.ts          # 콘텐츠 조회 등
    components/
      layout/
      features/
        onboarding/
        dashboard/
        learn/
        generate/
        history/
      ui/
    lib/
      ai/
        client.ts         # ★ 진입점: generateContent, searchRelevantDocs, validateContent, getRecommendations
        impl/
          local.ts        # 1단계 구현
          remote.ts       # 2단계용 스텁 (FastAPI 호출)
        schemas.ts
        prompts.ts
      supabase/
        client.ts
        server.ts
    hooks/
    types/
  supabase/
    migrations/
  .env.example
  package.json
  next.config.ts
  tsconfig.json
```

---

## 4. AI 레이어 (필수 규칙)

### 4.1 원칙
- **actions / API route / 컴포넌트**는 `impl/local`, `impl/remote`를 **직접 import 하지 않음**.
- **오직 `@/lib/ai/client`** 만 import 해서 다음 함수만 사용한다.

### 4.2 client.ts 에 넣을 함수

| 함수 | 입력 | 출력 | 1단계 구현 |
|------|------|------|------------|
| `generateContent(params)` | `GenerateContentInput` (language, topic, difficulty, targetAudience) | `{ success, data?: GeneratedContent, error? }` | local: 프롬프트 + generateObject → 반환 |
| `searchRelevantDocs(params)` | `{ query, language?, topK? }` | `{ chunks: { text, source }[] }` | local: `{ chunks: [] }` 스텁 |
| `validateContent(params)` | `{ content, type: 'generated'\|'user' }` | `{ ok: boolean, reason? }` | local: `{ ok: true }` 스텁 |
| `getRecommendations(params)` | `{ userId, limit? }` | `{ items: { contentId, reason }[] }` | local: 규칙(예: “다음 토픽 1개”) 또는 `{ items: [] }` |

- **전환:** `process.env.AI_GENERATE_IMPL === 'remote'` 이면 `impl/remote`의 해당 함수 호출, 아니면 `impl/local`.
- **타입:** `GenerateContentInput`, `GeneratedContent`는 `lib/ai/schemas.ts`에 정의하고 client는 여기서만 import.

### 4.3 impl/local.ts
- `localGenerate`: createContentPrompt + generateObject(또는 streamObject), 결과를 client 약속한 형태로 반환. 에러는 `{ success: false, error: string }`.
- RAG/가드레일/추천: 위 표대로 스텁 또는 간단한 규칙.

### 4.4 impl/remote.ts
- 각 함수에서 `fetch(process.env.FASTAPI_URL + '/api/...')` 호출. 2단계 전까지는 스텁(실패 시 error 반환만 해도 됨).

---

## 5. 데이터 모델 (Supabase, 최소)

- **profiles**  
  - id(uuid, auth.users 연동), email, name, plan(기본값 'free'), daily_generations_remaining, daily_reset_at, created_at, updated_at.
- **learner_profiles** (또는 profiles에 컬럼 추가)  
  - user_id, onboarding_completed, goal(목표), interests(관심 언어 배열), level(추정 레벨).
- **courses** (또는 curriculum)  
  - id, slug, name, description, order. (예: python-basics, 1단계 코스 1개만 있어도 됨.)
- **topics** (또는 course_topics)  
  - id, course_id, slug, title, order, content_id(연결). (고정 순서 경로.)
- **generated_contents** (또는 contents)  
  - id, user_id, language, topic, difficulty, target_audience, title, content(json 또는 text), code_examples, quiz(json), created_at.
- **learning_progress** (또는 user_progress)  
  - user_id, topic_id(또는 content_id), status(not_started | in_progress | completed), completed_at, quiz_score(선택).

필수는 **profiles, learner_profiles(또는 확장), contents, progress, (경로용) courses + topics** 수준.

---

## 6. 핵심 플로우 (구현 순서 권장)

1. **설정**  
   - Next + Supabase 연동, Auth(이메일/비밀번호), `.env.example` (NEXT_PUBLIC_SUPABASE_*, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, AI_GENERATE_IMPL, FASTAPI_URL).
2. **AI 레이어**  
   - `lib/ai/schemas.ts`(GenerateContentInput, GeneratedContent), `prompts.ts`, `client.ts`, `impl/local.ts`, `impl/remote.ts` 스텁. `generateContent`만 실제 동작하게.
3. **인증**  
   - (auth)/login, register, Supabase Auth callback. (protected) layout에서 로그인 여부 체크 후 리다이렉트.
4. **온보딩**  
   - (protected)/onboarding: 목표·배경·관심 언어 입력 → learner_profiles 저장 → onboarding_completed 플래그. 완료 시 dashboard로.
5. **대시보드**  
   - 오늘 할 일 1개: `getRecommendations(userId)` 또는 “진도 상 다음 topic” 규칙으로 1개 표시. 남은 생성 횟수(또는 플레이스홀더), “콘텐츠 생성하기” “이어하기” 버튼.
6. **학습 경로**  
   - learn: 코스/토픽 목록 또는 “다음 권장” 1개. learn/[topicId]: 해당 토픽 콘텐츠 표시 + 퀴즈(있으면) → 제출 시 progress 업데이트.
7. **생성**  
   - generate: 폼(언어, 토픽, 난이도, 대상) → actions/generate에서 `generateContent`(client) 호출 → DB 저장 → 결과 표시 또는 history로 이동.
8. **기록**  
   - history: 생성/학습 목록, [id]: 상세. (필요 시 “다음 권장” 버튼.)

---

## 7. UI/UX 최소 요구

- 대시보드에 **“오늘 할 일” 또는 “다음 권장”** 1개는 반드시 노출.
- 생성 결과 화면에 **“이 콘텐츠는 ○○(대상) 맞춤 설명”** 한 줄 표시.
- 네비: 대시보드, 학습(learn), 생성(generate), 기록(history), 설정(settings).
- 반응형·접근성: 포커스·버튼·폼 라벨 정리.

---

## 8. 환경 변수 (.env.example)

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# AI
ANTHROPIC_API_KEY=

# AI 구현체: local(기본) | remote(FastAPI)
AI_GENERATE_IMPL=local
# FASTAPI_URL=http://localhost:8000
```

---

## 9. 금지·주의

- AI 호출을 **client를 거치지 않고** actions/API에서 직접 하지 않는다.
- impl/local, impl/remote를 **호출부에서 직접 import 하지 않는다.**
- 기존 타입(GenerateContentInput, GeneratedContent)을 **client와 다른 곳에서 중복 정의하지 않는다.**
- MVP에서 결제·Cron은 제외해도 됨. 진도·추천은 규칙 기반으로 먼저 구현.

---

## 10. 바이브 코딩에 넣을 한 블록 (복사용)

아래를 그대로 지시문에 붙여 넣어도 된다.

```
[프로젝트] 교육 플랫폼 MVP. Next.js 16, React 19, TypeScript, Supabase, Vercel AI SDK. 완전 새 폴더에서 시작.

[정체성] 학습 사이트. 경로·진도·"다음에 할 것" 추천이 보여야 함. 생성기만이 아님.

[스택] Next 16(App Router), Supabase(Auth+PostgreSQL), Tailwind. AI는 전부 src/lib/ai/client 한 겹으로만 호출. client는 generateContent, searchRelevantDocs, validateContent, getRecommendations 제공. env로 AI_GENERATE_IMPL=local|remote, remote일 때 impl/remote(FastAPI) 호출.

[폴더] app/(auth), (marketing), (protected)/dashboard, onboarding, learn, learn/[topicId], generate, history, settings. actions/, lib/ai/client.ts, impl/local.ts, impl/remote.ts(stub). lib/supabase.

[데이터] profiles, learner_profiles(온보딩·목표·관심언어), courses, topics(경로), generated_contents, learning_progress. 진도·추천은 규칙 기반.

[플로우] 1) Supabase+Auth 2) AI 레이어(client+impl/local, generateContent 동작) 3) 로그인/가입 4) 온보딩 → learner_profiles 5) 대시보드: 오늘 할 일 1개(getRecommendations 또는 다음 토픽 규칙), 생성/이어하기 6) learn: 경로·토픽, learn/[topicId]: 콘텐츠+퀴즈→진도 저장 7) generate: 폼→client.generateContent→저장 8) history 목록/상세.

[금지] actions/컴포넌트에서 impl 직접 import. AI 호출은 반드시 client 경유. MVP에서 결제/Cron 제외.
```

---

## 11. 커리큘럼 품질 개선 플랜 (진행 중)

1. 입력 확장
- 커리큘럼 생성 시 목표/레벨 외에 배경, 관심 기술(언어), 약점/강점을 함께 반영.

2. 프롬프트 강화
- 토픽 설명에 학습 내용 + 실습/산출물 + 완료 기준을 강제.
- 추상적/중복 토픽을 금지하고, 실습/프로젝트 토픽 최소 개수 조건 추가.

3. 생성 후 품질 보정
- 중복 토픽 제거, 시간값 정규화, 최소 토픽 수 보장, 실습 토픽 누락 시 자동 보완.

4. 진단 신뢰도 개선
- 스키마 불일치 시 폴백 파싱/정규화로 실패율을 낮추고, 최소 문항 수를 보장.

---

## 12. UX 개선 반영 (진행 중)

1. 기록 메뉴 재설계
- 단순 목록이 아닌 "복습 허브"로 전환: 복습 필요 콘텐츠, 검색/필터, 즉시 재생성 액션 제공.

2. 교수법 설정 UX
- 설정 페이지에서 기본 교수법을 지정하고 저장.
- 온보딩 마지막 단계에서 기본 교수법을 먼저 선택하도록 하여 초기 진입 UX를 개선.
- 콘텐츠 생성/커리큘럼 생성 화면에서는 기본값으로 자동 반영되며, 필요 시 즉시 변경 가능.

3. 커리큘럼 연속성 강화
- 커리큘럼 생성 시 선택한 교수법을 저장하고, 이후 토픽 콘텐츠 생성 단계까지 일관 적용.

4. 콘텐츠 표시 안정성 개선
- 수동 HTML 치환 렌더링을 공통 Markdown 렌더러로 통일해 표현 일관성/안전성을 높임.

---

*문서 버전: 1.0 | 교육 플랫폼 MVP 통합 빌드 스펙.*
