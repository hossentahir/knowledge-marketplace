import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { API_URL } from '../api'

export default function QuizResults() {
  const { id } = useParams()
  const token = () => localStorage.getItem('token')
  const currentUser = JSON.parse(localStorage.getItem('user') || 'null')

  const [data, setData]     = useState(null)   // { quiz, attempt } or { quiz, attempts }
  const [loading, setLoading] = useState(true)
  const [error, setError]   = useState(null)

  useEffect(() => {
    const fetchResults = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`${API_URL}/api/quiz/${id}/results`, {
          headers: { Authorization: `Bearer ${token()}` },
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.message || 'Failed to load results')
        setData(json)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    fetchResults()
  }, [id])

  const dashboardPath = currentUser?.role === 'teacher' ? '/teacher/dashboard' : '/student/dashboard'

  if (loading) return <div className="main-content"><p className="loading-text">Loading results…</p></div>
  if (error)   return (
    <div className="main-content">
      <div className="alert alert-error">{error}</div>
      <Link to={dashboardPath} className="btn btn-outline btn-sm" style={{ marginTop: '1rem' }}>
        ← Back to Dashboard
      </Link>
    </div>
  )
  if (!data) return null

  const { quiz } = data

  // ── Teacher view ───────────────────────────────────────────────────────────
  if (currentUser?.role === 'teacher') {
    const attempts = data.attempts || []
    return (
      <div className="main-content">
        <div className="page-header">
          <div className="page-header-text">
            <h2>Quiz Results</h2>
            <p>{quiz.topic} · {quiz.questions.length} questions · <span className={`difficulty-badge difficulty-${quiz.difficulty}`}>{quiz.difficulty}</span></p>
          </div>
          <Link to="/quiz/my" className="btn btn-outline btn-sm">← My Quizzes</Link>
        </div>

        {attempts.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">📊</span>
            <p>No students have attempted this quiz yet.</p>
          </div>
        ) : (
          <>
            <div className="section">
              <p className="section-title">
                Submissions
                <span style={{ marginLeft: '0.5rem', fontSize: '0.75rem', fontWeight: 700,
                  background: 'var(--clr-primary-soft)', color: 'var(--clr-primary)',
                  borderRadius: '99px', padding: '0.15em 0.6em' }}>
                  {attempts.length}
                </span>
              </p>
              <div className="grid">
                {attempts.map((attempt) => (
                  <div key={attempt._id} className="card">
                    <div className="card-title">{attempt.student?.name}</div>
                    <div className="card-meta">
                      <span>{attempt.student?.email}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {new Date(attempt.submittedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="card-footer">
                      <span className="status-badge status-accepted">
                        {attempt.score}%
                      </span>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                        {attempt.correctCount}/{attempt.totalQuestions} correct
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    )
  }

  // ── Student view ───────────────────────────────────────────────────────────
  const { attempt } = data
  const passed = attempt.score >= 60

  return (
    <div className="main-content">
      <div className="page-header">
        <div className="page-header-text">
          <h2>Your Results</h2>
          <p>{quiz.topic}</p>
        </div>
        <Link to="/quiz/available" className="btn btn-outline btn-sm">← Quizzes</Link>
      </div>

      {/* Score summary */}
      <div className="quiz-score-block">
        <div className="quiz-score-number" style={{ color: passed ? '#16a34a' : '#dc2626' }}>
          {attempt.score}%
        </div>
        <div className="quiz-score-label">
          {attempt.correctCount} correct out of {attempt.totalQuestions} questions
        </div>
        <div style={{ marginTop: '0.75rem' }}>
          <span className={`status-badge ${passed ? 'status-accepted' : 'status-rejected'}`}>
            {passed ? '🎉 Passed' : '📚 Keep Practising'}
          </span>
        </div>
      </div>

      {/* Per-question breakdown */}
      <div className="section">
        <p className="section-title">Question Breakdown</p>
        {quiz.questions.map((q, i) => {
          const studentAnswer = attempt.answers[i]
          const isCorrect     = studentAnswer === q.correctIndex
          const isSkipped     = studentAnswer === -1

          return (
            <div key={i} className={`quiz-result-item ${isCorrect ? 'correct' : 'incorrect'}`}>
              <div className="quiz-result-question">
                <span style={{ color: 'var(--text-muted)', marginRight: '0.4rem' }}>{i + 1}.</span>
                {q.questionText}
                <span style={{ marginLeft: '0.5rem', fontSize: '0.8rem' }}>
                  {isCorrect ? '✅' : isSkipped ? '⏭' : '❌'}
                </span>
              </div>

              <div className="quiz-result-answer">
                {isSkipped ? (
                  <span style={{ color: 'var(--text-muted)' }}>Skipped</span>
                ) : (
                  <>
                    Your answer:{' '}
                    <strong style={{ color: isCorrect ? '#16a34a' : '#dc2626' }}>
                      {q.options[studentAnswer]}
                    </strong>
                  </>
                )}
              </div>

              {!isCorrect && (
                <div className="quiz-result-answer">
                  Correct answer:{' '}
                  <strong style={{ color: '#16a34a' }}>{q.options[q.correctIndex]}</strong>
                </div>
              )}

              <div className="quiz-result-explanation">
                💡 {q.explanation}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
