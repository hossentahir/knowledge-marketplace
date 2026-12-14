import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { API_URL } from '../api'

export default function TakeQuiz() {
  const { id } = useParams()
  const navigate = useNavigate()
  const token = () => localStorage.getItem('token')

  const [quiz, setQuiz]           = useState(null)
  const [answers, setAnswers]     = useState([])   // -1 = unanswered
  const [loading, setLoading]     = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]         = useState(null)
  const topRef = useRef(null)

  useEffect(() => {
    const fetchQuiz = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`${API_URL}/api/quiz/${id}`, {
          headers: { Authorization: `Bearer ${token()}` },
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || 'Failed to load quiz')

        // If the student has already attempted, redirect to results immediately
        if (data.attempt) {
          navigate(`/quiz/${id}/results`, { replace: true })
          return
        }

        setQuiz(data)
        setAnswers(Array(data.questions.length).fill(-1))
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    fetchQuiz()
  }, [id, navigate])

  const handleSelect = (questionIndex, optionIndex) => {
    setAnswers((prev) => {
      const updated = [...prev]
      updated[questionIndex] = optionIndex
      return updated
    })
  }

  const answeredCount = answers.filter((a) => a !== -1).length

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (answeredCount === 0) {
      setError('Please answer at least one question before submitting.')
      return
    }

    const unanswered = answers.filter((a) => a === -1).length
    if (unanswered > 0) {
      const confirmed = window.confirm(
        `You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. Submit anyway?`
      )
      if (!confirmed) return
    }

    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch(`${API_URL}/api/quiz/${id}/attempt`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ answers }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Submission failed')
      navigate(`/quiz/${id}/results`, { replace: true })
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
      topRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }

  if (loading) return <div className="main-content"><p className="loading-text">Loading quiz…</p></div>
  if (error && !quiz) return (
    <div className="main-content">
      <div className="alert alert-error">{error}</div>
      <Link to="/quiz/available" className="btn btn-outline btn-sm" style={{ marginTop: '1rem' }}>
        ← Back to Quizzes
      </Link>
    </div>
  )
  if (!quiz) return null

  return (
    <div className="main-content" ref={topRef}>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{quiz.topic}</h2>
          <p>
            <span className={`difficulty-badge difficulty-${quiz.difficulty}`}>{quiz.difficulty}</span>
            &ensp;{quiz.questions.length} questions · Answer all you can, then submit
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      {/* Progress indicator */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '0.75rem',
        marginBottom: '1.5rem', fontSize: '0.875rem',
      }}>
        <div style={{
          flex: 1, height: '6px', borderRadius: '99px',
          background: 'var(--clr-border, #e5e7eb)',
          overflow: 'hidden',
        }}>
          <div style={{
            height: '100%',
            width: `${(answeredCount / quiz.questions.length) * 100}%`,
            background: 'var(--clr-primary)',
            borderRadius: '99px',
            transition: 'width 0.2s',
          }} />
        </div>
        <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          {answeredCount} / {quiz.questions.length} answered
        </span>
      </div>

      <form onSubmit={handleSubmit}>
        {quiz.questions.map((q, qi) => (
          <div key={qi} className="quiz-question-block">
            <div className="quiz-question-text">
              <span style={{ color: 'var(--text-muted)', marginRight: '0.5rem' }}>
                {qi + 1}.
              </span>
              {q.questionText}
            </div>

            {q.options.map((opt, oi) => (
              <label
                key={oi}
                className={`quiz-option${answers[qi] === oi ? ' selected' : ''}`}
              >
                <input
                  type="radio"
                  name={`q${qi}`}
                  value={oi}
                  checked={answers[qi] === oi}
                  onChange={() => handleSelect(qi, oi)}
                />
                <span style={{ fontWeight: 600, minWidth: '1.1rem' }}>
                  {['A', 'B', 'C', 'D'][oi]}.
                </span>
                {opt}
              </label>
            ))}
          </div>
        ))}

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
          <button
            className="btn btn-primary"
            type="submit"
            disabled={submitting}
          >
            {submitting ? 'Submitting…' : `Submit (${answeredCount}/${quiz.questions.length} answered)`}
          </button>
          <Link to="/quiz/available" className="btn btn-outline">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  )
}
