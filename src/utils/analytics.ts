import {
  DifficultyLevel,
  MistakeEntry,
  QuestionBankItem,
  QuizAttempt,
} from '../types/quizverse';

export interface SubjectMetric {
  subject: string;
  attempts: number;
  questions: number;
  correct: number;
  accuracy: number;
  avgTimeSeconds: number;
}

export interface TopicMetric {
  topic: string;
  subject: string;
  questions: number;
  correct: number;
  accuracy: number;
  mistakeCount: number;
}

export interface DifficultyMetric {
  difficulty: DifficultyLevel;
  questions: number;
  correct: number;
  accuracy: number;
}

export interface PerformanceSummary {
  totalQuizzes: number;
  totalQuestions: number;
  totalCorrect: number;
  overallAccuracy: number;
  averageScore: number;
  bestScore: number;
  averageCompletionTime: number;
  improvementPercentage: number;
  confidenceCalibrationAvg: number;
  subjectMetrics: SubjectMetric[];
  topicMetrics: TopicMetric[];
  difficultyMetrics: DifficultyMetric[];
  weeklyActivity: Array<{ label: string; quizzes: number; accuracy: number }>;
  scoreTimeline: Array<{ label: string; score: number; title: string }>;
  weakSubjects: SubjectMetric[];
  weakTopics: TopicMetric[];
  strongTopics: TopicMetric[];
  repeatedMistakes: MistakeEntry[];
  topicsForRevision: string[];
}

export function extractTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null) {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

export function computePerformanceSummary(
  attempts: QuizAttempt[],
  mistakes: MistakeEntry[]
): PerformanceSummary {
  const sorted = [...attempts].sort(
    (a, b) =>
      (a.createdAtMs ?? extractTimestampMs(a.createdAt)) -
      (b.createdAtMs ?? extractTimestampMs(b.createdAt))
  );

  const totalQuizzes = sorted.length;
  let totalQuestions = 0;
  let totalCorrect = 0;
  let totalScore = 0;
  let bestScore = 0;
  let totalTime = 0;
  let totalCalibration = 0;

  const subjectMap = new Map<
    string,
    { attempts: number; questions: number; correct: number; totalTime: number }
  >();
  const topicMap = new Map<
    string,
    { subject: string; questions: number; correct: number; mistakeCount: number }
  >();
  const diffMap = new Map<DifficultyLevel, { questions: number; correct: number }>([
    ['Easy', { questions: 0, correct: 0 }],
    ['Medium', { questions: 0, correct: 0 }],
    ['Hard', { questions: 0, correct: 0 }],
    ['Expert', { questions: 0, correct: 0 }],
  ]);

  for (const att of sorted) {
    totalQuestions += att.totalQuestions;
    totalCorrect += att.correctCount;
    totalScore += att.score;
    if (att.score > bestScore) bestScore = att.score;
    totalTime += att.timeTakenSeconds;
    totalCalibration += att.confidenceCalibration ?? 0;

    const sEntry = subjectMap.get(att.subject) ?? {
      attempts: 0,
      questions: 0,
      correct: 0,
      totalTime: 0,
    };
    sEntry.attempts += 1;
    sEntry.questions += att.totalQuestions;
    sEntry.correct += att.correctCount;
    sEntry.totalTime += att.timeTakenSeconds;
    subjectMap.set(att.subject, sEntry);

    for (const qr of att.questionResults || []) {
      const tKey = `${att.subject}::${qr.topic || att.topic}`;
      const tEntry = topicMap.get(tKey) ?? {
        subject: att.subject,
        questions: 0,
        correct: 0,
        mistakeCount: 0,
      };
      tEntry.questions += 1;
      if (qr.isCorrect) tEntry.correct += 1;
      topicMap.set(tKey, tEntry);

      const dKey: DifficultyLevel = ['Easy', 'Medium', 'Hard', 'Expert'].includes(qr.difficulty)
        ? qr.difficulty
        : 'Medium';
      const dEntry = diffMap.get(dKey)!;
      dEntry.questions += 1;
      if (qr.isCorrect) dEntry.correct += 1;
    }
  }

  for (const m of mistakes) {
    if (!m.mastered) {
      const tKey = `${m.subject}::${m.topic}`;
      const tEntry = topicMap.get(tKey) ?? {
        subject: m.subject,
        questions: 0,
        correct: 0,
        mistakeCount: 0,
      };
      tEntry.mistakeCount += m.mistakeCount;
      topicMap.set(tKey, tEntry);
    }
  }

  const subjectMetrics: SubjectMetric[] = Array.from(subjectMap.entries()).map(([subject, v]) => ({
    subject,
    attempts: v.attempts,
    questions: v.questions,
    correct: v.correct,
    accuracy: v.questions > 0 ? Math.round((v.correct / v.questions) * 100) : 0,
    avgTimeSeconds: v.attempts > 0 ? Math.round(v.totalTime / v.attempts) : 0,
  }));

  const topicMetrics: TopicMetric[] = Array.from(topicMap.entries()).map(([key, v]) => {
    const [, topic] = key.split('::');
    return {
      topic,
      subject: v.subject,
      questions: v.questions,
      correct: v.correct,
      accuracy: v.questions > 0 ? Math.round((v.correct / v.questions) * 100) : 0,
      mistakeCount: v.mistakeCount,
    };
  });

  const difficultyMetrics: DifficultyMetric[] = Array.from(diffMap.entries()).map(
    ([difficulty, v]) => ({
      difficulty,
      questions: v.questions,
      correct: v.correct,
      accuracy: v.questions > 0 ? Math.round((v.correct / v.questions) * 100) : 0,
    })
  );

  // Improvement % comparing recent half vs earlier half
  let improvementPercentage = 0;
  if (sorted.length >= 2) {
    const mid = Math.floor(sorted.length / 2);
    const early = sorted.slice(0, mid);
    const recent = sorted.slice(mid);
    const earlyAvg = early.reduce((acc, a) => acc + a.score, 0) / early.length;
    const recentAvg = recent.reduce((acc, a) => acc + a.score, 0) / recent.length;
    improvementPercentage = Math.round(recentAvg - earlyAvg);
  }

  // Last 7 days activity
  const weeklyActivity: Array<{ label: string; quizzes: number; accuracy: number }> = [];
  const now = new Date();
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - d);
    const key = dt.toISOString().slice(0, 10);
    const label = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const dayAttempts = sorted.filter((a) => {
      const ms = a.createdAtMs ?? extractTimestampMs(a.createdAt);
      return ms > 0 && new Date(ms).toISOString().slice(0, 10) === key;
    });
    const qSum = dayAttempts.reduce((acc, a) => acc + a.totalQuestions, 0);
    const cSum = dayAttempts.reduce((acc, a) => acc + a.correctCount, 0);
    weeklyActivity.push({
      label,
      quizzes: dayAttempts.length,
      accuracy: qSum > 0 ? Math.round((cSum / qSum) * 100) : 0,
    });
  }

  const scoreTimeline = sorted.slice(-12).map((a, idx) => ({
    label: `#${idx + 1}`,
    score: a.score,
    title: a.quizTitle,
  }));

  const weakSubjects = subjectMetrics.filter((s) => s.accuracy < 75).sort((a, b) => a.accuracy - b.accuracy);
  const weakTopics = topicMetrics
    .filter((t) => t.accuracy < 75 || t.mistakeCount > 0)
    .sort((a, b) => a.accuracy - b.accuracy || b.mistakeCount - a.mistakeCount);
  const strongTopics = topicMetrics
    .filter((t) => t.questions >= 2 && t.accuracy >= 80 && t.mistakeCount === 0)
    .sort((a, b) => b.accuracy - a.accuracy);
  const repeatedMistakes = mistakes
    .filter((m) => !m.mastered && m.mistakeCount >= 2)
    .sort((a, b) => b.mistakeCount - a.mistakeCount);

  const topicsForRevision = Array.from(
    new Set([
      ...repeatedMistakes.map((m) => m.topic),
      ...weakTopics.slice(0, 5).map((t) => t.topic),
    ])
  );

  return {
    totalQuizzes,
    totalQuestions,
    totalCorrect,
    overallAccuracy: totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
    averageScore: totalQuizzes > 0 ? Math.round(totalScore / totalQuizzes) : 0,
    bestScore,
    averageCompletionTime: totalQuizzes > 0 ? Math.round(totalTime / totalQuizzes) : 0,
    improvementPercentage,
    confidenceCalibrationAvg: totalQuizzes > 0 ? Math.round(totalCalibration / totalQuizzes) : 0,
    subjectMetrics,
    topicMetrics,
    difficultyMetrics,
    weeklyActivity,
    scoreTimeline,
    weakSubjects,
    weakTopics,
    strongTopics,
    repeatedMistakes,
    topicsForRevision,
  };
}

export interface QuestionDifficultyAnalysis {
  calibratedLabel: 'Easy' | 'Medium' | 'Difficult' | 'Calibrating';
  hasSufficientPopulation: boolean;
  populationAccuracy: number | null;
  avgTimeSeconds: number | null;
  totalAttempts: number;
  note: string;
}

/**
 * Section 7: Smart Difficulty Analysis
 * Never classifies based on a single user's result alone when population data is unavailable.
 */
export function analyzeQuestionPopulationDifficulty(
  item: QuestionBankItem,
  userQuestionAccuracy?: number | null
): QuestionDifficultyAnalysis {
  const MIN_POPULATION_ATTEMPTS = 5;
  if (item.totalAttempts < MIN_POPULATION_ATTEMPTS) {
    return {
      calibratedLabel: 'Calibrating',
      hasSufficientPopulation: false,
      populationAccuracy:
        item.totalAttempts > 0 ? Math.round((item.correctAttempts / item.totalAttempts) * 100) : null,
      avgTimeSeconds:
        item.totalAttempts > 0 ? Math.round(item.totalTimeSeconds / item.totalAttempts) : null,
      totalAttempts: item.totalAttempts,
      note: `Needs ${MIN_POPULATION_ATTEMPTS - item.totalAttempts} more learner attempts for population calibration (authored as ${item.authorDifficulty}).`,
    };
  }

  const populationAccuracy = Math.round((item.correctAttempts / item.totalAttempts) * 100);
  const avgTimeSeconds = Math.round(item.totalTimeSeconds / item.totalAttempts);

  let calibratedLabel: 'Easy' | 'Medium' | 'Difficult' = 'Medium';
  if (populationAccuracy >= 75 && avgTimeSeconds <= 35) {
    calibratedLabel = 'Easy';
  } else if (populationAccuracy < 50 || avgTimeSeconds >= 55) {
    calibratedLabel = 'Difficult';
  }

  const userNote =
    userQuestionAccuracy !== undefined && userQuestionAccuracy !== null
      ? ` Your accuracy: ${userQuestionAccuracy}%.`
      : '';

  return {
    calibratedLabel,
    hasSufficientPopulation: true,
    populationAccuracy,
    avgTimeSeconds,
    totalAttempts: item.totalAttempts,
    note: `${populationAccuracy}% population accuracy across ${item.totalAttempts} attempts (avg ${avgTimeSeconds}s).${userNote}`,
  };
}

export function evaluateEarnedBadges(params: {
  totalQuizzes: number;
  overallAccuracy: number;
  streak: number;
  speedBonusEarned: number;
  xp: number;
  existingBadges: string[];
}): string[] {
  const set = new Set(params.existingBadges);
  if (params.totalQuizzes >= 1) set.add('Rising Star');
  if (params.totalQuizzes >= 10) set.add('Quiz Master');
  if (params.totalQuizzes >= 3 && params.overallAccuracy >= 85) set.add('Accuracy Expert');
  if (params.speedBonusEarned >= 20) set.add('Speed Champion');
  if (params.streak >= 3) set.add('Consistency King');
  return Array.from(set);
}
