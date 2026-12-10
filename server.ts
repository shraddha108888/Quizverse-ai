import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

dotenv.config();

const PORT = 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleGeminiError(err: unknown, res: express.Response): void {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('not configured')) {
    res.status(403).json({ error: 'Gemini API key missing or invalid. Check Settings > Secrets.' });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    res.status(429).json({ error: 'AI quota reached. Please wait a moment and try again.' });
    return;
  }
  res.status(500).json({ error: message || 'AI request failed. Please try again.' });
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED') || msg.includes('400')) {
        throw err;
      }
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 500 * Math.pow(2, i)));
      }
    }
  }
  throw lastError;
}

const QUESTION_ITEM_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    prompt: { type: Type.STRING, description: 'Clear, unambiguous question text.' },
    type: {
      type: Type.STRING,
      description: 'Question format: mcq, true_false, fill_blank, or multi_select.',
    },
    difficulty: {
      type: Type.STRING,
      description: 'Difficulty level: Easy, Medium, Hard, or Expert.',
    },
    options: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '4 options for mcq/multi_select, 2 options ["True","False"] for true_false, or [] for fill_blank.',
    },
    correctAnswers: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Exact strings matching the correct option(s), or exact expected short phrase for fill_blank.',
    },
    hint: { type: Type.STRING, description: 'A helpful non-spoiler clue for Practice Mode.' },
    explanation: { type: Type.STRING, description: 'Concise explanation of why the correct answer is right.' },
    conceptTag: { type: Type.STRING, description: 'Specific sub-concept tested by this question.' },
  },
  required: ['prompt', 'type', 'difficulty', 'options', 'correctAnswers', 'hint', 'explanation', 'conceptTag'],
};

interface GeneratedQuestionRaw {
  prompt: string;
  type: string;
  difficulty: string;
  options: string[];
  correctAnswers: string[];
  hint: string;
  explanation: string;
  conceptTag: string;
}

function normalizeQuestion(q: GeneratedQuestionRaw, fallbackDifficulty: string, idx: number) {
  const allowedTypes = ['mcq', 'true_false', 'fill_blank', 'multi_select'];
  const qType = allowedTypes.includes(q.type) ? q.type : 'mcq';
  const allowedDiffs = ['Easy', 'Medium', 'Hard', 'Expert'];
  const qDiff = allowedDiffs.includes(q.difficulty)
    ? q.difficulty
    : allowedDiffs.includes(fallbackDifficulty)
      ? fallbackDifficulty
      : 'Medium';

  let options = Array.isArray(q.options) ? q.options.map((o) => String(o).trim()).filter(Boolean) : [];
  let correctAnswers = Array.isArray(q.correctAnswers)
    ? q.correctAnswers.map((a) => String(a).trim()).filter(Boolean)
    : [];

  if (qType === 'true_false') {
    options = ['True', 'False'];
    if (!correctAnswers.length || !['True', 'False'].includes(correctAnswers[0])) {
      correctAnswers = ['True'];
    } else {
      correctAnswers = [correctAnswers[0]];
    }
  } else if (qType === 'fill_blank') {
    options = [];
    if (!correctAnswers.length) {
      correctAnswers = ['Answer'];
    }
  } else {
    if (options.length < 4) {
      while (options.length < 4) {
        options.push(`Option ${options.length + 1}`);
      }
    }
    options = options.slice(0, 6);
    const validCorrect = correctAnswers.filter((a) => options.includes(a));
    if (validCorrect.length === 0) {
      correctAnswers = [options[0]];
    } else if (qType === 'mcq') {
      correctAnswers = [validCorrect[0]];
    } else {
      correctAnswers = validCorrect;
    }
  }

  return {
    id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    prompt: sanitizeString(q.prompt, 950),
    type: qType as 'mcq' | 'true_false' | 'fill_blank' | 'multi_select',
    difficulty: qDiff as 'Easy' | 'Medium' | 'Hard' | 'Expert',
    options,
    correctAnswers,
    hint: sanitizeString(q.hint || 'Think carefully about the core definition.', 380),
    explanation: sanitizeString(q.explanation || 'Review the foundational concept for this topic.', 1400),
    conceptTag: sanitizeString(q.conceptTag || 'Core Concept', 100),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. AI Quiz Generator (Topic, Weak Areas, Adaptive Mix, or Document/PDF upload)
  app.post('/api/ai/generate-quiz', async (req, res) => {
    try {
      const topic = sanitizeString(req.body?.topic, 140);
      const subject = sanitizeString(req.body?.subject, 80) || 'General Knowledge';
      const difficulty = sanitizeString(req.body?.difficulty, 20) || 'Medium';
      const rawCount = Number(req.body?.questionCount ?? 6);
      const questionCount = Math.min(20, Math.max(1, Number.isFinite(rawCount) ? Math.round(rawCount) : 6));
      const questionTypesRaw = Array.isArray(req.body?.questionTypes) ? req.body.questionTypes : ['mcq'];
      const questionTypes = questionTypesRaw
        .map((t: unknown) => sanitizeString(t, 20))
        .filter((t: string) => ['mcq', 'true_false', 'fill_blank', 'multi_select'].includes(t));
      const allowedTypes = questionTypes.length > 0 ? questionTypes : ['mcq'];
      const documentText = sanitizeString(req.body?.documentText, 30000);
      const weakAreas = Array.isArray(req.body?.weakAreas)
        ? req.body.weakAreas.map((w: unknown) => sanitizeString(w, 120)).filter(Boolean).slice(0, 8)
        : [];
      const docFile = req.body?.documentFile as { mimeType?: string; dataBase64?: string } | undefined;

      if (!topic && !documentText && !docFile?.dataBase64 && weakAreas.length === 0) {
        res.status(400).json({ error: 'Please provide a topic, weak areas, or source document.' });
        return;
      }

      const ai = getGeminiClient();

      const difficultyInstruction =
        difficulty === 'Adaptive'
          ? 'Create a balanced mix across Easy, Medium, Hard, and Expert difficulties so an adaptive engine can step difficulty up or down.'
          : `Target difficulty: ${difficulty}.`;

      const typeInstruction = `Use these question types distributed across the quiz: ${allowedTypes.join(', ')}.
For mcq: provide exactly 4 distinct options and 1 exact matching string in correctAnswers.
For multi_select: provide 4 options and 2-3 exact matching strings in correctAnswers.
For true_false: provide options ["True", "False"] and 1 exact matching string in correctAnswers.
For fill_blank: use "_____" inside the prompt for the missing term, options [], and 1 concise canonical answer in correctAnswers.`;

      const weakInstruction =
        weakAreas.length > 0
          ? `Focus specifically on strengthening these weak concepts/topics: ${weakAreas.join(', ')}.`
          : '';

      const promptText = `You are an expert educator and psychometric assessment designer for QUIZVERSE.
Generate an engaging, rigorous quiz with an accurate title, concise description (max 160 chars), and exactly ${questionCount} unique, factually verified questions.

Subject: ${subject}
Topic: ${topic || (weakAreas.length > 0 ? weakAreas.join(', ') : 'Uploaded Study Material')}
${difficultyInstruction}
${typeInstruction}
${weakInstruction}
${documentText ? `\nSource Study Material:\n${documentText}` : ''}

Quality Rules:
1. No duplicate or near-duplicate questions.
2. No ambiguous distractors; exactly one unambiguous answer key (or exact multi-select set).
3. Include a practical non-spoiler hint and a clear educational explanation for every question.`;

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      if (docFile?.dataBase64 && docFile?.mimeType) {
        const allowedMimes = ['application/pdf', 'text/plain'];
        if (!allowedMimes.includes(docFile.mimeType)) {
          res.status(400).json({ error: 'Only PDF and plain text documents are supported.' });
          return;
        }
        if (docFile.dataBase64.length > 14_000_000) {
          res.status(400).json({ error: 'Uploaded file is too large (max ~10MB).' });
          return;
        }
        parts.push({
          inlineData: {
            mimeType: docFile.mimeType,
            data: docFile.dataBase64,
          },
        });
      }
      parts.push({ text: promptText });

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                questions: {
                  type: Type.ARRAY,
                  items: QUESTION_ITEM_SCHEMA,
                },
              },
              required: ['title', 'description', 'questions'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        description?: string;
        questions?: GeneratedQuestionRaw[];
      };

      const seenPrompts = new Set<string>();
      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
      const deduplicated: ReturnType<typeof normalizeQuestion>[] = [];
      let duplicatesRemoved = 0;

      for (let i = 0; i < rawQuestions.length; i++) {
        const normalized = normalizeQuestion(rawQuestions[i], difficulty, i);
        const key = normalized.prompt.toLowerCase().replace(/\s+/g, ' ');
        if (seenPrompts.has(key) || normalized.prompt.length < 5) {
          duplicatesRemoved++;
          continue;
        }
        seenPrompts.add(key);
        deduplicated.push(normalized);
      }

      if (deduplicated.length === 0) {
        res.status(500).json({ error: 'AI returned no valid questions. Please refine your topic and retry.' });
        return;
      }

      res.json({
        title: sanitizeString(parsed.title || `${subject}: ${topic || 'Smart Practice'}`, 150),
        description: sanitizeString(parsed.description || `Targeted assessment covering ${topic || subject}.`, 450),
        questions: deduplicated.slice(0, questionCount),
        qualityReport: {
          passed: duplicatesRemoved === 0,
          duplicatesRemoved,
          checkedCount: deduplicated.length,
        },
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 2. Regenerate Single Question
  app.post('/api/ai/regenerate-question', async (req, res) => {
    try {
      const subject = sanitizeString(req.body?.subject, 80) || 'General';
      const topic = sanitizeString(req.body?.topic, 120) || subject;
      const difficulty = sanitizeString(req.body?.difficulty, 20) || 'Medium';
      const qType = sanitizeString(req.body?.type, 20) || 'mcq';
      const existingPrompts = Array.isArray(req.body?.existingPrompts)
        ? req.body.existingPrompts.map((p: unknown) => sanitizeString(p, 300)).slice(0, 20)
        : [];

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Generate 1 brand new ${difficulty} ${qType} question on ${subject} (${topic}).
Avoid duplicating any of these existing questions:
${existingPrompts.map((p: string, i: number) => `${i + 1}. ${p}`).join('\n')}`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: QUESTION_ITEM_SCHEMA,
          },
        })
      );

      const raw = JSON.parse((response.text ?? '{}').trim()) as GeneratedQuestionRaw;
      res.json({ question: normalizeQuestion(raw, difficulty, 0) });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 3. Question Quality Checker (Feature 17J)
  app.post('/api/ai/quality-check', async (req, res) => {
    try {
      const questions = Array.isArray(req.body?.questions) ? req.body.questions.slice(0, 25) : [];
      if (questions.length === 0) {
        res.status(400).json({ error: 'Provide questions to inspect.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Audit these quiz questions for duplicates, ambiguity, incomplete stems, or potentially incorrect answer keys.
Return an overallScore (0-100) and a list of specific issues (empty array if all questions are clean and accurate).
Questions:
${JSON.stringify(questions)}`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                overallScore: { type: Type.INTEGER },
                summary: { type: Type.STRING },
                issues: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      questionIndex: { type: Type.INTEGER },
                      severity: { type: Type.STRING },
                      issue: { type: Type.STRING },
                      suggestion: { type: Type.STRING },
                    },
                    required: ['questionIndex', 'severity', 'issue', 'suggestion'],
                  },
                },
              },
              required: ['overallScore', 'summary', 'issues'],
            },
          },
        })
      );

      res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 4. AI Answer Explainer ("Explain with AI" - Section 6)
  app.post('/api/ai/explain', async (req, res) => {
    try {
      const prompt = sanitizeString(req.body?.prompt, 1000);
      const subject = sanitizeString(req.body?.subject, 80);
      const topic = sanitizeString(req.body?.topic, 120);
      const options = Array.isArray(req.body?.options) ? req.body.options.map(String) : [];
      const correctAnswers = Array.isArray(req.body?.correctAnswers) ? req.body.correctAnswers.map(String) : [];
      const selectedAnswers = Array.isArray(req.body?.selectedAnswers) ? req.body.selectedAnswers.map(String) : [];

      if (!prompt) {
        res.status(400).json({ error: 'Question prompt is required.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Provide a crystal-clear educational breakdown for a student reviewing this quiz question.
Subject: ${subject} · Topic: ${topic}
Question: ${prompt}
Options: ${options.join(' | ') || 'Free response'}
Correct Answer: ${correctAnswers.join(', ')}
Student Selected: ${selectedAnswers.length > 0 ? selectedAnswers.join(', ') : 'No answer submitted'}`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                whyCorrect: { type: Type.STRING },
                whySelectedIncorrect: { type: Type.STRING },
                stepByStep: { type: Type.ARRAY, items: { type: Type.STRING } },
                simpleExample: { type: Type.STRING },
                relatedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                learningTips: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'whyCorrect',
                'whySelectedIncorrect',
                'stepByStep',
                'simpleExample',
                'relatedConcepts',
                'learningTips',
              ],
            },
          },
        })
      );

      res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 5. AI Study Recommendations (Section 12)
  app.post('/api/ai/study-recommendations', async (req, res) => {
    try {
      const performanceSummary = req.body?.performanceSummary;
      if (!performanceSummary || typeof performanceSummary !== 'object') {
        res.status(400).json({ error: 'Performance summary data is required.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Analyze this learner's actual quiz history and generate explainable study recommendations referencing their real metrics.
Learner Performance Data:
${JSON.stringify(performanceSummary).slice(0, 12000)}`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                suggestedDifficulty: { type: Type.STRING },
                recommendedTopics: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      topic: { type: Type.STRING },
                      subject: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      priority: { type: Type.STRING },
                    },
                    required: ['topic', 'subject', 'reason', 'priority'],
                  },
                },
                practiceSchedule: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      day: { type: Type.STRING },
                      focus: { type: Type.STRING },
                      durationMinutes: { type: Type.INTEGER },
                      activity: { type: Type.STRING },
                    },
                    required: ['day', 'focus', 'durationMinutes', 'activity'],
                  },
                },
                nextQuizSuggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      subject: { type: Type.STRING },
                      topic: { type: Type.STRING },
                      difficulty: { type: Type.STRING },
                      rationale: { type: Type.STRING },
                    },
                    required: ['title', 'subject', 'topic', 'difficulty', 'rationale'],
                  },
                },
              },
              required: [
                'summary',
                'suggestedDifficulty',
                'recommendedTopics',
                'practiceSchedule',
                'nextQuizSuggestions',
              ],
            },
          },
        })
      );

      res.json(JSON.parse((response.text ?? '{}').trim()));
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 6. AI Study Assistant (Feature 17I)
  app.post('/api/ai/study-assistant', async (req, res) => {
    try {
      const messages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-12) : [];
      const context = sanitizeString(req.body?.context, 2500);
      const lastMsg = messages[messages.length - 1];
      if (!lastMsg || typeof lastMsg.text !== 'string' || !lastMsg.text.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const ai = getGeminiClient();
      const historyPrompt = messages
        .map((m: { role?: string; text?: string }) => `${m.role === 'model' ? 'Tutor' : 'Student'}: ${sanitizeString(m.text, 1500)}`)
        .join('\n');

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `${context ? `Learner Context:\n${context}\n\n` : ''}Conversation:\n${historyPrompt}\n\nRespond clearly as a knowledgeable, encouraging study tutor. Use short structured points and concrete examples.`,
          config: {
            systemInstruction:
              'You are an expert study tutor inside QUIZVERSE. Help learners understand concepts, debug mistakes, and build intuition without giving condescending filler.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      res.json({ reply: response.text ?? 'I could not generate an answer right now. Please try again.' });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 7. Daily Quiz Generator (Feature 17G)
  app.post('/api/ai/daily-quiz', async (req, res) => {
    try {
      const dateKey = sanitizeString(req.body?.dateKey, 20) || new Date().toISOString().slice(0, 10);
      const themes = [
        { subject: 'Computer Science', topic: 'Algorithms, Complexity & Distributed Systems' },
        { subject: 'Natural Sciences', topic: 'Quantum Mechanics, Thermodynamics & Cellular Biology' },
        { subject: 'Mathematics', topic: 'Probability, Linear Algebra & Number Theory' },
        { subject: 'World History & Economics', topic: 'Industrial Revolutions, Monetary Systems & Geopolitics' },
        { subject: 'Artificial Intelligence', topic: 'Neural Architectures, Transformers & Optimization' },
      ];
      const seedSum = dateKey.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      const theme = themes[seedSum % themes.length];

      const ai = getGeminiClient();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Create the official Daily Challenge Quiz for ${dateKey}.
Subject: ${theme.subject}
Topic: ${theme.topic}
Generate 5 diverse, challenging, and rewarding questions mixing mcq, true_false, and multi_select across Medium and Hard difficulty.`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                questions: {
                  type: Type.ARRAY,
                  items: QUESTION_ITEM_SCHEMA,
                },
              },
              required: ['title', 'description', 'questions'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        title?: string;
        description?: string;
        questions?: GeneratedQuestionRaw[];
      };

      const questions = (Array.isArray(parsed.questions) ? parsed.questions : [])
        .slice(0, 5)
        .map((q, i) => normalizeQuestion(q, 'Medium', i));

      if (questions.length === 0) {
        res.status(500).json({ error: 'Unable to generate daily quiz right now.' });
        return;
      }

      res.json({
        title: sanitizeString(parsed.title || `Daily Challenge · ${theme.subject}`, 150),
        description: sanitizeString(parsed.description || `Daily assessment on ${theme.topic}.`, 450),
        subject: theme.subject,
        topic: theme.topic,
        questions,
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QUIZVERSE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
