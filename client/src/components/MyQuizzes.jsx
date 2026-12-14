import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_URL } from '../api'

export default function MyQuizzes() {
  const token = () => localStorage.getItem('token')

  const [quizzes, setQuizzes]     = useState([])
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState(null)
  const [togglingId, setTogglingId] = useState(null)

  const fetchQuizzes = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API_URL}/api/quiz/my`, {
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

  useEffect(() => { fetchQuizzes() }, [])

  const handleToggleStatus = async (quiz) => {
    const newStatus = quiz.status === 'active' ? 'closed' : 'active'
    setTogglingId(quiz._id)
    try {
      const res = await fetch(`${API_URL}/api/quiz/${quiz._id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ status: newStatus }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Failed to update status')
      setQuizzes((prev) =>
        prev.map((q) => (q._id === quiz._id ? { ...q, status: newStatus } : q))
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setTogglingId(null)
    }
  }

  return (
    <div className="main-content">
      <div className="page-header">
        <div className="page-header-text">
          <h2>My Quizzes</h2>
          <p>Manage quizzes you have generated for your students</p>
        </div>
        <Link to="/quiz/generate" className="btn btn-primary btn-sm">✨ Generate New Quiz</Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && <p className="loading-text">Loading quizzes…</p>}

      {!loading && quizzes.length === 0 && (
        <div className="empty-state">
          <span className="empty-state-icon">🧠</span>
          <p>No quizzes yet. Generate your first AI quiz!</p>
          <Link to="/quiz/generate" className="btn btn-primary btn-sm" style={{ marginTop: '0.75rem' }}>
            ✨ Generate Quiz
          </Link>
        </div>
      )}

      <div className="grid">
        {quizzes.map((quiz) => (
          <div key={quiz._id} className="card">
            <div className="card-title">{quiz.topic}</div>

            <div className="card-meta">
              <span>
                <span className={`difficulty-badge difficulty-${quiz.difficulty}`}>
                  {quiz.difficulty}
                </span>
              </span>
              <span>{quiz.questionCount} question{quiz.questionCount !== 1 ? 's' : ''}</span>
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.25rem 0 0.75rem' }}>
              Created {new Date(quiz.createdAt).toLocaleDateString()}
            </div>

            <div className="card-footer">
              <span className={`status-badge status-${quiz.status === 'active' ? 'accepted' : 'rejected'}`}>
                {quiz.status}
              </span>

              <Link to={`/quiz/${quiz._id}/results`} className="btn btn-outline btn-sm">
                Results
              </Link>

              <button
                className={`btn btn-sm ${quiz.status === 'active' ? 'btn-ghost' : 'btn-outline'}`}
                onClick={() => handleToggleStatus(quiz)}
                disabled={togglingId === quiz._id}
              >
                {togglingId === quiz._id
                  ? '…'
                  : quiz.status === 'active' ? 'Close' : 'Reopen'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
