import { google } from '@ai-sdk/google';
import { streamText, UIMessage, convertToModelMessages } from 'ai';
import { createClient } from '@/lib/supabase/server';
import { buildManagerSystemPrompt, buildTutorSystemPrompt } from '@/lib/ai/chat-prompts';

function getCurriculumDay(startDateValue: string | null, totalDays: number): number {
  if (!startDateValue) return 1;
  const startDate = new Date(`${startDateValue}T00:00:00`);
  const now = new Date();
  const elapsedDays = Math.max(0, Math.floor((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)));
  return Math.min(Math.max(1, elapsedDays + 1), Math.max(1, totalDays));
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const body = await req.json();
  const messages: UIMessage[] = body.messages || [];
  const chatType: 'manager' | 'tutor' = body.chatType || 'manager';
  const contextId: string | undefined = body.contextId;
  const context: Record<string, unknown> = body.context || {};

  // 시스템 프롬프트 생성
  let systemPrompt: string;

  if (chatType === 'manager') {
    const managerContext = await getManagerContext(supabase, user.id);
    systemPrompt = buildManagerSystemPrompt(managerContext);
  } else {
    systemPrompt = buildTutorSystemPrompt(context);
  }

  const result = streamText({
    model: google('gemini-3-flash-preview'),
    system: systemPrompt,
    messages: await convertToModelMessages(messages),
  });

  // 마지막 유저 메시지 DB 저장 (비동기)
  const lastUserMsg = messages.filter(m => m.role === 'user').pop();
  if (lastUserMsg) {
    const textPart = lastUserMsg.parts?.find((p: { type: string }) => p.type === 'text') as { type: 'text'; text: string } | undefined;
    if (textPart) {
      supabase.from('chat_messages').insert({
        user_id: user.id,
        chat_type: chatType,
        context_id: contextId || null,
        role: 'user',
        content: textPart.text,
      }).then(() => {});
    }
  }

  // assistant 응답도 저장
  result.text.then((text) => {
    if (text) {
      supabase.from('chat_messages').insert({
        user_id: user.id,
        chat_type: chatType,
        context_id: contextId || null,
        role: 'assistant',
        content: text,
      }).then(() => {});
    }
  });

  return result.toUIMessageStreamResponse();
}

async function getManagerContext(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('name')
    .eq('id', userId)
    .single();

  const { data: learner } = await supabase
    .from('learner_profiles')
    .select('goal, level, interests')
    .eq('user_id', userId)
    .single();

  const { data: curriculums } = await supabase
    .from('user_curriculums')
    .select('id, title, goal, status, total_days, start_date, assessed_level')
    .eq('user_id', userId)
    .in('status', ['active', 'paused']);

  const curriculumStats = [];
  if (curriculums) {
    for (const c of curriculums) {
      const { data: items } = await supabase
        .from('curriculum_items')
        .select('status, day_number')
        .eq('curriculum_id', c.id);

      const completed = items?.filter(i => i.status === 'completed').length || 0;
      const total = items?.length || 0;
      const currentDay = getCurriculumDay(c.start_date ?? null, c.total_days || 1);

      curriculumStats.push({
        title: c.title,
        goal: c.goal,
        status: c.status,
        completed,
        total,
        currentDay,
        totalDays: c.total_days,
      });
    }
  }

  const { data: recentCompleted } = await supabase
    .from('curriculum_items')
    .select('title, completed_at')
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(5);

  return {
    userName: profile?.name || '학습자',
    goal: learner?.goal || '',
    level: learner?.level || 'beginner',
    interests: learner?.interests || [],
    curriculumStats,
    recentCompleted: recentCompleted || [],
  };
}
