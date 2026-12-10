/**
 * Shared grading helpers used by both the submission endpoint and the
 * individual answer-paper endpoint.
 *
 * Problem this solves:
 *   Some exams are imported from Excel where the answer key uses letter
 *   notation (A, B, C, D) instead of the full choice text.  When a student
 *   selects "RGB" the stored answer might be "A" (meaning the first choice).
 *   resolveAnswer() converts the letter to the matching choice text so the
 *   comparison works correctly regardless of which format was used.
 */

const LETTER_MAP: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, e: 4 };

/**
 * If `stored` is a single option letter (A–E) AND choices are available,
 * return the corresponding choice text instead.
 * Otherwise return `stored` unchanged.
 */
export function resolveAnswer(stored: string, choices: string[] | null | undefined): string {
  const trimmed = stored.trim();
  if (trimmed.length === 1 && choices && choices.length > 0) {
    const idx = LETTER_MAP[trimmed.toLowerCase()];
    if (idx !== undefined && idx < choices.length) {
      return choices[idx];
    }
  }
  return trimmed;
}

/** Normalise for comparison: lowercase, trim, collapse whitespace. */
export function normalizeAnswer(value: unknown): string {
  return (value ?? '').toString().trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Determine whether a student answer is correct.
 * Handles both letter-based and full-text stored answers.
 */
export function isCorrect(
  studentAnswer: string,
  storedAnswer: string,
  choices: string[] | null | undefined,
): boolean {
  const resolved = resolveAnswer(storedAnswer, choices);
  return normalizeAnswer(studentAnswer) === normalizeAnswer(resolved);
}
