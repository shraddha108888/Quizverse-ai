import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  FileUp,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import {
  DifficultyLevel,
  QualityCheckReport,
  QuestionType,
  Quiz,
  QuizDifficultyOption,
  QuizMode,
  QuizQuestion,
  UserProfile,
} from '../types/quizverse';
import { createQuizBattle, saveQuizAndBankQuestions } from '../services/firestoreService';

const SUBJECTS = [
  'Computer Science',
  'Mathematics',
  'Physics',
  'Biology',
  'Chemistry',
  'Artificial Intelligence',
  'Economics',
  'World History',
  'Literature',
  'General Knowledge',
];

interface QuizGeneratorViewProps {
  profile: UserProfile;
  initialTopic?: string;
  initialSubject?: string;
  initialWeakAreas?: string[];
  onStartQuiz: (quiz: Quiz, battleId?: string) => void;
  onQuizSaved: (quiz: Quiz) => void;
}

export const QuizGeneratorView: React.FC<QuizGeneratorViewProps> = ({
  profile,
  initialTopic = '',
  initialSubject = 'Computer Science',
  initialWeakAreas = [],
  onStartQuiz,
  onQuizSaved,
}) => {
  const [topic, setTopic] = useState(initialTopic);
  const [subject, setSubject] = useState(initialSubject);
  const [customSubject, setCustomSubject] = useState('');
  const [difficulty, setDifficulty] = useState<QuizDifficultyOption>('Medium');
  const [mode, setMode] = useState<QuizMode>('practice');
  const [questionCount, setQuestionCount] = useState(6);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(5);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>(['mcq', 'true_false']);
  const [isPublic, setIsPublic] = useState(true);

  const [documentName, setDocumentName] = useState('');
  const [documentText, setDocumentText] = useState('');
  const [documentFile, setDocumentFile] = useState<{ mimeType: string; dataBase64: string } | null>(null);

  const [generating, setGenerating] = useState(false);
  const [regeneratingIdx, setRegeneratingIdx] = useState<number | null>(null);
  const [checkingQuality, setCheckingQuality] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<QuizQuestion[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [qualityReport, setQualityReport] = useState<QualityCheckReport | null>(null);
  const [battleCodeCreated, setBattleCodeCreated] = useState('');

  const activeSubject = subject === 'Custom' ? customSubject.trim() || 'General' : subject;

  const toggleQuestionType = (t: QuestionType) => {
    setQuestionTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length > 1 ? prev.filter((x) => x !== t) : prev;
      }
      return [...prev, t];
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.size > 9 * 1024 * 1024) {
      setError('Document must be under 9 MB.');
      return;
    }

    setDocumentName(file.name);
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setDocumentFile({ mimeType: 'application/pdf', dataBase64: base64 });
        setDocumentText('');
      };
      reader.readAsDataURL(file);
    } else {
      const text = await file.text();
      setDocumentText(text.slice(0, 30000));
      setDocumentFile(null);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setQualityReport(null);
    setBattleCodeCreated('');

    if (!topic.trim() && !documentText.trim() && !documentFile && initialWeakAreas.length === 0) {
      setError('Enter a topic or upload a PDF/text study document.');
      return;
    }

    setGenerating(true);
    try {
      const resp = await fetch('/api/ai/generate-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          subject: activeSubject,
          difficulty,
          questionCount,
          questionTypes,
          documentText: documentText.trim(),
          documentFile,
          weakAreas: initialWeakAreas,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to generate quiz.');
      }
      setDraftTitle(data.title);
      setDraftDesc(data.description);
      setDraftQuestions(data.questions);
      setEditingIdx(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateOne = async (idx: number) => {
    const target = draftQuestions[idx];
    if (!target) return;
    setRegeneratingIdx(idx);
    setError('');
    try {
      const resp = await fetch('/api/ai/regenerate-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeSubject,
          topic: topic.trim() || target.conceptTag || activeSubject,
          difficulty: target.difficulty,
          type: target.type,
          existingPrompts: draftQuestions.map((q) => q.prompt),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Regeneration failed.');
      setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? data.question : q)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate question.');
    } finally {
      setRegeneratingIdx(null);
    }
  };

  const handleRunQualityCheck = async () => {
    if (draftQuestions.length === 0) return;
    setCheckingQuality(true);
    setError('');
    try {
      const resp = await fetch('/api/ai/quality-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: draftQuestions }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Quality check failed.');
      setQualityReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quality check failed.');
    } finally {
      setCheckingQuality(false);
    }
  };

  const persistDraftQuiz = async (launchBattle = false): Promise<{ quiz: Quiz; battleId?: string }> => {
    const quizId = `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const saved = await saveQuizAndBankQuestions(
      {
        id: quizId,
        creatorId: profile.uid,
        creatorName: profile.username,
        title: draftTitle.trim() || `${activeSubject} Assessment`,
        description: draftDesc.trim() || `AI-generated quiz on ${topic || activeSubject}`,
        subject: activeSubject,
        topic: topic.trim() || initialWeakAreas[0] || activeSubject,
        difficulty,
        mode,
        timeLimitSeconds: Math.max(30, timeLimitMinutes * 60),
        questionCount: draftQuestions.length,
        questions: draftQuestions,
        isPublic: launchBattle ? true : isPublic,
        isDaily: false,
        dailyDate: '',
        battleCode: '',
        attemptsCount: 0,
        avgScore: 0,
      },
      true
    );
    onQuizSaved(saved);

    if (launchBattle) {
      const battle = await createQuizBattle(saved, profile);
      setBattleCodeCreated(battle.battleCode);
      return { quiz: saved, battleId: battle.id };
    }
    return { quiz: saved };
  };

  const handlePublishAndStart = async (launchBattle = false) => {
    if (draftQuestions.length === 0) return;
    setSaving(true);
    setError('');
    try {
      const { quiz, battleId } = await persistDraftQuiz(launchBattle);
      onStartQuiz(quiz, battleId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save quiz.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
            AI Quiz Generator
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Create tailored assessments from any topic, weak concept list, or uploaded PDF/text notes.
          </p>
        </div>
        {initialWeakAreas.length > 0 && (
          <div className="text-xs font-medium text-violet-700 dark:text-violet-300">
            Targeted Weak Areas: {initialWeakAreas.join(' · ')}
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Generator Configuration Form */}
      <form
        onSubmit={handleGenerate}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Topic or Learning Objective
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Graph Algorithms, Cellular Respiration, Quantum Tunneling..."
              maxLength={140}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Subject Domain
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              <option value="Custom">Custom Subject...</option>
            </select>
            {subject === 'Custom' && (
              <input
                type="text"
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Enter custom subject"
                maxLength={80}
                className="mt-2 w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Difficulty
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuizDifficultyOption)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
              <option value="Expert">Expert</option>
              <option value="Adaptive">Adaptive Engine</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Assessment Mode
            </label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as QuizMode)}
              className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="practice">Practice (Instant Feedback &amp; Hints)</option>
              <option value="exam">Exam (Timed · No Hints)</option>
              <option value="challenge">Time Attack (Speed Bonus XP)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Questions ({questionCount})
            </label>
            <input
              type="range"
              min={3}
              max={15}
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full accent-blue-600 mt-2"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Timer ({timeLimitMinutes} min)
            </label>
            <input
              type="range"
              min={1}
              max={30}
              value={timeLimitMinutes}
              onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
              className="w-full accent-violet-600 mt-2"
            />
          </div>
        </div>

        {/* Question Formats + Document Upload */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Question Formats
            </span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'mcq', label: 'Multiple Choice' },
                  { id: 'true_false', label: 'True / False' },
                  { id: 'fill_blank', label: 'Fill in the Blank' },
                  { id: 'multi_select', label: 'Multiple Select' },
                ] as const
              ).map((fmt) => {
                const active = questionTypes.includes(fmt.id);
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => toggleQuestionType(fmt.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Source PDF or Text Notes (Optional)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 cursor-pointer transition-colors whitespace-nowrap">
                <FileUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{documentName || 'Upload PDF / TXT / MD'}</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md,application/pdf,text/plain"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {documentName && (
                <button
                  type="button"
                  onClick={() => {
                    setDocumentName('');
                    setDocumentText('');
                    setDocumentFile(null);
                  }}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Clear file
                </button>
              )}
            </div>
            {!documentFile && (
              <textarea
                value={documentText}
                onChange={(e) => setDocumentText(e.target.value)}
                rows={2}
                placeholder="Or paste lecture notes / study text directly..."
                className="mt-2 w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="rounded accent-blue-600"
            />
            Publish questions to shared Question Bank for crowd difficulty calibration
          </label>

          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{generating ? 'Generating Assessment...' : 'Generate Quiz with AI'}</span>
          </button>
        </div>
      </form>

      {/* Generated Quiz Review & Editor */}
      {draftQuestions.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex-1 min-w-[260px] space-y-2">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full text-xl font-bold font-display bg-transparent border-b border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 focus:outline-none pb-1"
              />
              <input
                type="text"
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                className="w-full text-sm text-slate-600 dark:text-slate-400 bg-transparent border-b border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 focus:outline-none pb-1"
              />
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {activeSubject} · {draftQuestions.length} Questions · {difficulty} · {mode.toUpperCase()}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRunQualityCheck}
                disabled={checkingQuality}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-violet-500 transition-colors whitespace-nowrap"
              >
                {checkingQuality ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />}
                <span>Run Quality Check</span>
              </button>

              <button
                type="button"
                onClick={() => handlePublishAndStart(true)}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-violet-600 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition-colors whitespace-nowrap"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Start Quiz Battle</span>
              </button>

              <button
                type="button"
                onClick={() => handlePublishAndStart(false)}
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>Start Quiz</span>
              </button>
            </div>
          </div>

          {battleCodeCreated && (
            <div className="p-3 rounded-lg bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-xs text-violet-800 dark:text-violet-200">
              Battle Room Ready — Share Code: <strong className="font-mono">{battleCodeCreated}</strong>
            </div>
          )}

          {qualityReport && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Question Quality Audit
                </span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {qualityReport.overallScore}/100
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{qualityReport.summary}</p>
              {qualityReport.issues.length > 0 && (
                <ul className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {qualityReport.issues.map((iss, idx) => (
                    <li key={idx} className="text-xs text-amber-700 dark:text-amber-300">
                      Q{iss.questionIndex + 1} ({iss.severity}): {iss.issue} — {iss.suggestion}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Question List with Edit & Regenerate */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {draftQuestions.map((q, idx) => {
              const isEditing = editingIdx === idx;
              return (
                <div key={q.id} className="py-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 flex-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Question {idx + 1} · {q.type.replace('_', ' ')} · {q.difficulty} · {q.conceptTag || activeSubject}
                      </div>
                      {isEditing ? (
                        <textarea
                          value={q.prompt}
                          onChange={(e) =>
                            setDraftQuestions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, prompt: e.target.value } : item))
                            )
                          }
                          rows={2}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-blue-500 bg-slate-50 dark:bg-slate-950"
                        />
                      ) : (
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{q.prompt}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingIdx(isEditing ? null : idx)}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-600 dark:text-slate-300"
                        title="Edit question"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerateOne(idx)}
                        disabled={regeneratingIdx === idx}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-violet-500 text-slate-600 dark:text-slate-300 disabled:opacity-50"
                        title="Regenerate this question"
                      >
                        {regeneratingIdx === idx ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {draftQuestions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-500 text-slate-600 dark:text-slate-300 hover:text-red-600"
                          title="Remove question"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-3 pl-2">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {q.options.map((opt, optIdx) => (
                          <input
                            key={optIdx}
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const nextOpts = [...q.options];
                              const oldOpt = nextOpts[optIdx];
                              nextOpts[optIdx] = e.target.value;
                              const nextCorrect = q.correctAnswers.map((a) => (a === oldOpt ? e.target.value : a));
                              setDraftQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, options: nextOpts, correctAnswers: nextCorrect } : item
                                )
                              );
                            }}
                            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          />
                        ))}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">Difficulty</label>
                          <select
                            value={q.difficulty}
                            onChange={(e) =>
                              setDraftQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, difficulty: e.target.value as DifficultyLevel } : item
                                )
                              )
                            }
                            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                            <option value="Expert">Expert</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Correct Answer(s) (comma-separated for multi-select)
                          </label>
                          <input
                            type="text"
                            value={q.correctAnswers.join(', ')}
                            onChange={(e) =>
                              setDraftQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        correctAnswers: e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean),
                                      }
                                    : item
                                )
                              )
                            }
                            className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={(e) =>
                          setDraftQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, explanation: e.target.value } : item))
                          )
                        }
                        placeholder="Explanation"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                      {q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {q.options.map((opt, oIdx) => {
                            const isAns = q.correctAnswers.includes(opt);
                            return (
                              <div
                                key={oIdx}
                                className={`px-3 py-1.5 rounded-lg border ${
                                  isAns
                                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 font-medium'
                                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50'
                                }`}
                              >
                                {opt}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {q.type === 'fill_blank' && (
                        <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                          Answer: {q.correctAnswers.join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
