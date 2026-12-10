import React from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import {
  Award,
  Calendar,
  Download,
  Flame,
  PlusCircle,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { QuizAttempt, UserProfile } from '../types/quizverse';
import { PerformanceSummary } from '../utils/analytics';
import { exportPerformanceSummaryPdf } from '../utils/pdfExport';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler
);

interface PerformanceDashboardProps {
  profile: UserProfile;
  summary: PerformanceSummary;
  attempts: QuizAttempt[];
  isDark: boolean;
  onNavigateGenerate: () => void;
  onStartDailyQuiz: () => void;
  onNavigateWeakness: () => void;
}

export const PerformanceDashboard: React.FC<PerformanceDashboardProps> = ({
  profile,
  summary,
  attempts,
  isDark,
  onNavigateGenerate,
  onStartDailyQuiz,
  onNavigateWeakness,
}) => {
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94a3b8' : '#475569';

  const baseChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: { color: tickColor, boxWidth: 12, font: { size: 11 } },
      },
    },
    scales: {
      x: { ticks: { color: tickColor }, grid: { color: gridColor } },
      y: {
        ticks: { color: tickColor },
        grid: { color: gridColor },
        suggestedMin: 0,
        suggestedMax: 100,
      },
    },
  };

  // Gamification Challenges computed from real user attempts
  const todayKey = new Date().toISOString().slice(0, 10);
  const completedToday = attempts.some((a) => {
    const ms = a.createdAtMs ?? 0;
    return ms > 0 && new Date(ms).toISOString().slice(0, 10) === todayKey;
  });
  const weeklyCount = summary.weeklyActivity.reduce((acc, d) => acc + d.quizzes, 0);
  const xpIntoLevel = profile.xp % 250;
  const levelPct = Math.min(100, Math.round((xpIntoLevel / 250) * 100));

  if (summary.totalQuizzes === 0) {
    return (
      <div className="space-y-8">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-7 p-8 flex flex-col justify-center space-y-5">
            <div className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Welcome, {profile.username} · Level {profile.level}
            </div>
            <h1 className="text-2xl lg:text-3xl font-bold font-display">
              Your learning analytics start with your first assessment
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Every metric on this dashboard—accuracy trends, topic mastery, confidence calibration, and weakness diagnostics—is computed strictly from your real quiz attempts. Take today&apos;s Daily Challenge or generate a custom AI quiz to begin.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onNavigateGenerate}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Generate First AI Quiz</span>
              </button>
              <button
                type="button"
                onClick={onStartDailyQuiz}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-violet-500 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>Play Daily Challenge</span>
              </button>
            </div>
          </div>
          <div className="lg:col-span-5 min-h-[240px]">
            <img
              src="/src/assets/images/banner_daily_challenge_1796925533673.jpg"
              alt="QUIZVERSE Daily Assessment Progression"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
            Performance Dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time learning telemetry across {summary.totalQuizzes} completed quizzes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onNavigateWeakness}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-violet-300 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/30 whitespace-nowrap"
          >
            Weakness Report
          </button>
          <button
            type="button"
            onClick={() => exportPerformanceSummaryPdf(profile, summary)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Summary PDF</span>
          </button>
        </div>
      </div>

      {/* 8 Required KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Quizzes Attempted</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{summary.totalQuizzes}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Questions Answered</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{summary.totalQuestions}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Overall Accuracy</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-blue-600 dark:text-blue-400">
            {summary.overallAccuracy}%
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Average Quiz Score</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{summary.averageScore}%</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Best Score</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {summary.bestScore}%
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Completion Time</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">
            {summary.averageCompletionTime}s
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Learning Streak</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 inline-flex items-center gap-1.5">
            <Flame className="w-5 h-5 text-amber-500" />
            {profile.streak}d
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Improvement Trend</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 inline-flex items-center gap-1.5">
            <TrendingUp className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            {summary.improvementPercentage >= 0 ? `+${summary.improvementPercentage}%` : `${summary.improvementPercentage}%`}
          </div>
        </div>
      </div>

      {/* Gamification & Challenges Row */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center justify-between text-sm font-semibold">
            <span>Level {profile.level} Scholar</span>
            <span className="font-mono tabular-nums text-violet-600 dark:text-violet-400">
              {profile.xp} XP
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-violet-600 rounded-full"
              style={{ width: `${levelPct}%` }}
            />
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {250 - xpIntoLevel} XP needed for Level {profile.level + 1} · Confidence Calibration: {summary.confidenceCalibrationAvg}%
          </div>
        </div>

        <div className="lg:col-span-4 space-y-1.5 text-xs border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-6">
          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            Active Challenges
          </div>
          <div className="text-slate-600 dark:text-slate-400">
            Daily Challenge: {completedToday ? 'Completed today' : 'Pending — complete 1 quiz today'}
          </div>
          <div className="text-slate-600 dark:text-slate-400 tabular-nums">
            Weekly Goal: {Math.min(5, weeklyCount)}/5 quizzes this week
          </div>
        </div>

        <div className="lg:col-span-3 space-y-1.5 text-xs border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-6">
          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-violet-600" />
            Earned Badges ({profile.badges.length})
          </div>
          <div className="text-slate-600 dark:text-slate-400">
            {profile.badges.length > 0 ? profile.badges.join(' · ') : 'Complete quizzes to unlock badges'}
          </div>
        </div>
      </div>

      {/* 6 Interactive Chart.js Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Performance Over Time */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold font-display">Performance Over Time</h2>
          <div className="h-64">
            <Line
              data={{
                labels: summary.scoreTimeline.map((s) => s.label),
                datasets: [
                  {
                    label: 'Quiz Score (%)',
                    data: summary.scoreTimeline.map((s) => s.score),
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.12)',
                    fill: true,
                    tension: 0.3,
                  },
                ],
              }}
              options={baseChartOptions}
            />
          </div>
        </div>

        {/* 2. Subject-wise Accuracy */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold font-display">Subject-Wise Accuracy</h2>
          <div className="h-64">
            <Bar
              data={{
                labels: summary.subjectMetrics.map((s) => s.subject),
                datasets: [
                  {
                    label: 'Accuracy (%)',
                    data: summary.subjectMetrics.map((s) => s.accuracy),
                    backgroundColor: '#7c3aed',
                    borderRadius: 6,
                  },
                ],
              }}
              options={baseChartOptions}
            />
          </div>
        </div>

        {/* 3. Topic-wise Performance */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold font-display">Topic-Wise Performance</h2>
          <div className="h-64">
            <Bar
              data={{
                labels: summary.topicMetrics.slice(0, 8).map((t) => t.topic.slice(0, 20)),
                datasets: [
                  {
                    label: 'Topic Accuracy (%)',
                    data: summary.topicMetrics.slice(0, 8).map((t) => t.accuracy),
                    backgroundColor: '#0284c7',
                    borderRadius: 6,
                  },
                ],
              }}
              options={{ ...baseChartOptions, indexAxis: 'y' as const }}
            />
          </div>
        </div>

        {/* 4. Easy vs Medium vs Hard vs Expert Accuracy */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold font-display">Difficulty Breakdown Accuracy</h2>
          <div className="h-64">
            <Bar
              data={{
                labels: summary.difficultyMetrics.map((d) => d.difficulty),
                datasets: [
                  {
                    label: 'Accuracy (%)',
                    data: summary.difficultyMetrics.map((d) => d.accuracy),
                    backgroundColor: ['#10b981', '#3b82f6', '#8b5cf6', '#ef4444'],
                    borderRadius: 6,
                  },
                ],
              }}
              options={baseChartOptions}
            />
          </div>
        </div>

        {/* 5. Correct vs Incorrect Doughnut */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold font-display">Correct vs Incorrect Answers</h2>
          <div className="h-64 flex items-center justify-center">
            <Doughnut
              data={{
                labels: ['Correct Answers', 'Incorrect Answers'],
                datasets: [
                  {
                    data: [summary.totalCorrect, Math.max(0, summary.totalQuestions - summary.totalCorrect)],
                    backgroundColor: ['#16a34a', '#ef4444'],
                    borderWidth: 0,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom', labels: { color: tickColor } },
                },
              }}
            />
          </div>
        </div>

        {/* 6. Weekly Learning Activity */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold font-display">Weekly Learning Activity</h2>
          <div className="h-64">
            <Bar
              data={{
                labels: summary.weeklyActivity.map((w) => w.label),
                datasets: [
                  {
                    label: 'Quizzes Completed',
                    data: summary.weeklyActivity.map((w) => w.quizzes),
                    backgroundColor: '#2563eb',
                    borderRadius: 6,
                  },
                ],
              }}
              options={{
                ...baseChartOptions,
                scales: {
                  x: { ticks: { color: tickColor }, grid: { color: gridColor } },
                  y: { ticks: { color: tickColor, stepSize: 1 }, grid: { color: gridColor }, suggestedMax: 5 },
                },
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
