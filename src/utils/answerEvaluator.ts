import type { AnswerKeyEntry, QuizQuestion } from '../shared/quizTypes.ts';

export interface LocalEvalResult {
  resolved: boolean;
  isCorrect: boolean;
  method: 'exact' | 'numeric' | 'equivalent';
  feedback?: string;
}

function normalizeText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/·/g, '*')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/(\d)([a-z(])/g, '$1*$2')
    .replace(/\)\(/g, ')*(')
    .replace(/[{}]/g, '');
}

function parseNumericOrFraction(input: string): number | null {
  const cleaned = input
    .trim()
    .replace(/,/g, '')
    .replace(/%$/, '')
    .replace(/\s+/g, '');

  if (!cleaned) return null;

  // Match optional unit suffix after a numeric value or fraction, e.g., "4.5 m/s^2" or "1/2"
  const fractionMatch = input.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)(?:\s+[a-zA-Z°µΩ/%^0-9·*]+)?$/);
  if (fractionMatch) {
    const num = Number(fractionMatch[1]);
    const den = Number(fractionMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return num / den;
    }
  }

  const numberMatch = input.trim().match(/^([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?:\s*[a-zA-Z°µΩ/%^0-9·*]+)?$/);
  if (numberMatch) {
    const val = Number(numberMatch[1]);
    if (Number.isFinite(val)) return val;
  }

  return null;
}

export function evaluateAnswerLocally(
  question: QuizQuestion,
  answerKey: AnswerKeyEntry,
  submittedValue: string
): LocalEvalResult {
  const trimmed = submittedValue.trim();
  if (!trimmed) {
    return { resolved: true, isCorrect: false, method: 'exact', feedback: 'No answer was entered.' };
  }

  if (question.type === 'multiple_choice' || question.type === 'true_false') {
    const isCorrect =
      trimmed.toLowerCase() === answerKey.correctOptionId.trim().toLowerCase();
    return {
      resolved: true,
      isCorrect,
      method: 'exact',
    };
  }

  // Problem-solving deterministic checks
  const normSubmitted = normalizeText(trimmed);
  const normCanonical = normalizeText(answerKey.correctAnswerText);

  if (normSubmitted === normCanonical) {
    return {
      resolved: true,
      isCorrect: true,
      method: 'exact',
      feedback: 'Exact match with canonical answer.',
    };
  }

  // Check without unit if unit is appended
  if (answerKey.unit) {
    const normUnit = normalizeText(answerKey.unit);
    if (normUnit && normSubmitted === normalizeText(answerKey.correctAnswerText.replace(answerKey.unit, ''))) {
      return {
        resolved: true,
        isCorrect: true,
        method: 'equivalent',
        feedback: 'Matches expected value.',
      };
    }
  }

  // Check accepted equivalents
  for (const eq of answerKey.acceptedEquivalents) {
    if (normalizeText(eq) === normSubmitted) {
      return {
        resolved: true,
        isCorrect: true,
        method: 'equivalent',
        feedback: 'Matches an accepted equivalent form.',
      };
    }
  }

  // Check numeric equivalence with 1.5% relative tolerance (or 0.005 absolute near 0)
  if (answerKey.numericValue !== null && Number.isFinite(answerKey.numericValue)) {
    const parsedStudent = parseNumericOrFraction(trimmed);
    if (parsedStudent !== null) {
      const target = answerKey.numericValue;
      const tolerance = Math.max(Math.abs(target) * 0.015, 0.005);
      if (Math.abs(parsedStudent - target) <= tolerance) {
        return {
          resolved: true,
          isCorrect: true,
          method: 'numeric',
          feedback: 'Numerically equivalent within rounding tolerance.',
        };
      }
      // If student typed a pure number and it doesn't match target, mark incorrect without needing an LLM call
      if (/^[+-]?\d+(?:[./]\d+)?$/.test(trimmed)) {
        return {
          resolved: true,
          isCorrect: false,
          method: 'numeric',
          feedback: `Expected ${answerKey.correctAnswerText}.`,
        };
      }
    }
  }

  // Symbolic or algebraic expression that needs AI equivalence check
  return {
    resolved: false,
    isCorrect: false,
    method: 'equivalent',
  };
}
