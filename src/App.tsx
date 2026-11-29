/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import type {
  QuizConfig,
  UserAnswerRecord,
  ValidatedQuizPackage,
} from './shared/quizTypes.ts';
import { SAMPLE_LECTURE_NOTES } from './shared/sampleNotes.ts';
import { TopNav, type AppView } from './components/TopNav.tsx';
import {
  StudioWorkspace,
  type AttachedBinaryFile,
} from './components/StudioWorkspace.tsx';
import { ActiveQuizView } from './components/ActiveQuizView.tsx';
import { QuizSummaryView } from './components/QuizSummaryView.tsx';
import { JsonSchemaView } from './components/JsonSchemaView.tsx';

const DEFAULT_CONFIG: QuizConfig = {
  questionCount: 5,
  difficulty: 'intermediate',
  questionTypes: 'mixed',
  focusNote: '',
};

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('studio');
  const [notesText, setNotesText] = useState<string>(SAMPLE_LECTURE_NOTES[0].content);
  const [attachedFile, setAttachedFile] = useState<AttachedBinaryFile | null>(null);
  const [config, setConfig] = useState<QuizConfig>(DEFAULT_CONFIG);

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryCooldownSeconds, setRetryCooldownSeconds] = useState(0);
  const [quiz, setQuiz] = useState<ValidatedQuizPackage | null>(null);

  const [activeQuestionIds, setActiveQuestionIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, UserAnswerRecord>>({});
  const [quizCompleted, setQuizCompleted] = useState(false);

  useEffect(() => {
    if (retryCooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCooldownSeconds]);

  async function handleGenerateQuiz() {
    if (isGenerating || retryCooldownSeconds > 0) return;
    setErrorMessage(null);
    setIsGenerating(true);

    try {
      let response: Response;
      if (attachedFile) {
        const formData = new FormData();
        formData.append('file', attachedFile.file);
        formData.append('notesText', notesText);
        formData.append('config', JSON.stringify(config));
        response = await fetch('/api/quiz/generate', {
          method: 'POST',
          body: formData,
        });
      } else {
        response = await fetch('/api/quiz/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notesText, config }),
        });
      }

      const rawText = await response.text();
      let data: {
        error?: string;
        retryAfterSeconds?: number;
        quiz?: ValidatedQuizPackage;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!response.ok || !data.quiz) {
        if (typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0) {
          setRetryCooldownSeconds(data.retryAfterSeconds);
        }
        setErrorMessage(
          data.error ||
            `Quiz generation failed (HTTP ${response.status}). Please verify your input and try again.`
        );
        return;
      }

      const generated: ValidatedQuizPackage = data.quiz;
      setQuiz(generated);
      setActiveQuestionIds(generated.questions.map((q) => q.id));
      setCurrentIndex(0);
      setAnswers({});
      setQuizCompleted(false);

      if (generated.questions.length > 0 && generated.metadata.sourceSufficiency === 'sufficient') {
        setActiveView('quiz');
      } else {
        setActiveView('studio');
      }
    } catch {
      setErrorMessage('Network error while connecting to the quiz generation service.');
    } finally {
      setIsGenerating(false);
    }
  }

  function handleRecordAnswer(record: UserAnswerRecord) {
    setAnswers((prev) => ({
      ...prev,
      [record.questionId]: record,
    }));
  }

  function handleFinishQuiz() {
    setQuizCompleted(true);
    setActiveView('summary');
  }

  function handleRetryMissed() {
    if (!quiz) return;
    const missedIds = activeQuestionIds.filter((id) => !answers[id]?.isCorrect);
    if (missedIds.length === 0) return;

    const nextAnswers = { ...answers };
    for (const id of missedIds) {
      delete nextAnswers[id];
    }

    setActiveQuestionIds(missedIds);
    setAnswers(nextAnswers);
    setCurrentIndex(0);
    setQuizCompleted(false);
    setActiveView('quiz');
  }

  function handleRetakeAll() {
    if (!quiz) return;
    setActiveQuestionIds(quiz.questions.map((q) => q.id));
    setAnswers({});
    setCurrentIndex(0);
    setQuizCompleted(false);
    setActiveView('quiz');
  }

  function handleResetSession() {
    setQuiz(null);
    setActiveQuestionIds([]);
    setAnswers({});
    setCurrentIndex(0);
    setQuizCompleted(false);
    setErrorMessage(null);
    setNotesText('');
    setAttachedFile(null);
    setActiveView('studio');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <TopNav
        activeView={activeView}
        onSelectView={setActiveView}
        hasQuiz={Boolean(quiz)}
        quizCompleted={quizCompleted}
        onResetSession={handleResetSession}
      />

      <main className="flex-1">
        {activeView === 'studio' && (
          <StudioWorkspace
            notesText={notesText}
            onChangeNotesText={setNotesText}
            attachedFile={attachedFile}
            onChangeAttachedFile={setAttachedFile}
            config={config}
            onChangeConfig={setConfig}
            isGenerating={isGenerating}
            retryCooldownSeconds={retryCooldownSeconds}
            errorMessage={errorMessage}
            onClearError={() => setErrorMessage(null)}
            onGenerateQuiz={() => void handleGenerateQuiz()}
            generatedQuiz={quiz}
            onStartQuiz={() => setActiveView('quiz')}
          />
        )}

        {activeView === 'quiz' && quiz && (
          <ActiveQuizView
            quiz={quiz}
            questionIds={activeQuestionIds}
            currentIndex={currentIndex}
            answers={answers}
            onRecordAnswer={handleRecordAnswer}
            onSelectIndex={setCurrentIndex}
            onFinishQuiz={handleFinishQuiz}
            onBackToStudio={() => setActiveView('studio')}
          />
        )}

        {activeView === 'summary' && quiz && (
          <QuizSummaryView
            quiz={quiz}
            questionIds={activeQuestionIds}
            answers={answers}
            onRetryMissed={handleRetryMissed}
            onRetakeAll={handleRetakeAll}
            onBackToStudio={() => setActiveView('studio')}
          />
        )}

        {activeView === 'schema' && quiz && <JsonSchemaView quiz={quiz} />}
      </main>

      <footer className="border-t border-[#E2E8F0] bg-[#FFFFFF] py-5 px-4 sm:px-6 mt-12">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>QuizIT · STEM Guided Learning Assistant</span>
          <span>Aligned with UN SDG 4: Quality Education</span>
        </div>
      </footer>
    </div>
  );
}
