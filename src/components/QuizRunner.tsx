import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  HelpCircle,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react';
import {
  DifficultyLevel,
  QuestionAttemptResult,
  Quiz,
  QuizAttempt,
  QuizMode,
  QuizQuestion,
  UserProfile,
} from '../types/quizverse';
import {
  loadQuizDraft,
  reportQuestionItem,
  saveQuizDraft,
  submitQuizAttempt,
  toggleBookmark,
} from '../services/firestoreService';

interface QuizRunnerProps {
  quiz: Quiz;
  profile: UserProfile;
  battleId?: string;
  bookmarkedQuestionIds: Set<string>;
  onBookmarkChanged: () => void;
  onComplete: (attempt: QuizAttempt, updatedProfile: UserProfile) => void;
  onExit: () => void;
}

const DIFF_ORDER: DifficultyLevel[] = ['Easy', 'Medium', 'Hard', 'Expert'];

function isAnswerCorrect(question: QuizQuestion, selected: string[]): boolean {
  if (!selected || selected.length === 0) return false;
  if (question.type === 'fill_blank') {
    const userText = selected[0].trim().toLowerCase();
    return question.correctAnswers.some((ans) => ans.trim().toLowerCase() === userText);
  }
  if (question.type === 'multi_select') {
    const normSel = Array.from(new Set(selected.map((s) => s.trim()))).sort();
    const normCor = Array.from(new Set(question.correctAnswers.map((s) => s.trim()))).sort();
    return normSel.length === normCor.length && normSel.every((v, i) => v === normCor[i]);
  }
  return selected[0]?.trim() === question.correctAnswers[0]?.trim();
}

export const QuizRunner: React.FC<QuizRunnerProps> = ({
  quiz,
  profile,
  battleId = '',
  bookmarkedQuestionIds,
  onBookmarkChanged,
  onComplete,
  onExit,
}) => {
  const [mode, setMode] = useState<QuizMode>(quiz.mode);
  const [orderedQuestions, setOrderedQuestions] = useState<QuizQuestion[]>(quiz.questions);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [confidenceMap, setConfidenceMap] = useState<Record<string, 'low' | 'medium' | 'high'>>({});
  const [checkedPracticeIds, setCheckedPracticeIds] = useState<Record<string, boolean>>({});
  const [showHintIds, setShowHintIds] = useState<Record<string, boolean>>({});

  const initialSeconds = mode === 'challenge' ? Math.max(45, Math.round(quiz.timeLimitSeconds * 0.65)) : quiz.timeLimitSeconds;
  const [remainingSeconds, setRemainingSeconds] = useState(initialSeconds);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [questionTimeMap, setQuestionTimeMap] = useState<Record<string, number>>({});

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [adaptiveNotice, setAdaptiveNotice] = useState('');
  const [reportFeedback, setReportFeedback] = useState('');

  const submittedRef = useRef(false);
  const questionStartRef = useRef<number>(Date.now());

  const currentQuestion = orderedQuestions[currentIndex];
  const answeredCount = useMemo(
    () => orderedQuestions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length,
    [orderedQuestions, answers]
  );

  // Load saved draft if available
  useEffect(() => {
    let active = true;
    loadQuizDraft(profile.uid, quiz.id)
      .then((draft) => {
        if (!active || !draft) return;
        setAnswers(draft.answers || {});
        setFlaggedIds(draft.flaggedIds || []);
        setConfidenceMap(draft.confidenceMap || {});
        setCurrentIndex(Math.min(orderedQuestions.length - 1, Math.max(0, draft.currentIndex || 0)));
        if (draft.remainingSeconds > 10) setRemainingSeconds(draft.remainingSeconds);
        setElapsedSeconds(draft.elapsedSeconds || 0);
        setDraftRestored(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile.uid, quiz.id, orderedQuestions.length]);

  // Countdown + per-question timer
  useEffect(() => {
    const interval = setInterval(() => {
      setElapsedSeconds((e) => e + 1);
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (!submittedRef.current) {
            handleFinalizeSubmit(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced auto-save draft (quota-friendly >= 2s)
  useEffect(() => {
    if (submittedRef.current) return;
    const timer = setTimeout(() => {
      saveQuizDraft(profile.uid, {
        quizId: quiz.id,
        currentIndex,
        answers,
        flaggedIds,
        confidenceMap,
        elapsedSeconds,
        remainingSeconds,
      }).catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, answers, flaggedIds, confidenceMap]);

  const recordTimeForCurrent = () => {
    if (!currentQuestion) return;
    const spent = Math.max(1, Math.round((Date.now() - questionStartRef.current) / 1000));
    setQuestionTimeMap((prev) => ({
      ...prev,
      [currentQuestion.id]: (prev[currentQuestion.id] ?? 0) + spent,
    }));
    questionStartRef.current = Date.now();
  };

  // Adaptive Quiz Engine (Feature 17A): re-picks next unvisited question matching target difficulty
  const goToNextQuestion = () => {
    recordTimeForCurrent();
    if (currentIndex >= orderedQuestions.length - 1) return;

    if (quiz.difficulty === 'Adaptive' && currentQuestion) {
      const currAns = answers[currentQuestion.id] || [];
      const correct = isAnswerCorrect(currentQuestion, currAns);
      const currDiffIdx = DIFF_ORDER.indexOf(currentQuestion.difficulty);
      const targetDiffIdx = correct
        ? Math.min(DIFF_ORDER.length - 1, currDiffIdx + 1)
        : Math.max(0, currDiffIdx - 1);
      const targetDiff = DIFF_ORDER[targetDiffIdx];

      const remaining = orderedQuestions.slice(currentIndex + 1);
      const matchIdx = remaining.findIndex((q) => q.difficulty === targetDiff);
      if (matchIdx > 0) {
        const chosen = remaining[matchIdx];
        const reorderedRemaining = [
          chosen,
          ...remaining.filter((_, idx) => idx !== matchIdx),
        ];
        setOrderedQuestions([...orderedQuestions.slice(0, currentIndex + 1), ...reorderedRemaining]);
        setAdaptiveNotice(
          correct
            ? `Adaptive Engine stepped up to ${targetDiff} difficulty.`
            : `Adaptive Engine adjusted to ${targetDiff} difficulty for reinforcement.`
        );
      } else {
        setAdaptiveNotice('');
      }
    }

    setCurrentIndex((i) => i + 1);
  };

  const goToIndex = (idx: number) => {
    recordTimeForCurrent();
    setAdaptiveNotice('');
    setCurrentIndex(idx);
  };

  const handleSelectOption = (option: string) => {
    if (!currentQuestion) return;
    if (mode === 'practice' && checkedPracticeIds[currentQuestion.id]) return;

    if (currentQuestion.type === 'multi_select') {
      setAnswers((prev) => {
        const existing = prev[currentQuestion.id] || [];
        const next = existing.includes(option)
          ? existing.filter((o) => o !== option)
          : [...existing, option];
        return { ...prev, [currentQuestion.id]: next };
      });
    } else {
      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: [option] }));
    }
  };

  const handleToggleFlag = (id: string) => {
    setFlaggedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBookmarkCurrent = async () => {
    if (!currentQuestion) return;
    const isBm = bookmarkedQuestionIds.has(currentQuestion.id);
    await toggleBookmark(
      profile.uid,
      {
        questionId: currentQuestion.id,
        subject: quiz.subject,
        topic: currentQuestion.conceptTag || quiz.topic,
        difficulty: currentQuestion.difficulty,
        type: currentQuestion.type,
        prompt: currentQuestion.prompt,
        options: currentQuestion.options,
        correctAnswers: currentQuestion.correctAnswers,
        explanation: currentQuestion.explanation,
      },
      isBm
    );
    onBookmarkChanged();
  };

  const handleReportCurrent = async () => {
    if (!currentQuestion) return;
    const qbId = `qb_${quiz.id}_${currentQuestion.id}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
    await reportQuestionItem(qbId, 'Reported during quiz session for review');
    setReportFeedback('Question flagged for admin quality review.');
    setTimeout(() => setReportFeedback(''), 3000);
  };

  const handleFinalizeSubmit = async (autoExpired = false) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setShowConfirmModal(false);
    recordTimeForCurrent();

    try {
      const results: QuestionAttemptResult[] = orderedQuestions.map((q) => {
        const selected = answers[q.id] || [];
        const correct = isAnswerCorrect(q, selected);
        return {
          questionId: q.id,
          prompt: q.prompt,
          topic: q.conceptTag || quiz.topic,
          difficulty: q.difficulty,
          isCorrect: correct,
          timeSeconds: questionTimeMap[q.id] ?? Math.max(2, Math.round(elapsedSeconds / orderedQuestions.length)),
          confidence: confidenceMap[q.id] ?? 'medium',
          selectedAnswers: selected,
          correctAnswers: q.correctAnswers,
        };
      });

      const correctCount = results.filter((r) => r.isCorrect).length;
      const accuracyPct = Math.round((correctCount / results.length) * 100);

      // Speed bonus rewards fast completion ONLY scaled by accuracy (speed without sacrificing accuracy)
      const timeRatio = Math.max(0, remainingSeconds / Math.max(1, initialSeconds));
      const speedBonus =
        accuracyPct >= 60
          ? Math.round(timeRatio * (mode === 'challenge' ? 60 : 30) * (accuracyPct / 100))
          : 0;
      const baseXp = correctCount * (mode === 'challenge' ? 25 : 15) + 20;
      const xpEarned = baseXp + speedBonus;

      // Confidence Calibration: alignment between confidence rating and correctness
      let calibScoreSum = 0;
      results.forEach((r) => {
        if (r.confidence === 'high') calibScoreSum += r.isCorrect ? 100 : 15;
        else if (r.confidence === 'medium') calibScoreSum += r.isCorrect ? 85 : 55;
        else calibScoreSum += r.isCorrect ? 65 : 80;
      });
      const confidenceCalibration = Math.round(calibScoreSum / results.length);

      const { attempt, updatedProfile } = await submitQuizAttempt({
        profile,
        quiz,
        questionResults: results,
        score: accuracyPct,
        correctCount,
        timeTakenSeconds: elapsedSeconds,
        speedBonus,
        xpEarned,
        confidenceCalibration,
        battleId,
      });

      onComplete(attempt, updatedProfile);
    } catch (err) {
      submittedRef.current = false;
      setSubmitting(false);
      if (!autoExpired) {
        alert(err instanceof Error ? err.message : 'Failed to submit quiz.');
      }
    }
  };

  if (!currentQuestion) return null;

  const currentSelected = answers[currentQuestion.id] || [];
  const isPracticeChecked = mode === 'practice' && checkedPracticeIds[currentQuestion.id];
  const currentCorrect = isAnswerCorrect(currentQuestion, currentSelected);
  const currentConfidence = confidenceMap[currentQuestion.id] ?? 'medium';
  const isWarningTime = remainingSeconds <= 60;
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;

  return (
    <div className="space-y-6">
      {/* Top Assessment Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {quiz.subject} · {quiz.topic} · {quiz.difficulty}
          </div>
          <h1 className="text-lg font-bold font-display">{quiz.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Mode Switcher before checking answers */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['practice', 'exam', 'challenge'] as QuizMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  mode === m
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg font-mono text-sm font-semibold tabular-nums border ${
              isWarningTime
                ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>
              {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
            </span>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white whitespace-nowrap"
          >
            Save &amp; Exit
          </button>
        </div>
      </div>

      {isWarningTime && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Less than 60 seconds remaining. Your quiz will submit automatically when the timer expires.</span>
        </div>
      )}

      {draftRestored && (
        <div className="text-xs text-blue-600 dark:text-blue-400">
          Previous in-progress quiz session restored automatically.
        </div>
      )}

      {adaptiveNotice && (
        <div className="text-xs font-medium text-violet-700 dark:text-violet-300">
          {adaptiveNotice}
        </div>
      )}

      {/* Main 2-Column Quiz Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question Stage */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              Question {currentIndex + 1} of {orderedQuestions.length} · {currentQuestion.difficulty} · {currentQuestion.type.replace('_', ' ')}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleFlag(currentQuestion.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  flaggedIds.includes(currentQuestion.id)
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{flaggedIds.includes(currentQuestion.id) ? 'Flagged' : 'Mark for Review'}</span>
              </button>

              <button
                type="button"
                onClick={handleBookmarkCurrent}
                className={`p-2 rounded-lg border transition-colors ${
                  bookmarkedQuestionIds.has(currentQuestion.id)
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500'
                }`}
                title="Bookmark question"
              >
                <Bookmark className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleReportCurrent}
                className="text-xs text-slate-500 hover:text-red-600 px-2 py-1"
              >
                Report
              </button>
            </div>
          </div>

          {reportFeedback && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400">{reportFeedback}</div>
          )}

          <h2 className="text-lg lg:text-xl font-semibold text-slate-950 dark:text-white leading-relaxed">
            {currentQuestion.prompt}
          </h2>

          {/* Answer Controls */}
          {currentQuestion.type === 'fill_blank' ? (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Type your answer
              </label>
              <input
                type="text"
                value={currentSelected[0] ?? ''}
                disabled={Boolean(isPracticeChecked)}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: [e.target.value] }))}
                placeholder="Enter exact term or value..."
                className="w-full px-4 py-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {currentQuestion.options.map((opt, idx) => {
                const selected = currentSelected.includes(opt);
                const isRightOption = currentQuestion.correctAnswers.includes(opt);

                let style =
                  'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-blue-500';
                if (isPracticeChecked) {
                  if (isRightOption) {
                    style =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100';
                  } else if (selected && !isRightOption) {
                    style = 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-100';
                  }
                } else if (selected) {
                  style =
                    'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100';
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectOption(opt)}
                    className={`w-full text-left px-4 py-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${style}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs font-mono font-semibold shrink-0">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className="text-sm font-medium">{opt}</span>
                    </div>
                    {isPracticeChecked && isRightOption && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {isPracticeChecked && selected && !isRightOption && (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Confidence Tracker (Feature 17D) */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Confidence:
              </span>
              {(['low', 'medium', 'high'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setConfidenceMap((prev) => ({ ...prev, [currentQuestion.id]: lvl }))}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize border transition-colors ${
                    currentConfidence === lvl
                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>

            {mode === 'practice' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setShowHintIds((prev) => ({ ...prev, [currentQuestion.id]: !prev[currentQuestion.id] }))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-violet-500 whitespace-nowrap"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>Hint</span>
                </button>
                {!isPracticeChecked && currentSelected.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setCheckedPracticeIds((prev) => ({ ...prev, [currentQuestion.id]: true }))
                    }
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white whitespace-nowrap"
                  >
                    Check Answer
                  </button>
                )}
              </div>
            )}
          </div>

          {mode === 'practice' && showHintIds[currentQuestion.id] && (
            <div className="p-3.5 rounded-lg bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 text-xs text-violet-900 dark:text-violet-200">
              <strong>Hint:</strong> {currentQuestion.hint}
            </div>
          )}

          {isPracticeChecked && (
            <div
              className={`p-4 rounded-lg border text-xs space-y-1 ${
                currentCorrect
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-900 dark:text-red-100'
              }`}
            >
              <div className="font-semibold">
                {currentCorrect ? 'Correct!' : `Incorrect — Correct Answer: ${currentQuestion.correctAnswers.join(', ')}`}
              </div>
              <p>{currentQuestion.explanation}</p>
            </div>
          )}

          {/* Prev / Next Footer */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => goToIndex(Math.max(0, currentIndex - 1))}
              disabled={currentIndex === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            {currentIndex < orderedQuestions.length - 1 ? (
              <button
                type="button"
                onClick={goToNextQuestion}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Submit Quiz</span>
              </button>
            )}
          </div>
        </div>

        {/* Question Navigation Panel */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold font-display">Question Navigator</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {answeredCount}/{orderedQuestions.length} answered
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {orderedQuestions.map((q, idx) => {
              const isAnswered = (answers[q.id]?.length ?? 0) > 0;
              const isFlagged = flaggedIds.includes(q.id);
              const isCurrent = idx === currentIndex;

              let cellClass =
                'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400';
              if (isCurrent) {
                cellClass = 'bg-blue-600 border-blue-600 text-white';
              } else if (isFlagged) {
                cellClass =
                  'bg-amber-50 dark:bg-amber-950/50 border-amber-400 text-amber-700 dark:text-amber-300';
              } else if (isAnswered) {
                cellClass =
                  'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-700 dark:text-emerald-300';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => goToIndex(idx)}
                  className={`h-10 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors ${cellClass}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>Answered: {answeredCount}</div>
            <div>Unanswered: {orderedQuestions.length - answeredCount}</div>
            <div>Marked for Review: {flaggedIds.length}</div>
          </div>

          <button
            type="button"
            onClick={() => setShowConfirmModal(true)}
            disabled={submitting}
            className="w-full py-2.5 text-sm font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors"
          >
            Finish &amp; Submit Quiz
          </button>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-bold font-display">Submit Assessment?</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              You have answered <strong>{answeredCount}</strong> of{' '}
              <strong>{orderedQuestions.length}</strong> questions
              {flaggedIds.length > 0 ? ` (${flaggedIds.length} marked for review)` : ''}.
              {answeredCount < orderedQuestions.length &&
                ' Unanswered questions will be scored as incorrect.'}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Keep Reviewing
              </button>
              <button
                type="button"
                onClick={() => handleFinalizeSubmit(false)}
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Confirm Submit</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
