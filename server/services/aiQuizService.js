'use strict';

/**
 * aiQuizService.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Isolated service layer for Google Gemini AI quiz generation.
 *
 * Design principles
 * -----------------
 * • Reads GEMINI_API_KEY and GEMINI_MODEL from environment — never from client input.
 * • Uses the Gemini REST API directly (no SDK dependency to install).
 * • Validates every field of the AI response before returning it; never saves
 *   partial or structurally invalid quiz data.
 * • Never logs the API key, raw user data, or conversation history.
 * • Surfaces human-readable errors for quota limits, timeouts, and parse failures.
 * • No side effects — this module only calls the external API and returns data.
 *   All DB writes happen in the route handler.
 */

// ── Constants ─────────────────────────────────────────────────────────────────

const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models';

/** Maximum ms to wait for the Gemini HTTP response before aborting */
const REQUEST_TIMEOUT_MS = 30_000;

/** Allowed question counts */
const MIN_QUESTIONS = 3;
const MAX_QUESTIONS = 10;

// ── Prompt builder ────────────────────────────────────────────────────────────

/**
 * Builds a strict, deterministic prompt for Gemini.
 * Accepts only topic, description, count, and difficulty — no user-supplied
 * free-form prompt text that could inject instructions.
 *
 * @param {string} topic         - Expertise title (teacher-owned, already in DB)
 * @param {string} description   - Expertise description snapshot (may be empty)
 * @param {number} numQuestions  - Desired question count (3–10)
 * @param {string} difficulty    - 'easy' | 'medium' | 'hard'
 * @returns {string}
 */
function buildPrompt(topic, description, numQuestions, difficulty) {
  const difficultyGuides = {
    easy:   'basic recall and understanding — suitable for complete beginners',
    medium: 'applied and analytical — requires moderate subject knowledge',
    hard:   'advanced, scenario-based — requires deep understanding and critical thinking',
  };
  const guide = difficultyGuides[difficulty] || difficultyGuides.medium;

  // Keep the description short in the prompt to avoid token bloat
  const contextLine = description
    ? `Topic context: ${description.slice(0, 300)}`
    : '';

  return `You are an educational quiz generator for a knowledge marketplace platform.

Generate exactly ${numQuestions} multiple-choice questions about: "${topic}"
${contextLine}
Difficulty: ${difficulty} — ${guide}

STRICT RULES:
1. Return ONLY a valid JSON array — no markdown, no code fences, no prose.
2. Each element must have exactly these four keys:
   - "questionText" : a non-empty string (the question)
   - "options"      : an array of exactly 4 non-empty strings (answer choices)
   - "correctIndex" : an integer 0, 1, 2, or 3 (index of the correct option)
   - "explanation"  : a non-empty string (1–3 sentences explaining the correct answer)
3. All 4 options must be meaningfully different.
4. Do not include "All of the above", "None of the above", or similar.
5. Do not number the questions or options.
6. Do not add extra keys to any object.

Output format example:
[
  {
    "questionText": "What is the primary purpose of encapsulation in OOP?",
    "options": [
      "To increase program speed",
      "To bundle data and methods that operate on data within one unit",
      "To allow multiple inheritance",
      "To define abstract classes"
    ],
    "correctIndex": 1,
    "explanation": "Encapsulation bundles data and the methods that work on that data into a single unit (class), hiding internal implementation details from the outside world."
  }
]`;
}

// ── Response validator ────────────────────────────────────────────────────────

/**
 * Validates and sanitises the parsed AI response array.
 * Throws a descriptive Error on the first structural violation found.
 * On success returns a clean array safe to persist to MongoDB.
 *
 * @param {unknown}  parsed        - JSON.parse() output from AI response
 * @param {number}   numQuestions  - Expected question count
 * @returns {{ questionText: string, options: string[], correctIndex: number, explanation: string }[]}
 */
function validateAndSanitise(parsed, numQuestions) {
  if (!Array.isArray(parsed)) {
    throw new Error(
      `AI returned ${typeof parsed} instead of a JSON array. Please try again.`
    );
  }

  if (parsed.length !== numQuestions) {
    throw new Error(
      `AI returned ${parsed.length} question(s) but ${numQuestions} were requested. Please try again.`
    );
  }

  return parsed.map((q, i) => {
    const prefix = `Question ${i + 1}`;

    // questionText
    if (typeof q.questionText !== 'string' || !q.questionText.trim()) {
      throw new Error(`${prefix}: "questionText" is missing or empty.`);
    }

    // options
    if (!Array.isArray(q.options)) {
      throw new Error(`${prefix}: "options" must be an array.`);
    }
    if (q.options.length !== 4) {
      throw new Error(
        `${prefix}: must have exactly 4 options, got ${q.options.length}.`
      );
    }
    for (let j = 0; j < 4; j++) {
      if (typeof q.options[j] !== 'string' || !q.options[j].trim()) {
        throw new Error(
          `${prefix}: option at index ${j} is empty or not a string.`
        );
      }
    }

    // correctIndex
    if (
      !Number.isInteger(q.correctIndex) ||
      q.correctIndex < 0 ||
      q.correctIndex > 3
    ) {
      throw new Error(
        `${prefix}: "correctIndex" must be an integer 0–3, got ${JSON.stringify(q.correctIndex)}.`
      );
    }

    // explanation
    if (typeof q.explanation !== 'string' || !q.explanation.trim()) {
      throw new Error(`${prefix}: "explanation" is missing or empty.`);
    }

    // Return a clean object — strips any extra keys the AI may have added
    return {
      questionText: q.questionText.trim(),
      options:      q.options.map((o) => o.trim()),
      correctIndex: q.correctIndex,
      explanation:  q.explanation.trim(),
    };
  });
}

// ── Gemini API caller ─────────────────────────────────────────────────────────

/**
 * Calls the Gemini REST API and returns the raw text from the first candidate.
 * Throws human-readable errors for quota, timeout, and HTTP failures.
 *
 * @param {string} prompt   - Fully constructed prompt string
 * @param {string} apiKey   - Value of process.env.GEMINI_API_KEY
 * @param {string} model    - Gemini model identifier
 * @returns {Promise<string>}
 */
async function callGeminiApi(prompt, apiKey, model) {
  const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`;

  const requestBody = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: {
      // Lower temperature → more deterministic structured output
      temperature:      0.35,
      maxOutputTokens:  2048,
      // responseMimeType tells Gemini 1.5+ to return valid JSON directly
      responseMimeType: 'application/json',
    },
  };

  const controller = new AbortController();
  const timeoutId  = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(url, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(requestBody),
      signal:  controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error(
        'AI service did not respond within 30 seconds (the model may be under high demand). ' +
        'Please try again in a moment.'
      );
    }
    // Network-level failure (DNS, TLS, etc.)
    throw new Error(
      'Could not reach the AI service. Check your internet connection and try again.'
    );
  }

  clearTimeout(timeoutId);

  if (!response.ok) {
    // Parse error body for a better message, but never log the key
    let detail = '';
    try {
      const errBody = await response.json();
      detail = errBody?.error?.message || '';
    } catch {
      // ignore parse failure on error body
    }

    if (response.status === 429) {
      // 429 is NOT retried aggressively to avoid worsening quota exhaustion.
      // Honour Retry-After only if Google provides it; otherwise surface and stop.
      const retryAfterSec = Number(response.headers.get('retry-after') || '0');
      const err = new Error(
        `AI service quota or rate limit reached (HTTP 429)${detail ? ': ' + detail : ''}. ` +
        'Please wait a moment and try again.'
      );
      err._httpStatus   = 429;
      err._retryable    = retryAfterSec > 0;      // only retryable when Google says when
      err._retryAfterMs = retryAfterSec * 1000;
      throw err;
    }
    if (response.status === 400) {
      throw new Error(
        `AI service rejected the request (HTTP 400)${detail ? ': ' + detail : ''}. ` +
        'Check your GEMINI_MODEL setting.'
      );
    }
    if (response.status === 403) {
      throw new Error(
        `AI service access denied (HTTP 403)${detail ? ': ' + detail : ''}. ` +
        'Verify your GEMINI_API_KEY is valid and enabled.'
      );
    }
    // 5xx errors may be transient (overload, maintenance); include Google's detail.
    // 4xx errors that reach here are permanent (not retried).
    const is5xx = response.status >= 500;
    const httpErr = new Error(
      `AI service returned HTTP ${response.status}` +
      `${detail ? ': ' + detail : ''}` +
      '. Please try again later.'
    );
    httpErr._httpStatus = response.status;
    httpErr._retryable  = is5xx;
    throw httpErr;
  }

  const responseData = await response.json();

  // ── Extract text from Gemini response envelope ───────────────────────────
  const candidate = responseData?.candidates?.[0];
  if (!candidate) {
    throw new Error(
      'AI service returned no output candidates. Please try again.'
    );
  }

  // Surface non-STOP finish reasons (SAFETY, MAX_TOKENS, etc.)
  if (candidate.finishReason && candidate.finishReason !== 'STOP') {
    const reason = candidate.finishReason;
    if (reason === 'SAFETY') {
      throw new Error(
        'AI refused to generate content on this topic due to safety filters. ' +
        'Please use a different topic.'
      );
    }
    if (reason === 'MAX_TOKENS') {
      throw new Error(
        'AI response was cut off. Try reducing the number of questions and try again.'
      );
    }
    throw new Error(
      `AI generation stopped unexpectedly (reason: ${reason}). Please try again.`
    );
  }

  const rawText = candidate?.content?.parts?.[0]?.text;
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error(
      'AI service returned an empty response. Please try again.'
    );
  }

  return rawText;
}

// ── Retry wrapper ─────────────────────────────────────────────────────────────

/**
 * Calls callGeminiApi with bounded exponential backoff + jitter on transient errors.
 *
 * Retry policy (3 total attempts: 1 initial + 2 retries):
 *
 *  Retryable (5xx server errors):
 *    Attempt 0 → 1 (delay ~1 s ±20%)
 *    Attempt 1 → 2 (delay ~2 s ±20%)
 *
 *  HTTP 429 (quota / rate-limit):
 *    Retried at most once ONLY if Google's response included a Retry-After header.
 *    Without Retry-After the error is surfaced immediately — no aggressive retry.
 *
 *  Not retried (thrown immediately):
 *    • HTTP 4xx without Retry-After (permanent: bad request, auth failure)
 *    • Timeout / AbortError     (model is already slow; instant retry won't help)
 *    • JSON parse / validation  (application logic error, not a transient API issue)
 *    • Network-level errors     (DNS / TLS failure; not solved by retrying)
 *
 *  Each retry creates a fresh AbortController so the 30-second timeout resets.
 *
 * @param {string} prompt
 * @param {string} apiKey
 * @param {string} model
 * @returns {Promise<string>}
 */
const MAX_ATTEMPTS  = 3;
const BASE_DELAY_MS = 1_000;

/** Exponential backoff delay with ±20% jitter. attemptIndex is 0-based retry index. */
function retryDelay(attemptIndex) {
  const base   = BASE_DELAY_MS * Math.pow(2, attemptIndex); // 1 s, 2 s
  const jitter = base * 0.4 * (Math.random() - 0.5);        // ±20% of base
  return Math.max(100, Math.round(base + jitter));
}

async function callGeminiApiWithRetry(prompt, apiKey, model) {
  let lastErr;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await callGeminiApi(prompt, apiKey, model);
    } catch (err) {
      lastErr = err;

      const isRetryable   = err._retryable === true;   // tagged in callGeminiApi
      const is429         = err._httpStatus === 429;
      const isLastAttempt = attempt === MAX_ATTEMPTS - 1;

      // Always throw on the final attempt — no more retries available.
      if (isLastAttempt) break;

      // HTTP 429 with Retry-After: honour it once (attempt 0 → 1 only).
      if (is429 && err._retryAfterMs > 0 && attempt === 0) {
        await new Promise(r => setTimeout(r, err._retryAfterMs));
        continue;
      }

      // Any other non-retryable error (4xx, timeout, parse/validation, network):
      // surface it immediately without further attempts.
      if (!isRetryable) break;

      // Retryable 5xx (503, 502, etc.): wait then retry.
      await new Promise(r => setTimeout(r, retryDelay(attempt)));
    }
  }

  throw lastErr;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Generates validated MCQ questions using the Google Gemini API.
 *
 * This is the ONLY export.  It:
 * 1. Reads credentials from environment (never from caller)
 * 2. Builds a structured prompt
 * 3. Calls the Gemini REST API
 * 4. Strips markdown code fences (defensive)
 * 5. Parses and strictly validates the JSON structure
 * 6. Returns a clean, DB-ready array of question objects
 *
 * Throws descriptive Error instances on any failure — the route handler
 * is responsible for mapping these to HTTP responses.
 *
 * @param {object} params
 * @param {string} params.topic          - Expertise title
 * @param {string} [params.description]  - Expertise description (may be empty)
 * @param {number} [params.numQuestions] - Number of questions (3–10, default 5)
 * @param {string} [params.difficulty]   - 'easy' | 'medium' | 'hard' (default 'medium')
 *
 * @returns {Promise<Array<{ questionText: string, options: string[], correctIndex: number, explanation: string }>>}
 */
async function generateQuizQuestions({
  topic,
  description  = '',
  numQuestions = 5,
  difficulty   = 'medium',
}) {
  // ── Input guards ───────────────────────────────────────────────────────────
  if (typeof topic !== 'string' || !topic.trim()) {
    throw new Error('topic must be a non-empty string.');
  }
  if (!['easy', 'medium', 'hard'].includes(difficulty)) {
    throw new Error('difficulty must be easy, medium, or hard.');
  }
  const count = Number(numQuestions);
  if (!Number.isInteger(count) || count < MIN_QUESTIONS || count > MAX_QUESTIONS) {
    throw new Error(
      `numQuestions must be an integer between ${MIN_QUESTIONS} and ${MAX_QUESTIONS}.`
    );
  }

  // ── Credentials — read from environment, never from caller ────────────────
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not set. Add it to your server/.env file.'
    );
  }
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

  // ── Build prompt and call API ──────────────────────────────────────────────
  const prompt  = buildPrompt(topic.trim(), description.trim(), count, difficulty);
  const rawText = await callGeminiApiWithRetry(prompt, apiKey, model);

  // ── Strip markdown code fences — defensive against non-compliant models ───
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '');

  // ── Parse JSON ────────────────────────────────────────────────────────────
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(
      'AI returned text that could not be parsed as JSON. Please try again.'
    );
  }

  // ── Strict structural validation ──────────────────────────────────────────
  return validateAndSanitise(parsed, count);
}

module.exports = { generateQuizQuestions };
