export type QuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'multi_select';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard' | 'Expert';
export type QuizDifficultyOption = DifficultyLevel | 'Adaptive';
export type QuizMode = 'practice' | 'exam' | 'challenge';
export type UserRole = 'learner' | 'admin';

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  USERNAME_MIN: 2,
  USERNAME_MAX: 60,
  TITLE_MIN: 3,
  TITLE_MAX: 160,
  DESC_MAX: 500,
  SUBJECT_MAX: 80,
  TOPIC_MAX: 120,
  PROMPT_MAX: 1000,
  HINT_MAX: 400,
  EXPLANATION_MAX: 1500,
  MAX_QUESTIONS: 30,
};

export interface QuizQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  difficulty: DifficultyLevel;
  options: string[];
  correctAnswers: string[];
  hint: string;
  explanation: string;
  conceptTag?: string;
}

export interface Quiz {
  id: string;
  creatorId: string;
  creatorName: string;
  title: string;
  description: string;
  subject: string;
  topic: string;
  difficulty: QuizDifficultyOption;
  mode: QuizMode;
  timeLimitSeconds: number;
  questionCount: number;
  questions: QuizQuestion[];
  isPublic: boolean;
  isDaily: boolean;
  dailyDate: string;
  battleCode: string;
  attemptsCount: number;
  avgScore: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuestionBankItem {
  id: string;
  quizId: string;
  creatorId: string;
  subject: string;
  topic: string;
  type: QuestionType;
  authorDifficulty: DifficultyLevel;
  prompt: string;
  options: string[];
  correctAnswers: string[];
  hint: string;
  explanation: string;
  totalAttempts: number;
  correctAttempts: number;
  totalTimeSeconds: number;
  reportCount: number;
  reportReason: string;
  isApproved: boolean;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuestionAttemptResult {
  questionId: string;
  prompt: string;
  topic: string;
  difficulty: DifficultyLevel;
  isCorrect: boolean;
  timeSeconds: number;
  confidence: 'low' | 'medium' | 'high';
  selectedAnswers: string[];
  correctAnswers: string[];
}

export interface QuizAttempt {
  id: string;
  userId: string;
  username: string;
  quizId: string;
  quizTitle: string;
  subject: string;
  topic: string;
  difficulty: QuizDifficultyOption;
  mode: QuizMode;
  score: number;
  xpEarned: number;
  speedBonus: number;
  correctCount: number;
  totalQuestions: number;
  timeTakenSeconds: number;
  confidenceCalibration: number;
  questionResults: QuestionAttemptResult[];
  battleId: string;
  isDaily: boolean;
  dailyDate: string;
  createdAtMs?: number;
  createdAt?: unknown;
}

export interface UserProfile {
  uid: string;
  username: string;
  email: string;
  photoURL: string;
  role: UserRole;
  xp: number;
  level: number;
  streak: number;
  lastQuizDate: string;
  totalQuizzes: number;
  totalQuestions: number;
  totalCorrect: number;
  bestScore: number;
  totalTimeSeconds: number;
  badges: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  uid: string;
  username: string;
  photoURL: string;
  xp: number;
  weeklyXp: number;
  monthlyXp: number;
  level: number;
  totalQuizzes: number;
  accuracy: number;
  streak: number;
  topSubject: string;
  badges: string[];
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface MistakeEntry {
  id: string;
  userId: string;
  questionId: string;
  quizId: string;
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswers: string[];
  lastSelectedAnswers: string[];
  explanation: string;
  mistakeCount: number;
  mastered: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookmarkEntry {
  id: string;
  userId: string;
  questionId: string;
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswers: string[];
  explanation: string;
  createdAt?: unknown;
}

export interface QuizDraft {
  quizId: string;
  userId: string;
  currentIndex: number;
  answers: Record<string, string[]>;
  flaggedIds: string[];
  confidenceMap: Record<string, 'low' | 'medium' | 'high'>;
  elapsedSeconds: number;
  remainingSeconds: number;
  updatedAt?: unknown;
}

export interface QuizBattle {
  id: string;
  quizId: string;
  battleCode: string;
  hostId: string;
  hostName: string;
  quizTitle: string;
  subject: string;
  isPublic: boolean;
  createdAt?: unknown;
}

export interface BattleParticipant {
  uid: string;
  username: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  timeTakenSeconds: number;
  completedAt?: unknown;
}

export interface DailyQuizRecord {
  dateKey: string;
  quizId: string;
  title: string;
  subject: string;
  topic: string;
  isPublic: boolean;
  createdAt?: unknown;
}

export interface DailyLeaderboardEntry {
  uid: string;
  username: string;
  score: number;
  xpEarned: number;
  timeTakenSeconds: number;
  completedAt?: unknown;
}

export interface AIExplanation {
  whyCorrect: string;
  whySelectedIncorrect: string;
  stepByStep: string[];
  simpleExample: string;
  relatedConcepts: string[];
  learningTips: string[];
}

export interface AIStudyRecommendation {
  summary: string;
  suggestedDifficulty: DifficultyLevel;
  recommendedTopics: Array<{
    topic: string;
    subject: string;
    reason: string;
    priority: string;
  }>;
  practiceSchedule: Array<{
    day: string;
    focus: string;
    durationMinutes: number;
    activity: string;
  }>;
  nextQuizSuggestions: Array<{
    title: string;
    subject: string;
    topic: string;
    difficulty: DifficultyLevel;
    rationale: string;
  }>;
}

export interface QualityCheckReport {
  overallScore: number;
  summary: string;
  issues: Array<{
    questionIndex: number;
    severity: string;
    issue: string;
    suggestion: string;
  }>;
}
