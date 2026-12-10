import React, { useMemo, useState } from 'react';
import {
  BarChart2,
  Bookmark,
  CheckSquare,
  Flag,
  Play,
  RotateCcw,
  Search,
  Square,
} from 'lucide-react';
import {
  DifficultyLevel,
  MistakeEntry,
  QuestionBankItem,
  Quiz,
  UserProfile,
} from '../types/quizverse';
import { analyzeQuestionPopulationDifficulty } from '../utils/analytics';
import {
  reportQuestionItem,
  saveQuizAndBankQuestions,
  toggleBookmark,
} from '../services/firestoreService';

interface QuestionBankViewProps {
  profile: UserProfile;
  questions: QuestionBankItem[];
  mistakes: MistakeEntry[];
  bookmarkedIds: Set<string>;
  onBookmarkChanged: () => void;
  onStartQuiz: (quiz: Quiz) => void;
}

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  profile,
  questions,
  mistakes,
  bookmarkedIds,
  onBookmarkChanged,
  onStartQuiz,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [topicFilter, setTopicFilter] = useState('All');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | DifficultyLevel>('All');
  const [viewMode, setViewMode] = useState<'all' | 'bookmarked' | 'insights'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');

  const subjects = useMemo(
    () => ['All', ...Array.from(new Set(questions.map((q) => q.subject))).sort()],
    [questions]
  );

  const topics = useMemo(() => {
    const base = subjectFilter === 'All' ? questions : questions.filter((q) => q.subject === subjectFilter);
    return ['All', ...Array.from(new Set(base.map((q) => q.topic))).sort()];
  }, [questions, subjectFilter]);

  const filteredQuestions = useMemo(() => {
    const qLower = searchTerm.trim().toLowerCase();
    return questions.filter((item) => {
      if (viewMode === 'bookmarked' && !bookmarkedIds.has(item.id) && !bookmarkedIds.has(item.quizId)) {
        // Also match by original questionId stored in bookmarks
        const matchBm = Array.from(bookmarkedIds).some((id) => item.id.endsWith(id) || id === item.id);
        if (!matchBm) return false;
      }
      if (subjectFilter !== 'All' && item.subject !== subjectFilter) return false;
      if (topicFilter !== 'All' && item.topic !== topicFilter) return false;
      if (difficultyFilter !== 'All' && item.authorDifficulty !== difficultyFilter) return false;
      if (
        qLower &&
        !item.prompt.toLowerCase().includes(qLower) &&
        !item.topic.toLowerCase().includes(qLower) &&
        !item.subject.toLowerCase().includes(qLower)
      ) {
        return false;
      }
      return true;
    });
  }, [questions, viewMode, bookmarkedIds, subjectFilter, topicFilter, difficultyFilter, searchTerm]);

  // Smart Question Insights (Section 17E): highest failure rate questions with population data
  const insightQuestions = useMemo(() => {
    return [...questions]
      .filter((q) => q.totalAttempts >= 1)
      .sort((a, b) => {
        const failA = a.totalAttempts > 0 ? 1 - a.correctAttempts / a.totalAttempts : 0;
        const failB = b.totalAttempts > 0 ? 1 - b.correctAttempts / b.totalAttempts : 0;
        return failB - failA || b.totalAttempts - a.totalAttempts;
      })
      .slice(0, 12);
  }, [questions]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 20 ? [...prev, id] : prev
    );
  };

  const handleStartCustomQuiz = async () => {
    const chosen = questions.filter((q) => selectedIds.includes(q.id));
    if (chosen.length === 0) return;
    setCreating(true);
    try {
      const quiz = await saveQuizAndBankQuestions(
        {
          id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          creatorId: profile.uid,
          creatorName: profile.username,
          title: `Custom Bank Practice (${chosen[0].subject})`,
          description: `Custom assessment built from ${chosen.length} selected Question Bank items.`,
          subject: chosen[0].subject,
          topic: chosen[0].topic,
          difficulty: 'Medium',
          mode: 'practice',
          timeLimitSeconds: chosen.length * 60,
          questionCount: chosen.length,
          questions: chosen.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            type: q.type,
            difficulty: q.authorDifficulty,
            options: q.options,
            correctAnswers: q.correctAnswers,
            hint: q.hint,
            explanation: q.explanation,
            conceptTag: q.topic,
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
      onStartQuiz(quiz);
    } finally {
      setCreating(false);
    }
  };

  const handleReattemptIncorrect = async () => {
    const incorrect = mistakes.filter((m) => !m.mastered).slice(0, 12);
    if (incorrect.length === 0) {
      setNotice('No unmastered incorrect questions found in your Mistake Notebook.');
      return;
    }
    setCreating(true);
    try {
      const quiz = await saveQuizAndBankQuestions(
        {
          id: `retry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          creatorId: profile.uid,
          creatorName: profile.username,
          title: 'Incorrect Questions Reattempt',
          description: `Targeted retry of ${incorrect.length} previously missed questions.`,
          subject: incorrect[0].subject,
          topic: incorrect[0].topic,
          difficulty: 'Adaptive',
          mode: 'practice',
          timeLimitSeconds: incorrect.length * 60,
          questionCount: incorrect.length,
          questions: incorrect.map((m) => ({
            id: m.questionId,
            prompt: m.prompt,
            type: m.type,
            difficulty: m.difficulty,
            options: m.options,
            correctAnswers: m.correctAnswers,
            hint: `Review ${m.topic} definitions carefully.`,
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
      onStartQuiz(quiz);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
            Question Bank &amp; Smart Insights
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Browse curated questions, inspect crowd-calibrated difficulty, bookmark items, or assemble custom quizzes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleReattemptIncorrect}
            disabled={creating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-violet-500 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>Reattempt Incorrect ({mistakes.filter((m) => !m.mastered).length})</span>
          </button>

          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleStartCustomQuiz}
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Custom Quiz ({selectedIds.length})</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300">
          {notice}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'all', label: `All Questions (${questions.length})` },
                { id: 'bookmarked', label: 'Bookmarked' },
                { id: 'insights', label: 'Smart Question Insights' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search questions or concepts..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>

        {viewMode !== 'insights' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setTopicFilter('All');
              }}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              {subjects.map((s) => (
                <option key={s} value={s}>
                  Subject: {s}
                </option>
              ))}
            </select>
            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              {topics.map((t) => (
                <option key={t} value={t}>
                  Topic: {t}
                </option>
              ))}
            </select>
            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value as 'All' | DifficultyLevel)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="All">Difficulty: All</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
              <option value="Expert">Expert</option>
            </select>
          </div>
        )}
      </div>

      {/* Content */}
      {viewMode === 'insights' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <div>
              <h2 className="text-lg font-bold font-display">Smart Question Insights</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Questions ranked by failure rate and population difficulty telemetry (calibrated once &ge; 5 learner attempts exist).
              </p>
            </div>
          </div>

          {insightQuestions.length === 0 ? (
            <p className="text-sm text-slate-500">
              No question attempt telemetry recorded yet. Complete quizzes to populate Smart Question Insights.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {insightQuestions.map((item) => {
                const analysis = analyzeQuestionPopulationDifficulty(item);
                const failRate =
                  item.totalAttempts > 0
                    ? Math.round(((item.totalAttempts - item.correctAttempts) / item.totalAttempts) * 100)
                    : 0;
                return (
                  <div key={item.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {item.subject} · {item.topic} · Calibrated: <strong>{analysis.calibratedLabel}</strong>
                      </div>
                      <div className="text-sm font-medium">{item.prompt}</div>
                      <div className="text-xs text-slate-500">{analysis.note}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-sm font-bold text-red-600 dark:text-red-400">{failRate}% fail rate</div>
                      <div className="text-xs text-slate-500">{item.totalAttempts} attempts</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : filteredQuestions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium">No matching questions found.</p>
          <p className="text-xs text-slate-500">
            Generate quizzes in the AI Quiz Generator to populate the Question Bank, or clear active filters.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          {filteredQuestions.map((item) => {
            const selected = selectedIds.includes(item.id);
            const isBm = Array.from(bookmarkedIds).some((id) => item.id.endsWith(id) || id === item.id);
            const analysis = analyzeQuestionPopulationDifficulty(item);

            return (
              <div key={item.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                  <button
                    type="button"
                    onClick={() => toggleSelect(item.id)}
                    className="mt-0.5 text-slate-500 hover:text-blue-600 shrink-0"
                    title="Select for custom quiz"
                  >
                    {selected ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.subject} · {item.topic} · {item.type.replace('_', ' ')} · Population:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">{analysis.calibratedLabel}</strong>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{item.prompt}</p>
                    <p className="text-xs text-slate-500">{analysis.note}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleBookmark(
                        profile.uid,
                        {
                          questionId: item.id,
                          subject: item.subject,
                          topic: item.topic,
                          difficulty: item.authorDifficulty,
                          type: item.type,
                          prompt: item.prompt,
                          options: item.options,
                          correctAnswers: item.correctAnswers,
                          explanation: item.explanation,
                        },
                        isBm
                      );
                      onBookmarkChanged();
                    }}
                    className={`p-2 rounded-lg border transition-colors ${
                      isBm
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                    title="Bookmark"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      await reportQuestionItem(item.id, 'Reported from Question Bank');
                      setNotice('Question reported for admin review.');
                    }}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600"
                    title="Report question"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
