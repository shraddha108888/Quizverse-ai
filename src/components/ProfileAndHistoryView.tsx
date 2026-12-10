import React, { useState } from 'react';
import { signOut } from 'firebase/auth';
import { Award, CheckCircle2, LogOut, Save, User as UserIcon } from 'lucide-react';
import { auth } from '../lib/firebase';
import { QuizAttempt, UserProfile } from '../types/quizverse';
import { extractTimestampMs } from '../utils/analytics';
import { updateUserProfileInfo } from '../services/firestoreService';

interface ProfileAndHistoryViewProps {
  profile: UserProfile;
  attempts: QuizAttempt[];
  onProfileUpdated: (username: string, photoURL: string) => void;
  onInspectAttempt: (attempt: QuizAttempt) => void;
}

const AVATAR_PRESETS = [
  '/src/assets/images/avatar_scholar_default_1796925532413.jpg',
  '/src/assets/images/badge_master_emblem_1796925533862.jpg',
];

export const ProfileAndHistoryView: React.FC<ProfileAndHistoryViewProps> = ({
  profile,
  attempts,
  onProfileUpdated,
  onInspectAttempt,
}) => {
  const [username, setUsername] = useState(profile.username);
  const [photoURL, setPhotoURL] = useState(profile.photoURL);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    if (username.trim().length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateUserProfileInfo(profile.uid, username.trim(), photoURL.trim());
      onProfileUpdated(username.trim(), photoURL.trim());
      setSavedMsg('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight font-display">
            Profile &amp; Quiz History
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage your learner identity, earned badges, and complete assessment history.
          </p>
        </div>

        <button
          type="button"
          onClick={() => signOut(auth)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:border-red-500 hover:text-red-600 transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Profile Settings Card */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center gap-5">
          <img
            src={photoURL || '/src/assets/images/avatar_scholar_default_1796925532413.jpg'}
            alt={profile.username}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
          />
          <div>
            <h2 className="text-lg font-bold font-display">{profile.username}</h2>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {profile.email} · Level {profile.level} · {profile.xp} XP · Role: {profile.role}
            </div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Display Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={60}
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Email Address (Verified)
            </label>
            <input
              type="email"
              value={profile.email}
              disabled
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/50 text-slate-500"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Profile Picture URL or Preset Crest
          </label>
          <div className="flex flex-wrap items-center gap-3">
            {AVATAR_PRESETS.map((preset, idx) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPhotoURL(preset)}
                className={`p-1 rounded-lg border transition-colors ${
                  photoURL === preset ? 'border-blue-600' : 'border-slate-200 dark:border-slate-700'
                }`}
                title={`Select crest ${idx + 1}`}
              >
                <img
                  src={preset}
                  alt={`Preset avatar ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-md object-cover"
                />
              </button>
            ))}
            <input
              type="text"
              value={photoURL}
              onChange={(e) => setPhotoURL(e.target.value)}
              maxLength={500}
              placeholder="https://..."
              className="flex-1 min-w-[220px] px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 flex items-center gap-2">
            <Award className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <span>
              Badges:{' '}
              {profile.badges.length > 0 ? profile.badges.join(' · ') : 'None unlocked yet'}
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>

      {/* Personal Quiz History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserIcon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-lg font-bold font-display">Personal Quiz History ({attempts.length})</h2>
        </div>

        {attempts.length === 0 ? (
          <p className="text-sm text-slate-500">
            You haven&apos;t completed any quizzes yet. Your full attempt log will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-3 pr-4">Quiz</th>
                  <th className="py-3 pr-4">Subject · Mode</th>
                  <th className="py-3 pr-4 text-right">Score</th>
                  <th className="py-3 pr-4 text-right">Time</th>
                  <th className="py-3 pr-4 text-right">Date</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {attempts.map((att) => {
                  const ms = att.createdAtMs ?? extractTimestampMs(att.createdAt);
                  const dateLabel = ms > 0 ? new Date(ms).toLocaleDateString() : 'Recent';
                  return (
                    <tr key={att.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4 font-medium">{att.quizTitle}</td>
                      <td className="py-3 pr-4 text-xs text-slate-500">
                        {att.subject} · {att.mode}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                        {att.score}%
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs">
                        {att.timeTakenSeconds}s
                      </td>
                      <td className="py-3 pr-4 text-right text-xs text-slate-500 tabular-nums">
                        {dateLabel}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectAttempt(att)}
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                        >
                          Review &amp; Explain
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
