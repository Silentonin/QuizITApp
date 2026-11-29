import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  XCircle,
} from 'lucide-react';
import type {
  UserAnswerRecord,
  ValidatedQuizPackage,
} from '../shared/quizTypes.ts';
import { evaluateAnswerLocally } from '../utils/answerEvaluator.ts';
import { MathText } from './MathText.tsx';

interface ActiveQuizViewProps {
  quiz: ValidatedQuizPackage;
  questionIds: string[];
  currentIndex: number;
  answers: Record<string, UserAnswerRecord>;
  onRecordAnswer: (record: UserAnswerRecord) => void;
  onSelectIndex: (index: number) => void;
  onFinishQuiz: () => void;
  onBackToStudio: () => void;
}

const MATH_SYMBOLS = ['^', '/', '√', 'π', 'θ', 'λ', 'Δ', '±', '∞', '·'];

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Multiple Choice',
  true_false: 'True / False',
  problem_solving: 'Problem Solving',
};

export function ActiveQuizView({
  quiz,
  questionIds,
  currentIndex,
  answers,
  onRecordAnswer,
  onSelectIndex,
  onFinishQuiz,
  onBackToStudio,
}: ActiveQuizViewProps) {
  const [draftInput, setDraftInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const currentId = questionIds[currentIndex];
  const question = quiz.questions.find((q) => q.id === currentId);
  const answerKey = currentId ? quiz.answerKeys[currentId] : undefined;
  const explanation = currentId ? quiz.explanations[currentId] : undefined;
  const submittedRecord = currentId ? answers[currentId] : undefined;

  if (!question || !answerKey || !explanation) {
    return (
      <div className="max-w-[840px] mx-auto px-4 sm:px-6 py-12 text-center space-y-4">
        <h2 className="text-xl font-semibold text-[#0F172A]">
          No questions available in this quiz
        </h2>
        <p className="text-sm text-[#475569]">
          Return to the Study Studio to adjust your lecture notes or configuration.
        </p>
        <button
          type="button"
          onClick={onBackToStudio}
          className="px-4 py-2 text-sm font-medium text-white bg-[#0284C7] rounded-lg cursor-pointer"
        >
          Back to Study Studio
        </button>
      </div>
    );
  }

  const answeredCount = questionIds.filter((id) => Boolean(answers[id])).length;
  const correctCount = questionIds.filter((id) => answers[id]?.isCorrect).length;
  const isLastQuestion = currentIndex === questionIds.length - 1;
  const progressPercent = Math.round(((currentIndex + 1) / questionIds.length) * 100);

  async function handleSubmit(valueToGrade: string) {
    if (!question || !answerKey || !explanation) return;
    const trimmed = valueToGrade.trim();
    if (!trimmed) return;

    setVerifyError(null);
    const localResult = evaluateAnswerLocally(question, answerKey, trimmed);

    if (localResult.resolved) {
      onRecordAnswer({
        questionId: question.id,
        submittedValue: trimmed,
        isCorrect: localResult.isCorrect,
        gradingMethod: localResult.method,
        gradingFeedback: localResult.feedback,
      });
      return;
    }

    // Call server-side Gemini equivalence verifier for symbolic STEM expressions
    setIsVerifying(true);
    try {
      const response = await fetch('/api/quiz/verify-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionPrompt: question.prompt,
          expectedAnswer: answerKey.correctAnswerText,
          acceptedEquivalents: answerKey.acceptedEquivalents,
          studentAnswer: trimmed,
          formulaUsed: explanation.formulaUsed,
        }),
      });
      const rawText = await response.text();
      let data: { isCorrect?: boolean; feedback?: string; error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!response.ok) {
        setVerifyError(data.error || 'Could not verify symbolic answer automatically.');
        onRecordAnswer({
          questionId: question.id,
          submittedValue: trimmed,
          isCorrect: false,
          gradingMethod: 'exact',
          gradingFeedback: 'Automatic symbolic check was unavailable. Compare your expression with the canonical solution below.',
        });
        return;
      }

      onRecordAnswer({
        questionId: question.id,
        submittedValue: trimmed,
        isCorrect: Boolean(data.isCorrect),
        gradingMethod: 'ai_symbolic',
        gradingFeedback: typeof data.feedback === 'string' ? data.feedback : undefined,
      });
    } catch {
      setVerifyError('Network error while checking symbolic equivalence. Compare your answer with the step-by-step solution below.');
      onRecordAnswer({
        questionId: question.id,
        submittedValue: trimmed,
        isCorrect: false,
        gradingMethod: 'exact',
        gradingFeedback: 'Compare your expression carefully with the canonical solution below.',
      });
    } finally {
      setIsVerifying(false);
    }
  }

  function moveToQuestion(nextIdx: number) {
    setDraftInput('');
    setVerifyError(null);
    onSelectIndex(nextIdx);
  }

  return (
    <div className="max-w-[840px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Progress Metadata Row */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#0F172A] tabular-nums">
              Question {currentIndex + 1} of {questionIds.length}
            </span>
            <span aria-hidden="true">·</span>
            <span>{TYPE_LABELS[question.type] || question.type}</span>
            <span aria-hidden="true">·</span>
            <span>{question.conceptTested}</span>
          </div>
          <div className="font-mono tabular-nums text-[#0F172A] font-medium">
            Score: {correctCount} / {answeredCount}
          </div>
        </div>

        <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#0284C7] transition-transform duration-200 origin-left"
            style={{ transform: `scaleX(${progressPercent / 100})` }}
          />
        </div>
      </div>

      {/* Question Card */}
      <article className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
        <h2 className="text-lg sm:text-xl font-semibold text-[#0F172A] leading-relaxed">
          <MathText text={question.prompt} />
        </h2>

        {/* Answer Input Area */}
        {question.type === 'multiple_choice' || question.type === 'true_false' ? (
          <div
            className={
              question.type === 'true_false'
                ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                : 'space-y-2.5'
            }
            role="radiogroup"
            aria-label="Answer options"
          >
            {question.options.map((opt) => {
              const isSelected = submittedRecord
                ? submittedRecord.submittedValue === opt.id
                : draftInput === opt.id;
              const isCorrectOption = opt.id === answerKey.correctOptionId;

              let borderClasses = 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#94A3B8]';
              if (submittedRecord) {
                if (isCorrectOption) {
                  borderClasses = 'border-[#059669] bg-[#ECFDF5]';
                } else if (isSelected && !isCorrectOption) {
                  borderClasses = 'border-[#DC2626] bg-[#FEF2F2]';
                } else {
                  borderClasses = 'border-[#E2E8F0] bg-[#F8FAFC] opacity-75';
                }
              } else if (isSelected) {
                borderClasses = 'border-[#0284C7] bg-[#0284C7]/5 ring-1 ring-[#0284C7]';
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(submittedRecord)}
                  onClick={() => setDraftInput(opt.id)}
                  className={`w-full min-h-[48px] px-4 py-3 rounded-lg border text-left transition-colors flex items-center justify-between gap-3 ${borderClasses} ${
                    submittedRecord ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="font-mono text-xs font-semibold text-[#475569] mt-0.5 shrink-0">
                      {opt.id}
                    </span>
                    <span className="text-sm sm:text-base text-[#0F172A]">
                      <MathText text={opt.text} />
                    </span>
                  </div>
                  {submittedRecord && isCorrectOption && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669] shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Correct</span>
                    </span>
                  )}
                  {submittedRecord && isSelected && !isCorrectOption && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] shrink-0">
                      <XCircle className="w-4 h-4" />
                      <span>Selected</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-3">
            <label
              htmlFor="problem-solving-answer"
              className="block text-xs font-medium text-[#475569]"
            >
              Enter your final answer {answerKey.unit ? `(Unit: ${answerKey.unit})` : ''}
            </label>
            <input
              id="problem-solving-answer"
              type="text"
              disabled={Boolean(submittedRecord) || isVerifying}
              value={submittedRecord ? submittedRecord.submittedValue : draftInput}
              onChange={(e) => setDraftInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !submittedRecord && draftInput.trim()) {
                  void handleSubmit(draftInput);
                }
              }}
              placeholder="e.g., 400 kJ or (x/2)e^(2x) - (1/4)e^(2x) + C"
              className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-4 py-2.5 font-mono text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/15 disabled:bg-[#F8FAFC]"
            />
            {!submittedRecord && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[#64748B] mr-1">Insert symbol:</span>
                {MATH_SYMBOLS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setDraftInput((prev) => `${prev}${sym}`)}
                    className="min-w-[32px] h-8 px-2 text-xs font-mono text-[#0F172A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded border border-[#E2E8F0] cursor-pointer"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {verifyError && (
          <p className="text-xs text-[#DC2626]">{verifyError}</p>
        )}

        {/* Submit / Navigation Row */}
        {!submittedRecord ? (
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => moveToQuestion(currentIndex - 1)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              disabled={!draftInput.trim() || isVerifying}
              onClick={() => void handleSubmit(draftInput)}
              className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#94A3B8] rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Answer...</span>
                </>
              ) : (
                <span>Submit Answer</span>
              )}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => moveToQuestion(currentIndex - 1)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            {isLastQuestion ? (
              <button
                type="button"
                onClick={onFinishQuiz}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <span>View Performance Summary</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => moveToQuestion(currentIndex + 1)}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Next Question</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </article>

      {/* Step-by-Step Guided Solution Panel */}
      {submittedRecord && (
        <section
          aria-label="Step-by-Step Explanation"
          className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6"
        >
          {/* Outcome Header (Dual-Coded) */}
          <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
              submittedRecord.isCorrect
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {submittedRecord.isCorrect ? (
                <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-[#DC2626] shrink-0" />
              )}
              <div>
                <p className="text-sm font-semibold">
                  {submittedRecord.isCorrect ? 'Correct Answer' : 'Incorrect — Review Solution'}
                </p>
                {submittedRecord.gradingFeedback && (
                  <p className="text-xs opacity-90">{submittedRecord.gradingFeedback}</p>
                )}
              </div>
            </div>
            <div className="text-xs font-mono font-semibold">
              Answer: <MathText text={answerKey.correctAnswerText} />
            </div>
          </div>

          {/* Reasoning & Formula */}
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-[#0F172A]">
              Step-by-Step Explanation
            </h3>
            <p className="text-sm text-[#334155] leading-relaxed">
              <MathText text={explanation.reasoningSummary} />
            </p>
            {explanation.formulaUsed && (
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 space-y-1">
                <span className="block text-xs font-medium text-[#64748B]">
                  Formula / Principle Applied
                </span>
                <div className="font-mono text-sm text-[#0F172A]">
                  <MathText text={explanation.formulaUsed} />
                </div>
              </div>
            )}
          </div>

          {/* Numbered Steps */}
          <div className="space-y-3">
            {explanation.steps.map((step) => (
              <div
                key={step.stepNumber}
                className="flex items-start gap-3.5 py-2.5 border-b border-[#F1F5F9] last:border-b-0"
              >
                <span className="font-mono text-xs font-semibold text-[#0284C7] bg-[#F1F5F9] rounded px-2 py-1 tabular-nums shrink-0 mt-0.5">
                  {String(step.stepNumber).padStart(2, '0')}
                </span>
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    <MathText text={step.title} />
                  </p>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    <MathText text={step.detail} />
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Distractor Analysis */}
          {explanation.distractorAnalysis.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
              <h4 className="text-sm font-semibold text-[#0F172A]">
                Why Other Choices Are Incorrect
              </h4>
              <div className="space-y-2">
                {explanation.distractorAnalysis.map((entry, idx) => (
                  <div
                    key={`${entry.optionId}-${idx}`}
                    className="text-sm text-[#475569] flex items-start gap-2.5"
                  >
                    <span className="font-mono text-xs font-semibold text-[#64748B] mt-0.5 shrink-0">
                      {entry.optionId}:
                    </span>
                    <span>
                      <MathText text={entry.whyIncorrect} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Grounded Source Reference */}
          <div className="pt-3 border-t border-[#E2E8F0] flex items-start gap-2 text-xs text-[#64748B]">
            <BookOpen className="w-4 h-4 shrink-0 mt-0.5 text-[#0284C7]" />
            <span>
              Source reference: <MathText text={explanation.sourceReference} />
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
