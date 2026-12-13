import {
  CircuitId,
  StudyGoal,
  StudySession,
  TireCompound,
  UserPreferences,
} from '../types/study';
import { CIRCUITS } from './circuits';

export interface DailySeriesPoint {
  dateKey: string; // YYYY-MM-DD
  label: string; // e.g. 12/06 (日)
  shortLabel: string; // e.g. 月
  minutes: number;
  distanceKm: number;
  sessionsCount: number;
}

export interface SubjectSummary {
  subject: string;
  minutes: number;
  sessions: number;
  sharePercent: number;
}

export interface CircuitMastery {
  circuit: CircuitId;
  nameJa: string;
  minutes: number;
  laps: number;
  distanceKm: number;
}

export function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationJa(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}分`;
  if (mins === 0) return `${hours}時間`;
  return `${hours}時間${mins}分`;
}

export function toLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    return `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, '0')}-${String(
      fallback.getDate()
    ).padStart(2, '0')}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeTodayMinutes(
  sessions: StudySession[],
  referenceDate: Date = new Date()
): number {
  const todayKey = toLocalDateKey(referenceDate);
  return sessions.reduce((sum, s) => {
    if (toLocalDateKey(s.startedAtIso) === todayKey) {
      return sum + s.durationMinutes;
    }
    return sum;
  }, 0);
}

/**
 * Counts consecutive study days ending today (or yesterday if today has no session yet).
 */
export function computeStudyStreak(
  sessions: StudySession[],
  referenceDate: Date = new Date()
): number {
  if (sessions.length === 0) return 0;
  const activeDates = new Set(sessions.map((s) => toLocalDateKey(s.startedAtIso)));

  const cursor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  // If no session logged today yet, check if yesterday kept the streak alive
  if (!activeDates.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDates.has(toLocalDateKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDates.has(toLocalDateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function buildLast7DaysSeries(
  sessions: StudySession[],
  referenceDate: Date = new Date()
): DailySeriesPoint[] {
  const map = new Map<string, { minutes: number; distanceKm: number; count: number }>();
  for (const s of sessions) {
    const key = toLocalDateKey(s.startedAtIso);
    const existing = map.get(key) ?? { minutes: 0, distanceKm: 0, count: 0 };
    existing.minutes += s.durationMinutes;
    existing.distanceKm += s.distanceKm;
    existing.count += 1;
    map.set(key, existing);
  }

  const series: DailySeriesPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - offset
    );
    const key = toLocalDateKey(d);
    const found = map.get(key);
    const weekday = WEEKDAYS_JA[d.getDay()];
    series.push({
      dateKey: key,
      label: `${d.getMonth() + 1}/${d.getDate()} (${weekday})`,
      shortLabel: offset === 0 ? '今日' : `${d.getMonth() + 1}/${d.getDate()}`,
      minutes: found ? Math.round(found.minutes) : 0,
      distanceKm: found ? Number(found.distanceKm.toFixed(1)) : 0,
      sessionsCount: found ? found.count : 0,
    });
  }
  return series;
}

export function computeSubjectBreakdown(sessions: StudySession[]): SubjectSummary[] {
  const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  if (totalMinutes === 0) return [];

  const acc = new Map<string, { minutes: number; sessions: number }>();
  for (const s of sessions) {
    const prev = acc.get(s.subject) ?? { minutes: 0, sessions: 0 };
    prev.minutes += s.durationMinutes;
    prev.sessions += 1;
    acc.set(s.subject, prev);
  }

  return Array.from(acc.entries())
    .map(([subject, data]) => ({
      subject,
      minutes: data.minutes,
      sessions: data.sessions,
      sharePercent: Math.round((data.minutes / totalMinutes) * 100),
    }))
    .sort((a, b) => b.minutes - a.minutes);
}

export function computeCircuitMastery(sessions: StudySession[]): CircuitMastery[] {
  const circuitIds: CircuitId[] = ['suzuka', 'monza', 'monaco', 'silverstone'];
  return circuitIds.map((id) => {
    const filtered = sessions.filter((s) => s.circuit === id);
    return {
      circuit: id,
      nameJa: CIRCUITS[id].nameJa,
      minutes: filtered.reduce((sum, s) => sum + s.durationMinutes, 0),
      laps: filtered.reduce((sum, s) => sum + s.laps, 0),
      distanceKm: Number(
        filtered.reduce((sum, s) => sum + s.distanceKm, 0).toFixed(1)
      ),
    };
  });
}

export function computeGoalProgress(
  goal: StudyGoal,
  sessions: StudySession[]
): { loggedMinutes: number; totalMinutes: number; percent: number; remainingMinutes: number } {
  const loggedMinutes = sessions
    .filter((s) => s.subject === goal.subject)
    .reduce((sum, s) => sum + s.durationMinutes, 0);
  const totalMinutes = goal.completedMinutes + loggedMinutes;
  const percent =
    goal.targetMinutes > 0
      ? Math.min(100, Math.round((totalMinutes / goal.targetMinutes) * 100))
      : 0;
  const remainingMinutes = Math.max(0, goal.targetMinutes - totalMinutes);
  return { loggedMinutes, totalMinutes, percent, remainingMinutes };
}

/**
 * Estimates simulated laps & km for manual session entries without live timer.
 */
export function estimateRaceMetricsForMinutes(
  circuitId: CircuitId,
  durationMinutes: number
): { laps: number; distanceKm: number } {
  const circuit = CIRCUITS[circuitId];
  const laps = Math.max(1, Math.round((durationMinutes * 60) / circuit.baseLapSeconds));
  const distanceKm = Number((laps * circuit.lengthKm).toFixed(1));
  return { laps, distanceKm };
}

/**
 * Validates & sanitizes outgoing StudySession payloads to match firebase-blueprint.json bounds.
 */
export function validateSessionInput(input: {
  subject: string;
  memo: string;
  durationMinutes: number;
  rating: number;
  circuit: CircuitId;
  compound: TireCompound;
}): { ok: true; sanitized: { subject: string; memo: string; durationMinutes: number; rating: number } } | { ok: false; error: string } {
  const subject = input.subject.trim().slice(0, 40);
  const memo = input.memo.trim().slice(0, 200);
  if (subject.length === 0) {
    return { ok: false, error: '科目を入力または選択してください。' };
  }
  if (!Number.isFinite(input.durationMinutes) || input.durationMinutes < 1 || input.durationMinutes > 600) {
    return { ok: false, error: '集中時間は1〜600分の範囲で入力してください。' };
  }
  if (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5) {
    return { ok: false, error: '集中度評価は1〜5の範囲で選択してください。' };
  }
  return {
    ok: true,
    sanitized: {
      subject,
      memo,
      durationMinutes: Math.round(input.durationMinutes),
      rating: Math.round(input.rating),
    },
  };
}

export function validateGoalInput(input: {
  title: string;
  subject: string;
  targetHours: number;
}): { ok: true; sanitized: { title: string; subject: string; targetMinutes: number } } | { ok: false; error: string } {
  const title = input.title.trim().slice(0, 80);
  const subject = input.subject.trim().slice(0, 40);
  const targetMinutes = Math.round(input.targetHours * 60);

  if (title.length === 0) {
    return { ok: false, error: '目標タイトルを入力してください。' };
  }
  if (subject.length === 0) {
    return { ok: false, error: '対象科目を選択してください。' };
  }
  if (!Number.isFinite(targetMinutes) || targetMinutes < 30 || targetMinutes > 60000) {
    return { ok: false, error: '目標時間は0.5時間〜1000時間の範囲で指定してください。' };
  }
  return {
    ok: true,
    sanitized: { title, subject, targetMinutes },
  };
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: 'ドライバー',
  dailyGoalMinutes: 120,
  preferredCircuit: 'suzuka',
  preferredCompound: 'soft',
};

/**
 * Deterministic initial seed records relative to today so charts, streaks, and logs
 * feel alive out-of-the-box for first-time guests (can be edited/deleted freely).
 */
export function createInitialSeedData(referenceDate: Date = new Date()): {
  sessions: StudySession[];
  goals: StudyGoal[];
} {
  const makeIso = (daysAgo: number, hour: number, minute: number) => {
    const d = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - daysAgo,
      hour,
      minute,
      0
    );
    return d.toISOString();
  };

  const sessions: StudySession[] = [
    {
      id: 'seed-session-1',
      ownerId: 'local-guest',
      subject: '数学',
      memo: '微分積分の応用問題セット（過去問3年分）',
      circuit: 'suzuka',
      compound: 'medium',
      durationMinutes: 50,
      laps: 71,
      distanceKm: 412.3,
      rating: 5,
      status: 'completed',
      startedAtIso: makeIso(0, 9, 30),
    },
    {
      id: 'seed-session-2',
      ownerId: 'local-guest',
      subject: '英語',
      memo: 'TOEIC Part 7 長文リーディング精読',
      circuit: 'monza',
      compound: 'soft',
      durationMinutes: 25,
      laps: 42,
      distanceKm: 243.3,
      rating: 4,
      status: 'completed',
      startedAtIso: makeIso(1, 20, 15),
    },
    {
      id: 'seed-session-3',
      ownerId: 'local-guest',
      subject: 'プログラミング',
      memo: 'TypeScript アルゴリズム演習＆型設計',
      circuit: 'silverstone',
      compound: 'medium',
      durationMinutes: 50,
      laps: 75,
      distanceKm: 441.8,
      rating: 5,
      status: 'completed',
      startedAtIso: makeIso(1, 14, 0),
    },
    {
      id: 'seed-session-4',
      ownerId: 'local-guest',
      subject: '資格試験',
      memo: 'ネットワーク基礎・セキュリティ分野の暗記',
      circuit: 'monaco',
      compound: 'soft',
      durationMinutes: 25,
      laps: 33,
      distanceKm: 110.1,
      rating: 4,
      status: 'completed',
      startedAtIso: makeIso(2, 21, 0),
    },
    {
      id: 'seed-session-5',
      ownerId: 'local-guest',
      subject: '数学',
      memo: '線形代数 固有値と対角化の証明演習',
      circuit: 'suzuka',
      compound: 'hard',
      durationMinutes: 90,
      laps: 128,
      distanceKm: 743.3,
      rating: 5,
      status: 'completed',
      startedAtIso: makeIso(3, 16, 20),
    },
    {
      id: 'seed-session-6',
      ownerId: 'local-guest',
      subject: '英語',
      memo: 'リスニングシャドーイング 30分集中',
      circuit: 'monza',
      compound: 'custom',
      durationMinutes: 35,
      laps: 58,
      distanceKm: 336.0,
      rating: 4,
      status: 'completed',
      startedAtIso: makeIso(4, 19, 10),
    },
  ];

  const goals: StudyGoal[] = [
    {
      id: 'seed-goal-1',
      ownerId: 'local-guest',
      title: '微積・線形代数 演習マスター',
      subject: '数学',
      targetMinutes: 1200, // 20h
      completedMinutes: 420,
      status: 'active',
    },
    {
      id: 'seed-goal-2',
      ownerId: 'local-guest',
      title: 'TOEIC 800点突破 リーディング強化',
      subject: '英語',
      targetMinutes: 900, // 15h
      completedMinutes: 300,
      status: 'active',
    },
    {
      id: 'seed-goal-3',
      ownerId: 'local-guest',
      title: 'アルゴリズム＆設計 実践100問',
      subject: 'プログラミング',
      targetMinutes: 1500, // 25h
      completedMinutes: 540,
      status: 'active',
    },
  ];

  return { sessions, goals };
}
