import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Loader2,
  Play,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  AIStudyRecommendation,
  MistakeEntry,
  Quiz,
  UserProfile,
} from '../types/quizverse';
import { PerformanceSummary } from '../utils/analytics';
import { markMistakeMastered, saveQuizAndBankQuestions } from '../services/firestoreService';

interface WeaknessAndStudyViewProps {
  profile: UserProfile;
  summary: PerformanceSummary;
  mistakes: MistakeEntry[];
  onMistakeUpdated: () => void;
  onLaunchWeaknessGenerator: (weakTopics: string[], subject: string) => void;
  onStartQuiz: (quiz: Quiz) => void;
}

export const WeaknessAndStudyView: React.FC<WeaknessAndStudyViewProps> = ({
  profile,
  summary,
  mistakes,
  onMistakeUpdated,
  onLaunchWeaknessGenerator,
  onStartQuiz,
}) => {
  const [activeTab, setActiveTab] = useState<'weakness' | 'recommendations' | 'mistakes'>('weakness');
  const [recommendation, setRecommendation] = useState<AIStudyRecommendation | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [buildingRevision, setBuildingRevision] = useState(false);
  const [error, setError] = useState('');

  const unmasteredMistakes = mistakes.filter((m) => !m.mastered);

  const handleGenerateRecommendations = async () => {
    setLoadingRec(true);
    setError('');
    try {
      const resp = await fetch('/api/ai/study-recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          performanceSummary: {
            totalQuizzes: summary.totalQuizzes,
            overallAccuracy: summary.overallAccuracy,
            averageScore: summary.averageScore,
            averageCompletionTime: summary.averageCompletionTime,
            confidenceCalibrationAvg: summary.confidenceCalibrationAvg,
            subjectMetrics: summary.subjectMetrics,
            weakTopics: summary.weakTopics.slice(0, 8),
            strongTopics: summary.strongTopics.slice(0, 6),
            repeatedMistakes: summary.repeatedMistakes.slice(0, 6).map((m) => ({
              topic: m.topic,
              subject: m.subject,
              mistakeCount: m.mistakeCount,
            })),
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate study plan.');
      setRecommendation(data as AIStudyRecommendation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate recommendations.');
    } finally {
      setLoadingRec(false);
    }
  };

  // Feature 17C: AI Revision Mode from Mistake Notebook
  const handleStartMistakeRevision = async () => {
    if (unmasteredMistakes.length === 0) return;
    setBuildingRevision(true);
    setError('');
    try {
      const subset = unmasteredMistakes.slice(0, 12);
      const revQuiz = await saveQuizAndBankQuestions(
        {
          id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          creatorId: profile.uid,
          creatorName: profile.username,
          title: 'Mistake Notebook Revision Quiz',
          description: `Personalized revision quiz covering ${subset.length} missed questions.`,
          subject: subset[0].subject,
          topic: subset[0].topic,
          difficulty: 'Adaptive',
          mode: 'practice',
          timeLimitSeconds: subset.length * 60,
          questionCount: subset.length,
          questions: subset.map((m) => ({
            id: m.questionId,
            prompt: m.prompt,
            type: m.type,
            difficulty: m.difficulty,
            options: m.options,
            correctAnswers: m.correctAnswers,
            hint: `Focus on ${m.topic} core rules.`,
            explanation: m.explanation,
            conceptTag: m.topic,
          })),
          isPublic: false,
          isDaily: false,
          dailyDate: '',
          battleCode: '',
          attemptsCount: 0,
          avgScore: 0,
        },
        false
      );
      onStartQuiz(revQuiz);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build revision quiz.');
    } finally {
      setBuildingRevision(false);
    }
  };

  const handleImproveWeakAreas = () => {
    const topics =
      summary.topicsForRevision.length > 0
        ? summary.topicsForRevision
        : summary.weakTopics.map((t) => t.topic);
    const subj = summary.weakSubjects[0]?.subject || summary.subjectMetrics[0]?.subject || 'Computer Science';
    onLaunchWeaknessGenerator(topics.slice(0, 5), subj);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
            Weakness Detector &amp; Revision Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Diagnose knowledge gaps from real attempt history, review missed questions, and build targeted revision sets.
          </p>
        </div>

        <button
          type="button"
          onClick={handleImproveWeakAreas}
          disabled={summary.totalQuizzes === 0}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition-colors whitespace-nowrap disabled:opacity-50"
        >
          <Target className="w-4 h-4" />
          <span>Improve My Weak Areas</span>
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
        {(
          [
            { id: 'weakness', label: 'Weakness Report' },
            { id: 'recommendations', label: 'AI Study Plan' },
            { id: 'mistakes', label: `Mistake Notebook (${unmasteredMistakes.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* TAB 1: Weakness Report */}
      {activeTab === 'weakness' && (
        <div className="space-y-6">
          {summary.totalQuizzes === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-medium">No attempt data yet.</p>
              <p className="text-xs text-slate-500">
                Complete at least one quiz to unlock your Weakness Report.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Weak Subjects & Topics */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-lg font-bold font-display">Weak Subjects &amp; Topics</h2>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Subjects Below 75% Accuracy
                  </div>
                  {summary.weakSubjects.length === 0 ? (
                    <p className="text-sm text-emerald-700 dark:text-emerald-400">
                      All attempted subjects are currently at or above 75% accuracy.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {summary.weakSubjects.map((s) => (
                        <div key={s.subject} className="py-2.5 flex items-center justify-between text-sm">
                          <span>{s.subject}</span>
                          <span className="font-mono tabular-nums text-red-600 dark:text-red-400 font-semibold">
                            {s.accuracy}% ({s.correct}/{s.questions})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Weak Topics &amp; Frequent Errors
                  </div>
                  {summary.weakTopics.length === 0 ? (
                    <p className="text-sm text-slate-500">No weak topics identified yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {summary.weakTopics.slice(0, 6).map((t) => (
                        <div key={`${t.subject}-${t.topic}`} className="py-2.5 flex items-center justify-between text-sm">
                          <div>
                            <div className="font-medium">{t.topic}</div>
                            <div className="text-xs text-slate-500">
                              {t.subject} · {t.mistakeCount} logged mistakes
                            </div>
                          </div>
                          <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                            {t.accuracy}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Strong Topics & Repeated Mistakes */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="text-lg font-bold font-display">Strong Topics &amp; Revision Priorities</h2>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Strong Topics (&ge; 80% Accuracy)
                  </div>
                  {summary.strongTopics.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      Keep practicing—topics with &ge; 80% accuracy across multiple questions appear here.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {summary.strongTopics.slice(0, 6).map((t) => (
                        <div key={`${t.subject}-${t.topic}`} className="py-2.5 flex items-center justify-between text-sm">
                          <div>
                            <div className="font-medium">{t.topic}</div>
                            <div className="text-xs text-slate-500">{t.subject}</div>
                          </div>
                          <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                            {t.accuracy}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Repeated Mistakes Requiring Revision
                  </div>
                  {summary.repeatedMistakes.length === 0 ? (
                    <p className="text-sm text-slate-500">No repeated mistakes detected.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {summary.repeatedMistakes.slice(0, 4).map((m) => (
                        <div
                          key={m.id}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                        >
                          <div className="font-semibold text-red-700 dark:text-red-400">
                            Missed {m.mistakeCount}x · {m.topic}
                          </div>
                          <div className="text-slate-700 dark:text-slate-300">{m.prompt}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AI Study Recommendations */}
      {activeTab === 'recommendations' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold font-display">Explainable AI Study Recommendations</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Generated directly from your accuracy, completion speed, and mistake patterns.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateRecommendations}
              disabled={loadingRec || summary.totalQuizzes === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap"
            >
              {loadingRec ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{recommendation ? 'Refresh Study Plan' : 'Generate AI Study Plan'}</span>
            </button>
          </div>

          {summary.totalQuizzes === 0 ? (
            <p className="text-sm text-slate-500">
              Complete at least one quiz so the AI can base recommendations on real performance metrics.
            </p>
          ) : !recommendation ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Click &ldquo;Generate AI Study Plan&rdquo; to receive personalized topic priorities, suggested difficulty, a weekly practice schedule, and next quiz suggestions.
            </p>
          ) : (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Suggested Next Difficulty: {recommendation.suggestedDifficulty}
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300">{recommendation.summary}</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold font-display">Recommended Focus Topics</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {recommendation.recommendedTopics.map((rt, i) => (
                      <div key={i} className="py-3 space-y-1">
                        <div className="flex items-center justify-between text-sm font-medium">
                          <span>{rt.topic}</span>
                          <span className="text-xs text-violet-600 dark:text-violet-400">
                            {rt.priority} Priority · {rt.subject}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{rt.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold font-display">Personalized Practice Schedule</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {recommendation.practiceSchedule.map((ps, i) => (
                      <div key={i} className="py-3 flex items-start justify-between gap-4 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {ps.day} · {ps.focus}
                          </div>
                          <div className="text-slate-600 dark:text-slate-400 mt-0.5">{ps.activity}</div>
                        </div>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {ps.durationMinutes} min
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold font-display">Next Suggested Quizzes</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {recommendation.nextQuizSuggestions.map((nq, i) => (
                    <div
                      key={i}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-xs text-slate-500">
                          {nq.subject} · {nq.difficulty}
                        </div>
                        <div className="text-sm font-semibold">{nq.title}</div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{nq.rationale}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onLaunchWeaknessGenerator([nq.topic], nq.subject)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Generate &amp; Practice</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Mistake Notebook & AI Revision Mode */}
      {activeTab === 'mistakes' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="text-lg font-bold font-display">Mistake Notebook</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Incorrect answers are automatically logged here for targeted revision.
                </p>
              </div>
            </div>

            {unmasteredMistakes.length > 0 && (
              <button
                type="button"
                onClick={handleStartMistakeRevision}
                disabled={buildingRevision}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap"
              >
                {buildingRevision ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>Start AI Revision Quiz ({Math.min(12, unmasteredMistakes.length)} Qs)</span>
              </button>
            )}
          </div>

          {mistakes.length === 0 ? (
            <p className="text-sm text-slate-500">
              Your Mistake Notebook is empty. Incorrectly answered questions from quizzes will appear here automatically.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {mistakes.map((m) => (
                <div key={m.id} className="py-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 flex-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.subject} · {m.topic} · {m.difficulty} · Missed {m.mistakeCount}x ·{' '}
                        <span className={m.mastered ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                          {m.mastered ? 'Mastered' : 'Needs Review'}
                        </span>
                      </div>
                      <div className="text-sm font-semibold">{m.prompt}</div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        await markMistakeMastered(profile.uid, m.id, !m.mastered);
                        onMistakeUpdated();
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-500 whitespace-nowrap"
                    >
                      {m.mastered ? 'Re-open Review' : 'Mark Mastered'}
                    </button>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <div>
                      <strong>Correct Answer:</strong> {m.correctAnswers.join(', ')} ·{' '}
                      <strong>Last Selected:</strong> {m.lastSelectedAnswers.join(', ') || 'None'}
                    </div>
                    {m.explanation && <div>{m.explanation}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
