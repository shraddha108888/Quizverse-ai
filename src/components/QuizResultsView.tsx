import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  Loader2,
  Sparkles,
  Swords,
  XCircle,
} from 'lucide-react';
import {
  AIExplanation,
  BattleParticipant,
  Quiz,
  QuizAttempt,
} from '../types/quizverse';
import { exportQuizReportPdf } from '../utils/pdfExport';
import { subscribeBattleParticipants } from '../services/firestoreService';

interface QuizResultsViewProps {
  attempt: QuizAttempt;
  quiz?: Quiz | null;
  onBack: () => void;
  onRetake?: () => void;
  onAskTutor?: (contextText: string) => void;
}

export const QuizResultsView: React.FC<QuizResultsViewProps> = ({
  attempt,
  quiz,
  onBack,
  onRetake,
  onAskTutor,
}) => {
  const [explanations, setExplanations] = useState<Record<string, AIExplanation>>({});
  const [loadingExplainId, setLoadingExplainId] = useState<string | null>(null);
  const [explainError, setExplainError] = useState('');
  const [battleStandings, setBattleStandings] = useState<BattleParticipant[]>([]);

  useEffect(() => {
    if (!attempt.battleId) return;
    const unsub = subscribeBattleParticipants(attempt.battleId, setBattleStandings);
    return () => unsub();
  }, [attempt.battleId]);

  const handleExplainWithAi = async (questionId: string) => {
    const qr = attempt.questionResults.find((r) => r.questionId === questionId);
    if (!qr) return;
    const originalQ = quiz?.questions.find((q) => q.id === questionId);

    setLoadingExplainId(questionId);
    setExplainError('');
    try {
      const resp = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: qr.prompt,
          subject: attempt.subject,
          topic: qr.topic || attempt.topic,
          options: originalQ?.options ?? [],
          correctAnswers: qr.correctAnswers,
          selectedAnswers: qr.selectedAnswers,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to generate AI explanation.');
      setExplanations((prev) => ({ ...prev, [questionId]: data as AIExplanation }));
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'Unable to fetch AI explanation.');
    } finally {
      setLoadingExplainId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {onRetake && (
            <button
              type="button"
              onClick={onRetake}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 whitespace-nowrap"
            >
              Retake Quiz
            </button>
          )}
          <button
            type="button"
            onClick={() => exportQuizReportPdf(attempt)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export PDF Report</span>
          </button>
        </div>
      </div>

      {/* Reward & Score Summary Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {attempt.subject} · {attempt.topic} · {attempt.mode.toUpperCase()} Mode
            </div>
            <h1 className="text-2xl font-bold font-display">{attempt.quizTitle}</h1>
          </div>

          <div className="flex items-center gap-3">
            <img
              src="/src/assets/images/badge_master_emblem_1796925533862.jpg"
              alt="Assessment Completion Emblem"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">XP Reward</div>
              <div className="text-xl font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">
                +{attempt.xpEarned} XP
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Score</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {attempt.score}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Correct</div>
            <div className="text-2xl font-bold font-mono tabular-nums">
              {attempt.correctCount}/{attempt.totalQuestions}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Time Taken</div>
            <div className="text-2xl font-bold font-mono tabular-nums">
              {attempt.timeTakenSeconds}s
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Speed Bonus</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              +{attempt.speedBonus} XP
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Confidence Calibration</div>
            <div className="text-2xl font-bold font-mono tabular-nums">
              {attempt.confidenceCalibration}%
            </div>
          </div>
        </div>
      </motion.div>

      {/* Battle Standings if Quiz Battle */}
      {attempt.battleId && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Swords className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <h2 className="text-lg font-bold font-display">Quiz Battle Live Standings</h2>
          </div>
          {battleStandings.length === 0 ? (
            <p className="text-sm text-slate-500">Waiting for participants to complete the battle...</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {battleStandings.map((p, i) => (
                <div key={p.uid} className="py-3 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-slate-500 w-6">#{i + 1}</span>
                    <span className="font-medium">{p.username}</span>
                  </div>
                  <div className="flex items-center gap-6 font-mono tabular-nums">
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">{p.score}%</span>
                    <span className="text-slate-500 text-xs">{p.timeTakenSeconds}s</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {explainError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {explainError}
        </div>
      )}

      {/* Question-by-Question AI Answer Explainer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold font-display">Detailed Review &amp; AI Answer Explainer</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inspect every response, compare confidence against accuracy, and request step-by-step AI explanations.
            </p>
          </div>
          <Award className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {attempt.questionResults.map((qr, idx) => {
            const aiExp = explanations[qr.questionId];
            const originalQ = quiz?.questions.find((q) => q.id === qr.questionId);
            const isLoadingExp = loadingExplainId === qr.questionId;

            return (
              <div key={qr.questionId} className="py-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 text-xs font-medium">
                      {qr.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Correct
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                          <XCircle className="w-3.5 h-3.5" />
                          Incorrect
                        </span>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Q{idx + 1} · {qr.difficulty} · Confidence: {qr.confidence} · {qr.timeSeconds}s
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                      {qr.prompt}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExplainWithAi(qr.questionId)}
                      disabled={isLoadingExp}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      {isLoadingExp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Explain with AI</span>
                    </button>

                    {onAskTutor && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskTutor(
                            `Explain this question in ${attempt.subject} (${qr.topic}): "${qr.prompt}". Correct answer: ${qr.correctAnswers.join(', ')}. My answer: ${qr.selectedAnswers.join(', ') || 'None'}.`
                          )
                        }
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 whitespace-nowrap"
                      >
                        Ask Tutor
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 mb-0.5">Your Selected Answer</div>
                    <div className="font-medium">
                      {qr.selectedAnswers.length > 0 ? qr.selectedAnswers.join(', ') : 'No answer selected'}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                    <div className="text-xs text-emerald-700 dark:text-emerald-400 mb-0.5">
                      Correct Answer
                    </div>
                    <div className="font-medium text-emerald-900 dark:text-emerald-100">
                      {qr.correctAnswers.join(', ')}
                    </div>
                  </div>
                </div>

                {originalQ?.explanation && !aiExp && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    <strong>Summary:</strong> {originalQ.explanation}
                  </p>
                )}

                {/* Deep AI Explanation Panel */}
                {aiExp && (
                  <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-violet-200 dark:border-violet-900/60 space-y-4 text-sm">
                    <div>
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                        Why the Answer Is Correct
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{aiExp.whyCorrect}</p>
                    </div>

                    {!qr.isCorrect && (
                      <div>
                        <div className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1">
                          Why Your Selection Was Incorrect
                        </div>
                        <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                          {aiExp.whySelectedIncorrect}
                        </p>
                      </div>
                    )}

                    <div>
                      <div className="text-xs font-semibold text-blue-700 dark:text-blue-400 mb-1.5">
                        Step-by-Step Walkthrough
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-slate-700 dark:text-slate-300">
                        {aiExp.stepByStep.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ol>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-violet-700 dark:text-violet-400 mb-1">
                        Simple Example
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{aiExp.simpleExample}</p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <div>
                        <span className="font-semibold block mb-1">Related Concepts</span>
                        <span className="text-slate-600 dark:text-slate-400">
                          {aiExp.relatedConcepts.join(' · ')}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold block mb-1">Learning Tips</span>
                        <ul className="list-disc list-inside text-slate-600 dark:text-slate-400 space-y-0.5">
                          {aiExp.learningTips.map((tip, tIdx) => (
                            <li key={tIdx}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
