import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type {
  UserAnswerRecord,
  ValidatedQuizPackage,
} from '../shared/quizTypes.ts';
import { MathText } from './MathText.tsx';

interface QuizSummaryViewProps {
  quiz: ValidatedQuizPackage;
  questionIds: string[];
  answers: Record<string, UserAnswerRecord>;
  onRetryMissed: () => void;
  onRetakeAll: () => void;
  onBackToStudio: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Multiple Choice',
  true_false: 'True / False',
  problem_solving: 'Problem Solving',
};

export function QuizSummaryView({
  quiz,
  questionIds,
  answers,
  onRetryMissed,
  onRetakeAll,
  onBackToStudio,
}: QuizSummaryViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(questionIds[0] ?? null);

  const questions = questionIds
    .map((id) => quiz.questions.find((q) => q.id === id))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const totalCount = questions.length;
  const correctCount = questions.filter((q) => answers[q.id]?.isCorrect).length;
  const missedCount = totalCount - correctCount;
  const percentage = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

  let masteryLabel = 'Review Recommended';
  let masteryTone = 'text-[#DC2626] bg-[#FEF2F2] border-[#FECACA]';
  if (percentage >= 80) {
    masteryLabel = 'Strong Mastery';
    masteryTone = 'text-[#059669] bg-[#ECFDF5] border-[#A7F3D0]';
  } else if (percentage >= 60) {
    masteryLabel = 'Developing Proficiency';
    masteryTone = 'text-[#D97706] bg-[#FFFBEB] border-[#FDE68A]';
  }

  // Breakdown by Question Type
  const byType = (['multiple_choice', 'true_false', 'problem_solving'] as const)
    .map((type) => {
      const subset = questions.filter((q) => q.type === type);
      const right = subset.filter((q) => answers[q.id]?.isCorrect).length;
      return {
        type,
        label: TYPE_LABELS[type],
        total: subset.length,
        correct: right,
      };
    })
    .filter((row) => row.total > 0);

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Performance Hero Summary */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="text-xs text-[#64748B] flex items-center gap-2">
              <span>{quiz.metadata.subjectArea}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{quiz.metadata.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span>Session Complete</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">
              {quiz.metadata.topicTitle}
            </h1>
            <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold ${masteryTone}`}>
              {percentage >= 60 ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <XCircle className="w-4 h-4" />
              )}
              <span>{masteryLabel}</span>
            </div>
          </div>

          <div className="flex items-baseline gap-4 shrink-0">
            <div className="text-right">
              <div className="text-4xl sm:text-5xl font-bold font-display text-[#0F172A] tabular-nums">
                {percentage}%
              </div>
              <div className="text-sm text-[#475569] font-mono tabular-nums mt-1">
                {correctCount} of {totalCount} correct
              </div>
            </div>
          </div>
        </div>

        {/* Breakdown Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-[#E2E8F0]">
          {byType.map((row) => {
            const pct = Math.round((row.correct / row.total) * 100);
            return (
              <div
                key={row.type}
                className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4 space-y-1"
              >
                <div className="text-xs font-medium text-[#64748B]">
                  {row.label}
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-lg font-bold text-[#0F172A] tabular-nums font-mono">
                    {row.correct} / {row.total}
                  </span>
                  <span className="text-xs font-mono text-[#475569] tabular-nums">
                    {pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          {missedCount > 0 && (
            <button
              type="button"
              onClick={onRetryMissed}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Retry Missed ({missedCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRetakeAll}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:border-[#94A3B8] rounded-lg transition-colors cursor-pointer"
          >
            Retake Full Quiz
          </button>
          <button
            type="button"
            onClick={onBackToStudio}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] rounded-lg transition-colors cursor-pointer"
          >
            Back to Study Studio
          </button>
        </div>
      </section>

      {/* Question-by-Question Review */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#0F172A]">
          Question-by-Question Review
        </h2>
        <div className="space-y-3">
          {questions.map((question, index) => {
            const record = answers[question.id];
            const key = quiz.answerKeys[question.id];
            const explanation = quiz.explanations[question.id];
            const isExpanded = expandedId === question.id;
            const isCorrect = Boolean(record?.isCorrect);

            return (
              <div
                key={question.id}
                className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : question.id)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {isCorrect ? (
                      <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
                        <span className="font-mono tabular-nums font-semibold text-[#0F172A]">
                          Q{index + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{TYPE_LABELS[question.type]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{question.conceptTested}</span>
                        <span aria-hidden="true">·</span>
                        <span className={isCorrect ? 'text-[#059669] font-medium' : 'text-[#DC2626] font-medium'}>
                          {isCorrect ? 'Correct' : 'Incorrect'}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#0F172A] line-clamp-2">
                        <MathText text={question.prompt} />
                      </p>
                    </div>
                  </div>

                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-[#64748B] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
                  )}
                </button>

                {isExpanded && key && explanation && (
                  <div className="px-5 pb-5 pt-3 border-t border-[#F1F5F9] space-y-4 bg-[#F8FAFC]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg p-3">
                        <span className="block text-[#64748B] mb-1">Your Response</span>
                        <span className="font-mono font-medium text-[#0F172A]">
                          {record?.submittedValue || 'No response'}
                        </span>
                      </div>
                      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-lg p-3">
                        <span className="block text-[#64748B] mb-1">Canonical Answer</span>
                        <span className="font-mono font-semibold text-[#059669]">
                          <MathText text={key.correctAnswerText} />
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm text-[#334155]">
                        <MathText text={explanation.reasoningSummary} />
                      </p>
                      {explanation.formulaUsed && (
                        <div className="font-mono text-xs bg-[#FFFFFF] border border-[#E2E8F0] rounded px-3 py-2 text-[#0F172A]">
                          Formula: <MathText text={explanation.formulaUsed} />
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      {explanation.steps.map((step) => (
                        <div key={step.stepNumber} className="text-xs text-[#475569] flex gap-2.5">
                          <span className="font-mono font-semibold text-[#0284C7] shrink-0">
                            {String(step.stepNumber).padStart(2, '0')}.
                          </span>
                          <div>
                            <span className="font-semibold text-[#0F172A]">
                              <MathText text={step.title} />:{' '}
                            </span>
                            <MathText text={step.detail} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
