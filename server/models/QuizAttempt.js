'use strict';
const mongoose = require('mongoose');

// ── Quiz Attempt — one document per (student, quiz) pair ─────────────────────
const quizAttemptSchema = new mongoose.Schema(
  {
    // Which quiz was attempted
    quiz: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: [true, 'quiz reference is required'],
    },

    // Which student submitted the attempt
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'student reference is required'],
    },

    // Array of selected option indices, one entry per question.
    // Index aligns with Quiz.questions[i].  -1 means the student skipped that question.
    answers: {
      type: [Number],
      required: [true, 'answers are required'],
      validate: {
        validator: (arr) =>
          Array.isArray(arr) &&
          arr.length >= 1 &&
          arr.every((a) => Number.isInteger(a) && a >= -1 && a <= 3),
        message: 'Each answer must be an integer between -1 (skipped) and 3',
      },
    },

    // Percentage score, 0–100, rounded to two decimal places
    score: {
      type: Number,
      required: [true, 'score is required'],
      min: [0, 'score cannot be negative'],
      max: [100, 'score cannot exceed 100'],
    },

    // Raw number of correctly answered questions
    correctCount: {
      type: Number,
      required: [true, 'correctCount is required'],
      min: [0, 'correctCount cannot be negative'],
    },

    // Total number of questions in the quiz at the time of the attempt
    // (stored so the score remains interpretable even if the quiz is later edited)
    totalQuestions: {
      type: Number,
      required: [true, 'totalQuestions is required'],
      min: [1, 'totalQuestions must be at least 1'],
    },

    // Explicit timestamp for when the student clicked Submit
    submittedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true, // also adds createdAt / updatedAt for auditing
  }
);

// ── Compound unique index ─────────────────────────────────────────────────────
// Enforces one attempt per student per quiz at the database level.
// The route handler also checks for an existing attempt before scoring,
// but this index is the last line of defence against race conditions.
quizAttemptSchema.index({ quiz: 1, student: 1 }, { unique: true });

// Supporting indexes
quizAttemptSchema.index({ student: 1, submittedAt: -1 }); // list a student's history
quizAttemptSchema.index({ quiz: 1, score: -1 });           // leaderboard / results for a quiz

module.exports = mongoose.model('QuizAttempt', quizAttemptSchema);
