# AI Quiz Generator — Pre-Implementation Verification & Plan

> **Generated:** 2026-11-25  
> **Phase:** Read-only pre-implementation audit  
> **No source files were modified.**

---

## 1. Verified Architecture Summary

### Structural Verification (Audit vs. Actual)

| Audit Claim | Verified | Notes |
|---|---|---|
| 5 Mongoose models: User, Expertise, TopicRequest, Conversation, Message | ✅ Exact match | No extra or missing model files |
| 8 route files in `server/routes/` | ✅ Exact match | auth, conversations, dashboard, expertise, messages, profile, topicRequests, users |
| No `quiz` route, model, or UI component anywhere | ✅ Confirmed | Zero quiz-related files exist |
| `server/index.js` mounts both `/api/topic-requests` and `/api/topic-request` | ✅ Confirmed | Dual-mount verified at lines 73–74 |
| `client/src/api.js` is the single API base URL source | ✅ Confirmed | `import.meta.env.VITE_API_URL \|\| 'http://localhost:5000'` |
| Auth middleware exports `{ auth, authorize }` | ✅ Confirmed | CommonJS `module.exports = { auth, authorize }` |
| JWT payload shape: `{ id, role }` | ✅ Confirmed | `generateToken.js` signs `{ id: userId, role }` |
| `req.user` shape after `auth` middleware: `{ id, role }` | ✅ Confirmed | `req.user = decoded` where decoded = `{ id, role, iat, exp }` |
| No global state manager (no Redux/Zustand) | ✅ Confirmed | Only React Context (`SocketContext`) + local `useState` |
| No CSS framework | ✅ Confirmed | Pure CSS with custom properties in `App.css` |
| No AI SDK or external AI package installed | ✅ Confirmed | Neither `@google/generative-ai` nor `openai` in `server/package.json` |
| `GEMINI_API_KEY` env var does not yet exist | ✅ Confirmed | Absent from `server/.env.example` |
| Client auth pattern: manual `Authorization: Bearer` header | ✅ Confirmed | Repeated in every component fetch call |
| No centralized HTTP client / interceptor on frontend | ✅ Confirmed | Raw `fetch()` everywhere |

### Differences Between Audit and Actual Code

**None found.** The audit was written directly from the same codebase. All 19 source files match byte-for-byte in structure and logic against audit descriptions.

One clarification (not a discrepancy):
- The audit noted the `server/index.js` Get-ChildItem output showed blank FullName entries for `client/src` files — this was a PowerShell display artifact. All 19 client source files are confirmed present.

---

### Verified Data Flow: Expertise → TopicRequest Connection

```
Teacher creates Expertise
  POST /api/expertise
  → Expertise.create({ teacher: req.user.id, title, description, price })
  → Returns { message, (no ID returned to client) }

Student searches Expertise
  GET /api/expertise/search?query=
  → Expertise.find({ title: regex }).populate('teacher', 'name email')
  → Returns array of { _id, teacher: { _id, name, email }, title, description, price }

Student submits TopicRequest
  POST /api/topic-request
  Body: { expertiseId }
  → Expertise.findById(expertiseId) → gets expertise.teacher (ObjectId)
  → TopicRequest.create({ student: req.user.id, teacher: expertise.teacher, expertise: expertise._id, status: 'pending' })

Teacher accepts TopicRequest
  PATCH /api/topic-request/:id
  Body: { status: 'accepted' }
  → TopicRequest.findOneAndUpdate({ _id, teacher: req.user.id })
  → Conversation.findOneAndUpdate({ topicRequest }, { upsert: true })
  → Returns { topicRequest, conversationId }
```

**Key for Quiz integration:** The `Expertise._id` is the natural anchor point for a quiz. When a teacher generates a quiz, they link it to one of their own `Expertise` records (which already carries `title` and `description` — the AI prompt source).

---

### Verified Frontend Auth Request Pattern

Every authenticated fetch call follows this exact pattern (no exceptions found):

```js
const token = localStorage.getItem('token')           // or: const token = () => localStorage.getItem('token')
const res = await fetch(`${API_URL}/api/some-route`, {
  method: 'GET' | 'POST' | 'PATCH',
  headers: {
    'Content-Type': 'application/json',               // only on POST/PATCH
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({ ... }),                       // only on POST/PATCH
})
const data = await res.json()
if (!res.ok) throw new Error(data.message || 'Fallback error')
```

All new quiz frontend components **must follow this identical pattern** to remain consistent.

---

### Verified Backend Route Pattern

Every route file follows this exact CommonJS pattern:

```js
const express = require('express');
const { auth, authorize } = require('../middleware/auth');
const SomeModel = require('../models/SomeModel');

const router = express.Router();

router.METHOD('/path', auth, authorize('role'), async (req, res) => {
  try {
    // ... logic
    res.status(2xx).json({ message: '...', data: ... });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
```

All new quiz backend files **must follow this identical pattern**.

---

## 2. Exact Files to Create (New)

### Backend — New Files

```
server/
├── models/
│   ├── Quiz.js              ← Quiz document (teacher-owned, links to Expertise)
│   ├── Question.js          ← Individual MCQ (links to Quiz)
│   └── QuizAttempt.js       ← Student attempt + score (links to Quiz + User)
└── routes/
    └── quiz.js              ← All /api/quiz/* endpoints
```

### Frontend — New Files

```
client/src/
└── components/
    ├── GenerateQuiz.jsx      ← Teacher: pick expertise, call AI, see generated questions
    ├── MyQuizzes.jsx         ← Teacher: list own published quizzes
    ├── AvailableQuizzes.jsx  ← Student: list quizzes for their accepted topics
    ├── TakeQuiz.jsx          ← Student: answer MCQs, submit
    └── QuizResults.jsx       ← Both roles: view score + per-question breakdown
```

**Total new files: 8** (3 models + 1 route + 5 components)

---

## 3. Existing Files That Need Minimal Modifications

Only **3 existing files** require edits. All changes are additive (new lines only — no deletions):

### File 1: `server/index.js`
**Change:** Add one `app.use()` line to mount the quiz router.

```js
// Add after line 78 (after /api/users):
app.use('/api/quiz', require('./routes/quiz'));
```

**Risk:** Zero. Same pattern as all other route mounts. No existing lines touched.

---

### File 2: `server/.env.example`
**Change:** Add one new env var documentation block.

```
# ── AI / Quiz Generator ───────────────────────────────────────────────────────
# Google Gemini API key — get one free at https://aistudio.google.com/app/apikey
GEMINI_API_KEY=your-gemini-api-key-here
```

**Risk:** Zero. Documentation file only; no logic impact.

---

### File 3: `client/src/App.jsx`
**Change:** Add 5 new import lines and new `<Route>` blocks inside the existing `<Routes>`.

Exact insertion — after line 11 (`import ChatPage`), add imports:
```jsx
import GenerateQuiz    from './components/GenerateQuiz'
import MyQuizzes       from './components/MyQuizzes'
import AvailableQuizzes from './components/AvailableQuizzes'
import TakeQuiz        from './components/TakeQuiz'
import QuizResults     from './components/QuizResults'
```

Inside `<Routes>`, add two new `<Route element={<ProtectedRoute ...>}>` blocks:
```jsx
{/* Teacher-only quiz routes */}
<Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
  <Route path="/quiz/generate" element={<GenerateQuiz />} />
  <Route path="/quiz/my"       element={<MyQuizzes />} />
</Route>
{/* Student-only quiz routes */}
<Route element={<ProtectedRoute allowedRoles={['student']} />}>
  <Route path="/quiz/available"      element={<AvailableQuizzes />} />
  <Route path="/quiz/:id/take"       element={<TakeQuiz />} />
  <Route path="/quiz/:id/results"    element={<QuizResults />} />
</Route>
```

**Risk:** Very low. Additive changes inside existing JSX. Existing routes untouched.

---

### File 4: `client/src/components/Navbar.jsx`
**Change:** Add two nav links — one for teachers (`/quiz/generate`), one for students (`/quiz/available`). Inserted within the existing `{isAuth ? (...) : (...)}` block.

**Risk:** Very low. Existing logout, dashboard link, role badge, and presence dot are untouched.

---

### File 5: `server/.env` (local dev only — not committed)
**Change:** You will manually add `GEMINI_API_KEY=<your-key>` after getting it from Google AI Studio.

**Risk:** Zero. Local file only; protected by `.gitignore`.

---

### File 6: `client/src/components/TeacherDashboard.jsx`
**Change (optional):** Add a "Create Quiz" button/link pointing to `/quiz/generate?expertiseId=<id>` on each expertise card, so teachers can launch quiz generation in context.

This is optional — `GenerateQuiz.jsx` will also let the teacher pick from a dropdown of their own expertise listings independently.

**Risk:** Very low if added. Zero if skipped.

---

## 4. Potential Compatibility Risks

### Risk Assessment Table

| Risk | Severity | Likelihood | Mitigation |
|---|---|---|---|
| `@google/generative-ai` package install may fail on Windows due to network/proxy | Low | Low | Use `npm install` outside sandbox; fall back to `node-fetch` with direct REST API calls to Gemini |
| Gemini free tier rate limits (15 req/min on `gemini-1.5-flash`) cause 429 on quiz generate | Medium | Medium | Add error handling that surfaces the rate limit message to the teacher; cache generated quizzes in DB (don't re-generate) |
| Gemini returns malformed JSON instead of structured questions | Medium | Medium | Wrap AI call in try/catch; validate parsed response shape before saving to DB; return 500 with friendly message |
| Express 5 async error propagation — unhandled promise in quiz route leaks | Low | Low | All handlers use explicit try/catch (consistent with existing code) |
| `helmet` CSP headers may block Gemini API calls from browser | N/A | Zero | Gemini API is called **server-side** only; browser never contacts Gemini directly |
| New `Quiz` route prefix `/api/quiz` conflicts with existing routes | None | Zero | Verified — no existing route uses `/api/quiz` |
| Mongoose model name `Quiz` conflicts with existing model | None | Zero | Verified — no `Quiz.js` model exists |
| `ProtectedRoute allowedRoles={['teacher']}` on quiz routes — teacher accessing student quiz routes | Handled | — | Each route group has correct `allowedRoles` |
| Student visits `/quiz/:id/take` for a quiz they have no right to | Medium | Possible | Backend enforces: check that student has an `accepted` TopicRequest for the quiz's expertise |
| `App.jsx` route order — `/quiz/my` matching `:id` in `/quiz/:id/take` | None | Zero | React Router 7 uses exact matching by default; `/quiz/my` is a static segment and takes precedence |
| No pagination on quiz lists — large datasets | Low | Low for FYP | Acceptable at capstone scale; note as known limitation |

### Critical Compatibility Fact — Gemini API Key

The Gemini API key **must be stored as a server-side environment variable** (`GEMINI_API_KEY` in `server/.env` and in Render's dashboard). It must **never** appear in the client bundle or be prefixed with `VITE_`. The quiz generation endpoint is server-side only — the browser never sees the key.

---

## 5. Step-by-Step Implementation Sequence

The sequence is ordered so that each step is independently testable before the next begins.

---

### Step 1 — Install the Gemini SDK (Backend Only)

```bash
cd server
npm install @google/generative-ai
```

Verify it appears in `server/package.json` dependencies.

**Test:** `node -e "require('@google/generative-ai'); console.log('OK')"` from `server/`

---

### Step 2 — Add `GEMINI_API_KEY` to environment

**Local (`server/.env`):** Add `GEMINI_API_KEY=<your-key-from-aistudio>`  
**Render:** Add env var `GEMINI_API_KEY` in Render dashboard before deploying  
**Documentation:** Update `server/.env.example` with placeholder line

**Test:** `node -e "require('dotenv').config(); console.log(!!process.env.GEMINI_API_KEY)"` → should print `true`

---

### Step 3 — Create `server/models/Quiz.js`

Fields:
```
teacher      ObjectId → User       required
expertise    ObjectId → Expertise  required (AI prompt source)
topic        String                required (denormalized from Expertise.title at creation time)
description  String                (denormalized from Expertise.description)
numQuestions Number                default 5
status       enum ['active','closed']  default 'active'
timestamps   true
```

**Test:** `node -e "require('./models/Quiz'); console.log('Schema OK')"` from `server/`

---

### Step 4 — Create `server/models/Question.js`

Fields:
```
quiz         ObjectId → Quiz   required
text         String            required
options      [String]          required, 4 items validated
correctIndex Number            required, 0–3
explanation  String            (AI rationale, helps student learn)
```

**Test:** Schema load only (no DB needed)

---

### Step 5 — Create `server/models/QuizAttempt.js`

Fields:
```
quiz        ObjectId → Quiz   required
student     ObjectId → User   required
answers     [Number]          (selected option index per question)
score       Number            (computed server-side on submit)
total       Number            (total questions)
completedAt Date
timestamps  true
```

Compound unique index: `{ quiz: 1, student: 1 }` — one attempt per student per quiz.

**Test:** Schema load only

---

### Step 6 — Create `server/routes/quiz.js`

Implement these endpoints in order:

| # | Method | Endpoint | Auth | Role | Purpose |
|---|---|---|---|---|---|
| 6a | POST | `/api/quiz/generate` | JWT | teacher | Call Gemini, save Quiz + Questions, return quiz |
| 6b | GET | `/api/quiz/my` | JWT | teacher | List own quizzes with question count |
| 6c | GET | `/api/quiz/available` | JWT | student | List quizzes for student's accepted expertises |
| 6d | GET | `/api/quiz/:id` | JWT | participant | Get quiz + questions (correctIndex hidden from student until attempt) |
| 6e | POST | `/api/quiz/:id/attempt` | JWT | student | Submit answers, compute score, save QuizAttempt |
| 6f | GET | `/api/quiz/:id/results` | JWT | participant | Get attempt with score + explanations |

**Generate endpoint AI call structure (6a):**
```
Request body: { expertiseId, numQuestions }
1. Verify expertise belongs to req.user.id (teacher owns it)
2. Build Gemini prompt using expertise.title + expertise.description
3. Call Gemini API with structured JSON output mode
4. Parse and validate response (must have text, options[4], correctIndex, explanation per question)
5. Save Quiz document, then save Question documents
6. Return { quizId, topic, questions: [...] }
```

**Gemini prompt template (server-side):**
```
You are a quiz generator for an educational platform.
Generate ${numQuestions} multiple-choice questions about: "${topic}"
Context: ${description}

Return ONLY a valid JSON array with this exact structure:
[
  {
    "text": "Question text here?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctIndex": 0,
    "explanation": "Brief explanation of why this answer is correct."
  }
]

Rules:
- Exactly ${numQuestions} questions
- Exactly 4 options per question
- correctIndex is 0-3 (index of the correct option)
- No markdown, no extra text — only the JSON array
```

**Test (Step 6a):** Use test script or Render logs — do not use browser. Verify quiz + questions saved to Atlas.

---

### Step 7 — Mount quiz route in `server/index.js`

Add one line after the `/api/users` mount:
```js
app.use('/api/quiz', require('./routes/quiz'));
```

**Test:** `GET /api/health` still returns 200. `GET /api/quiz/my` with a teacher JWT returns 200 (empty array initially).

---

### Step 8 — Create `client/src/components/GenerateQuiz.jsx` (Teacher)

UI flow:
1. On mount: fetch teacher's own expertise listings via `GET /api/expertise/search?query=` (filtered server-side by teacher role — wait, this route is student-only by `authorize('student')`)

> **⚠️ Important compatibility note:** `GET /api/expertise/search` has `authorize('student')` — teachers cannot call it. The generate quiz component needs teacher's own expertise. Use `GET /api/profile/:teacherId` which returns `{ expertise: [...] }` for the logged-in teacher. OR create the quiz route handler (6a) to also accept `expertiseId` and do the validation internally, letting the teacher pick from a dropdown populated by a new `GET /api/expertise/my` endpoint.

**Recommended solution:** Add `GET /api/expertise/my` to `server/routes/expertise.js` — returns current teacher's own listings. This is a single new route, additive only.

UI:
- Dropdown: pick expertise (populated from `GET /api/expertise/my`)
- Number input: how many questions (3–10)
- "Generate Quiz" button → `POST /api/quiz/generate`
- Loading state: "Generating with AI…" (can take 2–5 seconds)
- Success: show generated questions preview → "Publish" or "Regenerate"

---

### Step 9 — Create `client/src/components/MyQuizzes.jsx` (Teacher)

- Fetch `GET /api/quiz/my`
- Display quiz cards: topic, question count, status, date
- Link to results for each quiz
- "Create New Quiz" button → `/quiz/generate`

---

### Step 10 — Create `client/src/components/AvailableQuizzes.jsx` (Student)

- Fetch `GET /api/quiz/available`
- Shows only quizzes where student has an accepted TopicRequest for that expertise
- Each card: topic, number of questions, teacher name, "Take Quiz" button → `/quiz/:id/take`
- If already attempted: show score instead of "Take Quiz" button

---

### Step 11 — Create `client/src/components/TakeQuiz.jsx` (Student)

- Fetch `GET /api/quiz/:id` on mount (questions without correctIndex revealed)
- Render each question with 4 radio button options
- Track selected answers in local state
- "Submit" button → `POST /api/quiz/:id/attempt`
- On success → redirect to `/quiz/:id/results`
- Prevent re-submission: check if attempt exists on mount; redirect to results if so

---

### Step 12 — Create `client/src/components/QuizResults.jsx` (Both Roles)

- Fetch `GET /api/quiz/:id/results`
- Display: score (e.g., "4 / 5 correct"), percentage, pass/fail indicator
- Per-question breakdown: student's answer, correct answer, explanation
- "Back to Dashboard" link

---

### Step 13 — Update `client/src/App.jsx`

Add imports and route blocks (exact changes described in Section 3 above).

**Test:** `npm run build` from `client/` — must produce zero errors.

---

### Step 14 — Update `client/src/components/Navbar.jsx`

Add quiz navigation links:
- Teacher: "My Quizzes" → `/quiz/my`
- Student: "Quizzes" → `/quiz/available`

Insert inside the `{isAuth ? ...}` block, next to existing "Search" and "Dashboard" links.

---

### Step 15 — End-to-End Test Sequence

```
[ ] Teacher logs in
[ ] Teacher creates an expertise listing
[ ] Teacher visits /quiz/generate
[ ] Teacher selects expertise and numQuestions, clicks Generate
[ ] AI returns questions (verify no 429 or parse errors)
[ ] Quiz saved to DB (verify in Atlas)
[ ] Teacher sees quiz on /quiz/my

[ ] Student logs in
[ ] Student finds teacher's expertise on /search
[ ] Student sends topic request
[ ] Teacher accepts request (creates Conversation)
[ ] Student visits /quiz/available → quiz appears
[ ] Student takes quiz → submits answers
[ ] Score computed and saved
[ ] Student sees results page with score + explanations
[ ] Teacher can also view results for their quiz

[ ] npm run build (client) → zero errors
[ ] git status → no .env files staged
[ ] Push to GitHub → Render auto-deploys backend → Vercel auto-deploys frontend
[ ] Live site end-to-end test
```

---

### Step 16 — Add `GEMINI_API_KEY` to Render

In Render dashboard → Environment → add `GEMINI_API_KEY=<value>` → trigger redeploy.

**Verify:** `GET /api/health` still 200. `POST /api/quiz/generate` with valid teacher JWT returns a quiz.

---

## Addendum — Extra Route Needed (Discovered in Step 8 Analysis)

### `GET /api/expertise/my` — Teacher's Own Listings

This route does **not** exist yet and is **required** by `GenerateQuiz.jsx` to populate the expertise dropdown.

**File:** `server/routes/expertise.js` (additive — new route only)
```js
// GET /api/expertise/my — teacher sees only their own listings
router.get('/my', auth, authorize('teacher'), async (req, res) => {
  try {
    const listings = await Expertise.find({ teacher: req.user.id }).lean();
    res.json(listings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
```

This must be added **before** `module.exports = router` in `expertise.js`. No existing routes conflict — `/my` is a static segment that does not clash with `/search`.

---

## Summary of All File Changes

### New Files (8)
| File | Type |
|---|---|
| `server/models/Quiz.js` | New |
| `server/models/Question.js` | New |
| `server/models/QuizAttempt.js` | New |
| `server/routes/quiz.js` | New |
| `client/src/components/GenerateQuiz.jsx` | New |
| `client/src/components/MyQuizzes.jsx` | New |
| `client/src/components/AvailableQuizzes.jsx` | New |
| `client/src/components/TakeQuiz.jsx` | New |
| `client/src/components/QuizResults.jsx` | New |

> **Correction from Section 2:** QuizResults.jsx was initially listed as 5 components; it is 5. Total new files = **9** (3 models + 1 route + 5 components).

### Modified Files (5 existing + 1 local-only)
| File | Change | Lines Affected | Risk |
|---|---|---|---|
| `server/index.js` | Add 1 `app.use('/api/quiz', ...)` line | Line ~79 | Zero |
| `server/routes/expertise.js` | Add `GET /my` route for teachers | Before `module.exports` | Zero |
| `server/.env.example` | Add `GEMINI_API_KEY` placeholder | End of file | Zero |
| `client/src/App.jsx` | Add 5 imports + 2 route blocks | Lines 1–12, 23–30 | Very low |
| `client/src/components/Navbar.jsx` | Add quiz nav links | Inside `isAuth` block | Very low |
| `server/.env` *(local, not committed)* | Add `GEMINI_API_KEY=<real-value>` | End of file | Zero |

---

*End of QUIZ_IMPLEMENTATION_PLAN.md*
