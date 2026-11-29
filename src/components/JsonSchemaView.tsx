import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Download } from 'lucide-react';
import type { ValidatedQuizPackage } from '../shared/quizTypes.ts';

interface JsonSchemaViewProps {
  quiz: ValidatedQuizPackage;
}

type PayloadSection = 'all' | 'metadata' | 'questions' | 'answerKeys' | 'explanations';

export function JsonSchemaView({ quiz }: JsonSchemaViewProps) {
  const [section, setSection] = useState<PayloadSection>('all');
  const [copied, setCopied] = useState(false);

  const displayedData =
    section === 'all'
      ? quiz
      : section === 'metadata'
      ? quiz.metadata
      : section === 'questions'
      ? quiz.questions
      : section === 'answerKeys'
      ? quiz.answerKeys
      : quiz.explanations;

  const formattedJson = JSON.stringify(displayedData, null, 2);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  }

  function handleDownload() {
    const blob = new Blob([JSON.stringify(quiz, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quizit-quiz-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">
            Structured JSON & Validation Audit
          </h1>
          <p className="text-sm text-[#475569]">
            Verified separation of question prompts, answer keys, step-by-step explanations, and metadata.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:border-[#94A3B8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#059669]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy JSON</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {/* Validation Checks Grid */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <span className="font-semibold text-[#0F172A] text-sm">
            Schema & Integrity Checks
          </span>
          <span className="font-mono">
            Model: {quiz.validationReport.modelUsed} · {new Date(quiz.validationReport.generatedAt).toLocaleTimeString()}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {quiz.validationReport.checks.map((check) => (
            <div
              key={check.label}
              className="border border-[#E2E8F0] rounded-lg p-3.5 bg-[#F8FAFC] flex items-start gap-3"
            >
              {check.passed ? (
                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#0F172A]">
                  {check.label} · {check.passed ? 'Passed' : 'Attention'}
                </div>
                <p className="text-xs text-[#475569]">{check.detail}</p>
              </div>
            </div>
          ))}
        </div>

        {quiz.validationReport.warnings.length > 0 && (
          <div className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-3 space-y-1">
            {quiz.validationReport.warnings.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        )}
      </section>

      {/* Separated JSON Viewer */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'Complete Package' },
              { id: 'metadata', label: 'Metadata' },
              { id: 'questions', label: 'Questions' },
              { id: 'answerKeys', label: 'Answer Keys' },
              { id: 'explanations', label: 'Explanations' },
            ] as Array<{ id: PayloadSection; label: string }>
          ).map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#FFFFFF] text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <pre className="bg-[#0F172A] text-[#E2E8F0] rounded-lg p-4 text-xs font-mono overflow-x-auto max-h-[540px] leading-relaxed">
          {formattedJson}
        </pre>
      </section>
    </div>
  );
}
