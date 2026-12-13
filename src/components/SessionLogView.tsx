import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import {
  CircuitId,
  COMPOUND_PRESETS,
  DEFAULT_SUBJECTS,
  StudySession,
  TireCompound,
} from '../types/study';
import { CIRCUIT_LIST, CIRCUITS } from '../utils/circuits';
import {
  estimateRaceMetricsForMinutes,
  formatDurationJa,
  validateSessionInput,
} from '../utils/studyStats';

interface SessionLogViewProps {
  sessions: StudySession[];
  onAddManualSession: (session: Omit<StudySession, 'id' | 'ownerId'>) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

function formatDateTimeJa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}/${day} ${h}:${min}`;
}

export const SessionLogView: React.FC<SessionLogViewProps> = ({
  sessions,
  onAddManualSession,
  onDeleteSession,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [circuitFilter, setCircuitFilter] = useState<string>('all');

  // Manual Log Modal state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [manualSubject, setManualSubject] = useState<string>(DEFAULT_SUBJECTS[0]);
  const [manualMemo, setManualMemo] = useState<string>('');
  const [manualDuration, setManualDuration] = useState<number>(30);
  const [manualCircuit, setManualCircuit] = useState<CircuitId>('suzuka');
  const [manualCompound, setManualCompound] = useState<TireCompound>('soft');
  const [manualRating, setManualRating] = useState<number>(4);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const uniqueSubjects = useMemo(() => {
    const set = new Set<string>(DEFAULT_SUBJECTS);
    sessions.forEach((s) => set.add(s.subject));
    return Array.from(set);
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...sessions]
      .sort((a, b) => b.startedAtIso.localeCompare(a.startedAtIso))
      .filter((s) => {
        if (subjectFilter !== 'all' && s.subject !== subjectFilter) return false;
        if (circuitFilter !== 'all' && s.circuit !== circuitFilter) return false;
        if (q) {
          const hay = `${s.subject} ${s.memo} ${CIRCUITS[s.circuit].nameJa}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [sessions, searchQuery, subjectFilter, circuitFilter]);

  const filteredTotalMinutes = useMemo(
    () => filteredSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
    [filteredSessions]
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const validation = validateSessionInput({
      subject: manualSubject,
      memo: manualMemo,
      durationMinutes: manualDuration,
      rating: manualRating,
      circuit: manualCircuit,
      compound: manualCompound,
    });

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const est = estimateRaceMetricsForMinutes(
        manualCircuit,
        validation.sanitized.durationMinutes
      );
      await onAddManualSession({
        subject: validation.sanitized.subject,
        memo: validation.sanitized.memo,
        circuit: manualCircuit,
        compound: manualCompound,
        durationMinutes: validation.sanitized.durationMinutes,
        laps: est.laps,
        distanceKm: est.distanceKm,
        rating: validation.sanitized.rating,
        status: 'completed',
        startedAtIso: new Date().toISOString(),
      });
      setShowAddModal(false);
      setManualMemo('');
      setManualDuration(30);
    } catch {
      setFormError('記録の追加に失敗しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            走行ログ・勉強履歴
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            これまでの集中スティント一覧。画面外で行った学習も手動で記録できます。
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#E10600] hover:bg-[#C70500] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>手動で記録を追加</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[#131720] border border-white/10 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="メモ・科目・サーキットを検索"
              aria-label="走行ログを検索"
              className="w-full pl-9 pr-3 py-2 bg-[#0B0D12] border border-white/10 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="科目で絞り込み"
            className="px-3 py-2 bg-[#0B0D12] border border-white/10 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-white/30 cursor-pointer"
          >
            <option value="all">すべての科目</option>
            {uniqueSubjects.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>

          <select
            value={circuitFilter}
            onChange={(e) => setCircuitFilter(e.target.value)}
            aria-label="サーキットで絞り込み"
            className="px-3 py-2 bg-[#0B0D12] border border-white/10 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-white/30 cursor-pointer"
          >
            <option value="all">すべてのサーキット</option>
            {CIRCUIT_LIST.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameJa}
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
          表示 {filteredSessions.length} 件 · 合計 {formatDurationJa(filteredTotalMinutes)}
        </div>
      </div>

      {/* High-Density Session Table */}
      <section
        aria-label="走行ログテーブル"
        className="bg-[#131720] border border-white/10 rounded-xl overflow-hidden"
      >
        {filteredSessions.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm text-slate-300">
              条件に一致する走行記録がありません。
            </p>
            <p className="text-xs text-slate-500">
              検索条件をクリアするか、新しい学習記録を追加してください。
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {(searchQuery || subjectFilter !== 'all' || circuitFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSubjectFilter('all');
                    setCircuitFilter('all');
                  }}
                  className="px-3.5 py-2 bg-[#1A202C] hover:bg-[#232B3B] text-xs font-medium text-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  絞り込みを解除
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="px-3.5 py-2 bg-[#E10600] hover:bg-[#C70500] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
              >
                手動で記録を追加
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-[#0F131C] text-[11px] font-medium text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">日時</th>
                  <th className="py-3 px-4 whitespace-nowrap">科目</th>
                  <th className="py-3 px-4">学習メモ</th>
                  <th className="py-3 px-4 whitespace-nowrap">サーキット</th>
                  <th className="py-3 px-4 whitespace-nowrap">タイヤ</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">集中時間</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">走行距離</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">評価</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-sm">
                {filteredSessions.map((session) => {
                  const preset = COMPOUND_PRESETS[session.compound];
                  const deleteLabel = `「${session.memo || session.subject}」の記録を削除`;
                  return (
                    <tr
                      key={session.id}
                      className="hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-400 whitespace-nowrap">
                        {formatDateTimeJa(session.startedAtIso)}
                      </td>
                      <td className="py-3 px-4 font-medium text-white whitespace-nowrap">
                        {session.subject}
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs truncate">
                        {session.memo || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {CIRCUITS[session.circuit].nameJa}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono whitespace-nowrap">
                        <span
                          className="font-bold mr-1.5"
                          style={{ color: preset.color }}
                        >
                          {preset.shortCode}
                        </span>
                        <span className="text-slate-300">{preset.label}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                        {session.durationMinutes}分
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                        {session.distanceKm.toFixed(1)} km · {session.laps}L
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-amber-400 whitespace-nowrap">
                        {session.rating} / 5
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void onDeleteSession(session.id)}
                          aria-label={deleteLabel}
                          className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Manual Log Creation Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-log-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleManualSubmit}
            className="w-full max-w-md bg-[#131720] border border-white/15 rounded-xl p-6 space-y-4"
          >
            <h2 id="manual-log-title" className="text-lg font-bold text-white">
              手動で走行記録を追加
            </h2>

            {formError && (
              <div
                role="alert"
                className="px-3 py-2 bg-rose-950/50 border border-rose-500/40 rounded-lg text-xs text-rose-200"
              >
                {formError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="manual-subject"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  科目
                </label>
                <input
                  id="manual-subject"
                  type="text"
                  list="subject-presets-list"
                  required
                  maxLength={40}
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white focus:outline-none focus:border-[#E10600]"
                />
                <datalist id="subject-presets-list">
                  {DEFAULT_SUBJECTS.map((subj) => (
                    <option key={subj} value={subj} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="manual-memo"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  学習メモ
                </label>
                <input
                  id="manual-memo"
                  type="text"
                  maxLength={200}
                  value={manualMemo}
                  onChange={(e) => setManualMemo(e.target.value)}
                  placeholder="例：英単語 100語、過去問演習"
                  className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="manual-duration"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    集中時間（分）
                  </label>
                  <input
                    id="manual-duration"
                    type="number"
                    min={1}
                    max={600}
                    required
                    value={manualDuration}
                    onChange={(e) => setManualDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#E10600]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="manual-circuit"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    サーキット
                  </label>
                  <select
                    id="manual-circuit"
                    value={manualCircuit}
                    onChange={(e) => setManualCircuit(e.target.value as CircuitId)}
                    className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white focus:outline-none focus:border-white/30"
                  >
                    {CIRCUIT_LIST.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nameJa}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="manual-compound"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    タイヤプリセット
                  </label>
                  <select
                    id="manual-compound"
                    value={manualCompound}
                    onChange={(e) => setManualCompound(e.target.value as TireCompound)}
                    className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white focus:outline-none focus:border-white/30"
                  >
                    <option value="soft">SOFT (25m)</option>
                    <option value="medium">MEDIUM (50m)</option>
                    <option value="hard">HARD (90m)</option>
                    <option value="custom">CUSTOM</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="manual-rating"
                    className="block text-xs font-medium text-slate-300 mb-1"
                  >
                    集中度（1〜5）
                  </label>
                  <select
                    id="manual-rating"
                    value={manualRating}
                    onChange={(e) => setManualRating(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg font-mono text-sm text-white focus:outline-none focus:border-white/30"
                  >
                    {[5, 4, 3, 2, 1].map((v) => (
                      <option key={v} value={v}>
                        {v} / 5
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#1A202C] rounded-lg transition-colors cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#E10600] hover:bg-[#C70500] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? '追加中...' : '記録を追加'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
