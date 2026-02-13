import Link from 'next/link';
import {
  BookOpen,
  Sparkles,
  Target,
  BarChart3,
  ArrowRight,
  Zap,
  Shield,
  Code2,
} from 'lucide-react';

export default function LandingPage() {
  return (
    <div>
      {/* Hero */}
      <section className="py-20 md:py-32">
        <div className="max-w-6xl mx-auto px-4 text-center">
          <div className="inline-flex items-center gap-2 bg-primary/10 text-primary text-sm font-medium px-4 py-1.5 rounded-full mb-6">
            <Sparkles className="w-4 h-4" />
            AI 기반 맞춤형 학습 플랫폼
          </div>
          <h1 className="text-4xl md:text-6xl font-bold leading-tight max-w-3xl mx-auto">
            당신의 수준에 맞춘
            <br />
            <span className="text-primary">코딩 학습 경험</span>
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground mt-6 max-w-2xl mx-auto">
            목표와 배경에 맞는 학습 경로, AI가 생성하는 맞춤 콘텐츠,
            체계적인 진도 관리로 효율적으로 코딩을 배우세요.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center mt-10">
            <Link
              href="/register"
              className="inline-flex items-center justify-center gap-2 bg-primary text-white px-8 py-3.5 rounded-xl text-base font-medium hover:bg-primary-dark transition-colors"
            >
              무료로 시작하기
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center justify-center gap-2 border border-border px-8 py-3.5 rounded-xl text-base font-medium hover:bg-muted transition-colors"
            >
              로그인
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 bg-muted/50">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold">왜 AI+ 인가요?</h2>
            <p className="text-muted-foreground mt-3 max-w-lg mx-auto">
              단순 생성기가 아닌, 체계적인 학습 플랫폼을 제공합니다.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-card border border-card-border rounded-2xl p-8">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5">
                <Target className="w-6 h-6 text-primary" />
              </div>
              <h3 className="text-lg font-semibold mb-2">맞춤형 학습 경로</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                목표, 배경, 관심 언어를 기반으로 개인화된 학습 경로를 제공합니다.
                순서대로 학습하며 체계적으로 실력을 키우세요.
              </p>
            </div>

            <div className="bg-card border border-card-border rounded-2xl p-8">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5">
                <Sparkles className="w-6 h-6 text-primary" />
              </div>
              <h3 className="text-lg font-semibold mb-2">AI 콘텐츠 생성</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                배우고 싶은 주제를 입력하면 AI가 설명, 코드 예제, 퀴즈를
                포함한 맞춤 콘텐츠를 즉시 생성합니다.
              </p>
            </div>

            <div className="bg-card border border-card-border rounded-2xl p-8">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5">
                <BarChart3 className="w-6 h-6 text-primary" />
              </div>
              <h3 className="text-lg font-semibold mb-2">진도 추적 & 추천</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                학습 진도를 자동으로 추적하고, 다음에 학습할 내용을
                추천해 꾸준히 학습할 수 있도록 도와줍니다.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold">어떻게 사용하나요?</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            {[
              { step: '1', icon: Shield, title: '회원가입', desc: '간편하게 가입하세요' },
              { step: '2', icon: BookOpen, title: '온보딩', desc: '목표와 관심사를 알려주세요' },
              { step: '3', icon: Code2, title: '학습', desc: '맞춤 경로를 따라 학습하세요' },
              { step: '4', icon: Zap, title: '성장', desc: '퀴즈로 실력을 확인하세요' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="text-center">
                  <div className="w-12 h-12 bg-primary text-white rounded-full flex items-center justify-center text-lg font-bold mx-auto mb-4">
                    {item.step}
                  </div>
                  <Icon className="w-8 h-8 text-primary mx-auto mb-3" />
                  <h3 className="font-semibold mb-1">{item.title}</h3>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 bg-primary/5">
        <div className="max-w-3xl mx-auto px-4 text-center">
          <h2 className="text-3xl font-bold mb-4">지금 시작하세요</h2>
          <p className="text-muted-foreground mb-8">
            무료로 가입하고 AI 기반 맞춤 학습을 경험하세요.
          </p>
          <Link
            href="/register"
            className="inline-flex items-center justify-center gap-2 bg-primary text-white px-8 py-3.5 rounded-xl text-base font-medium hover:bg-primary-dark transition-colors"
          >
            무료로 시작하기
            <ArrowRight className="w-5 h-5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
