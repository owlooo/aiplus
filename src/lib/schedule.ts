/**
 * 알고리즘 기반 일정 배분 — AI 호출 없이 토픽을 일별로 균등 배분
 */

interface TopicInput {
  title: string;
  estimated_minutes: number;
}

interface ScheduleItem {
  topic_index: number;
  day_number: number;
  order_in_day: number;
}

export interface AlgorithmScheduleResult {
  schedule: ScheduleItem[];
  totalDays: number;
  dailyBreakdown: {
    day: number;
    topics: string[];
    estimated_minutes: number;
  }[];
}

/**
 * 하루 학습 시간(분)을 기준으로 토픽을 일별로 배분
 * - 토픽 순서 유지
 * - 하루 목표 시간의 130%까지는 같은 날에 포함 (애매하게 넘기지 않기 위해)
 * - 최소 1개 토픽은 반드시 하루에 배정
 */
export function calculateSchedule(
  topics: TopicInput[],
  dailyMinutes: number
): AlgorithmScheduleResult {
  const schedule: ScheduleItem[] = [];
  const dailyBreakdown: AlgorithmScheduleResult['dailyBreakdown'] = [];

  let currentDay = 1;
  let currentDayMinutes = 0;
  let orderInDay = 1;
  let currentDayTopics: string[] = [];

  const threshold = dailyMinutes * 1.3; // 130%까지 허용

  for (let i = 0; i < topics.length; i++) {
    const topic = topics[i];

    // 현재 날에 이미 토픽이 있고, 추가하면 임계값을 넘는 경우 → 다음 날로
    if (currentDayMinutes > 0 && currentDayMinutes + topic.estimated_minutes > threshold) {
      // 현재 날 마무리
      dailyBreakdown.push({
        day: currentDay,
        topics: [...currentDayTopics],
        estimated_minutes: currentDayMinutes,
      });

      currentDay++;
      currentDayMinutes = 0;
      orderInDay = 1;
      currentDayTopics = [];
    }

    schedule.push({
      topic_index: i,
      day_number: currentDay,
      order_in_day: orderInDay,
    });

    currentDayMinutes += topic.estimated_minutes;
    currentDayTopics.push(topic.title);
    orderInDay++;
  }

  // 마지막 날 마무리
  if (currentDayTopics.length > 0) {
    dailyBreakdown.push({
      day: currentDay,
      topics: currentDayTopics,
      estimated_minutes: currentDayMinutes,
    });
  }

  return {
    schedule,
    totalDays: currentDay,
    dailyBreakdown,
  };
}
