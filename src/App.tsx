import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Compass,
  Loader2,
  Menu,
  MessageSquare,
  Moon,
  Play,
  PlusCircle,
  Shield,
  Sun,
  Target,
  Trophy,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  BookmarkEntry,
  LeaderboardEntry,
  MistakeEntry,
  QuestionBankItem,
  Quiz,
  QuizAttempt,
  QuizBattle,
  UserProfile,
} from './types/quizverse';
import {
  ADMIN_EMAIL,
  ensureUserProfile,
  fetchAvailableQuizzes,
  fetchLeaderboard,
  fetchQuestionBank,
  fetchQuizBattles,
  fetchUserAttempts,
  fetchUserBookmarks,
  fetchUserMistakes,
  getOrCreateDailyQuiz,
} from './services/firestoreService';
import { computePerformanceSummary } from './utils/analytics';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { PerformanceDashboard } from './components/PerformanceDashboard';
import { QuizGeneratorView } from './components/QuizGeneratorView';
import { QuizRunner } from './components/QuizRunner';
import { QuizResultsView } from './components/QuizResultsView';
import { WeaknessAndStudyView } from './components/WeaknessAndStudyView';
import { QuestionBankView } from './components/QuestionBankView';
import { LeaderboardAndBattlesView } from './components/LeaderboardAndBattlesView';
import { ProfileAndHistoryView } from './components/ProfileAndHistoryView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { StudyAssistantDrawer } from './components/StudyAssistantDrawer';

type NavTab =
  | 'dashboard'
  | 'generate'
  | 'quizzes'
  | 'weakness'
  | 'bank'
  | 'leaderboard'
  | 'profile'
  | 'admin';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('quizverse_theme') === 'dark';
  });

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');

  // Domain State
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [mistakes, setMistakes] = useState<MistakeEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [questionBank, setQuestionBank] = useState<QuestionBankItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [battles, setBattles] = useState<QuizBattle[]>([]);

  // Active Quiz Session / Results
  const [activeQuiz, setActiveQuiz] = useState<{ quiz: Quiz; battleId?: string } | null>(null);
  const [activeResult, setActiveResult] = useState<{ attempt: QuizAttempt; quiz?: Quiz | null } | null>(
    null
  );

  // Generator Pre-fill for Weak Areas
  const [genPreset, setGenPreset] = useState<{
    topic: string;
    subject: string;
    weakAreas: string[];
  }>({ topic: '', subject: 'Computer Science', weakAreas: [] });

  // Study Assistant Drawer
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorPrompt, setTutorPrompt] = useState('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('quizverse_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const loadWorkspaceData = useCallback(async (uid: string) => {
    setLoadingData(true);
    setDataError('');
    try {
      const [attList, misList, bmList, qList, qbList, lbList, btList] = await Promise.all([
        fetchUserAttempts(uid),
        fetchUserMistakes(uid),
        fetchUserBookmarks(uid),
        fetchAvailableQuizzes(uid),
        fetchQuestionBank(uid),
        fetchLeaderboard(),
        fetchQuizBattles(uid),
      ]);
      setAttempts(attList);
      setMistakes(misList);
      setBookmarks(bmList);
      setQuizzes(qList);
      setQuestionBank(qbList);
      setLeaderboard(lbList);
      setBattles(btList);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to sync workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const prof = await ensureUserProfile(user);
          setProfile(prof);
          await loadWorkspaceData(user.uid);
        } catch (err) {
          setDataError(err instanceof Error ? err.message : 'Failed to initialize user profile.');
        }
      } else {
        setProfile(null);
        setAttempts([]);
        setMistakes([]);
        setBookmarks([]);
        setActiveQuiz(null);
        setActiveResult(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [loadWorkspaceData]);

  const summary = useMemo(
    () => computePerformanceSummary(attempts, mistakes),
    [attempts, mistakes]
  );

  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map((b) => b.questionId)),
    [bookmarks]
  );

  const isAdmin = Boolean(
    profile &&
      (profile.role === 'admin' ||
        (firebaseUser?.email === ADMIN_EMAIL && firebaseUser?.emailVerified))
  );

  const handleStartQuiz = (quiz: Quiz, battleId?: string) => {
    setActiveResult(null);
    setActiveQuiz({ quiz, battleId });
  };

  const handleQuizComplete = async (attempt: QuizAttempt, updatedProfile: UserProfile) => {
    const finishedQuiz = activeQuiz?.quiz ?? null;
    setProfile(updatedProfile);
    setActiveQuiz(null);
    setActiveResult({ attempt, quiz: finishedQuiz });
    await loadWorkspaceData(updatedProfile.uid);
  };

  const handleStartDailyQuiz = async () => {
    if (!profile) return;
    setLoadingData(true);
    setDataError('');
    try {
      const { quiz } = await getOrCreateDailyQuiz(profile);
      handleStartQuiz(quiz);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to start Daily Quiz.');
    } finally {
      setLoadingData(false);
    }
  };

  const handleLaunchWeaknessGenerator = (weakTopics: string[], subject: string) => {
    setGenPreset({
      topic: weakTopics.join(', '),
      subject: subject || 'Computer Science',
      weakAreas: weakTopics,
    });
    setActiveQuiz(null);
    setActiveResult(null);
    setActiveTab('generate');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Loading QUIZVERSE...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <AuthGate />;
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Analytics', icon: BarChart3 },
    { id: 'generate', label: 'AI Generator', icon: PlusCircle },
    { id: 'quizzes', label: 'Quiz Library', icon: Compass },
    { id: 'weakness', label: 'Weakness & Study', icon: Target },
    { id: 'bank', label: 'Question Bank', icon: BookOpen },
    { id: 'leaderboard', label: 'Leaderboard & Battles', icon: Trophy },
    { id: 'profile', label: 'Profile & History', icon: UserIcon },
  ];
  if (isAdmin) {
    navItems.push({ id: 'admin', label: 'Admin Console', icon: Shield });
  }

  const tutorContext = `Learner: ${profile.username}, Level ${profile.level}, Overall Accuracy: ${summary.overallAccuracy}%, Weak Topics: ${summary.weakTopics
    .slice(0, 5)
    .map((t) => `${t.topic} (${t.accuracy}%)`)
    .join(', ') || 'None yet'}`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <span className="text-xl font-bold tracking-tight font-display text-slate-950 dark:text-white">
            QUIZVERSE
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = !activeQuiz && !activeResult && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveQuiz(null);
                  setActiveResult(null);
                  if (item.id === 'generate') {
                    setGenPreset({ topic: '', subject: 'Computer Science', weakAreas: [] });
                  }
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setActiveQuiz(null);
              setActiveResult(null);
              setActiveTab('profile');
            }}
            className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
          >
            <img
              src={profile.photoURL || '/src/assets/images/avatar_scholar_default_1796925532413.jpg'}
              alt={profile.username}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{profile.username}</div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                Lvl {profile.level} · {profile.xp} XP
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
          <div className="px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
                aria-label="Toggle navigation"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
              <span className="lg:hidden text-lg font-bold font-display">QUIZVERSE</span>
              <span className="hidden lg:inline text-xs font-medium text-slate-500 dark:text-slate-400">
                {activeQuiz
                  ? `Active Quiz / ${activeQuiz.quiz.title}`
                  : activeResult
                    ? `Assessment Results / ${activeResult.attempt.quizTitle}`
                    : navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                aria-label="Toggle theme"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setTutorPrompt('');
                  setTutorOpen(true);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-violet-500 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>AI Tutor</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveQuiz(null);
                  setActiveResult(null);
                  setGenPreset({ topic: '', subject: 'Computer Science', weakAreas: [] });
                  setActiveTab('generate');
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>New AI Quiz</span>
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <nav className="lg:hidden border-t border-slate-200 dark:border-slate-800 px-4 py-3 grid grid-cols-2 gap-2 bg-white dark:bg-slate-900">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id && !activeQuiz && !activeResult;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveQuiz(null);
                      setActiveResult(null);
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 px-3 py-2.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {/* Viewport Container */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 lg:px-8 py-8">
          {dataError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
              {dataError}
            </div>
          )}

          {loadingData && !activeQuiz && !activeResult && quizzes.length === 0 && attempts.length === 0 ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Syncing workspace...</span>
            </div>
          ) : activeQuiz ? (
            <QuizRunner
              quiz={activeQuiz.quiz}
              profile={profile}
              battleId={activeQuiz.battleId}
              bookmarkedQuestionIds={bookmarkedIds}
              onBookmarkChanged={() => loadWorkspaceData(profile.uid)}
              onComplete={handleQuizComplete}
              onExit={() => setActiveQuiz(null)}
            />
          ) : activeResult ? (
            <QuizResultsView
              attempt={activeResult.attempt}
              quiz={activeResult.quiz}
              onBack={() => {
                setActiveResult(null);
                setActiveTab('dashboard');
              }}
              onRetake={
                activeResult.quiz
                  ? () => handleStartQuiz(activeResult.quiz!)
                  : undefined
              }
              onAskTutor={(prompt) => {
                setTutorPrompt(prompt);
                setTutorOpen(true);
              }}
            />
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <PerformanceDashboard
                  profile={profile}
                  summary={summary}
                  attempts={attempts}
                  isDark={isDark}
                  onNavigateGenerate={() => setActiveTab('generate')}
                  onStartDailyQuiz={handleStartDailyQuiz}
                  onNavigateWeakness={() => setActiveTab('weakness')}
                />
              )}

              {activeTab === 'generate' && (
                <QuizGeneratorView
                  profile={profile}
                  initialTopic={genPreset.topic}
                  initialSubject={genPreset.subject}
                  initialWeakAreas={genPreset.weakAreas}
                  onStartQuiz={handleStartQuiz}
                  onQuizSaved={() => loadWorkspaceData(profile.uid)}
                />
              )}

              {activeTab === 'quizzes' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
                        Quiz Library
                      </h1>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        Launch your saved assessments or public community quizzes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('generate')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Create Quiz</span>
                    </button>
                  </div>

                  {quizzes.length === 0 ? (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
                      <p className="text-sm font-medium">No quizzes in the library yet.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('generate')}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white"
                      >
                        Generate Your First Quiz
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {quizzes.map((qz) => (
                        <div
                          key={qz.id}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-2">
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {qz.subject} · {qz.difficulty} · {qz.questionCount} Qs
                            </div>
                            <h2 className="text-base font-bold font-display">{qz.title}</h2>
                            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                              {qz.description}
                            </p>
                          </div>
                          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-mono tabular-nums">
                              {qz.attemptsCount} attempts · avg {qz.avgScore}%
                            </span>
                            <button
                              type="button"
                              onClick={() => handleStartQuiz(qz)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                            >
                              <Play className="w-3 h-3" />
                              <span>Start</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'weakness' && (
                <WeaknessAndStudyView
                  profile={profile}
                  summary={summary}
                  mistakes={mistakes}
                  onMistakeUpdated={() => loadWorkspaceData(profile.uid)}
                  onLaunchWeaknessGenerator={handleLaunchWeaknessGenerator}
                  onStartQuiz={handleStartQuiz}
                />
              )}

              {activeTab === 'bank' && (
                <QuestionBankView
                  profile={profile}
                  questions={questionBank}
                  mistakes={mistakes}
                  bookmarkedIds={bookmarkedIds}
                  onBookmarkChanged={() => loadWorkspaceData(profile.uid)}
                  onStartQuiz={handleStartQuiz}
                />
              )}

              {activeTab === 'leaderboard' && (
                <LeaderboardAndBattlesView
                  profile={profile}
                  leaderboard={leaderboard}
                  quizzes={quizzes}
                  battles={battles}
                  onStartQuiz={handleStartQuiz}
                  onRefreshData={() => loadWorkspaceData(profile.uid)}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileAndHistoryView
                  profile={profile}
                  attempts={attempts}
                  onProfileUpdated={(username, photoURL) =>
                    setProfile((prev) => (prev ? { ...prev, username, photoURL } : prev))
                  }
                  onInspectAttempt={(att) => {
                    const matchedQuiz = quizzes.find((q) => q.id === att.quizId) ?? null;
                    setActiveResult({ attempt: att, quiz: matchedQuiz });
                  }}
                />
              )}

              {activeTab === 'admin' && isAdmin && (
                <AdminDashboardView currentUserId={profile.uid} isDark={isDark} />
              )}
            </>
          )}
        </main>
      </div>

      <StudyAssistantDrawer
        open={tutorOpen}
        onClose={() => setTutorOpen(false)}
        contextSummary={tutorContext}
        initialPrompt={tutorPrompt}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
