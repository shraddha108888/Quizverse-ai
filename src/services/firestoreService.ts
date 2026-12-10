import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BattleParticipant,
  BookmarkEntry,
  DailyLeaderboardEntry,
  DailyQuizRecord,
  LeaderboardEntry,
  MistakeEntry,
  QuestionAttemptResult,
  QuestionBankItem,
  Quiz,
  QuizAttempt,
  QuizBattle,
  QuizDraft,
  UserProfile,
  VALIDATION_LIMITS,
} from '../types/quizverse';
import { evaluateEarnedBadges, extractTimestampMs } from '../utils/analytics';

export const ADMIN_EMAIL = 'shraddha2110888@gmail.com';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const lbPath = `leaderboard/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      // Ensure leaderboard doc exists
      const lbRef = doc(db, 'leaderboard', user.uid);
      const lbSnap = await getDoc(lbRef);
      if (!lbSnap.exists()) {
        const acc =
          existing.totalQuestions > 0
            ? Math.round((existing.totalCorrect / existing.totalQuestions) * 100)
            : 0;
        await setDoc(lbRef, {
          uid: user.uid,
          username: clampStr(existing.username || 'Scholar', VALIDATION_LIMITS.USERNAME_MAX),
          photoURL: clampStr(existing.photoURL || '', 500),
          xp: existing.xp ?? 0,
          weeklyXp: existing.xp ?? 0,
          monthlyXp: existing.xp ?? 0,
          level: existing.level ?? 1,
          totalQuizzes: existing.totalQuizzes ?? 0,
          accuracy: acc,
          streak: existing.streak ?? 0,
          topSubject: 'General',
          badges: (existing.badges ?? []).slice(0, 20),
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      }
      return existing;
    }

    const defaultUsername = clampStr(
      user.displayName || user.email?.split('@')[0] || 'Scholar',
      VALIDATION_LIMITS.USERNAME_MAX
    );
    const safeUsername = defaultUsername.length >= 2 ? defaultUsername : 'Scholar';

    const newProfile: Record<string, unknown> = {
      uid: user.uid,
      username: safeUsername,
      email: clampStr(user.email || `${user.uid}@quizverse.app`, 120),
      photoURL: clampStr(user.photoURL || '/src/assets/images/avatar_scholar_default_1796925532413.jpg', 500),
      role: 'learner',
      xp: 0,
      level: 1,
      streak: 0,
      lastQuizDate: '',
      totalQuizzes: 0,
      totalQuestions: 0,
      totalCorrect: 0,
      bestScore: 0,
      totalTimeSeconds: 0,
      badges: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newProfile);

    await setDoc(doc(db, 'leaderboard', user.uid), {
      uid: user.uid,
      username: safeUsername,
      photoURL: clampStr(user.photoURL || '/src/assets/images/avatar_scholar_default_1796925532413.jpg', 500),
      xp: 0,
      weeklyXp: 0,
      monthlyXp: 0,
      level: 1,
      totalQuizzes: 0,
      accuracy: 0,
      streak: 0,
      topSubject: 'General',
      badges: [],
      isPublic: true,
      updatedAt: serverTimestamp(),
    });

    const created = await getDoc(userRef);
    return created.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath || lbPath);
  }
}

export async function updateUserProfileInfo(
  uid: string,
  username: string,
  photoURL: string
): Promise<void> {
  const safeName = clampStr(username, VALIDATION_LIMITS.USERNAME_MAX);
  const safePhoto = clampStr(photoURL, 500);
  if (safeName.length < 2) {
    throw new Error('Username must be at least 2 characters.');
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      username: safeName,
      photoURL: safePhoto,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', uid), {
      username: safeName,
      photoURL: safePhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveQuizAndBankQuestions(
  quiz: Omit<Quiz, 'createdAt' | 'updatedAt'>,
  publishToBank = true
): Promise<Quiz> {
  const quizId = sanitizeId(quiz.id);
  const path = `quizzes/${quizId}`;
  try {
    const cleanQuestions = quiz.questions.slice(0, 30).map((q, idx) => ({
      id: sanitizeId(q.id || `${quizId}_q${idx}`),
      prompt: clampStr(q.prompt, VALIDATION_LIMITS.PROMPT_MAX),
      type: q.type,
      difficulty: q.difficulty,
      options: q.options.slice(0, 8).map((o) => clampStr(o, 280)),
      correctAnswers: q.correctAnswers.slice(0, 8).map((a) => clampStr(a, 280)),
      hint: clampStr(q.hint || '', VALIDATION_LIMITS.HINT_MAX),
      explanation: clampStr(q.explanation || '', VALIDATION_LIMITS.EXPLANATION_MAX),
      conceptTag: clampStr(q.conceptTag || quiz.topic, 100),
    }));

    const payload = {
      id: quizId,
      creatorId: quiz.creatorId,
      creatorName: clampStr(quiz.creatorName, 60),
      title: clampStr(quiz.title, VALIDATION_LIMITS.TITLE_MAX),
      description: clampStr(quiz.description, VALIDATION_LIMITS.DESC_MAX),
      subject: clampStr(quiz.subject, VALIDATION_LIMITS.SUBJECT_MAX),
      topic: clampStr(quiz.topic, VALIDATION_LIMITS.TOPIC_MAX),
      difficulty: quiz.difficulty,
      mode: quiz.mode,
      timeLimitSeconds: Math.min(7200, Math.max(30, quiz.timeLimitSeconds)),
      questionCount: cleanQuestions.length,
      questions: cleanQuestions,
      isPublic: quiz.isPublic,
      isDaily: quiz.isDaily,
      dailyDate: clampStr(quiz.dailyDate || '', 20),
      battleCode: clampStr(quiz.battleCode || '', 24),
      attemptsCount: quiz.attemptsCount ?? 0,
      avgScore: quiz.avgScore ?? 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'quizzes', quizId), payload);

    if (publishToBank) {
      await Promise.all(
        cleanQuestions.map((q) => {
          const qbId = sanitizeId(`qb_${quizId}_${q.id}`);
          return setDoc(doc(db, 'questionBank', qbId), {
            id: qbId,
            quizId,
            creatorId: quiz.creatorId,
            subject: payload.subject,
            topic: clampStr(q.conceptTag || payload.topic, VALIDATION_LIMITS.TOPIC_MAX),
            type: q.type,
            authorDifficulty: q.difficulty,
            prompt: q.prompt,
            options: q.options,
            correctAnswers: q.correctAnswers,
            hint: q.hint,
            explanation: q.explanation,
            totalAttempts: 0,
            correctAttempts: 0,
            totalTimeSeconds: 0,
            reportCount: 0,
            reportReason: '',
            isApproved: true,
            isPublic: quiz.isPublic,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        })
      );
    }

    return { ...payload, questions: cleanQuestions } as Quiz;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAvailableQuizzes(uid: string): Promise<Quiz[]> {
  try {
    const [publicSnap, mineSnap] = await Promise.all([
      getDocs(query(collection(db, 'quizzes'), where('isPublic', '==', true), limit(50))),
      getDocs(query(collection(db, 'quizzes'), where('creatorId', '==', uid), limit(50))),
    ]);

    const map = new Map<string, Quiz>();
    publicSnap.forEach((d) => map.set(d.id, d.data() as Quiz));
    mineSnap.forEach((d) => map.set(d.id, d.data() as Quiz));

    return Array.from(map.values()).sort(
      (a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'quizzes');
  }
}

export async function fetchQuestionBank(uid: string): Promise<QuestionBankItem[]> {
  try {
    const [publicSnap, mineSnap] = await Promise.all([
      getDocs(query(collection(db, 'questionBank'), where('isPublic', '==', true), limit(120))),
      getDocs(query(collection(db, 'questionBank'), where('creatorId', '==', uid), limit(80))),
    ]);

    const map = new Map<string, QuestionBankItem>();
    publicSnap.forEach((d) => map.set(d.id, d.data() as QuestionBankItem));
    mineSnap.forEach((d) => map.set(d.id, d.data() as QuestionBankItem));

    return Array.from(map.values()).sort(
      (a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questionBank');
  }
}

export async function reportQuestionItem(questionId: string, reason: string): Promise<void> {
  const path = `questionBank/${questionId}`;
  try {
    const ref = doc(db, 'questionBank', questionId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const item = snap.data() as QuestionBankItem;
    await updateDoc(ref, {
      reportCount: (item.reportCount ?? 0) + 1,
      reportReason: clampStr(reason || 'Flagged for review', 280),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserAttempts(uid: string): Promise<QuizAttempt[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'attempts'), where('userId', '==', uid), limit(100))
    );
    const list: QuizAttempt[] = [];
    snap.forEach((d) => {
      const data = d.data() as QuizAttempt;
      list.push({
        ...data,
        createdAtMs: extractTimestampMs(data.createdAt),
      });
    });
    return list.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attempts');
  }
}

export async function fetchUserMistakes(uid: string): Promise<MistakeEntry[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'mistakes'),
        where('userId', '==', uid),
        limit(120)
      )
    );
    const list: MistakeEntry[] = [];
    snap.forEach((d) => list.push(d.data() as MistakeEntry));
    return list.sort((a, b) => extractTimestampMs(b.updatedAt) - extractTimestampMs(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/mistakes`);
  }
}

export async function markMistakeMastered(
  uid: string,
  mistakeId: string,
  mastered: boolean
): Promise<void> {
  const path = `users/${uid}/mistakes/${mistakeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'mistakes', mistakeId), {
      mastered,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserBookmarks(uid: string): Promise<BookmarkEntry[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'bookmarks'),
        where('userId', '==', uid),
        limit(120)
      )
    );
    const list: BookmarkEntry[] = [];
    snap.forEach((d) => list.push(d.data() as BookmarkEntry));
    return list.sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/bookmarks`);
  }
}

export async function toggleBookmark(
  uid: string,
  item: {
    questionId: string;
    subject: string;
    topic: string;
    difficulty: 'Easy' | 'Medium' | 'Hard' | 'Expert';
    type: 'mcq' | 'true_false' | 'fill_blank' | 'multi_select';
    prompt: string;
    options: string[];
    correctAnswers: string[];
    explanation: string;
  },
  currentlyBookmarked: boolean
): Promise<void> {
  const bookmarkId = sanitizeId(`bm_${item.questionId}`);
  const path = `users/${uid}/bookmarks/${bookmarkId}`;
  try {
    const ref = doc(db, 'users', uid, 'bookmarks', bookmarkId);
    if (currentlyBookmarked) {
      await deleteDoc(ref);
      return;
    }
    await setDoc(ref, {
      id: bookmarkId,
      userId: uid,
      questionId: sanitizeId(item.questionId),
      subject: clampStr(item.subject, 80),
      topic: clampStr(item.topic, 120),
      difficulty: item.difficulty,
      type: item.type,
      prompt: clampStr(item.prompt, 1000),
      options: item.options.slice(0, 8).map((o) => clampStr(o, 280)),
      correctAnswers: item.correctAnswers.slice(0, 8).map((a) => clampStr(a, 280)),
      explanation: clampStr(item.explanation, 1500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveQuizDraft(
  uid: string,
  draft: Omit<QuizDraft, 'userId' | 'updatedAt'>
): Promise<void> {
  const quizId = sanitizeId(draft.quizId);
  const path = `users/${uid}/drafts/${quizId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'drafts', quizId), {
      quizId,
      userId: uid,
      currentIndex: draft.currentIndex,
      answers: draft.answers,
      flaggedIds: draft.flaggedIds.slice(0, 30),
      confidenceMap: draft.confidenceMap,
      elapsedSeconds: Math.max(0, Math.round(draft.elapsedSeconds)),
      remainingSeconds: Math.max(0, Math.round(draft.remainingSeconds)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadQuizDraft(uid: string, quizId: string): Promise<QuizDraft | null> {
  const safeId = sanitizeId(quizId);
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'drafts', safeId));
    return snap.exists() ? (snap.data() as QuizDraft) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/drafts/${safeId}`);
  }
}

export async function clearQuizDraft(uid: string, quizId: string): Promise<void> {
  const safeId = sanitizeId(quizId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'drafts', safeId));
  } catch {
    // ignore if already removed
  }
}

export async function submitQuizAttempt(params: {
  profile: UserProfile;
  quiz: Quiz;
  questionResults: QuestionAttemptResult[];
  score: number;
  correctCount: number;
  timeTakenSeconds: number;
  speedBonus: number;
  xpEarned: number;
  confidenceCalibration: number;
  battleId?: string;
}): Promise<{ attempt: QuizAttempt; updatedProfile: UserProfile }> {
  const {
    profile,
    quiz,
    questionResults,
    score,
    correctCount,
    timeTakenSeconds,
    speedBonus,
    xpEarned,
    confidenceCalibration,
    battleId = '',
  } = params;

  const attemptId = sanitizeId(`att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

  try {
    // 1. Save Attempt
    const attemptPayload = {
      id: attemptId,
      userId: profile.uid,
      username: clampStr(profile.username, 60),
      quizId: sanitizeId(quiz.id),
      quizTitle: clampStr(quiz.title, 160),
      subject: clampStr(quiz.subject, 80),
      topic: clampStr(quiz.topic, 120),
      difficulty: quiz.difficulty,
      mode: quiz.mode,
      score: Math.min(100, Math.max(0, Math.round(score))),
      xpEarned: Math.max(0, Math.round(xpEarned)),
      speedBonus: Math.max(0, Math.round(speedBonus)),
      correctCount,
      totalQuestions: questionResults.length,
      timeTakenSeconds: Math.max(0, Math.round(timeTakenSeconds)),
      confidenceCalibration: Math.min(100, Math.max(0, Math.round(confidenceCalibration))),
      questionResults: questionResults.slice(0, 30),
      battleId: clampStr(battleId, 128),
      isDaily: Boolean(quiz.isDaily),
      dailyDate: clampStr(quiz.dailyDate || '', 20),
      createdAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'attempts', attemptId), attemptPayload);

    // 2. Update User Stats & Streak
    const todayKey = new Date().toISOString().slice(0, 10);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = yesterday.toISOString().slice(0, 10);

    let newStreak = profile.streak;
    if (profile.lastQuizDate === todayKey) {
      newStreak = Math.max(1, profile.streak);
    } else if (profile.lastQuizDate === yesterdayKey) {
      newStreak = profile.streak + 1;
    } else {
      newStreak = 1;
    }

    const newXp = profile.xp + xpEarned;
    const newLevel = Math.floor(newXp / 250) + 1;
    const newTotalQuizzes = profile.totalQuizzes + 1;
    const newTotalQuestions = profile.totalQuestions + questionResults.length;
    const newTotalCorrect = profile.totalCorrect + correctCount;
    const newBestScore = Math.max(profile.bestScore, attemptPayload.score);
    const newTotalTime = profile.totalTimeSeconds + attemptPayload.timeTakenSeconds;
    const overallAccuracy =
      newTotalQuestions > 0 ? Math.round((newTotalCorrect / newTotalQuestions) * 100) : 0;

    const newBadges = evaluateEarnedBadges({
      totalQuizzes: newTotalQuizzes,
      overallAccuracy,
      streak: newStreak,
      speedBonusEarned: speedBonus,
      xp: newXp,
      existingBadges: profile.badges || [],
    }).slice(0, 20);

    await updateDoc(doc(db, 'users', profile.uid), {
      xp: newXp,
      level: newLevel,
      streak: newStreak,
      lastQuizDate: todayKey,
      totalQuizzes: newTotalQuizzes,
      totalQuestions: newTotalQuestions,
      totalCorrect: newTotalCorrect,
      bestScore: newBestScore,
      totalTimeSeconds: newTotalTime,
      badges: newBadges,
      updatedAt: serverTimestamp(),
    });

    // 3. Update Public Leaderboard
    const lbRef = doc(db, 'leaderboard', profile.uid);
    const lbSnap = await getDoc(lbRef);
    const prevLb = lbSnap.exists() ? (lbSnap.data() as LeaderboardEntry) : null;
    await setDoc(lbRef, {
      uid: profile.uid,
      username: clampStr(profile.username, 60),
      photoURL: clampStr(profile.photoURL, 500),
      xp: newXp,
      weeklyXp: (prevLb?.weeklyXp ?? 0) + xpEarned,
      monthlyXp: (prevLb?.monthlyXp ?? 0) + xpEarned,
      level: newLevel,
      totalQuizzes: newTotalQuizzes,
      accuracy: overallAccuracy,
      streak: newStreak,
      topSubject: clampStr(quiz.subject, 80),
      badges: newBadges,
      isPublic: true,
      updatedAt: serverTimestamp(),
    });

    // 4. Update Quiz aggregates
    const quizRef = doc(db, 'quizzes', sanitizeId(quiz.id));
    const qSnap = await getDoc(quizRef);
    if (qSnap.exists()) {
      const qData = qSnap.data() as Quiz;
      const nextCount = (qData.attemptsCount ?? 0) + 1;
      const nextAvg = Math.round(
        ((qData.avgScore ?? 0) * (qData.attemptsCount ?? 0) + attemptPayload.score) / nextCount
      );
      await updateDoc(quizRef, {
        attemptsCount: nextCount,
        avgScore: Math.min(100, Math.max(0, nextAvg)),
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Log Mistakes & Update QuestionBank population telemetry
    await Promise.all(
      questionResults.map(async (qr, idx) => {
        const originalQ = quiz.questions.find((qq) => qq.id === qr.questionId) ?? quiz.questions[idx];
        const qbId = sanitizeId(`qb_${sanitizeId(quiz.id)}_${sanitizeId(qr.questionId)}`);
        const qbRef = doc(db, 'questionBank', qbId);
        try {
          const qbSnap = await getDoc(qbRef);
          if (qbSnap.exists()) {
            const qb = qbSnap.data() as QuestionBankItem;
            await updateDoc(qbRef, {
              totalAttempts: (qb.totalAttempts ?? 0) + 1,
              correctAttempts: (qb.correctAttempts ?? 0) + (qr.isCorrect ? 1 : 0),
              totalTimeSeconds: (qb.totalTimeSeconds ?? 0) + Math.max(1, qr.timeSeconds),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // non-blocking if question isn't in shared bank
        }

        if (!qr.isCorrect && originalQ) {
          const mistakeId = sanitizeId(`m_${qr.questionId}`);
          const mRef = doc(db, 'users', profile.uid, 'mistakes', mistakeId);
          const mSnap = await getDoc(mRef);
          if (mSnap.exists()) {
            const prevM = mSnap.data() as MistakeEntry;
            await updateDoc(mRef, {
              lastSelectedAnswers: qr.selectedAnswers.slice(0, 8),
              mistakeCount: (prevM.mistakeCount ?? 1) + 1,
              mastered: false,
              explanation: clampStr(originalQ.explanation, 1500),
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(mRef, {
              id: mistakeId,
              userId: profile.uid,
              questionId: sanitizeId(qr.questionId),
              quizId: sanitizeId(quiz.id),
              subject: clampStr(quiz.subject, 80),
              topic: clampStr(qr.topic || quiz.topic, 120),
              difficulty: originalQ.difficulty,
              type: originalQ.type,
              prompt: clampStr(originalQ.prompt, 1000),
              options: originalQ.options.slice(0, 8),
              correctAnswers: originalQ.correctAnswers.slice(0, 8),
              lastSelectedAnswers: qr.selectedAnswers.slice(0, 8),
              explanation: clampStr(originalQ.explanation, 1500),
              mistakeCount: 1,
              mastered: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      })
    );

    // 6. If Battle or Daily, submit participant score
    if (battleId) {
      await setDoc(doc(db, 'quizBattles', sanitizeId(battleId), 'participants', profile.uid), {
        uid: profile.uid,
        username: clampStr(profile.username, 60),
        score: attemptPayload.score,
        correctCount,
        totalQuestions: questionResults.length,
        timeTakenSeconds: attemptPayload.timeTakenSeconds,
        completedAt: serverTimestamp(),
      });
    }

    if (quiz.isDaily && quiz.dailyDate) {
      const entryRef = doc(db, 'dailyQuizzes', sanitizeId(quiz.dailyDate), 'entries', profile.uid);
      const entrySnap = await getDoc(entryRef);
      if (!entrySnap.exists()) {
        await setDoc(entryRef, {
          uid: profile.uid,
          username: clampStr(profile.username, 60),
          score: attemptPayload.score,
          xpEarned,
          timeTakenSeconds: attemptPayload.timeTakenSeconds,
          completedAt: serverTimestamp(),
        });
      }
    }

    await clearQuizDraft(profile.uid, quiz.id);

    const updatedProfile: UserProfile = {
      ...profile,
      xp: newXp,
      level: newLevel,
      streak: newStreak,
      lastQuizDate: todayKey,
      totalQuizzes: newTotalQuizzes,
      totalQuestions: newTotalQuestions,
      totalCorrect: newTotalCorrect,
      bestScore: newBestScore,
      totalTimeSeconds: newTotalTime,
      badges: newBadges,
    };

    return {
      attempt: { ...attemptPayload, createdAtMs: Date.now() },
      updatedProfile,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attempts/${attemptId}`);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'leaderboard'), where('isPublic', '==', true), limit(100))
    );
    const list: LeaderboardEntry[] = [];
    snap.forEach((d) => list.push(d.data() as LeaderboardEntry));
    return list.sort((a, b) => b.xp - a.xp);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
  }
}

export async function createQuizBattle(
  quiz: Quiz,
  host: UserProfile
): Promise<QuizBattle> {
  const battleId = sanitizeId(`battle_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const battleCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  try {
    // Ensure quiz is public so invited friends can load it
    if (!quiz.isPublic) {
      await updateDoc(doc(db, 'quizzes', sanitizeId(quiz.id)), {
        isPublic: true,
        battleCode,
        updatedAt: serverTimestamp(),
      });
    }
    const payload = {
      id: battleId,
      quizId: sanitizeId(quiz.id),
      battleCode,
      hostId: host.uid,
      hostName: clampStr(host.username, 60),
      quizTitle: clampStr(quiz.title, 160),
      subject: clampStr(quiz.subject, 80),
      isPublic: true,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'quizBattles', battleId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `quizBattles/${battleId}`);
  }
}

export async function fetchQuizBattles(uid: string): Promise<QuizBattle[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'quizBattles'), where('isPublic', '==', true), limit(40))
    );
    const list: QuizBattle[] = [];
    snap.forEach((d) => list.push(d.data() as QuizBattle));
    return list.sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `quizBattles (${uid})`);
  }
}

export async function joinBattleByCode(
  battleCode: string
): Promise<{ battle: QuizBattle; quiz: Quiz } | null> {
  try {
    const cleanCode = battleCode.trim().toUpperCase();
    const snap = await getDocs(
      query(collection(db, 'quizBattles'), where('battleCode', '==', cleanCode), limit(1))
    );
    if (snap.empty) return null;
    const battle = snap.docs[0].data() as QuizBattle;
    const quizSnap = await getDoc(doc(db, 'quizzes', battle.quizId));
    if (!quizSnap.exists()) return null;
    return { battle, quiz: quizSnap.data() as Quiz };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'quizBattles');
  }
}

export function subscribeBattleParticipants(
  battleId: string,
  onChange: (participants: BattleParticipant[]) => void
): Unsubscribe {
  const path = `quizBattles/${battleId}/participants`;
  const q = query(
    collection(db, 'quizBattles', sanitizeId(battleId), 'participants'),
    where('totalQuestions', '>=', 1),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: BattleParticipant[] = [];
      snap.forEach((d) => list.push(d.data() as BattleParticipant));
      onChange(
        list.sort((a, b) => b.score - a.score || a.timeTakenSeconds - b.timeTakenSeconds)
      );
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function getOrCreateDailyQuiz(
  profile: UserProfile
): Promise<{ record: DailyQuizRecord; quiz: Quiz }> {
  const dateKey = new Date().toISOString().slice(0, 10);
  const dailyRef = doc(db, 'dailyQuizzes', dateKey);
  try {
    const snap = await getDoc(dailyRef);
    if (snap.exists()) {
      const record = snap.data() as DailyQuizRecord;
      const qSnap = await getDoc(doc(db, 'quizzes', record.quizId));
      if (qSnap.exists()) {
        return { record, quiz: qSnap.data() as Quiz };
      }
    }

    // Generate today's Daily Quiz via backend Gemini API
    const resp = await fetch('/api/ai/daily-quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dateKey }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Failed to generate daily quiz.');
    }

    const quizId = sanitizeId(`daily_${dateKey}`);
    const savedQuiz = await saveQuizAndBankQuestions(
      {
        id: quizId,
        creatorId: profile.uid,
        creatorName: 'QUIZVERSE Daily',
        title: data.title,
        description: data.description,
        subject: data.subject,
        topic: data.topic,
        difficulty: 'Medium',
        mode: 'challenge',
        timeLimitSeconds: 240,
        questionCount: data.questions.length,
        questions: data.questions,
        isPublic: true,
        isDaily: true,
        dailyDate: dateKey,
        battleCode: '',
        attemptsCount: 0,
        avgScore: 0,
      },
      true
    );

    const record: DailyQuizRecord = {
      dateKey,
      quizId: savedQuiz.id,
      title: savedQuiz.title,
      subject: savedQuiz.subject,
      topic: savedQuiz.topic,
      isPublic: true,
    };

    await setDoc(dailyRef, {
      ...record,
      createdAt: serverTimestamp(),
    });

    return { record, quiz: savedQuiz };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `dailyQuizzes/${dateKey}`);
  }
}

export async function fetchDailyLeaderboard(dateKey: string): Promise<DailyLeaderboardEntry[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'dailyQuizzes', sanitizeId(dateKey), 'entries'),
        where('score', '>=', 0),
        limit(50)
      )
    );
    const list: DailyLeaderboardEntry[] = [];
    snap.forEach((d) => list.push(d.data() as DailyLeaderboardEntry));
    return list.sort((a, b) => b.score - a.score || a.timeTakenSeconds - b.timeTakenSeconds);
  } catch {
    return [];
  }
}

// --- Admin Operations ---
export async function fetchAdminOverview(): Promise<{
  users: UserProfile[];
  quizzes: Quiz[];
  attempts: QuizAttempt[];
  questions: QuestionBankItem[];
}> {
  try {
    const [uSnap, qSnap, aSnap, qbSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(150))),
      getDocs(query(collection(db, 'quizzes'), limit(150))),
      getDocs(query(collection(db, 'attempts'), limit(200))),
      getDocs(query(collection(db, 'questionBank'), limit(200))),
    ]);

    const users: UserProfile[] = [];
    uSnap.forEach((d) => users.push(d.data() as UserProfile));
    const quizzes: Quiz[] = [];
    qSnap.forEach((d) => quizzes.push(d.data() as Quiz));
    const attempts: QuizAttempt[] = [];
    aSnap.forEach((d) => attempts.push(d.data() as QuizAttempt));
    const questions: QuestionBankItem[] = [];
    qbSnap.forEach((d) => questions.push(d.data() as QuestionBankItem));

    return { users, quizzes, attempts, questions };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_overview');
  }
}

export async function adminToggleUserRole(targetUser: UserProfile): Promise<void> {
  const nextRole = targetUser.role === 'admin' ? 'learner' : 'admin';
  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    if (nextRole === 'admin') {
      await setDoc(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        assignedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(doc(db, 'admins', targetUser.uid));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function adminResolveQuestion(
  questionId: string,
  action: 'approve' | 'clear_reports' | 'delete'
): Promise<void> {
  const path = `questionBank/${questionId}`;
  try {
    const ref = doc(db, 'questionBank', questionId);
    if (action === 'delete') {
      await deleteDoc(ref);
      return;
    }
    await updateDoc(ref, {
      isApproved: true,
      reportCount: 0,
      reportReason: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteQuiz(quizId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'quizzes', sanitizeId(quizId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `quizzes/${quizId}`);
  }
}
