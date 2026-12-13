import React, { useMemo, useState } from 'react';
import {
  StudySession,
  SUBJECT_COLORS,
} from '../types/study';
import {
  buildLast7DaysSeries,
  computeCircuitMastery,
  computeStudyStreak,
  computeSubjectBreakdown,
  computeTodayMinutes,
  formatDurationJa,
} from '../utils/studyStats';

interface TelemetryViewProps {
  sessions: StudySession[];
  dailyGoalMinutes: number;
  onStartSessionClick: () => void;
}

export const TelemetryView: React.FC<TelemetryViewProps> = ({
  sessions,
  dailyGoalMinutes,
  onStartSessionClick,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const todayMinutes = useMemo(() => computeTodayMinutes(sessions), [sessions]);
  const streakDays = useMemo(() => computeStudyStreak(sessions), [sessions]);
  const weeklySeries = useMemo(() => buildLast7DaysSeries(sessions), [sessions]);
  const subjectBreakdown = useMemo(() => computeSubjectBreakdown(sessions), [sessions]);
  const circuitMastery = useMemo(() => computeCircuitMastery(sessions), [sessions]);

  const totalDistanceKm = useMemo(
    () => Number(sessions.reduce((s, x) => s + x.distanceKm, 0).toFixed(1)),
    [sessions]
  );
  const totalLaps = useMemo(
    () => sessions.reduce((s, x) => s + x.laps, 0),
    [sessions]
  );
  const weeklyMinutes = useMemo(
    () => weeklySeries.reduce((s, d) => s + d.minutes, 0),
    [weeklySeries]
  );
  const weeklySessionsCount = useMemo(
    () => weeklySeries.reduce((s, d) => s + d.sessionsCount, 0),
    [weeklySeries]
  );

  const dailyGoalPct = Math.min(
    100,
    Math.round((todayMinutes / Math.max(1, dailyGoalMinutes)) * 100)
  );

  // Chart scale
  const chartMax = Math.max(
    dailyGoalMinutes,
    ...weeklySeries.map((d) => d.minutes),
    60
  );
  const chartH = 210;
  const chartW = 680;
  const padTop = 20;
  const padBottom = 34;
  const padLeft = 44;
  const padRight = 18;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const yForValue = (val: number) =>
    padTop + plotH - (Math.min(chartMax, val) / chartMax) * plotH;

  const goalY = yForValue(dailyGoalMinutes);
  const activeDay = hoveredIdx !== null ? weeklySeries[hoveredIdx] : weeklySeries[weeklySeries.length - 1];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            学習テレメトリー分析
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            日々の集中ペース、累計走行距離、科目別の学習配分を確認できます。
          </p>
        </div>
        <button
          type="button"
          onClick={onStartSessionClick}
          className="px-4 py-2 bg-[#E10600] hover:bg-[#C70500] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          走行モニターに戻る
        </button>
      </div>

      {/* 4-Column Full-Width KPI Strip */}
      <section
        aria-label="主要学習指標"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-[#131720] border border-white/10 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-white/10"
      >
        <div className="p-5 space-y-2">
          <div className="text-xs text-slate-400">今日の集中時間</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-white">
            {formatDurationJa(todayMinutes)}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            目標 {formatDurationJa(dailyGoalMinutes)} · 達成率 {dailyGoalPct}%
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="text-xs text-slate-400">累計走行距離</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-white">
            {totalDistanceKm.toLocaleString()}
            <span className="ml-1.5 text-xs font-normal text-slate-400">km</span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            累計 {totalLaps.toLocaleString()} ラップ · {sessions.length} セッション
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="text-xs text-slate-400">連続集中ストリーク</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-white">
            {streakDays}
            <span className="ml-1.5 text-xs font-normal text-slate-400">日連続</span>
          </div>
          <div className="text-xs text-slate-400">
            {streakDays >= 3 ? '好調なペースを維持中' : '毎日のスティントで記録更新'}
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="text-xs text-slate-400">直近7日間の合計</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-white">
            {formatDurationJa(weeklyMinutes)}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            {weeklySessionsCount} セッション完了
          </div>
        </div>
      </section>

      {/* Main Analytics Grid: 7-Day Pace Chart + Subject Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-6">
        {/* Weekly Focus SVG Chart */}
        <section
          aria-label="直近7日間の集中ペース"
          className="bg-[#131720] border border-white/10 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                直近7日間の集中ペース
              </h2>
              <div className="mt-0.5 text-xs text-slate-400 flex items-center gap-2">
                <span>バー: 日別集中時間</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400">破線: 1日目標 ({dailyGoalMinutes}分)</span>
              </div>
            </div>

            {activeDay && (
              <div className="text-right font-mono tabular-nums text-xs">
                <div className="text-slate-300 font-medium">{activeDay.label}</div>
                <div className="text-slate-400">
                  {activeDay.minutes}分 · {activeDay.distanceKm}km
                </div>
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-auto min-w-[420px]"
              role="img"
              aria-label="直近7日間の日別集中時間チャート"
            >
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const val = Math.round(chartMax * frac);
                const y = yForValue(val);
                return (
                  <g key={frac}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartW - padRight}
                      y2={y}
                      stroke="rgba(148, 163, 184, 0.12)"
                      strokeWidth={1}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {val}m
                    </text>
                  </g>
                );
              })}

              {/* Daily Goal Target Line */}
              <line
                x1={padLeft}
                y1={goalY}
                x2={chartW - padRight}
                y2={goalY}
                stroke="#EAB308"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />

              {/* Daily Bars */}
              {weeklySeries.map((day, idx) => {
                const slotW = plotW / weeklySeries.length;
                const barW = Math.min(44, slotW * 0.54);
                const x = padLeft + idx * slotW + (slotW - barW) / 2;
                const y = yForValue(day.minutes);
                const h = Math.max(2, padTop + plotH - y);
                const isSelected = hoveredIdx === idx || (hoveredIdx === null && idx === weeklySeries.length - 1);
                const hitGoal = day.minutes >= dailyGoalMinutes;

                return (
                  <g
                    key={day.dateKey}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={day.minutes > 0 ? y : padTop + plotH - 2}
                      width={barW}
                      height={day.minutes > 0 ? h : 2}
                      rx={3}
                      fill={
                        hitGoal
                          ? '#22C55E'
                          : isSelected
                            ? '#E10600'
                            : 'rgba(225, 6, 0, 0.55)'
                      }
                    />
                    {day.minutes > 0 && (
                      <text
                        x={x + barW / 2}
                        y={y - 6}
                        textAnchor="middle"
                        fill={isSelected ? '#FFFFFF' : '#CBD5E1'}
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {day.minutes}
                      </text>
                    )}
                    <text
                      x={x + barW / 2}
                      y={chartH - 12}
                      textAnchor="middle"
                      fill={isSelected ? '#FFFFFF' : '#94A3B8'}
                      fontSize="11"
                    >
                      {day.shortLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Subject Breakdown */}
        <section
          aria-label="科目別の学習配分"
          className="bg-[#131720] border border-white/10 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">科目別の学習配分</h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              計 {subjectBreakdown.length} 科目
            </span>
          </div>

          {subjectBreakdown.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              まだ走行データがありません。最初のスティントを記録すると科目配分が表示されます。
            </div>
          ) : (
            <div className="space-y-3.5">
              {subjectBreakdown.map((item) => {
                const barColor = SUBJECT_COLORS[item.subject] ?? '#38BDF8';
                return (
                  <div key={item.subject} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">{item.subject}</span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {formatDurationJa(item.minutes)} · {item.sharePercent}% ({item.sessions}回)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#1E2430] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, item.sharePercent)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Circuit Mastery Table */}
      <section
        aria-label="サーキット別走行実績"
        className="bg-[#131720] border border-white/10 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">サーキット別 走行実績</h2>
          <span className="text-xs text-slate-400">全4サーキット累計</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10">
          {circuitMastery.map((cm) => (
            <div key={cm.circuit} className="p-5 space-y-2">
              <div className="text-sm font-semibold text-white">{cm.nameJa}</div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-100">
                {cm.distanceKm.toLocaleString()}
                <span className="ml-1 text-xs font-normal text-slate-400">km</span>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-400">
                {formatDurationJa(cm.minutes)} · {cm.laps} ラップ
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
