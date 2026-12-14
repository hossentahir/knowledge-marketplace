import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_URL } from '../api'

export default function AvailableQuizzes() {
  const token = () => localStorage.getItem('token')

  const [quizzes, setQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)

  useEffect(() => {
    const fetchQuizzes = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`${API_URL}/api/quiz/available`, {
          headers: { Authorization: `Bearer ${token()}` },
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || 'Failed to load quizzes')
        setQuizzes(data)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    fetchQuizzes()
  }, [])

  return (
    <div className="main-content">
      <div className="page-header">
        <div className="page-header-text">
          <h2>Available Quizzes</h2>
          <p>Quizzes created by your teachers — only shown after your session request is accepted</p>
        </div>
      </div>

      {error   && <div className="alert alert-error">{error}</div>}
      {loading && <p className="loading-text">Loading quizzes…</p>}

      {!loading && quizzes.length === 0 && !error && (
        <div className="empty-state">
          <span className="empty-state-icon">📝</span>
          <p>No quizzes available yet.</p>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
            Quizzes appear here once a teacher accepts your session request and publishes a quiz.
          </p>
        </div>
      )}

      <div className="grid">
        {quizzes.map((quiz) => (
          <div key={quiz._id} className="card">
            <div className="card-title">{quiz.topic}</div>

            <div className="card-meta">
              <span>
                <strong>Teacher</strong> {quiz.teacher?.name}
              </span>
              <span>{quiz.teacher?.email}</span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', margin: '0.5rem 0 0.75rem' }}>
              <span className={`difficulty-badge difficulty-${quiz.difficulty}`}>{quiz.difficulty}</span>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {quiz.questionCount} question{quiz.questionCount !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="card-footer">
              {quiz.attempt ? (
                <>
                  <span className="status-badge status-accepted">
                    Score: {quiz.attempt.score}%
                  </span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {quiz.attempt.correctCount}/{quiz.attempt.totalQuestions} correct
                  </span>
                  <Link to={`/quiz/${quiz._id}/results`} className="btn btn-outline btn-sm">
                    View Results
                  </Link>
                </>
              ) : (
                <Link to={`/quiz/${quiz._id}/take`} className="btn btn-primary btn-sm">
                  Take Quiz
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
