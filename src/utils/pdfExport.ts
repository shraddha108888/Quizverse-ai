import { jsPDF } from 'jspdf';
import { QuizAttempt, UserProfile } from '../types/quizverse';
import { PerformanceSummary } from './analytics';

export function exportQuizReportPdf(attempt: QuizAttempt): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  let y = 52;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('QUIZVERSE — Assessment Report', margin, y);
  y += 22;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(`${attempt.quizTitle} · ${attempt.subject} (${attempt.topic})`, margin, y);
  y += 18;
  doc.text(
    `Learner: ${attempt.username} · Mode: ${attempt.mode.toUpperCase()} · Difficulty: ${attempt.difficulty}`,
    margin,
    y
  );
  y += 24;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, 550, y);
  y += 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Score: ${attempt.score}% (${attempt.correctCount}/${attempt.totalQuestions})   ·   Time: ${attempt.timeTakenSeconds}s   ·   XP Earned: +${attempt.xpEarned}   ·   Calibration: ${attempt.confidenceCalibration}%`,
    margin,
    y
  );
  y += 28;

  attempt.questionResults.forEach((qr, idx) => {
    if (y > 740) {
      doc.addPage();
      y = 50;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(qr.isCorrect ? 22 : 220, qr.isCorrect ? 163 : 38, qr.isCorrect ? 74 : 38);
    const statusLabel = qr.isCorrect ? 'CORRECT' : 'INCORRECT';
    const promptLines = doc.splitTextToSize(`Q${idx + 1} [${statusLabel} · ${qr.difficulty}] ${qr.prompt}`, 505);
    doc.text(promptLines, margin, y);
    y += promptLines.length * 14 + 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const selectedLine = `Your Answer: ${qr.selectedAnswers.join(', ') || 'Unanswered'} | Correct: ${qr.correctAnswers.join(', ')}`;
    const wrappedAns = doc.splitTextToSize(selectedLine, 505);
    doc.text(wrappedAns, margin + 10, y);
    y += wrappedAns.length * 13 + 10;
  });

  doc.save(`quizverse-report-${attempt.id.slice(0, 10)}.pdf`);
}

export function exportPerformanceSummaryPdf(
  profile: UserProfile,
  summary: PerformanceSummary
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  let y = 52;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('QUIZVERSE — Learning Performance Summary', margin, y);
  y += 22;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Learner: ${profile.username} (${profile.email}) · Level ${profile.level} · ${profile.xp} XP · Streak: ${profile.streak} days`,
    margin,
    y
  );
  y += 24;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, 550, y);
  y += 22;

  const stats = [
    `Total Quizzes Attempted: ${summary.totalQuizzes}`,
    `Total Questions Answered: ${summary.totalQuestions}`,
    `Overall Accuracy: ${summary.overallAccuracy}%`,
    `Average Quiz Score: ${summary.averageScore}%`,
    `Best Score: ${summary.bestScore}%`,
    `Average Completion Time: ${summary.averageCompletionTime}s`,
    `Improvement Trend: ${summary.improvementPercentage >= 0 ? '+' : ''}${summary.improvementPercentage}%`,
  ];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Key Performance Metrics', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  stats.forEach((line) => {
    doc.text(`• ${line}`, margin + 8, y);
    y += 16;
  });

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Subject Breakdown', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (summary.subjectMetrics.length === 0) {
    doc.text('No subject attempts recorded yet.', margin + 8, y);
    y += 16;
  } else {
    summary.subjectMetrics.forEach((s) => {
      doc.text(
        `• ${s.subject}: ${s.accuracy}% accuracy (${s.correct}/${s.questions} correct across ${s.attempts} quizzes)`,
        margin + 8,
        y
      );
      y += 16;
    });
  }

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Detected Weak Areas & Revision Focus', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (summary.weakTopics.length === 0) {
    doc.text('No weak topics flagged yet.', margin + 8, y);
  } else {
    summary.weakTopics.slice(0, 8).forEach((t) => {
      doc.text(
        `• ${t.topic} (${t.subject}): ${t.accuracy}% accuracy · ${t.mistakeCount} logged mistakes`,
        margin + 8,
        y
      );
      y += 16;
    });
  }

  doc.save(`quizverse-summary-${profile.username.toLowerCase().replace(/\s+/g, '-')}.pdf`);
}
