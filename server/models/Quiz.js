'use strict';
const mongoose = require('mongoose');

// ── Embedded sub-document: one MCQ inside a quiz ────────────────────────────
const questionSchema = new mongoose.Schema(
  {
    questionText: {
      type: String,
      required: [true, 'questionText is required'],
      trim: true,
    },
    options: {
      type: [String],
      required: [true, 'options are required'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 4 && arr.every((o) => o.trim()),
        message: 'Each question must have exactly 4 non-empty options',
      },
    },
    correctIndex: {
      type: Number,
      required: [true, 'correctIndex is required'],
      min: [0, 'correctIndex must be 0–3'],
      max: [3, 'correctIndex must be 0–3'],
      validate: {
        validator: Number.isInteger,
        message: 'correctIndex must be an integer',
      },
    },
    explanation: {
      type: String,
      required: [true, 'explanation is required'],
      trim: true,
    },
  },
  { _id: false } // no extra ObjectId per question — they live inside the Quiz document
);

// ── Main Quiz document ────────────────────────────────────────────────────────
const quizSchema = new mongoose.Schema(
  {
    // The teacher who generated this quiz
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'teacher reference is required'],
    },

    // The expertise listing this quiz is based on
    expertise: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Expertise',
      required: [true, 'expertise reference is required'],
    },

    // Snapshot of the expertise title at generation time (denormalised so the
    // quiz still makes sense even if the listing title is later edited)
    topic: {
      type: String,
      required: [true, 'topic is required'],
      trim: true,
    },

    // Snapshot of the expertise description at generation time
    description: {
      type: String,
      default: '',
      trim: true,
    },

    // AI-difficulty level chosen by the teacher at generation time
    difficulty: {
      type: String,
      enum: {
        values: ['easy', 'medium', 'hard'],
        message: 'difficulty must be easy, medium, or hard',
      },
      default: 'medium',
      required: true,
    },

    // All MCQs embedded directly in the document (1–20 questions)
    questions: {
      type: [questionSchema],
      required: [true, 'questions are required'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1 && arr.length <= 20,
        message: 'A quiz must contain between 1 and 20 questions',
      },
    },

    // Teacher can close a quiz so no new attempts are accepted
    status: {
      type: String,
      enum: {
        values: ['active', 'closed'],
        message: 'status must be active or closed',
      },
      default: 'active',
      required: true,
    },
  },
  {
    timestamps: true, // adds createdAt and updatedAt automatically
  }
);

// Index: list all quizzes for a teacher efficiently
quizSchema.index({ teacher: 1, createdAt: -1 });

// Index: list all quizzes linked to an expertise efficiently
quizSchema.index({ expertise: 1 });

module.exports = mongoose.model('Quiz', quizSchema);
