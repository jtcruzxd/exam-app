/**
 * AI-based essay grading using OpenAI.
 * Falls back to exact-match if no API key is configured.
 */

export interface EssayGradeResult {
  score: number;        // points awarded (0 – maxPoints)
  maxPoints: number;
  rationale: string;    // one-sentence explanation
  aiGraded: boolean;    // false = fell back to exact-match
}

/**
 * Grade a single essay answer against the expected answer key.
 */
export async function gradeEssay(
  question: string,
  studentAnswer: string,
  expectedAnswer: string,
  maxPoints: number,
): Promise<EssayGradeResult> {
  const apiKey = process.env.OPENAI_API_KEY;

  // ── No API key → exact-match fallback ──────────────────────────────────
  if (!apiKey) {
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = norm(studentAnswer) === norm(expectedAnswer);
    return {
      score: correct ? maxPoints : 0,
      maxPoints,
      rationale: correct
        ? 'Exact match with the answer key.'
        : 'No AI key configured — exact match only. Answer did not match.',
      aiGraded: false,
    };
  }

  // ── Blank answer ────────────────────────────────────────────────────────
  if (!studentAnswer.trim()) {
    return { score: 0, maxPoints, rationale: 'No answer provided.', aiGraded: true };
  }

  const prompt = `You are grading a student's essay answer for an examination.

Question: ${question}
Expected answer / rubric: ${expectedAnswer}
Student's answer: ${studentAnswer}
Maximum points: ${maxPoints}

Evaluate the student's answer based on how well it addresses the expected answer. Consider:
- Accuracy and correctness of key concepts
- Completeness (does it cover the main points?)
- Clarity

Respond with ONLY valid JSON in this exact format (no markdown, no extra text):
{"score": <integer 0 to ${maxPoints}>, "rationale": "<one sentence explanation>"}`;

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        max_tokens: 150,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error('[ai-grade] OpenAI error:', err);
      throw new Error('OpenAI request failed');
    }

    const data = await res.json();
    const content: string = data.choices?.[0]?.message?.content ?? '';

    // Parse the JSON response
    const parsed = JSON.parse(content.trim());
    const rawScore = Number(parsed.score);
    const clampedScore = Math.min(maxPoints, Math.max(0, Math.round(rawScore)));

    return {
      score: clampedScore,
      maxPoints,
      rationale: String(parsed.rationale ?? '').slice(0, 300),
      aiGraded: true,
    };
  } catch (err) {
    console.error('[ai-grade] Falling back to exact-match:', err);
    // Fallback: exact match
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const correct = norm(studentAnswer) === norm(expectedAnswer);
    return {
      score: correct ? maxPoints : 0,
      maxPoints,
      rationale: 'AI grading unavailable — fell back to exact match.',
      aiGraded: false,
    };
  }
}
