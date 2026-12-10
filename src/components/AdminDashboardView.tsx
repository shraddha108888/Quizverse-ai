import React, { useEffect, useMemo, useState } from 'react';
import { Bar } from 'react-chartjs-2';
import { Check, Flag, Loader2, Shield, Trash2, Users } from 'lucide-react';
import {
  QuestionBankItem,
  Quiz,
  QuizAttempt,
  UserProfile,
} from '../types/quizverse';
import {
  adminDeleteQuiz,
  adminResolveQuestion,
  adminToggleUserRole,
  fetchAdminOverview,
} from '../services/firestoreService';

interface AdminDashboardViewProps {
  currentUserId: string;
  isDark: boolean;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUserId,
  isDark,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [questions, setQuestions] = useState<QuestionBankItem[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'reports' | 'questions' | 'users'>('overview');

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminOverview();
      setUsers(data.users);
      setQuizzes(data.quizzes);
      setAttempts(data.attempts);
      setQuestions(data.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const popularSubjects = useMemo(() => {
    const counts = new Map<string, number>();
    quizzes.forEach((q) => counts.set(q.subject, (counts.get(q.subject) ?? 0) + 1));
    attempts.forEach((a) => counts.set(a.subject, (counts.get(a.subject) ?? 0) + 1));
    return Array.from(counts.entries())
      .map(([subject, count]) => ({ subject, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [quizzes, attempts]);

  const reportedQuestions = useMemo(
    () => questions.filter((q) => (q.reportCount ?? 0) > 0),
    [questions]
  );

  if (loading) {
    return (
      <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading platform analytics...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-6 h-6 text-violet-600 dark:text-violet-400" />
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
              Admin Operations Console
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Platform-wide usage metrics, reported questions queue, and user role governance.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500"
        >
          Refresh Metrics
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Platform KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Registered Users</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{users.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Quizzes Generated</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{quizzes.length}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Quiz Attempts</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-blue-600 dark:text-blue-400">
            {attempts.length}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs text-slate-500">Reported Questions</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {reportedQuestions.length}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            { id: 'overview', label: 'Subject Analytics' },
            { id: 'reports', label: `Reported Queue (${reportedQuestions.length})` },
            { id: 'questions', label: `Question & Quiz Bank (${questions.length})` },
            { id: 'users', label: `User Management (${users.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold font-display">Most Popular Subjects (Quizzes &amp; Attempts)</h2>
          {popularSubjects.length === 0 ? (
            <p className="text-sm text-slate-500">No subject activity recorded yet.</p>
          ) : (
            <div className="h-72">
              <Bar
                data={{
                  labels: popularSubjects.map((s) => s.subject),
                  datasets: [
                    {
                      label: 'Activity Count',
                      data: popularSubjects.map((s) => s.count),
                      backgroundColor: '#2563eb',
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: {
                      labels: { color: isDark ? '#94a3b8' : '#475569' },
                    },
                  },
                  scales: {
                    x: { ticks: { color: isDark ? '#94a3b8' : '#475569' } },
                    y: { ticks: { color: isDark ? '#94a3b8' : '#475569', stepSize: 1 } },
                  },
                }}
              />
            </div>
          )}
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-amber-600" />
            <h2 className="text-base font-bold font-display">Reported Questions Queue</h2>
          </div>
          {reportedQuestions.length === 0 ? (
            <p className="text-sm text-slate-500">Zero reported questions awaiting moderation.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {reportedQuestions.map((q) => (
                <div key={q.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 flex-1 min-w-[240px]">
                    <div className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                      {q.reportCount} report(s) · {q.subject} · Reason: {q.reportReason}
                    </div>
                    <div className="text-sm font-medium">{q.prompt}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminResolveQuestion(q.id, 'clear_reports');
                        loadOverview();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-400"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve &amp; Clear</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminResolveQuestion(q.id, 'delete');
                        loadOverview();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-500 text-red-700 dark:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'questions' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <h2 className="text-base font-bold font-display">Published Quizzes ({quizzes.length})</h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {quizzes.slice(0, 30).map((qz) => (
              <div key={qz.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <div className="font-medium">{qz.title}</div>
                  <div className="text-xs text-slate-500">
                    {qz.subject} · {qz.questionCount} Qs · {qz.attemptsCount} attempts · By {qz.creatorName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminDeleteQuiz(qz.id);
                    loadOverview();
                  }}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-600"
                  title="Delete quiz"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-bold font-display">Registered Learners &amp; Roles</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-3 pr-4">User</th>
                  <th className="py-3 pr-4">Email</th>
                  <th className="py-3 pr-4 text-right">Quizzes</th>
                  <th className="py-3 pr-4 text-right">XP</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3 pr-4 font-medium">{u.username}</td>
                    <td className="py-3 pr-4 text-xs text-slate-500">{u.email}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">{u.totalQuizzes}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums">{u.xp}</td>
                    <td className="py-3 pr-4 text-xs font-semibold capitalize">{u.role}</td>
                    <td className="py-3 text-right">
                      {u.uid !== currentUserId && (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminToggleUserRole(u);
                            loadOverview();
                          }}
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                        >
                          {u.role === 'admin' ? 'Revoke Admin' : 'Make Admin'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
