import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Loader2,
  Play,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  BattleParticipant,
  DailyLeaderboardEntry,
  LeaderboardEntry,
  Quiz,
  QuizBattle,
  UserProfile,
} from '../types/quizverse';
import {
  createQuizBattle,
  fetchDailyLeaderboard,
  getOrCreateDailyQuiz,
  joinBattleByCode,
  subscribeBattleParticipants,
} from '../services/firestoreService';

interface LeaderboardAndBattlesViewProps {
  profile: UserProfile;
  leaderboard: LeaderboardEntry[];
  quizzes: Quiz[];
  battles: QuizBattle[];
  onStartQuiz: (quiz: Quiz, battleId?: string) => void;
  onRefreshData: () => void;
}

export const LeaderboardAndBattlesView: React.FC<LeaderboardAndBattlesViewProps> = ({
  profile,
  leaderboard,
  quizzes,
  battles,
  onStartQuiz,
  onRefreshData,
}) => {
  const [period, setPeriod] = useState<'global' | 'weekly' | 'monthly'>('global');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyEntries, setDailyEntries] = useState<DailyLeaderboardEntry[]>([]);
  const [battleCodeInput, setBattleCodeInput] = useState('');
  const [selectedQuizId, setSelectedQuizId] = useState(quizzes[0]?.id ?? '');
  const [activeBattleId, setActiveBattleId] = useState('');
  const [battleParticipants, setBattleParticipants] = useState<BattleParticipant[]>([]);
  const [battleBusy, setBattleBusy] = useState(false);
  const [error, setError] = useState('');

  const todayKey = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    fetchDailyLeaderboard(todayKey).then(setDailyEntries).catch(() => {});
  }, [todayKey]);

  useEffect(() => {
    if (!selectedQuizId && quizzes.length > 0) {
      setSelectedQuizId(quizzes[0].id);
    }
  }, [quizzes, selectedQuizId]);

  useEffect(() => {
    if (!activeBattleId) return;
    const unsub = subscribeBattleParticipants(activeBattleId, setBattleParticipants);
    return () => unsub();
  }, [activeBattleId]);

  const subjects = useMemo(
    () => ['All', ...Array.from(new Set(leaderboard.map((l) => l.topSubject).filter(Boolean)))],
    [leaderboard]
  );

  const rankedLeaderboard = useMemo(() => {
    const filtered =
      subjectFilter === 'All'
        ? leaderboard
        : leaderboard.filter((l) => l.topSubject === subjectFilter);
    return [...filtered].sort((a, b) => {
      if (period === 'weekly') return b.weeklyXp - a.weeklyXp;
      if (period === 'monthly') return b.monthlyXp - a.monthlyXp;
      return b.xp - a.xp;
    });
  }, [leaderboard, period, subjectFilter]);

  const userRank = rankedLeaderboard.findIndex((r) => r.uid === profile.uid) + 1;

  const handlePlayDaily = async () => {
    setDailyLoading(true);
    setError('');
    try {
      const { quiz } = await getOrCreateDailyQuiz(profile);
      onStartQuiz(quiz);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Daily Quiz.');
    } finally {
      setDailyLoading(false);
    }
  };

  const handleCreateBattle = async () => {
    const targetQuiz = quizzes.find((q) => q.id === selectedQuizId);
    if (!targetQuiz) {
      setError('Generate or select a quiz first to host a Quiz Battle.');
      return;
    }
    setBattleBusy(true);
    setError('');
    try {
      const battle = await createQuizBattle(targetQuiz, profile);
      onRefreshData();
      setActiveBattleId(battle.id);
      onStartQuiz(targetQuiz, battle.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create Quiz Battle.');
    } finally {
      setBattleBusy(false);
    }
  };

  const handleJoinBattle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!battleCodeInput.trim()) return;
    setBattleBusy(true);
    setError('');
    try {
      const found = await joinBattleByCode(battleCodeInput);
      if (!found) {
        setError('No Quiz Battle found with that code.');
        return;
      }
      onStartQuiz(found.quiz, found.battle.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join battle.');
    } finally {
      setBattleBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
          Leaderboard, Daily Quiz &amp; Battles
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Compete on real attempt rankings, tackle today&apos;s Daily Challenge, or challenge peers in a shared Quiz Battle.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Daily Quiz + Quiz Battle Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Daily Quiz Card */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="relative h-40">
            <img
              src="/src/assets/images/banner_daily_challenge_1796925533673.jpg"
              alt="Daily Quiz Challenge"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent flex flex-col justify-end p-5">
              <div className="text-xs text-blue-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>Daily Challenge · {todayKey}</span>
              </div>
              <h2 className="text-lg font-bold text-white font-display">
                Today&apos;s Global Assessment
              </h2>
            </div>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">Daily Standings</span>
                <button
                  type="button"
                  onClick={handlePlayDaily}
                  disabled={dailyLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap disabled:opacity-60"
                >
                  {dailyLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  <span>Play Daily Quiz</span>
                </button>
              </div>
              {dailyEntries.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Be the first learner to record a score on today&apos;s Daily Leaderboard.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dailyEntries.slice(0, 4).map((entry, idx) => (
                    <div key={entry.uid} className="py-2 flex items-center justify-between text-xs">
                      <span className="font-medium">
                        #{idx + 1} {entry.username}
                      </span>
                      <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        {entry.score}% · {entry.timeTakenSeconds}s
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quiz Battle Card */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Swords className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <div>
              <h2 className="text-lg font-bold font-display">Quiz Battle Arena</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Challenge peers with the same quiz and compare live completion scores.
              </p>
            </div>
          </div>

          <form onSubmit={handleJoinBattle} className="flex items-center gap-2">
            <input
              type="text"
              value={battleCodeInput}
              onChange={(e) => setBattleCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter Battle Code (e.g. A9K2M1)"
              maxLength={12}
              className="flex-1 px-3.5 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={battleBusy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white whitespace-nowrap"
            >
              Join Battle
            </button>
          </form>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Host a New Battle from Available Quizzes
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedQuizId}
                onChange={(e) => setSelectedQuizId(e.target.value)}
                className="flex-1 min-w-[180px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {quizzes.length === 0 ? (
                  <option value="">No quizzes yet — generate one first</option>
                ) : (
                  quizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title} ({q.questionCount} Qs)
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={handleCreateBattle}
                disabled={battleBusy || quizzes.length === 0}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap"
              >
                Launch Battle
              </button>
            </div>
          </div>

          {battles.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-500">Recent Open Battles</div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {battles.slice(0, 5).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="truncate pr-2">
                      <span className="font-medium">{b.quizTitle}</span>{' '}
                      <span className="text-slate-500">by {b.hostName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-violet-600 dark:text-violet-400">
                        {b.battleCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveBattleId(b.id)}
                        className="text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Standings
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {activeBattleId && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <div className="font-semibold">Live Battle Participants</div>
                  {battleParticipants.length === 0 ? (
                    <div className="text-slate-500">No completions yet.</div>
                  ) : (
                    battleParticipants.map((p, i) => (
                      <div key={p.uid} className="flex justify-between font-mono tabular-nums">
                        <span>
                          #{i + 1} {p.username}
                        </span>
                        <span>
                          {p.score}% · {p.timeTakenSeconds}s
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Global Leaderboard Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-lg font-bold font-display">Top Scorers Leaderboard</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your Rank: {userRank > 0 ? `#${userRank}` : 'Unranked'} · {profile.xp} Total XP
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'global', label: 'Global' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPeriod(t.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    period === t.id
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Subjects' : s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {rankedLeaderboard.length === 0 ? (
          <p className="text-sm text-slate-500">No leaderboard entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-3 pr-4">Rank</th>
                  <th className="py-3 pr-4">Learner</th>
                  <th className="py-3 pr-4">Top Subject</th>
                  <th className="py-3 pr-4 text-right">Quizzes</th>
                  <th className="py-3 pr-4 text-right">Accuracy</th>
                  <th className="py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {rankedLeaderboard.map((row, idx) => {
                  const pts =
                    period === 'weekly' ? row.weeklyXp : period === 'monthly' ? row.monthlyXp : row.xp;
                  const isMe = row.uid === profile.uid;
                  return (
                    <tr
                      key={row.uid}
                      className={isMe ? 'bg-blue-50/60 dark:bg-blue-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}
                    >
                      <td className="py-3 pr-4 font-mono font-bold tabular-nums">#{idx + 1}</td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={row.photoURL || '/src/assets/images/avatar_scholar_default_1796925532413.jpg'}
                            alt={row.username}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                          />
                          <div>
                            <div className="font-medium">
                              {row.username} {isMe && <span className="text-xs text-blue-600 dark:text-blue-400">(You)</span>}
                            </div>
                            {row.badges.length > 0 && (
                              <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                <Award className="w-3 h-3 text-violet-500" />
                                <span>{row.badges.slice(0, 3).join(' · ')}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400">
                        {row.topSubject || 'General'}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{row.totalQuizzes}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{row.accuracy}%</td>
                      <td className="py-3 text-right font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                        {pts} XP
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
