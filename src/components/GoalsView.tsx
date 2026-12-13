import React, { useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import {
  DEFAULT_SUBJECTS,
  StudyGoal,
  StudySession,
} from '../types/study';
import {
  computeGoalProgress,
  formatDurationJa,
  validateGoalInput,
} from '../utils/studyStats';

interface GoalsViewProps {
  dailyGoalMinutes: number;
  todayMinutes: number;
  goals: StudyGoal[];
  sessions: StudySession[];
  onUpdateDailyGoal: (minutes: number) => Promise<void>;
  onCreateGoal: (goal: { title: string; subject: string; targetMinutes: number }) => Promise<void>;
  onCompleteGoal: (goalId: string, completedMinutes: number) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
}

export const GoalsView: React.FC<GoalsViewProps> = ({
  dailyGoalMinutes,
  todayMinutes,
  goals,
  sessions,
  onUpdateDailyGoal,
  onCreateGoal,
  onCompleteGoal,
  onDeleteGoal,
}) => {
  const [draftDailyGoal, setDraftDailyGoal] = useState<number>(dailyGoalMinutes);
  const [dailySavedNotice, setDailySavedNotice] = useState<boolean>(false);

  const [title, setTitle] = useState<string>('');
  const [subject, setSubject] = useState<string>(DEFAULT_SUBJECTS[0]);
  const [targetHours, setTargetHours] = useState<number>(20);
  const [goalError, setGoalError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState<boolean>(false);

  const handleSaveDailyGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const clamped = Math.max(15, Math.min(720, Math.round(draftDailyGoal || 120)));
    setDraftDailyGoal(clamped);
    await onUpdateDailyGoal(clamped);
    setDailySavedNotice(true);
    window.setTimeout(() => setDailySavedNotice(false), 2500);
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setGoalError(null);
    const validation = validateGoalInput({ title, subject, targetHours });
    if (!validation.ok) {
      setGoalError(validation.error);
      return;
    }

    setIsAdding(true);
    try {
      await onCreateGoal(validation.sanitized);
      setTitle('');
      setTargetHours(20);
    } catch {
      setGoalError('目標の作成に失敗しました。');
    } finally {
      setIsAdding(false);
    }
  };

  const todayPct = Math.min(
    100,
    Math.round((todayMinutes / Math.max(1, dailyGoalMinutes)) * 100)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          シーズン目標・進捗管理
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          1日の目標ペースと科目別チャンピオンシップ目標を設定すると、走行ログと自動で連動します。
        </p>
      </div>

      {/* Top Row: Daily Goal Target & Add New Goal Form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Pace Goal */}
        <section
          aria-label="1日の集中目標設定"
          className="bg-[#131720] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">
              1日の目標集中ペース
            </h2>
            <p className="text-xs text-slate-400">
              走行モニターのペースメーカー目標およびテレメトリーの破線ラインに反映されます。
            </p>
          </div>

          <form onSubmit={handleSaveDailyGoal} className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="daily-goal-input" className="text-xs text-slate-300">
                  目標時間（分 / 日）
                </label>
                <span className="font-mono tabular-nums text-sm font-bold text-white">
                  {formatDurationJa(draftDailyGoal)}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={15}
                  max={480}
                  step={15}
                  value={Math.min(480, draftDailyGoal)}
                  onChange={(e) => setDraftDailyGoal(Number(e.target.value))}
                  aria-label="1日の目標時間スライダー"
                  className="flex-1 accent-[#E10600]"
                />
                <input
                  id="daily-goal-input"
                  type="number"
                  min={15}
                  max={720}
                  value={draftDailyGoal}
                  onChange={(e) => setDraftDailyGoal(Number(e.target.value))}
                  className="w-24 px-3 py-1.5 bg-[#0B0D12] border border-white/15 rounded-lg text-right font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#E10600]"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
              <div className="text-xs font-mono tabular-nums text-slate-400">
                本日の進捗: {formatDurationJa(todayMinutes)}（{todayPct}%）
              </div>
              <button
                type="submit"
                className="px-4 py-2 bg-[#1E2430] hover:bg-[#2A3244] border border-white/15 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {dailySavedNotice ? '更新しました' : '目標を更新'}
              </button>
            </div>
          </form>
        </section>

        {/* Create Season Subject Goal */}
        <section
          aria-label="新しい科目目標を追加"
          className="bg-[#131720] border border-white/10 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-white">
              新しいシーズン目標を追加
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              指定した科目の走行記録が自動的に目標の進捗に加算されます。
            </p>
          </div>

          {goalError && (
            <div
              role="alert"
              className="px-3 py-2 bg-rose-950/50 border border-rose-500/40 rounded-lg text-xs text-rose-200"
            >
              {goalError}
            </div>
          )}

          <form onSubmit={handleAddGoal} className="space-y-3">
            <div>
              <label
                htmlFor="goal-title-input"
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                目標タイトル
              </label>
              <input
                id="goal-title-input"
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例：TOEIC 850点突破、基本情報技術者 合格"
                className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="goal-subject-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  対象科目
                </label>
                <input
                  id="goal-subject-input"
                  type="text"
                  list="goal-subject-presets"
                  maxLength={40}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white focus:outline-none focus:border-white/30"
                />
                <datalist id="goal-subject-presets">
                  {DEFAULT_SUBJECTS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="goal-hours-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  目標時間（時間）
                </label>
                <input
                  id="goal-hours-input"
                  type="number"
                  min={0.5}
                  max={1000}
                  step={0.5}
                  value={targetHours}
                  onChange={(e) => setTargetHours(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#E10600]"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isAdding}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#E10600] hover:bg-[#C70500] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{isAdding ? '追加中...' : '目標を追加'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Season Goals List */}
      <section
        aria-label="設定済みのシーズン目標一覧"
        className="bg-[#131720] border border-white/10 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">シーズン目標一覧</h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            全 {goals.length} 件
          </span>
        </div>

        {goals.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-400">
            まだシーズン目標がありません。上のフォームから科目ごとの目標を追加しましょう。
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {goals.map((goal) => {
              const prog = computeGoalProgress(goal, sessions);
              const isDone = goal.status === 'completed' || prog.percent >= 100;
              return (
                <div
                  key={goal.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-base font-semibold text-white truncate">
                        {goal.title}
                      </h3>
                      <span className="text-xs text-slate-400">
                        {goal.subject}
                        <span aria-hidden="true" className="mx-1.5">
                          ·
                        </span>
                        <span className={isDone ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                          {isDone ? '目標達成' : '進行中'}
                        </span>
                      </span>
                    </div>

                    <div className="w-full h-2 bg-[#1E2430] rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone ? 'bg-emerald-500' : 'bg-[#E10600]'
                        }`}
                        style={{ width: `${Math.max(2, prog.percent)}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-400">
                      <span>
                        実績 {formatDurationJa(prog.totalMinutes)} / 目標{' '}
                        {formatDurationJa(goal.targetMinutes)}（{prog.percent}%）
                      </span>
                      <span>
                        {prog.remainingMinutes > 0
                          ? `残り ${formatDurationJa(prog.remainingMinutes)}`
                          : 'チェッカー到達'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {goal.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => void onCompleteGoal(goal.id, prog.totalMinutes)}
                        aria-label={`「${goal.title}」を達成済みにする`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1A202C] hover:bg-[#252E40] border border-white/10 text-xs font-medium text-emerald-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>達成済みにする</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void onDeleteGoal(goal.id)}
                      aria-label={`「${goal.title}」を削除`}
                      className="p-2 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
