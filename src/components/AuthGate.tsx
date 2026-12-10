import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { ArrowRight, BookOpen, BarChart3, ShieldCheck, Sparkles, Timer } from 'lucide-react';

interface AuthGateProps {
  onError?: (msg: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onError }) => {
  const [loading, setLoading] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [localError, setLocalError] = useState('');

  const handleGoogleAuth = async () => {
    setLoading(true);
    setLocalError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-xl font-bold tracking-tight font-display text-slate-950 dark:text-white whitespace-nowrap shrink-0">
            QUIZVERSE
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#features" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#modes" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Modes
            </a>
            <a href="#analytics" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              Diagnostics
            </a>
          </nav>
          <button
            onClick={handleGoogleAuth}
            disabled={loading}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {loading ? 'Connecting...' : 'Sign In'}
          </button>
        </div>
      </header>

      {/* Main Split Hero */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
          <div className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
            Smart Learning · Adaptive Assessment · Weakness Diagnostics
          </div>

          <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight">
            Master any subject with adaptive AI assessments
          </h1>

          <p className="text-base lg:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            Generate rigorous quizzes from any topic or PDF document, practice under real exam timers, uncover hidden knowledge gaps, and track mastery across every concept.
          </p>

          {/* Auth Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-md space-y-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  authMode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  authMode === 'signup'
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300">
              {authMode === 'login'
                ? 'Sign in with your verified Google account to resume quizzes, review mistakes, and track progress.'
                : 'Create your QUIZVERSE learner profile in seconds using verified Google authentication.'}
            </p>

            {localError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {localError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold rounded-lg bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Opening Google Sign-In...'
                  : authMode === 'login'
                    ? 'Continue with Google'
                    : 'Create Account with Google'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Hero Visual */}
        <div className="lg:col-span-6 flex">
          <div className="relative w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[340px]">
            <img
              src="/src/assets/images/hero_quizverse_studio_1796925530654.jpg"
              alt="QUIZVERSE Precision Learning Studio"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent flex flex-col justify-end p-8">
              <div className="text-xs font-medium text-blue-300 mb-2">
                Gemini AI Engine · Firestore Real-Time Sync
              </div>
              <h2 className="text-xl font-semibold text-white font-display">
                Diagnostic precision for students, self-learners, and competitive cohorts
              </h2>
            </div>
          </div>
        </div>
      </main>

      {/* Capabilities Grid */}
      <section id="features" className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div id="modes" className="space-y-2">
            <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-semibold font-display">AI Quiz & PDF Synthesis</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Generate MCQs, True/False, Fill-in-the-blank, and Multi-select sets from topics or uploaded PDFs with built-in quality auditing.
            </p>
          </div>
          <div className="space-y-2">
            <Timer className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <h3 className="text-base font-semibold font-display">Practice, Exam & Time Attack</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Train with instant hints, simulate strict timed exams, or compete for speed-accuracy XP multipliers.
            </p>
          </div>
          <div id="analytics" className="space-y-2">
            <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="text-base font-semibold font-display">Weakness Detector & Charts</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Pinpoint weak subjects, repeated mistakes, and confidence miscalibration with interactive Chart.js analytics.
            </p>
          </div>
          <div className="space-y-2">
            <BookOpen className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <h3 className="text-base font-semibold font-display">Mistake Notebook & Battles</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Automatically capture wrong answers for AI revision quizzes, join Daily Challenges, and challenge peers in Quiz Battles.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>QUIZVERSE · Smart Learning &amp; Assessment Platform</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Protected by Firebase Auth &amp; Server-Side AI Proxy
          </span>
        </div>
      </footer>
    </div>
  );
};
