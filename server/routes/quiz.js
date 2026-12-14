'use strict';
const express = require('express');
const { auth, authorize } = require('../middleware/auth');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const Expertise = require('../models/Expertise');
const TopicRequest = require('../models/TopicRequest');
const { generateQuizQuestions } = require('../services/aiQuizService');

const router = express.Router();

// ── POST /api/quiz/generate ── teacher only ───────────────────────────────────
// Body: { expertiseId, numQuestions, difficulty }
// Calls the AI service, validates the response, persists to DB, returns the quiz.
router.post('/generate', auth, authorize('teacher'), async (req, res) => {
  try {
    const { expertiseId, numQuestions = 5, difficulty = 'medium' } = req.body;

    if (!expertiseId) {
      return res.status(400).json({ message: 'expertiseId is required' });
    }

    const count = Number(numQuestions);
    if (!Number.isInteger(count) || count < 3 || count > 10) {
      return res.status(400).json({ message: 'numQuestions must be an integer between 3 and 10' });
    }

    if (!['easy', 'medium', 'hard'].includes(difficulty)) {
      return res.status(400).json({ message: 'difficulty must be easy, medium, or hard' });
    }

    // Expertise must exist and belong to the requesting teacher
    const expertise = await Expertise.findOne({
      _id: expertiseId,
      teacher: req.user.id,
    }).lean();
    if (!expertise) {
      return res.status(404).json({ message: 'Expertise not found or not owned by you' });
    }

    // Optional daily rate limit guard (AI_QUIZ_DAILY_LIMIT=0 disables it)
    const dailyLimit = Number(process.env.AI_QUIZ_DAILY_LIMIT) || 0;
    if (dailyLimit > 0) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const todayCount = await Quiz.countDocuments({
        teacher:   req.user.id,
        createdAt: { $gte: startOfDay },
      });
      if (todayCount >= dailyLimit) {
        return res.status(429).json({
          message: `Daily quiz generation limit (${dailyLimit}) reached. Try again tomorrow.`,
        });
      }
    }

    // Call AI service — throws descriptive Error on any failure
    let questions;
    try {
      questions = await generateQuizQuestions({
        topic:        expertise.title,
        description:  expertise.description || '',
        numQuestions: count,
        difficulty,
      });
    } catch (aiErr) {
      // Surface AI error message to teacher (already human-readable from service)
      return res.status(502).json({ message: aiErr.message });
    }

    // Persist only after AI response passes validation
    const quiz = await Quiz.create({
      teacher:     req.user.id,
      expertise:   expertise._id,
      topic:       expertise.title,
      description: expertise.description || '',
      difficulty,
      questions,
      status: 'active',
    });

    res.status(201).json({
      message: 'Quiz generated successfully',
      quiz: {
        _id:           quiz._id,
        topic:         quiz.topic,
        description:   quiz.description,
        difficulty:    quiz.difficulty,
        status:        quiz.status,
        questions:     quiz.questions, // teacher sees full questions incl. correctIndex
        questionCount: quiz.questions.length,
        createdAt:     quiz.createdAt,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/quiz/my ── teacher only ──────────────────────────────────────────
// Returns teacher's own quizzes (without embedded questions — only count).
router.get('/my', auth, authorize('teacher'), async (req, res) => {
  try {
    const quizzes = await Quiz.find({ teacher: req.user.id })
      .sort({ createdAt: -1 })
      .lean();

    // Remove embedded question details from list view; keep count only
    const result = quizzes.map(({ questions, ...rest }) => ({
      ...rest,
      questionCount: questions.length,
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/quiz/available ── student only ───────────────────────────────────
// Returns active quizzes whose expertise the student has an accepted request for.
// Each quiz carries an `attempt` field (null if not yet attempted).
router.get('/available', auth, authorize('student'), async (req, res) => {
  try {
    const accepted = await TopicRequest.find({
      student: req.user.id,
      status:  'accepted',
    })
      .select('expertise')
      .lean();

    if (accepted.length === 0) return res.json([]);

    const expertiseIds = accepted.map((r) => r.expertise);

    const quizzes = await Quiz.find({
      expertise: { $in: expertiseIds },
      status:    'active',
    })
      .populate('teacher', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    if (quizzes.length === 0) return res.json([]);

    // Check which quizzes this student has already attempted
    const quizIds = quizzes.map((q) => q._id);
    const attempts = await QuizAttempt.find({
      quiz:    { $in: quizIds },
      student: req.user.id,
    })
      .select('quiz score correctCount totalQuestions submittedAt')
      .lean();

    const attemptMap = new Map(attempts.map((a) => [String(a.quiz), a]));

    const result = quizzes.map(({ questions, ...rest }) => ({
      ...rest,
      questionCount: questions.length,
      attempt:       attemptMap.get(String(rest._id)) || null,
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/quiz/:id ── authenticated participant ────────────────────────────
// Teacher: full quiz with correct answers.
// Student (before attempt): questions without correctIndex or explanation.
// Student (after attempt):  questions with correctIndex and explanation revealed.
router.get('/:id', auth, async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id)
      .populate('teacher', 'name email')
      .lean();

    if (!quiz) return res.status(404).json({ message: 'Quiz not found' });

    const isOwner =
      String(quiz.teacher?._id ?? quiz.teacher) === String(req.user.id);

    if (req.user.role === 'teacher') {
      if (!isOwner) return res.status(403).json({ message: 'Access denied' });
      return res.json(quiz);
    }

    if (req.user.role === 'student') {
      const hasAccess = await TopicRequest.exists({
        student:   req.user.id,
        expertise: quiz.expertise,
        status:    'accepted',
      });
      if (!hasAccess) {
        return res.status(403).json({ message: 'You do not have access to this quiz' });
      }

      const attempt = await QuizAttempt.findOne({
        quiz:    quiz._id,
        student: req.user.id,
      }).lean();

      // Strip answers before submission; reveal them afterwards
      const questions = quiz.questions.map((q) => {
        if (attempt) return q; // show everything after attempt
        const { correctIndex, explanation, ...safe } = q;
        return safe;
      });

      return res.json({ ...quiz, questions, attempt: attempt || null });
    }

    return res.status(403).json({ message: 'Access denied' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── POST /api/quiz/:id/attempt ── student only ────────────────────────────────
// Body: { answers: number[] }  (index 0–3 per question; -1 = skipped)
// Score is computed entirely server-side — the client never sends a score.
router.post('/:id/attempt', auth, authorize('student'), async (req, res) => {
  try {
    const { answers } = req.body;

    const quiz = await Quiz.findById(req.params.id).lean();
    if (!quiz) return res.status(404).json({ message: 'Quiz not found' });

    if (quiz.status === 'closed') {
      return res
        .status(400)
        .json({ message: 'This quiz is closed and no longer accepting submissions' });
    }

    // Access check
    const hasAccess = await TopicRequest.exists({
      student:   req.user.id,
      expertise: quiz.expertise,
      status:    'accepted',
    });
    if (!hasAccess) {
      return res.status(403).json({ message: 'You do not have access to this quiz' });
    }

    // Duplicate attempt guard (DB unique index is the final backstop)
    const existing = await QuizAttempt.findOne({
      quiz:    quiz._id,
      student: req.user.id,
    }).lean();
    if (existing) {
      return res.status(409).json({
        message:   'You have already submitted an attempt for this quiz',
        attemptId: existing._id,
      });
    }

    // Validate answers array shape
    if (!Array.isArray(answers) || answers.length !== quiz.questions.length) {
      return res.status(400).json({
        message: `answers must be an array of ${quiz.questions.length} integers`,
      });
    }
    for (const a of answers) {
      if (!Number.isInteger(a) || a < -1 || a > 3) {
        return res.status(400).json({ message: 'Each answer must be -1 (skipped) or 0–3' });
      }
    }

    // Server-side scoring
    let correctCount = 0;
    for (let i = 0; i < quiz.questions.length; i++) {
      if (answers[i] === quiz.questions[i].correctIndex) correctCount++;
    }
    const totalQuestions = quiz.questions.length;
    const score = Math.round((correctCount / totalQuestions) * 10000) / 100; // 2 d.p.

    const attempt = await QuizAttempt.create({
      quiz:           quiz._id,
      student:        req.user.id,
      answers,
      score,
      correctCount,
      totalQuestions,
      submittedAt:    new Date(),
    });

    res.status(201).json({
      message:        'Quiz submitted successfully',
      score,
      correctCount,
      totalQuestions,
      attemptId:      attempt._id,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res
        .status(409)
        .json({ message: 'You have already submitted an attempt for this quiz' });
    }
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/quiz/:id/results ── authenticated participant ────────────────────
// Student: own attempt with full quiz (correctIndex + explanation revealed).
// Teacher: own quiz with all student attempts (sorted by score desc).
router.get('/:id/results', auth, async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id)
      .populate('teacher', 'name email')
      .lean();

    if (!quiz) return res.status(404).json({ message: 'Quiz not found' });

    const isOwner =
      String(quiz.teacher?._id ?? quiz.teacher) === String(req.user.id);

    if (req.user.role === 'teacher') {
      if (!isOwner) return res.status(403).json({ message: 'Access denied' });

      const attempts = await QuizAttempt.find({ quiz: quiz._id })
        .populate('student', 'name email')
        .sort({ score: -1 })
        .lean();

      return res.json({ quiz, attempts });
    }

    if (req.user.role === 'student') {
      const attempt = await QuizAttempt.findOne({
        quiz:    quiz._id,
        student: req.user.id,
      }).lean();
      if (!attempt) {
        return res
          .status(404)
          .json({ message: 'You have not attempted this quiz yet' });
      }

      // Confirm access is still valid
      const hasAccess = await TopicRequest.exists({
        student:   req.user.id,
        expertise: quiz.expertise,
        status:    'accepted',
      });
      if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

      return res.json({ quiz, attempt }); // correctIndex + explanation fully revealed
    }

    return res.status(403).json({ message: 'Access denied' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── PATCH /api/quiz/:id/status ── teacher only ────────────────────────────────
// Body: { status: 'active' | 'closed' }
router.patch('/:id/status', auth, authorize('teacher'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'closed'].includes(status)) {
      return res.status(400).json({ message: 'status must be active or closed' });
    }

    const quiz = await Quiz.findOneAndUpdate(
      { _id: req.params.id, teacher: req.user.id },
      { status },
      { new: true }
    ).lean();

    if (!quiz) {
      return res.status(404).json({ message: 'Quiz not found or not owned by you' });
    }

    res.json({
      message: status === 'closed' ? 'Quiz closed successfully' : 'Quiz reopened successfully',
      status,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
