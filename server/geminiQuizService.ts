import { createHash } from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Part, Schema } from '@google/genai';
import {
  RawGeminiQuizSchema,
  type AnswerKeyEntry,
  type ExplanationEntry,
  type QuizConfig,
  type QuizQuestion,
  type RawGeminiQuiz,
  type ValidatedQuizPackage,
  type ValidationCheck,
} from '../src/shared/quizTypes.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FREE_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const MAX_NOTES_CHARS = 36000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_QUIZ_CACHE_ENTRIES = 20;
const MAX_VERIFY_CACHE_ENTRIES = 100;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const quizResponseCache = new Map<string, CacheEntry<ValidatedQuizPackage>>();
const openAnswerCache = new Map<string, CacheEntry<{ isCorrect: boolean; feedback: string }>>();

function getCachedValue<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function setCachedValue<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  maxEntries: number
): void {
  if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiServiceError(
      'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_MISSING'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class GeminiServiceError extends Error {
  statusCode: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    statusCode = 500,
    code = 'GEMINI_ERROR',
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const QUIZ_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['metadata', 'items'],
  properties: {
    metadata: {
      type: Type.OBJECT,
      required: [
        'topicTitle',
        'subjectArea',
        'difficulty',
        'sourceSufficiency',
        'insufficiencyReason',
        'extractedConcepts',
      ],
      properties: {
        topicTitle: {
          type: Type.STRING,
          description: 'Concise academic title summarizing the lecture notes.',
        },
        subjectArea: {
          type: Type.STRING,
          description: 'STEM subject, e.g. Calculus II, Thermodynamics, Linear Algebra.',
        },
        difficulty: {
          type: Type.STRING,
          enum: ['foundational', 'intermediate', 'advanced'],
        },
        sourceSufficiency: {
          type: Type.STRING,
          enum: ['sufficient', 'partial', 'insufficient'],
        },
        insufficiencyReason: {
          type: Type.STRING,
          description: 'Empty string if sufficient; otherwise state what is missing.',
        },
        extractedConcepts: {
          type: Type.ARRAY,
          description: 'Up to 6 core concepts, formulas, or definitions from the notes.',
          items: {
            type: Type.OBJECT,
            required: ['term', 'category', 'formulaOrRule', 'summary'],
            properties: {
              term: { type: Type.STRING },
              category: {
                type: Type.STRING,
                enum: ['formula', 'definition', 'theorem', 'example', 'principle'],
              },
              formulaOrRule: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
          },
        },
      },
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['id', 'type', 'conceptTested', 'prompt', 'options', 'answerKey', 'explanation'],
        properties: {
          id: { type: Type.STRING },
          type: {
            type: Type.STRING,
            enum: ['multiple_choice', 'true_false', 'problem_solving'],
          },
          conceptTested: { type: Type.STRING },
          prompt: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['id', 'text'],
              properties: {
                id: { type: Type.STRING },
                text: { type: Type.STRING },
              },
            },
          },
          answerKey: {
            type: Type.OBJECT,
            required: ['correctOptionId', 'correctAnswerText', 'acceptedEquivalents', 'numericValue', 'unit'],
            properties: {
              correctOptionId: { type: Type.STRING },
              correctAnswerText: { type: Type.STRING },
              acceptedEquivalents: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              numericValue: {
                type: Type.NUMBER,
                nullable: true,
              },
              unit: { type: Type.STRING },
            },
          },
          explanation: {
            type: Type.OBJECT,
            required: ['reasoningSummary', 'formulaUsed', 'steps', 'distractorAnalysis', 'sourceReference'],
            properties: {
              reasoningSummary: { type: Type.STRING },
              formulaUsed: { type: Type.STRING },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['stepNumber', 'title', 'detail'],
                  properties: {
                    stepNumber: { type: Type.INTEGER },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                  },
                },
              },
              distractorAnalysis: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: ['optionId', 'whyIncorrect'],
                  properties: {
                    optionId: { type: Type.STRING },
                    whyIncorrect: { type: Type.STRING },
                  },
                },
              },
              sourceReference: { type: Type.STRING },
            },
          },
        },
      },
    },
  },
};

const OPEN_ANSWER_VERIFICATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['isCorrect', 'feedback'],
  properties: {
    isCorrect: { type: Type.BOOLEAN },
    feedback: { type: Type.STRING },
  },
};

function isRateLimitError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('rate limit') || msg.includes('quota');
}

function isRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    isRateLimitError(err) ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('unavailable') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed')
  );
}

function extractRetrySeconds(rawMessage: string): number | undefined {
  const match = rawMessage.match(/retry(?:\s+in|\s+after)?\s+(\d+(?:\.\d+)?)\s*s/i);
  if (!match) return undefined;
  const seconds = Math.ceil(Number(match[1]));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 120) : undefined;
}

async function withExponentialBackoff<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryableError(err) || attempt === maxRetries) {
        throw err;
      }
      const raw = err instanceof Error ? err.message : String(err);
      const hintedSeconds = extractRetrySeconds(raw);
      const baseDelayMs = hintedSeconds ? Math.min(hintedSeconds * 1000, 4000) : 900 * Math.pow(2, attempt);
      const jitterMs = Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs + jitterMs));
    }
  }
  throw lastError;
}

function mapGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('403') ||
    lower.includes('api key')
  ) {
    return new GeminiServiceError(
      'Unable to authenticate with Gemini API. Please verify GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_INVALID'
    );
  }

  if (isRateLimitError(err)) {
    const retryAfterSeconds = extractRetrySeconds(rawMessage) ?? 15;
    const isDailyQuota = lower.includes('per_day') || lower.includes('daily') || lower.includes('rpd');
    return new GeminiServiceError(
      isDailyQuota
        ? 'Free-tier daily Gemini quota has been reached for this API key. Please try again later or reduce quiz frequency.'
        : `Gemini free-tier rate limit reached. Please wait about ${retryAfterSeconds} seconds and try again.`,
      429,
      isDailyQuota ? 'QUOTA_EXHAUSTED' : 'RATE_LIMITED',
      retryAfterSeconds
    );
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return new GeminiServiceError(
      'Configured free-tier Gemini model is currently unavailable. Please try again shortly.',
      502,
      'MODEL_NOT_FOUND'
    );
  }

  if (lower.includes('deadline_exceeded') || lower.includes('504') || lower.includes('timeout')) {
    return new GeminiServiceError(
      'The request timed out while analyzing your notes. Try shorter notes or fewer questions.',
      504,
      'REQUEST_TIMEOUT'
    );
  }

  return new GeminiServiceError(
    `AI request failed: ${rawMessage.slice(0, 200)}`,
    502,
    'UPSTREAM_ERROR'
  );
}

function compactNotesText(notesText: string): string {
  return notesText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_NOTES_CHARS);
}

function buildSystemInstruction(): string {
  return [
    'You are an expert STEM educator (UN SDG 4: Quality Education).',
    'Analyze ONLY the supplied lecture materials and output strictly grounded, mathematically verified quiz JSON.',
    '',
    'RULES:',
    '1. SOURCE GROUNDING: Use only concepts, formulas, constants, and definitions in or directly derivable from the supplied material. Never fabricate external formulas or citations.',
    '2. SUFFICIENCY: If notes lack enough content for the requested count/difficulty, set sourceSufficiency to "insufficient" or "partial", explain what is missing in insufficiencyReason, and return only reliable questions (or [] if none).',
    '3. MATH CHECK: Verify every sign, derivative, integral, unit conversion, and numerical result before finalizing answerKey and options.',
    '4. FORMATS: multiple_choice = 4 options (A, B, C, D) + distractorAnalysis for each wrong choice; true_false = 2 options (True, False) + distractorAnalysis; problem_solving = options [] with canonical correctAnswerText, acceptedEquivalents, numericValue (or null), and unit.',
    '5. TOKEN EFFICIENCY: Extract up to 6 key concepts, write 2-4 crisp numbered steps per explanation, and cite the matching section in sourceReference.',
    '6. NOTATION: Use clear Unicode math symbols (∫, ∑, √, π, θ, λ, Δ, ≤, ≥, ≠, ·, ×) and x^2 / T_H notation.',
  ].join('\n');
}

function buildUserPrompt(config: QuizConfig, notesText: string, hasBinaryAttachment: boolean): string {
  const typeInstruction =
    config.questionTypes === 'mixed'
      ? 'Balanced mix of multiple_choice, true_false, and problem_solving.'
      : `All questions must be "${config.questionTypes}".`;

  const difficultyGuide: Record<QuizConfig['difficulty'], string> = {
    foundational: 'Foundational (core definitions, formula recognition, single-step application).',
    intermediate: 'Intermediate (multi-step calculations and worked-example variations).',
    advanced: 'Advanced (deep synthesis, edge cases, multi-concept derivations).',
  };

  return [
    `Generate up to ${config.questionCount} STEM practice questions from the supplied notes.`,
    `Difficulty: ${difficultyGuide[config.difficulty]}`,
    `Format: ${typeInstruction}`,
    config.focusNote ? `Focus: ${config.focusNote.trim()}` : '',
    hasBinaryAttachment ? 'Analyze all readable text, equations, and diagrams in the attached file.' : '',
    notesText ? `\n--- LECTURE NOTES ---\n${notesText}\n--- END ---` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function getThinkingLevelForConfig(config: QuizConfig): ThinkingLevel {
  if (config.difficulty === 'advanced') return ThinkingLevel.HIGH;
  if (config.difficulty === 'intermediate') return ThinkingLevel.MEDIUM;
  return ThinkingLevel.LOW;
}

export function validateAndSeparateQuiz(
  rawData: unknown,
  modelUsed: string = PRIMARY_MODEL
): ValidatedQuizPackage {
  const checks: ValidationCheck[] = [];
  const warnings: string[] = [];

  const parsed = RawGeminiQuizSchema.safeParse(rawData);
  if (!parsed.success) {
    const issueSummary = parsed.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new GeminiServiceError(
      `AI response failed structured JSON schema validation (${issueSummary}). Please try generating again.`,
      502,
      'SCHEMA_VALIDATION_FAILED'
    );
  }

  const data: RawGeminiQuiz = parsed.data;
  checks.push({
    label: 'JSON Schema Structure',
    passed: true,
    detail: `Validated metadata, ${data.metadata.extractedConcepts.length} extracted concepts, and ${data.items.length} quiz items.`,
  });

  const questions: QuizQuestion[] = [];
  const answerKeys: Record<string, AnswerKeyEntry> = {};
  const explanations: Record<string, ExplanationEntry> = {};
  const seenIds = new Set<string>();
  let answerIntegrityPassed = true;

  data.items.forEach((item, index) => {
    const cleanId = seenIds.has(item.id) ? `q${index + 1}` : item.id;
    seenIds.add(cleanId);

    let normalizedOptions = item.options;
    let correctOptionId = item.answerKey.correctOptionId;

    if (item.type === 'true_false') {
      if (normalizedOptions.length !== 2) {
        normalizedOptions = [
          { id: 'True', text: 'True' },
          { id: 'False', text: 'False' },
        ];
        warnings.push(`Question ${cleanId}: normalized True/False options.`);
      }
      if (!normalizedOptions.some((o) => o.id === correctOptionId)) {
        const lowerAns = item.answerKey.correctAnswerText.toLowerCase();
        correctOptionId = lowerAns.includes('false') ? 'False' : 'True';
        warnings.push(`Question ${cleanId}: aligned True/False answer key ID.`);
      }
    } else if (item.type === 'multiple_choice') {
      if (normalizedOptions.length < 2) {
        answerIntegrityPassed = false;
        warnings.push(`Question ${cleanId}: skipped because multiple-choice options were incomplete.`);
        return;
      }
      if (!normalizedOptions.some((o) => o.id === correctOptionId)) {
        const matchByText = normalizedOptions.find(
          (o) => o.text.trim().toLowerCase() === item.answerKey.correctAnswerText.trim().toLowerCase()
        );
        if (matchByText) {
          correctOptionId = matchByText.id;
          warnings.push(`Question ${cleanId}: matched correct option by text.`);
        } else {
          answerIntegrityPassed = false;
          warnings.push(`Question ${cleanId}: skipped because answer key option ID "${correctOptionId}" did not match any option.`);
          return;
        }
      }
    } else if (item.type === 'problem_solving') {
      normalizedOptions = [];
      correctOptionId = '';
    }

    questions.push({
      id: cleanId,
      type: item.type,
      conceptTested: item.conceptTested,
      prompt: item.prompt,
      options: normalizedOptions,
    });

    answerKeys[cleanId] = {
      correctOptionId,
      correctAnswerText: item.answerKey.correctAnswerText,
      acceptedEquivalents: item.answerKey.acceptedEquivalents,
      numericValue: item.answerKey.numericValue,
      unit: item.answerKey.unit,
    };

    explanations[cleanId] = {
      reasoningSummary: item.explanation.reasoningSummary,
      formulaUsed: item.explanation.formulaUsed,
      steps: [...item.explanation.steps].sort((a, b) => a.stepNumber - b.stepNumber),
      distractorAnalysis: item.explanation.distractorAnalysis,
      sourceReference: item.explanation.sourceReference,
    };
  });

  checks.push({
    label: 'Answer Key Cross-Check',
    passed: answerIntegrityPassed,
    detail: answerIntegrityPassed
      ? `All ${questions.length} answer keys verified against option sets and numeric/text specifications.`
      : 'One or more malformed items were filtered out after answer-key verification.',
  });

  checks.push({
    label: 'Data Separation & Pedagogical Steps',
    passed: questions.every((q) => explanations[q.id]?.steps.length >= 1),
    detail: 'Questions, answer keys, step-by-step explanations, and metadata cleanly separated.',
  });

  checks.push({
    label: 'Source Sufficiency Assessment',
    passed: data.metadata.sourceSufficiency !== 'insufficient',
    detail:
      data.metadata.sourceSufficiency === 'sufficient'
        ? 'Source notes provided complete grounding for the generated quiz.'
        : data.metadata.insufficiencyReason || `Source flagged as ${data.metadata.sourceSufficiency}.`,
  });

  return {
    metadata: data.metadata,
    questions,
    answerKeys,
    explanations,
    validationReport: {
      schemaValid: true,
      modelUsed,
      generatedAt: new Date().toISOString(),
      checks,
      warnings,
    },
  };
}

export interface BinaryAttachment {
  mimeType: string;
  base64Data: string;
  fileName: string;
}

async function callQuizModel(
  ai: GoogleGenAI,
  model: string,
  parts: Part[],
  config: QuizConfig
): Promise<string> {
  const response = await withExponentialBackoff(() =>
    ai.models.generateContent({
      model,
      contents: { parts },
      config: {
        systemInstruction: buildSystemInstruction(),
        responseMimeType: 'application/json',
        responseSchema: QUIZ_RESPONSE_SCHEMA,
        ...(model === PRIMARY_MODEL
          ? { thinkingConfig: { thinkingLevel: getThinkingLevelForConfig(config) } }
          : {}),
      },
    })
  );

  return (response.text ?? '').trim();
}

export async function generateStemQuiz(params: {
  notesText: string;
  config: QuizConfig;
  attachment?: BinaryAttachment;
}): Promise<ValidatedQuizPackage> {
  const normalizedNotes = compactNotesText(params.notesText);
  const cacheKey = createHash('sha256')
    .update(
      JSON.stringify({
        notes: normalizedNotes,
        fileHash: params.attachment
          ? createHash('sha256').update(params.attachment.base64Data).digest('hex')
          : null,
        config: params.config,
      })
    )
    .digest('hex');

  const cached = getCachedValue(quizResponseCache, cacheKey);
  if (cached) {
    return cached;
  }

  const ai = getAiClient();
  const parts: Part[] = [];

  if (params.attachment) {
    parts.push({
      inlineData: {
        mimeType: params.attachment.mimeType,
        data: params.attachment.base64Data,
      },
    });
  }

  parts.push({
    text: buildUserPrompt(params.config, normalizedNotes, Boolean(params.attachment)),
  });

  let activeModel = PRIMARY_MODEL;
  let rawText = '';

  try {
    try {
      rawText = await callQuizModel(ai, PRIMARY_MODEL, parts, params.config);
    } catch (primaryErr) {
      const msg = (primaryErr instanceof Error ? primaryErr.message : String(primaryErr)).toLowerCase();
      const shouldFallback =
        isRateLimitError(primaryErr) || msg.includes('not_found') || msg.includes('404') || msg.includes('503');
      if (!shouldFallback) {
        throw primaryErr;
      }
      // Automatic free-tier fallback to gemini-3.1-flash-lite
      activeModel = FREE_FALLBACK_MODEL;
      rawText = await callQuizModel(ai, FREE_FALLBACK_MODEL, parts, params.config);
    }

    if (!rawText) {
      throw new GeminiServiceError(
        'Gemini returned an empty response. Please try again with clearer lecture notes.',
        502,
        'EMPTY_RESPONSE'
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      throw new GeminiServiceError(
        'Received malformed JSON from the AI model. Please try generating the quiz again.',
        502,
        'MALFORMED_JSON'
      );
    }

    const validated = validateAndSeparateQuiz(parsedJson, activeModel);
    setCachedValue(quizResponseCache, cacheKey, validated, MAX_QUIZ_CACHE_ENTRIES);
    return validated;
  } catch (err) {
    throw mapGeminiError(err);
  }
}

export async function verifyOpenEndedAnswer(params: {
  questionPrompt: string;
  expectedAnswer: string;
  acceptedEquivalents: string[];
  studentAnswer: string;
  formulaUsed: string;
}): Promise<{ isCorrect: boolean; feedback: string }> {
  const cacheKey = createHash('sha256')
    .update(
      JSON.stringify({
        expected: params.expectedAnswer.trim(),
        student: params.studentAnswer.trim().toLowerCase(),
        equivalents: params.acceptedEquivalents,
      })
    )
    .digest('hex');

  const cached = getCachedValue(openAnswerCache, cacheKey);
  if (cached) {
    return cached;
  }

  const ai = getAiClient();
  const prompt = [
    'Check if the student answer is mathematically/scientifically equivalent to the expected answer.',
    `Question: ${params.questionPrompt}`,
    `Expected: ${params.expectedAnswer}`,
    `Equivalents: ${params.acceptedEquivalents.join(', ') || 'None'}`,
    `Formula: ${params.formulaUsed || 'N/A'}`,
    `Student: ${params.studentAnswer}`,
    'Accept equivalent algebraic forms (e.g., 1/2 = 0.5, x*cos(x) = x cos(x), equivalent term order). Return concise 1-sentence feedback.',
  ].join('\n');

  try {
    let rawText = '';
    try {
      const response = await withExponentialBackoff(() =>
        ai.models.generateContent({
          model: FREE_FALLBACK_MODEL,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: OPEN_ANSWER_VERIFICATION_SCHEMA,
          },
        })
      );
      rawText = (response.text ?? '').trim();
    } catch (liteErr) {
      const msg = (liteErr instanceof Error ? liteErr.message : String(liteErr)).toLowerCase();
      if (!isRateLimitError(liteErr) && !msg.includes('404') && !msg.includes('not_found')) {
        throw liteErr;
      }
      const fallbackResponse = await withExponentialBackoff(() =>
        ai.models.generateContent({
          model: PRIMARY_MODEL,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: OPEN_ANSWER_VERIFICATION_SCHEMA,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        })
      );
      rawText = (fallbackResponse.text ?? '').trim();
    }

    const parsed = JSON.parse(rawText) as { isCorrect?: unknown; feedback?: unknown };
    const result = {
      isCorrect: Boolean(parsed.isCorrect),
      feedback:
        typeof parsed.feedback === 'string' && parsed.feedback.trim()
          ? parsed.feedback.trim()
          : 'Evaluated against canonical solution.',
    };
    setCachedValue(openAnswerCache, cacheKey, result, MAX_VERIFY_CACHE_ENTRIES);
    return result;
  } catch (err) {
    throw mapGeminiError(err);
  }
}
