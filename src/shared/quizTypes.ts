import { z } from 'zod';

export type DifficultyLevel = 'foundational' | 'intermediate' | 'advanced';

export type QuestionTypePreference =
  | 'mixed'
  | 'multiple_choice'
  | 'true_false'
  | 'problem_solving';

export type QuestionType = 'multiple_choice' | 'true_false' | 'problem_solving';

export type SourceSufficiency = 'sufficient' | 'partial' | 'insufficient';

export interface QuizConfig {
  questionCount: number;
  difficulty: DifficultyLevel;
  questionTypes: QuestionTypePreference;
  focusNote?: string;
}

export interface ExtractedConcept {
  term: string;
  category: 'formula' | 'definition' | 'theorem' | 'example' | 'principle';
  formulaOrRule: string;
  summary: string;
}

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  conceptTested: string;
  prompt: string;
  options: QuizOption[];
}

export interface AnswerKeyEntry {
  correctOptionId: string;
  correctAnswerText: string;
  acceptedEquivalents: string[];
  numericValue: number | null;
  unit: string;
}

export interface ExplanationStep {
  stepNumber: number;
  title: string;
  detail: string;
}

export interface DistractorAnalysisEntry {
  optionId: string;
  whyIncorrect: string;
}

export interface ExplanationEntry {
  reasoningSummary: string;
  formulaUsed: string;
  steps: ExplanationStep[];
  distractorAnalysis: DistractorAnalysisEntry[];
  sourceReference: string;
}

export interface QuizMetadata {
  topicTitle: string;
  subjectArea: string;
  difficulty: DifficultyLevel;
  sourceSufficiency: SourceSufficiency;
  insufficiencyReason: string;
  extractedConcepts: ExtractedConcept[];
}

export interface ValidationCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface ValidationReport {
  schemaValid: boolean;
  modelUsed: string;
  generatedAt: string;
  checks: ValidationCheck[];
  warnings: string[];
}

export interface ValidatedQuizPackage {
  metadata: QuizMetadata;
  questions: QuizQuestion[];
  answerKeys: Record<string, AnswerKeyEntry>;
  explanations: Record<string, ExplanationEntry>;
  validationReport: ValidationReport;
}

export interface UserAnswerRecord {
  questionId: string;
  submittedValue: string;
  isCorrect: boolean;
  gradingMethod: 'exact' | 'numeric' | 'equivalent' | 'ai_symbolic';
  gradingFeedback?: string;
}

export const MIN_QUESTION_COUNT = 1;
export const MAX_QUESTION_COUNT = 12;

export const QuizConfigSchema = z.object({
  questionCount: z.number().int().min(MIN_QUESTION_COUNT).max(MAX_QUESTION_COUNT),
  difficulty: z.enum(['foundational', 'intermediate', 'advanced']),
  questionTypes: z.enum(['mixed', 'multiple_choice', 'true_false', 'problem_solving']),
  focusNote: z.string().max(400).optional(),
});

export const RawGeminiQuizSchema = z.object({
  metadata: z.object({
    topicTitle: z.string().min(1),
    subjectArea: z.string().min(1),
    difficulty: z.enum(['foundational', 'intermediate', 'advanced']),
    sourceSufficiency: z.enum(['sufficient', 'partial', 'insufficient']),
    insufficiencyReason: z.string(),
    extractedConcepts: z.array(
      z.object({
        term: z.string().min(1),
        category: z.enum(['formula', 'definition', 'theorem', 'example', 'principle']),
        formulaOrRule: z.string(),
        summary: z.string().min(1),
      })
    ),
  }),
  items: z.array(
    z.object({
      id: z.string().min(1),
      type: z.enum(['multiple_choice', 'true_false', 'problem_solving']),
      conceptTested: z.string().min(1),
      prompt: z.string().min(1),
      options: z.array(
        z.object({
          id: z.string().min(1),
          text: z.string().min(1),
        })
      ),
      answerKey: z.object({
        correctOptionId: z.string(),
        correctAnswerText: z.string().min(1),
        acceptedEquivalents: z.array(z.string()),
        numericValue: z.number().nullable(),
        unit: z.string(),
      }),
      explanation: z.object({
        reasoningSummary: z.string().min(1),
        formulaUsed: z.string(),
        steps: z
          .array(
            z.object({
              stepNumber: z.number().int().min(1),
              title: z.string().min(1),
              detail: z.string().min(1),
            })
          )
          .min(1),
        distractorAnalysis: z.array(
          z.object({
            optionId: z.string().min(1),
            whyIncorrect: z.string().min(1),
          })
        ),
        sourceReference: z.string().min(1),
      }),
    })
  ),
});

export type RawGeminiQuiz = z.infer<typeof RawGeminiQuizSchema>;
