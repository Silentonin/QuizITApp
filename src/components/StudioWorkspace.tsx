import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  MAX_QUESTION_COUNT,
  MIN_QUESTION_COUNT,
  type DifficultyLevel,
  type QuestionTypePreference,
  type QuizConfig,
  type ValidatedQuizPackage,
} from '../shared/quizTypes.ts';
import { SAMPLE_LECTURE_NOTES } from '../shared/sampleNotes.ts';
import { MathText } from './MathText.tsx';

export interface AttachedBinaryFile {
  file: File;
  fileName: string;
  byteSize: number;
  mimeType: string;
}

interface StudioWorkspaceProps {
  notesText: string;
  onChangeNotesText: (value: string) => void;
  attachedFile: AttachedBinaryFile | null;
  onChangeAttachedFile: (file: AttachedBinaryFile | null) => void;
  config: QuizConfig;
  onChangeConfig: (config: QuizConfig) => void;
  isGenerating: boolean;
  retryCooldownSeconds?: number;
  errorMessage: string | null;
  onClearError: () => void;
  onGenerateQuiz: () => void;
  generatedQuiz: ValidatedQuizPackage | null;
  onStartQuiz: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudioWorkspace({
  notesText,
  onChangeNotesText,
  attachedFile,
  onChangeAttachedFile,
  config,
  onChangeConfig,
  isGenerating,
  retryCooldownSeconds = 0,
  errorMessage,
  onClearError,
  onGenerateQuiz,
  generatedQuiz,
  onStartQuiz,
}: StudioWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [questionCountInput, setQuestionCountInput] = useState(String(config.questionCount));
  const [countLimitNotice, setCountLimitNotice] = useState<string | null>(null);

  useEffect(() => {
    setQuestionCountInput(String(config.questionCount));
  }, [config.questionCount]);

  function clampQuestionCount(value: number): number {
    return Math.min(MAX_QUESTION_COUNT, Math.max(MIN_QUESTION_COUNT, Math.round(value)));
  }

  function handleQuestionCountTextChange(raw: string) {
    const digitsOnly = raw.replace(/\D+/g, '');
    setQuestionCountInput(digitsOnly);

    if (digitsOnly === '') {
      setCountLimitNotice(null);
      return;
    }

    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isFinite(parsed)) return;

    if (parsed > MAX_QUESTION_COUNT) {
      setCountLimitNotice(`Capped at ${MAX_QUESTION_COUNT} questions to stay within API limits.`);
      setQuestionCountInput(String(MAX_QUESTION_COUNT));
      onChangeConfig({ ...config, questionCount: MAX_QUESTION_COUNT });
    } else if (parsed < MIN_QUESTION_COUNT) {
      setCountLimitNotice(`Minimum is ${MIN_QUESTION_COUNT} question.`);
    } else {
      setCountLimitNotice(null);
      onChangeConfig({ ...config, questionCount: parsed });
    }
  }

  function commitQuestionCountInput() {
    if (questionCountInput.trim() === '') {
      setQuestionCountInput(String(config.questionCount));
      setCountLimitNotice(null);
      return;
    }
    const parsed = Number.parseInt(questionCountInput, 10);
    const clamped = Number.isFinite(parsed)
      ? clampQuestionCount(parsed)
      : config.questionCount;
    if (Number.isFinite(parsed) && parsed !== clamped) {
      setCountLimitNotice(
        `Adjusted to ${clamped} (${MIN_QUESTION_COUNT}–${MAX_QUESTION_COUNT} limit).`
      );
    }
    setQuestionCountInput(String(clamped));
    if (clamped !== config.questionCount) {
      onChangeConfig({ ...config, questionCount: clamped });
    }
  }

  const wordCount = notesText.trim() ? notesText.trim().split(/\s+/).length : 0;
  const charCount = notesText.length;

  async function handleFileSelection(file: File) {
    setFileError(null);
    onClearError();

    if (file.size > 10 * 1024 * 1024) {
      setFileError('File exceeds the 10 MB upload limit.');
      return;
    }

    setIsExtractingFile(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/notes/extract', {
        method: 'POST',
        body: formData,
      });

      const rawText = await response.text();
      let data: {
        error?: string;
        mode?: string;
        extractedText?: string;
        fileName?: string;
        byteSize?: number;
        mimeType?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!response.ok) {
        setFileError(data.error || 'Could not read the uploaded file.');
        return;
      }

      if (data.mode === 'text' && typeof data.extractedText === 'string') {
        const prefix = notesText.trim() ? `${notesText.trim()}\n\n` : '';
        onChangeNotesText(`${prefix}${data.extractedText}`);
        onChangeAttachedFile(null);
      } else if (data.mode === 'binary') {
        onChangeAttachedFile({
          file,
          fileName: data.fileName || file.name,
          byteSize: data.byteSize || file.size,
          mimeType: data.mimeType || file.type,
        });
      }
    } catch {
      setFileError('Network error while reading the uploaded document.');
    } finally {
      setIsExtractingFile(false);
    }
  }

  function onFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void handleFileSelection(file);
    }
    e.target.value = '';
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelection(file);
    }
  }

  const canGenerate =
    !isGenerating &&
    !isExtractingFile &&
    retryCooldownSeconds === 0 &&
    (notesText.trim().length >= 20 || attachedFile !== null);

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Editorial Intro */}
      <section className="space-y-2 max-w-2xl">
        <p className="text-xs font-medium text-[#475569]">
          UN SDG 4: Quality Education · STEM Guided Practice
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A] text-balance">
          Turn complex lecture notes into step-by-step STEM practice
        </h1>
        <p className="text-base text-[#475569] leading-relaxed">
          Upload documents or paste your course material. Every generated question is grounded strictly in your notes, checked for accuracy, and paired with clear solution steps.
        </p>
      </section>

      {/* Main Two-Column Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Zone: Lecture Notes Input (65% -> 8 cols) */}
        <section
          aria-label="Lecture Notes Input"
          className="lg:col-span-8 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#0F172A]">
                01. Source Lecture Material
              </h2>
              <p className="text-sm text-[#475569]">
                Paste notes directly or upload PDF, DOCX, TXT, Markdown, LaTeX, or lecture photos.
              </p>
            </div>
            {notesText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onChangeNotesText('');
                  onClearError();
                }}
                className="text-xs font-medium text-[#475569] hover:text-[#0F172A] self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear Text
              </button>
            )}
          </div>

          {/* Curated STEM Sample Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#475569]">
              Try a sample STEM lecture:
            </span>
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F1F5F9] rounded-lg">
              {SAMPLE_LECTURE_NOTES.map((sample) => {
                const isLoaded = notesText.trim() === sample.content.trim();
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onChangeNotesText(sample.content);
                      onChangeAttachedFile(null);
                      setFileError(null);
                      onClearError();
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isLoaded
                        ? 'bg-[#FFFFFF] text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {sample.discipline}: {sample.title}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Drag & Drop File Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            className={`border border-dashed rounded-lg p-4 transition-colors ${
              isDragging
                ? 'border-[#0284C7] bg-[#0284C7]/5'
                : 'border-[#CBD5E1] bg-[#F8FAFC]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.tex,.csv,.png,.jpg,.jpeg,.webp"
              onChange={onFileInputChange}
              className="sr-only"
              aria-label="Upload lecture notes file"
            />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] flex items-center justify-center shrink-0">
                  {isExtractingFile ? (
                    <Loader2 className="w-5 h-5 text-[#0284C7] animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5 text-[#475569]" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0F172A]">
                    {isExtractingFile
                      ? 'Extracting document contents...'
                      : 'Drop lecture file here or browse'}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    PDF · DOCX · TXT · MD · TEX · CSV · PNG/JPG (max 10 MB)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isExtractingFile || isGenerating}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 text-xs font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:border-[#94A3B8] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Choose File
              </button>
            </div>

            {attachedFile && (
              <div className="mt-3 pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-[#0284C7] shrink-0" />
                  <span className="text-sm font-medium text-[#0F172A] truncate">
                    {attachedFile.fileName}
                  </span>
                  <span className="text-xs text-[#64748B] tabular-nums shrink-0">
                    · {formatBytes(attachedFile.byteSize)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeAttachedFile(null)}
                  className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md cursor-pointer"
                  aria-label="Remove attached file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {fileError && (
              <div className="mt-3 flex items-center gap-2 text-xs text-[#DC2626]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{fileError}</span>
              </div>
            )}
          </div>

          {/* Notes Textarea */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="lecture-notes-input"
                className="text-sm font-medium text-[#0F172A]"
              >
                Lecture Notes & Formulas
              </label>
              <span className="text-xs text-[#64748B] font-mono tabular-nums">
                {wordCount} words · {charCount.toLocaleString()} chars
              </span>
            </div>
            <textarea
              id="lecture-notes-input"
              rows={13}
              value={notesText}
              onChange={(e) => {
                onChangeNotesText(e.target.value);
                if (errorMessage) onClearError();
              }}
              placeholder="Paste theorems, derivations, definitions, worked examples, or textbook excerpts here..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-4 py-3 text-sm text-[#0F172A] placeholder:text-[#94A3B8] leading-relaxed focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/15 resize-y"
            />
          </div>
        </section>

        {/* Right Zone: Quiz Configuration Deck (35% -> 4 cols) */}
        <aside
          aria-label="Quiz Preferences"
          className="lg:col-span-4 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-6"
        >
          <div>
            <h2 className="text-lg font-semibold text-[#0F172A]">
              02. Quiz Configuration
            </h2>
            <p className="text-sm text-[#475569]">
              Tailor length, rigor, and format to your study session.
            </p>
          </div>

          {/* Quiz Length */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="question-count-input"
                className="text-xs font-medium text-[#475569]"
              >
                Question Count
              </label>
              <span className="text-xs text-[#64748B] font-mono tabular-nums">
                Limit: {MIN_QUESTION_COUNT}–{MAX_QUESTION_COUNT}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1 space-y-1">
                <input
                  id="question-count-slider"
                  type="range"
                  min={MIN_QUESTION_COUNT}
                  max={MAX_QUESTION_COUNT}
                  step={1}
                  value={config.questionCount}
                  aria-label="Question Count Slider"
                  onChange={(e) => {
                    const next = clampQuestionCount(Number(e.target.value));
                    setCountLimitNotice(null);
                    setQuestionCountInput(String(next));
                    onChangeConfig({ ...config, questionCount: next });
                  }}
                  className="w-full h-2 accent-[#0284C7] bg-[#E2E8F0] rounded-lg"
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                  <span>{MIN_QUESTION_COUNT}</span>
                  <span>{Math.ceil((MIN_QUESTION_COUNT + MAX_QUESTION_COUNT) / 2)}</span>
                  <span>{MAX_QUESTION_COUNT}</span>
                </div>
              </div>
              <input
                id="question-count-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                value={questionCountInput}
                aria-label="Question Count Input"
                onChange={(e) => handleQuestionCountTextChange(e.target.value)}
                onBlur={commitQuestionCountInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitQuestionCountInput();
                  }
                }}
                className="w-16 min-h-[40px] rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 py-1.5 text-center font-mono text-sm font-semibold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/15 shrink-0"
              />
            </div>
            {countLimitNotice && (
              <p className="text-[11px] text-[#B45309]">{countLimitNotice}</p>
            )}
          </div>

          {/* Difficulty */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#475569]">
              Difficulty Level
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
              {(
                [
                  { id: 'foundational', label: 'Foundational' },
                  { id: 'intermediate', label: 'Intermediate' },
                  { id: 'advanced', label: 'Advanced' },
                ] as Array<{ id: DifficultyLevel; label: string }>
              ).map((level) => {
                const active = config.difficulty === level.id;
                return (
                  <button
                    key={level.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, difficulty: level.id })}
                    className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? 'bg-[#FFFFFF] text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {level.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Question Type Preference */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#475569]">
              Question Format
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
              {(
                [
                  { id: 'mixed', label: 'Mixed' },
                  { id: 'multiple_choice', label: 'Multiple Choice' },
                  { id: 'true_false', label: 'True / False' },
                  { id: 'problem_solving', label: 'Problem Solving' },
                ] as Array<{ id: QuestionTypePreference; label: string }>
              ).map((fmt) => {
                const active = config.questionTypes === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, questionTypes: fmt.id })}
                    className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? 'bg-[#FFFFFF] text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Focus Note */}
          <div className="space-y-2">
            <label
              htmlFor="focus-note-input"
              className="block text-xs font-medium text-[#475569]"
            >
              Optional Topic Focus
            </label>
            <input
              id="focus-note-input"
              type="text"
              maxLength={250}
              value={config.focusNote ?? ''}
              onChange={(e) =>
                onChangeConfig({ ...config, focusNote: e.target.value })
              }
              placeholder="e.g., Focus on unit conversions and worked examples"
              className="w-full rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/15"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                <span>{errorMessage}</span>
              </div>
              {retryCooldownSeconds === 0 && !isGenerating && (notesText.trim().length >= 20 || attachedFile !== null) && (
                <button
                  type="button"
                  onClick={onGenerateQuiz}
                  className="text-xs font-semibold text-[#991B1B] underline hover:text-[#7F1D1D] cursor-pointer"
                >
                  Try Again
                </button>
              )}
            </div>
          )}

          {/* Primary Action */}
          <button
            type="button"
            disabled={!canGenerate}
            onClick={onGenerateQuiz}
            className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] disabled:bg-[#94A3B8] rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analyzing & Verifying...</span>
              </>
            ) : retryCooldownSeconds > 0 ? (
              <span className="tabular-nums">Retry available in {retryCooldownSeconds}s</span>
            ) : (
              <>
                <span>Generate Practice Quiz</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <p className="text-xs text-[#64748B] leading-relaxed">
            Questions are strictly grounded in your uploaded notes and automatically flagged if key details are missing.
          </p>
        </aside>
      </div>

      {/* Post-Generation Extracted Knowledge Brief */}
      {generatedQuiz && (
        <section
          aria-label="Extracted Concepts and Quiz Ready"
          className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                <span className="font-medium text-[#0F172A]">
                  {generatedQuiz.metadata.subjectArea}
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{generatedQuiz.metadata.difficulty}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {generatedQuiz.questions.length} validated questions
                </span>
              </div>
              <h2 className="text-xl font-bold text-[#0F172A]">
                {generatedQuiz.metadata.topicTitle}
              </h2>
            </div>

            {generatedQuiz.questions.length > 0 && (
              <button
                type="button"
                onClick={onStartQuiz}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Start Interactive Quiz</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Source Sufficiency Notice */}
          {generatedQuiz.metadata.sourceSufficiency === 'sufficient' ? (
            <div className="flex items-center gap-2.5 text-sm text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-4 py-3">
              <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
              <span>
                Source Sufficiency Verified: All concepts, formulas, and answer keys are grounded directly in your notes.
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 text-sm text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-4 py-3">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {generatedQuiz.metadata.sourceSufficiency === 'insufficient'
                    ? 'Insufficient Source Material'
                    : 'Partial Source Coverage'}
                </p>
                <p>
                  {generatedQuiz.metadata.insufficiencyReason ||
                    'The supplied notes lacked enough detail for all requested questions.'}
                </p>
              </div>
            </div>
          )}

          {/* Extracted Concepts & Formulas */}
          {generatedQuiz.metadata.extractedConcepts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                <BookOpen className="w-4 h-4 text-[#0284C7]" />
                <h3>Extracted Key Concepts, Formulas & Definitions</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {generatedQuiz.metadata.extractedConcepts.map((concept, idx) => (
                  <div
                    key={`${concept.term}-${idx}`}
                    className="border border-[#E2E8F0] rounded-lg p-4 bg-[#F8FAFC] space-y-2"
                  >
                    <div className="text-xs text-[#64748B] capitalize">
                      {concept.category}
                    </div>
                    <h4 className="text-sm font-semibold text-[#0F172A]">
                      {concept.term}
                    </h4>
                    {concept.formulaOrRule && (
                      <div className="font-mono text-xs bg-[#FFFFFF] border border-[#E2E8F0] rounded px-2.5 py-1.5 text-[#0F172A] overflow-x-auto">
                        <MathText text={concept.formulaOrRule} />
                      </div>
                    )}
                    <p className="text-xs text-[#475569] leading-relaxed">
                      <MathText text={concept.summary} />
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
