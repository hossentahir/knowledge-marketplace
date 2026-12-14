import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { API_URL } from '../api'

export default function GenerateQuiz() {
  const navigate = useNavigate()
  const token = () => localStorage.getItem('token')

  // Expertise dropdown
  const [expertiseList, setExpertiseList] = useState([])
  const [expertiseLoading, setExpertiseLoading] = useState(true)
  const [expertiseError, setExpertiseError] = useState(null)

  // Form fields
  const [expertiseId, setExpertiseId]     = useState('')
  const [numQuestions, setNumQuestions]   = useState(5)
  const [difficulty, setDifficulty]       = useState('medium')

  // Generation state
  const [generating, setGenerating]       = useState(false)
  const [genError, setGenError]           = useState(null)
  const [generated, setGenerated]         = useState(null)   // { _id, topic, questions }

  useEffect(() => {
    const fetchExpertise = async () => {
      setExpertiseLoading(true)
      setExpertiseError(null)
      try {
        const res = await fetch(`${API_URL}/api/expertise/my`, {
          headers: { Authorization: `Bearer ${token()}` },
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || 'Failed to load expertise')
        setExpertiseList(data)
        if (data.length > 0) setExpertiseId(data[0]._id)
      } catch (err) {
        setExpertiseError(err.message)
      } finally {
        setExpertiseLoading(false)
      }
    }
    fetchExpertise()
  }, [])

  const handleGenerate = async (e) => {
    e.preventDefault()
    setGenerating(true)
    setGenError(null)
    setGenerated(null)
    try {
      const res = await fetch(`${API_URL}/api/quiz/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({ expertiseId, numQuestions: Number(numQuestions), difficulty }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Quiz generation failed')
      setGenerated(data.quiz)
    } catch (err) {
      setGenError(err.message)
    } finally {
      setGenerating(false)
    }
  }

  if (expertiseLoading) return <div className="main-content"><p className="loading-text">Loading your expertise listings…</p></div>

  return (
    <div className="main-content">
      <div className="page-header">
        <div className="page-header-text">
          <h2>Generate AI Quiz</h2>
          <p>Select one of your expertise listings and let AI create a quiz for your students</p>
        </div>
      </div>

      {!generated ? (
        <div className="section">
          <div className="form-card">
            {expertiseError && <div className="alert alert-error">{expertiseError}</div>}
            {genError       && <div className="alert alert-error">{genError}</div>}

            {expertiseList.length === 0 && !expertiseError && (
              <div className="empty-state">
                <span className="empty-state-icon">📋</span>
                <p>You have no expertise listings yet. Create one from your dashboard first.</p>
              </div>
            )}

            {expertiseList.length > 0 && (
              <form onSubmit={handleGenerate}>
                <div className="form-group">
                  <label className="form-label" htmlFor="expertise">Expertise topic</label>
                  <select
                    id="expertise"
                    className="form-control"
                    value={expertiseId}
                    onChange={(e) => setExpertiseId(e.target.value)}
                    required
                  >
                    {expertiseList.map((e) => (
                      <option key={e._id} value={e._id}>{e.title}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="numQuestions">
                    Number of questions <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(3–10)</span>
                  </label>
                  <input
                    id="numQuestions"
                    className="form-control"
                    type="number"
                    min={3}
                    max={10}
                    value={numQuestions}
                    onChange={(e) => setNumQuestions(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Difficulty</label>
                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    {['easy', 'medium', 'hard'].map((d) => (
                      <label
                        key={d}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '0.4rem',
                          cursor: 'pointer', fontWeight: difficulty === d ? 600 : 400,
                        }}
                      >
                        <input
                          type="radio"
                          name="difficulty"
                          value={d}
                          checked={difficulty === d}
                          onChange={() => setDifficulty(d)}
                        />
                        <span className={`difficulty-badge difficulty-${d}`}>{d}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <button
                  className="btn btn-primary btn-full"
                  type="submit"
                  disabled={generating || !expertiseId}
                >
                  {generating ? '✨ Generating with AI…' : '✨ Generate Quiz'}
                </button>

                {generating && (
                  <p className="loading-text" style={{ textAlign: 'center', marginTop: '0.75rem' }}>
                    This may take 5–15 seconds…
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="section">
          <div className="alert alert-success">
            ✅ Quiz generated successfully — {generated.questions.length} questions on "{generated.topic}"
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => navigate('/quiz/my')}>
              View My Quizzes
            </button>
            <button className="btn btn-outline" onClick={() => setGenerated(null)}>
              Generate Another
            </button>
          </div>

          {/* Preview of generated questions */}
          {generated.questions.map((q, i) => (
            <div key={i} className="quiz-question-block">
              <div className="quiz-question-text">
                <span style={{ color: 'var(--text-muted)', marginRight: '0.5rem' }}>Q{i + 1}.</span>
                {q.questionText}
              </div>
              <div style={{ marginTop: '0.5rem' }}>
                {q.options.map((opt, j) => (
                  <div
                    key={j}
                    className={`quiz-option${j === q.correctIndex ? ' selected' : ''}`}
                    style={{ cursor: 'default', pointerEvents: 'none' }}
                  >
                    <span style={{
                      minWidth: '1.25rem', fontWeight: 700,
                      color: j === q.correctIndex ? 'var(--clr-primary)' : 'inherit',
                    }}>
                      {['A', 'B', 'C', 'D'][j]}.
                    </span>
                    {opt}
                    {j === q.correctIndex && (
                      <span style={{ marginLeft: 'auto', color: 'var(--clr-primary)', fontWeight: 700 }}>✓</span>
                    )}
                  </div>
                ))}
              </div>
              <div className="quiz-result-explanation">
                💡 {q.explanation}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
