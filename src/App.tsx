import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { LogIn, LogOut } from 'lucide-react';
import {
  AppTab,
  CircuitId,
  StudyGoal,
  StudySession,
  TireCompound,
  UserPreferences,
} from './types/study';
import {
  computeTodayMinutes,
  createInitialSeedData,
  DEFAULT_PREFERENCES,
} from './utils/studyStats';
import {
  completeStudyGoalCloud,
  createStudyGoalCloud,
  createStudySessionCloud,
  deleteStudyGoalCloud,
  deleteStudySessionCloud,
  ensureUserProfile,
  fetchUserGoalsCloud,
  fetchUserSessionsCloud,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  updateUserPreferencesCloud,
} from './services/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiveCockpitView } from './components/LiveCockpitView';
import { TelemetryView } from './components/TelemetryView';
import { SessionLogView } from './components/SessionLogView';
import { GoalsView } from './components/GoalsView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

const STORAGE_KEYS = {
  sessions: 'apex_pace_sessions_v1',
  goals: 'apex_pace_goals_v1',
  prefs: 'apex_pace_prefs_v1',
} as const;

function loadGuestData(): {
  sessions: StudySession[];
  goals: StudyGoal[];
  prefs: UserPreferences;
} {
  try {
    const rawSessions = window.localStorage.getItem(STORAGE_KEYS.sessions);
    const rawGoals = window.localStorage.getItem(STORAGE_KEYS.goals);
    const rawPrefs = window.localStorage.getItem(STORAGE_KEYS.prefs);

    if (rawSessions && rawGoals) {
      return {
        sessions: JSON.parse(rawSessions) as StudySession[],
        goals: JSON.parse(rawGoals) as StudyGoal[],
        prefs: rawPrefs
          ? ({ ...DEFAULT_PREFERENCES, ...(JSON.parse(rawPrefs) as Partial<UserPreferences>) })
          : DEFAULT_PREFERENCES,
      };
    }
  } catch {
    // Fallback to clean seed data if localStorage is unavailable or corrupt
  }

  const seed = createInitialSeedData();
  try {
    window.localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(seed.sessions));
    window.localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(seed.goals));
    window.localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(DEFAULT_PREFERENCES));
  } catch {
    // Ignore storage quota errors
  }

  return {
    sessions: seed.sessions,
    goals: seed.goals,
    prefs: DEFAULT_PREFERENCES,
  };
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'cockpit', label: '走行モニター' },
  { id: 'telemetry', label: 'テレメトリー' },
  { id: 'logs', label: '走行ログ' },
  { id: 'goals', label: 'シーズン目標' },
];

function ApexPaceApp() {
  const initialGuest = useMemo(() => loadGuestData(), []);

  const [activeTab, setActiveTab] = useState<AppTab>('cockpit');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<StudySession[]>(initialGuest.sessions);
  const [goals, setGoals] = useState<StudyGoal[]>(initialGuest.goals);
  const [prefs, setPrefs] = useState<UserPreferences>(initialGuest.prefs);
  const [cloudLoading, setCloudLoading] = useState<boolean>(false);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = subscribeAuth((firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Sync data from Firestore when authenticated, or restore guest data when signed out
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      const guest = loadGuestData();
      setSessions(guest.sessions);
      setGoals(guest.goals);
      setPrefs(guest.prefs);
      return;
    }

    let cancelled = false;
    setCloudLoading(true);
    setAuthError(null);

    const loadCloud = async () => {
      try {
        const profile = await ensureUserProfile(user);
        const [cloudSessions, cloudGoals] = await Promise.all([
          fetchUserSessionsCloud(user.uid),
          fetchUserGoalsCloud(user.uid),
        ]);
        if (cancelled) return;
        setPrefs(profile);
        setSessions(cloudSessions);
        setGoals(cloudGoals);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to sync cloud data:', err);
          setAuthError('クラウドデータの読み込みに失敗しました。ローカルモードで継続します。');
        }
      } finally {
        if (!cancelled) setCloudLoading(false);
      }
    };

    void loadCloud();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Persist guest changes to localStorage whenever not signed in
  const persistGuest = (
    nextSessions: StudySession[],
    nextGoals: StudyGoal[],
    nextPrefs: UserPreferences
  ) => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(nextSessions));
      window.localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(nextGoals));
      window.localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(nextPrefs));
    } catch {
      // Ignore storage errors
    }
  };

  const handleAuthAction = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (user) {
        await signOutUser();
      } else {
        await signInWithGoogle();
      }
    } catch (err) {
      console.error('Auth action error:', err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'この公開ドメインでは Google ログインを利用できません。学習データはこの端末に保存されます。'
        );
      } else {
        setAuthError('Googleログインがキャンセルされたか、完了できませんでした。');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const updatePreferences = async (patch: Partial<UserPreferences>) => {
    const nextPrefs: UserPreferences = { ...prefs, ...patch };
    setPrefs(nextPrefs);
    if (user) {
      await updateUserPreferencesCloud(user.uid, nextPrefs);
    } else {
      persistGuest(sessions, goals, nextPrefs);
    }
  };

  const handleSaveSession = async (
    sessionInput: Omit<StudySession, 'id' | 'ownerId'>
  ) => {
    if (user) {
      const created = await createStudySessionCloud(user.uid, sessionInput);
      setSessions((prev) => [created, ...prev]);
    } else {
      const created: StudySession = {
        ...sessionInput,
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ownerId: 'local-guest',
      };
      const nextSessions = [created, ...sessions];
      setSessions(nextSessions);
      persistGuest(nextSessions, goals, prefs);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (user) {
      await deleteStudySessionCloud(user.uid, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } else {
      const nextSessions = sessions.filter((s) => s.id !== sessionId);
      setSessions(nextSessions);
      persistGuest(nextSessions, goals, prefs);
    }
  };

  const handleCreateGoal = async (goalInput: {
    title: string;
    subject: string;
    targetMinutes: number;
  }) => {
    if (user) {
      const created = await createStudyGoalCloud(user.uid, goalInput);
      setGoals((prev) => [created, ...prev]);
    } else {
      const created: StudyGoal = {
        id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ownerId: 'local-guest',
        title: goalInput.title,
        subject: goalInput.subject,
        targetMinutes: goalInput.targetMinutes,
        completedMinutes: 0,
        status: 'active',
      };
      const nextGoals = [created, ...goals];
      setGoals(nextGoals);
      persistGuest(sessions, nextGoals, prefs);
    }
  };

  const handleCompleteGoal = async (goalId: string, completedMinutes: number) => {
    if (user) {
      await completeStudyGoalCloud(user.uid, goalId, completedMinutes);
      setGoals((prev) =>
        prev.map((g) =>
          g.id === goalId ? { ...g, status: 'completed', completedMinutes } : g
        )
      );
    } else {
      const nextGoals = goals.map((g) =>
        g.id === goalId ? { ...g, status: 'completed' as const, completedMinutes } : g
      );
      setGoals(nextGoals);
      persistGuest(sessions, nextGoals, prefs);
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    if (user) {
      await deleteStudyGoalCloud(user.uid, goalId);
      setGoals((prev) => prev.filter((g) => g.id !== goalId));
    } else {
      const nextGoals = goals.filter((g) => g.id !== goalId);
      setGoals(nextGoals);
      persistGuest(sessions, nextGoals, prefs);
    }
  };

  const todayMinutes = useMemo(() => computeTodayMinutes(sessions), [sessions]);
  const bestStintMinutes = useMemo(
    () => sessions.reduce((max, s) => Math.max(max, s.durationMinutes), 25),
    [sessions]
  );

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex flex-col">
      {/* Top Bar Contract: 3 exact zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#0B0D12]/95 backdrop-blur-sm border-b border-white/10">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('cockpit')}
            className="font-display text-lg font-bold tracking-wider text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            APEX <span className="text-[#E10600]">PACE</span>
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav
            aria-label="メインナビゲーション"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#E10600] text-white'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: PWA Install + Account Cloud Sync */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => void handleAuthAction()}
              disabled={authBusy}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#161B26] hover:bg-[#1E2534] border border-white/15 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {user ? (
                <>
                  <LogOut className="w-3.5 h-3.5 text-slate-400" />
                  <span className="max-w-[120px] truncate">
                    {user.displayName || 'ログアウト'}
                  </span>
                </>
              ) : (
                <>
                  <LogIn className="w-3.5 h-3.5 text-[#E10600]" />
                  <span>Google同期ログイン</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Bar (static below header so sticky height stays < 15% of mobile viewport) */}
      <nav
        aria-label="モバイルナビゲーション"
        className="md:hidden border-b border-white/10 bg-[#0F131C] px-3 py-2 flex items-center gap-1 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#E10600] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-6">
        {authError && (
          <div
            role="alert"
            className="mb-4 px-4 py-2.5 bg-amber-950/40 border border-amber-500/30 rounded-lg text-xs text-amber-200 flex items-center justify-between gap-3"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-amber-300 hover:text-white shrink-0"
            >
              閉じる
            </button>
          </div>
        )}

        {cloudLoading ? (
          <div className="py-20 text-center text-sm text-slate-400">
            クラウドから走行ログを読み込んでいます...
          </div>
        ) : (
          <>
            <div className={activeTab === 'cockpit' ? 'block' : 'hidden'}>
              <LiveCockpitView
                circuitId={prefs.preferredCircuit}
                compound={prefs.preferredCompound}
                dailyGoalMinutes={prefs.dailyGoalMinutes}
                todayMinutes={todayMinutes}
                bestStintMinutes={bestStintMinutes}
                onChangeCircuit={(circuit: CircuitId) =>
                  void updatePreferences({ preferredCircuit: circuit })
                }
                onChangeCompound={(compound: TireCompound) =>
                  void updatePreferences({ preferredCompound: compound })
                }
                onSaveSession={handleSaveSession}
              />
            </div>

            {activeTab === 'telemetry' && (
              <TelemetryView
                sessions={sessions}
                dailyGoalMinutes={prefs.dailyGoalMinutes}
                onStartSessionClick={() => setActiveTab('cockpit')}
              />
            )}

            {activeTab === 'logs' && (
              <SessionLogView
                sessions={sessions}
                onAddManualSession={handleSaveSession}
                onDeleteSession={handleDeleteSession}
              />
            )}

            {activeTab === 'goals' && (
              <GoalsView
                dailyGoalMinutes={prefs.dailyGoalMinutes}
                todayMinutes={todayMinutes}
                goals={goals}
                sessions={sessions}
                onUpdateDailyGoal={(mins) =>
                  updatePreferences({ dailyGoalMinutes: mins })
                }
                onCreateGoal={handleCreateGoal}
                onCompleteGoal={handleCompleteGoal}
                onDeleteGoal={handleDeleteGoal}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/8 py-4 px-4 sm:px-6">
        <div className="max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>APEX PACE · F1集中＆学習テレメトリー</span>
          <span>
            {user
              ? 'クラウド保存中（Firebase Firestore）'
              : 'ローカル保存中 · Googleログインでクラウド同期'}
          </span>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ApexPaceApp />
    </ErrorBoundary>
  );
}
