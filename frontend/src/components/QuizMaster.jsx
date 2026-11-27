import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  ExternalLink,
  Eye,
  FileText,
  Flame,
  GraduationCap,
  Loader2,
  Lock,
  Map,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trophy,
  Unlock,
  XCircle,
} from 'lucide-react'
import { generateQuiz, getFogMindmap, listLectures, unlockFogMilestone } from '../api/client'

export default function QuizMaster({
  documents,
  activeDocId,
  onActivity,
  onQuizComplete,
  backendOnline,
}) {
  const [activeMode, setActiveMode] = useState('fog-map') // 'fog-map' | 'quiz-bank'

  // --- Fog of War Mindmap State ---
  const [lectures, setLectures] = useState([])
  const [selectedLectureId, setSelectedLectureId] = useState(1)
  const [fogData, setFogData] = useState(null)
  const [fogLoading, setFogLoading] = useState(false)
  const [activeChallenge, setActiveChallenge] = useState(null) // milestone object currently taking quiz for
  const [challengeAnswers, setChallengeAnswers] = useState({})
  const [challengeResult, setChallengeResult] = useState(null)
  const [submittingChallenge, setSubmittingChallenge] = useState(false)

  // --- Standard Quiz Bank State ---
  const [selectedDocId, setSelectedDocId] = useState(activeDocId || documents[0]?.document_id || 1)
  const [quizType, setQuizType] = useState('mcq')
  const [difficulty, setDifficulty] = useState('medium')
  const [count, setCount] = useState(5)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [quiz, setQuiz] = useState(null)
  const [answers, setAnswers] = useState({})
  const [cardIndex, setCardIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [knownCards, setKnownCards] = useState({})

  const docId = documents.some((d) => d.document_id === selectedDocId)
    ? selectedDocId
    : documents[0]?.document_id || 1

  // Load lectures on mount
  useEffect(() => {
    listLectures()
      .then((rows) => {
        if (rows && rows.length > 0) {
          setLectures(rows)
          setSelectedLectureId(rows[0].lecture_id)
        }
      })
      .catch(() => {})
  }, [])

  // Load Fog of War mindmap when selectedLectureId changes
  useEffect(() => {
    if (activeMode === 'fog-map' && selectedLectureId) {
      loadFogMap(selectedLectureId)
    }
  }, [selectedLectureId, activeMode])

  const loadFogMap = async (lecId) => {
    setFogLoading(true)
    setError('')
    try {
      const data = await getFogMindmap(lecId)
      setFogData(data)
    } catch (err) {
      setError(err.message || 'Failed to load Fog of War Mindmap.')
    } finally {
      setFogLoading(false)
    }
  }

  const handleStartChallenge = (milestone) => {
    setActiveChallenge(milestone)
    setChallengeAnswers({})
    setChallengeResult(null)
  }

  const handleAnswerChallenge = (qIdx, key) => {
    setChallengeAnswers((prev) => ({ ...prev, [String(qIdx)]: key }))
  }

  const handleSubmitChallenge = async () => {
    if (!activeChallenge) return
    setSubmittingChallenge(true)
    setError('')
    try {
      const res = await unlockFogMilestone({
        lecture_id: selectedLectureId,
        milestone_id: activeChallenge.milestone_id,
        answers: challengeAnswers,
      })
      setChallengeResult(res)
      if (res.passed) {
        onActivity?.(
          `Conquered Fog of War milestone '${activeChallenge.topic}' (${res.score_pct}%)`,
          'quiz',
          'quiz-master'
        )
        // Refresh mindmap to show newly unlocked nodes
        loadFogMap(selectedLectureId)
      }
    } catch (err) {
      setError(err.message || 'Failed to submit milestone quiz.')
    } finally {
      setSubmittingChallenge(false)
    }
  }

  // --- Quiz Bank Handlers ---
  const handleGenerate = async () => {
    setLoading(true)
    setError('')
    setAnswers({})
    setCardIndex(0)
    setFlipped(false)
    setKnownCards({})
    try {
      const res = await generateQuiz({
        document_id: Number(docId),
        question_count: Number(count),
        difficulty,
        type: quizType,
      })
      setQuiz(res)
      const docName = documents.find((d) => d.document_id === Number(docId))?.filename || `Doc #${docId}`
      onActivity?.(`Generated ${quizType.toUpperCase()} quiz for ${docName}`, 'quiz', 'quiz-master')
    } catch (err) {
      setError(err.message || 'Failed to generate quiz.')
    } finally {
      setLoading(false)
    }
  }

  const selectAnswer = (qIdx, optionKey) => {
    if (answers[qIdx]) return
    const next = { ...answers, [qIdx]: optionKey }
    setAnswers(next)
    if (quiz && Object.keys(next).length === quiz.questions.length) {
      onQuizComplete?.()
    }
  }

  const totalAnswered = Object.keys(answers).length
  const totalCorrect = quiz
    ? quiz.questions.reduce((acc, q, idx) => acc + (answers[idx] === q.correct_answer ? 1 : 0), 0)
    : 0

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center border"
            style={{
              background: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent)',
            }}
          >
            <FileText className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold m-0">Quiz Master & Mindmap</h1>
            <p className="text-xs sm:text-sm m-0" style={{ color: 'var(--text-secondary)' }}>
              Interactive "Fog of War" lecture mindmap & practice question generator backed by professor slides.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border w-fit"
            style={{
              background: backendOnline ? 'var(--emerald-soft)' : 'var(--accent-soft)',
              borderColor: backendOnline ? 'rgba(52, 211, 153, 0.4)' : 'var(--accent-border)',
              color: backendOnline ? 'var(--emerald)' : 'var(--accent-bright)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {backendOnline ? 'Live Backend Connected' : 'Local Preview Engine'}
          </span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-2 border-b pb-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={() => setActiveMode('fog-map')}
          className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all"
          style={{
            background: activeMode === 'fog-map' ? 'var(--accent)' : 'var(--bg-card)',
            color: activeMode === 'fog-map' ? 'var(--accent-text)' : 'var(--text-secondary)',
            borderColor: activeMode === 'fog-map' ? 'var(--accent)' : 'var(--border-subtle)',
            borderWidth: '1px',
          }}
        >
          <Map className="w-4 h-4" />
          Interactive "Fog of War" Mindmap
          <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-bold bg-black/30 text-white">
            GAMIFIED
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveMode('quiz-bank')}
          className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all"
          style={{
            background: activeMode === 'quiz-bank' ? 'var(--accent)' : 'var(--bg-card)',
            color: activeMode === 'quiz-bank' ? 'var(--accent-text)' : 'var(--text-secondary)',
            borderColor: activeMode === 'quiz-bank' ? 'var(--accent)' : 'var(--border-subtle)',
            borderWidth: '1px',
          }}
        >
          <GraduationCap className="w-4 h-4" />
          Practice Quiz Bank (MCQ & Flashcards)
        </button>
      </div>

      {error && (
        <div
          className="p-3.5 rounded-xl border flex items-center gap-2 text-sm"
          style={{
            background: 'rgba(251, 113, 133, 0.12)',
            borderColor: 'rgba(251, 113, 133, 0.4)',
            color: 'var(--danger)',
          }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 1: FOG OF WAR MINDMAP */}
      {/* ========================================================================= */}
      {activeMode === 'fog-map' && (
        <div className="flex flex-col gap-5">
          {/* Lecture Selector & Progress Stats */}
          <div className="helios-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <label
                className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Target Classroom Lecture
              </label>
              <select
                value={selectedLectureId}
                onChange={(e) => setSelectedLectureId(Number(e.target.value))}
                className="w-full sm:w-80 px-3.5 py-2 rounded-xl text-xs sm:text-sm border outline-none"
                style={{
                  background: 'var(--bg-input)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {lectures.length ? (
                  lectures.map((l) => (
                    <option key={l.lecture_id} value={l.lecture_id}>
                      {l.filename} (Lecture #{l.lecture_id})
                    </option>
                  ))
                ) : (
                  <option value={1}>Physics Classroom Lecture (Demo)</option>
                )}
              </select>
            </div>

            {fogData && (
              <div className="flex items-center gap-5">
                <div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Progression Status
                  </div>
                  <div className="text-sm font-extrabold flex items-center gap-1.5 text-emerald-400">
                    <Trophy className="w-4 h-4" />
                    Unlocked {fogData.unlocked_milestone} of {fogData.total_milestones} Milestones
                  </div>
                </div>
                <div className="w-32 h-2.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (fogData.unlocked_milestone / Math.max(1, fogData.total_milestones)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {fogLoading ? (
            <div className="helios-card p-12 text-center flex flex-col items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-sky-400 mb-2" />
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Synthesizing professor slides and calculating Fog of War progression tree...
              </p>
            </div>
          ) : fogData?.milestones?.length ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {fogData.milestones.map((m) => {
                  const isLocked = m.is_locked
                  const isUnlocked = !isLocked
                  const isCurrentTarget = m.milestone_id === fogData.unlocked_milestone

                  return (
                    <div
                      key={m.milestone_id}
                      className="relative rounded-2xl border overflow-hidden p-5 flex flex-col justify-between transition-all"
                      style={{
                        background: isLocked ? 'var(--bg-card)' : 'var(--bg-card-elevated)',
                        borderColor: isCurrentTarget
                          ? 'var(--accent)'
                          : isUnlocked
                          ? 'rgba(52, 211, 153, 0.4)'
                          : 'var(--border-subtle)',
                        boxShadow: isCurrentTarget ? '0 0 20px var(--accent-soft)' : 'none',
                      }}
                    >
                      {/* Top Header */}
                      <div className="flex items-center justify-between mb-3">
                        <span
                          className="font-mono-code text-[11px] px-2 py-0.5 rounded font-bold"
                          style={{
                            background: isLocked ? 'var(--bg-app)' : 'var(--accent-soft)',
                            color: isLocked ? 'var(--text-muted)' : 'var(--accent-bright)',
                          }}
                        >
                          Milestone #{m.milestone_id}
                        </span>

                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            background: isLocked ? 'rgba(148, 163, 184, 0.12)' : 'var(--emerald-soft)',
                            color: isLocked ? 'var(--text-muted)' : 'var(--emerald)',
                          }}
                        >
                          {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          {isLocked ? 'Fog of War' : 'Revealed'}
                        </span>
                      </div>

                      {/* Content or Fog of War Mask */}
                      {isLocked ? (
                        <div className="my-auto py-8 text-center flex flex-col items-center justify-center">
                          <div className="w-14 h-14 rounded-full bg-slate-900/90 border border-slate-700/80 flex items-center justify-center mb-3 text-slate-400">
                            <Cloud className="w-7 h-7 animate-pulse text-sky-400/80" />
                          </div>
                          <h3 className="text-sm font-bold text-slate-300 m-0">Topic Cloaked in Fog</h3>
                          <p className="text-xs text-slate-400 max-w-xs mt-1.5 leading-relaxed">
                            Pass previous milestone quiz with ≥ 66% score to dispel the fog and reveal the
                            professor's actual slide and equations.
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {/* Slide thumbnail */}
                          {m.slide_image_url && (
                            <div className="aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-800 relative">
                              <img
                                src={m.slide_image_url}
                                alt={m.topic}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none'
                                }}
                              />
                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-black/80 text-emerald-400">
                                Timestamp: {Math.floor(m.timestamp / 60)}:
                                {String(Math.floor(m.timestamp % 60)).padStart(2, '0')}
                              </span>
                            </div>
                          )}

                          <div>
                            <h3 className="text-sm font-extrabold m-0" style={{ color: 'var(--text-primary)' }}>
                              {m.topic}
                            </h3>
                            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                              {m.summary}
                            </p>
                          </div>

                          {m.equations && (
                            <div
                              className="p-2 rounded-lg border text-[11px] font-mono text-emerald-400"
                              style={{
                                background: 'var(--bg-app)',
                                borderColor: 'var(--border-subtle)',
                              }}
                            >
                              <strong>Formulas:</strong> {m.equations}
                            </div>
                          )}

                          {/* Challenge button */}
                          <button
                            type="button"
                            onClick={() => handleStartChallenge(m)}
                            className="w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer mt-2"
                            style={{
                              background: isCurrentTarget ? 'var(--accent)' : 'var(--bg-card)',
                              color: isCurrentTarget ? 'var(--accent-text)' : 'var(--text-primary)',
                              borderColor: 'var(--border-strong)',
                              borderWidth: '1px',
                            }}
                          >
                            <Flame className="w-4 h-4 text-amber-400" />
                            {isCurrentTarget ? '⚔️ Take Mastery Quiz to Advance' : 'Practice Milestone Quiz'}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* ACTIVE CHALLENGE MODAL */}
              {activeChallenge && (
                <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                  <div
                    className="helios-card max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto flex flex-col gap-4 border"
                    style={{ borderColor: 'var(--accent-border)' }}
                  >
                    <div className="flex items-center justify-between border-b pb-3">
                      <div>
                        <span className="font-mono-code text-[11px] px-2 py-0.5 rounded text-emerald-400 bg-emerald-950/40">
                          Milestone #{activeChallenge.milestone_id} Challenge
                        </span>
                        <h2 className="text-base font-extrabold m-0 mt-1">{activeChallenge.topic}</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveChallenge(null)}
                        className="text-slate-400 hover:text-white p-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    {challengeResult && (
                      <div
                        className="p-4 rounded-xl border flex flex-col gap-1 text-sm font-semibold"
                        style={{
                          background: challengeResult.passed
                            ? 'var(--emerald-soft)'
                            : 'rgba(251, 113, 133, 0.15)',
                          borderColor: challengeResult.passed
                            ? 'rgba(52, 211, 153, 0.4)'
                            : 'rgba(251, 113, 133, 0.4)',
                          color: challengeResult.passed ? 'var(--emerald)' : 'var(--danger)',
                        }}
                      >
                        <div className="flex items-center gap-2 text-base font-bold">
                          {challengeResult.passed ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <XCircle className="w-5 h-5" />
                          )}
                          Score: {challengeResult.score_pct}%{' '}
                          {challengeResult.passed ? '— MASTERY ACHIEVED!' : '— INSUFFICIENT SCORE'}
                        </div>
                        <p className="text-xs font-normal m-0">{challengeResult.message}</p>
                      </div>
                    )}

                    <div className="flex flex-col gap-4">
                      {activeChallenge.questions.map((q, qIdx) => {
                        const picked = challengeAnswers[String(qIdx)]
                        return (
                          <div
                            key={qIdx}
                            className="p-4 rounded-xl border"
                            style={{
                              background: 'var(--bg-card-elevated)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <p className="text-xs sm:text-sm font-bold m-0 mb-3">
                              <span className="text-sky-400 mr-2">Q{qIdx + 1}.</span>
                              {q.question}
                            </p>
                            <div className="grid grid-cols-1 gap-2">
                              {Object.entries(q.options || {}).map(([optKey, optVal]) => {
                                const isPicked = picked === optKey
                                return (
                                  <button
                                    key={optKey}
                                    type="button"
                                    onClick={() => handleAnswerChallenge(qIdx, optKey)}
                                    className="p-2.5 rounded-lg border text-left text-xs flex items-center justify-between cursor-pointer transition-all"
                                    style={{
                                      background: isPicked ? 'var(--accent-soft)' : 'var(--bg-card)',
                                      borderColor: isPicked ? 'var(--accent)' : 'var(--border-subtle)',
                                      color: isPicked ? 'var(--accent-bright)' : 'var(--text-primary)',
                                    }}
                                  >
                                    <span>
                                      <strong className="font-mono-code mr-1.5">{optKey}.</strong>
                                      {optVal}
                                    </span>
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-3 border-t">
                      <button
                        type="button"
                        onClick={() => setActiveChallenge(null)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer border"
                        style={{
                          background: 'var(--bg-card)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        disabled={
                          submittingChallenge ||
                          Object.keys(challengeAnswers).length < activeChallenge.questions.length
                        }
                        onClick={handleSubmitChallenge}
                        className="helios-btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {submittingChallenge ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        Submit Milestone Challenge
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="helios-card p-10 text-center">
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                No milestones found. Transcribe this lecture in Lecture Sync first to generate the Fog of War Mindmap.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 2: STANDARD PRACTICE QUIZ BANK */}
      {/* ========================================================================= */}
      {activeMode === 'quiz-bank' && (
        <div className="flex flex-col gap-5">
          {/* Config Bar */}
          <div className="helios-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
            <div>
              <label
                className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Document
              </label>
              <select
                value={docId}
                onChange={(e) => setSelectedDocId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl text-xs sm:text-sm border outline-none"
                style={{
                  background: 'var(--bg-input)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {documents.map((d) => (
                  <option key={d.document_id} value={d.document_id}>
                    {d.filename} ({d.pages || 1} pgs)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Quiz Type
              </label>
              <div
                className="p-1 rounded-xl border flex"
                style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                {[
                  { id: 'mcq', label: 'MCQ' },
                  { id: 'true_false', label: 'T/F' },
                  { id: 'flashcard', label: 'Cards' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setQuizType(t.id)}
                    className="flex-1 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer"
                    style={{
                      background: quizType === t.id ? 'var(--accent)' : 'transparent',
                      color: quizType === t.id ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Difficulty
              </label>
              <div
                className="p-1 rounded-xl border flex"
                style={{ background: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                {['easy', 'medium', 'hard'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className="flex-1 py-1 text-xs font-semibold capitalize rounded-lg transition-all cursor-pointer"
                    style={{
                      background: difficulty === d ? 'var(--accent)' : 'transparent',
                      color: difficulty === d ? 'var(--accent-text)' : 'var(--text-secondary)',
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Questions: {count}
              </label>
              <input
                type="range"
                min="1"
                max="10"
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full accent-pink-400 cursor-pointer"
              />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGenerate}
              className="helios-btn-primary w-full py-2.5 rounded-xl text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? 'Generating...' : 'Generate Practice'}
            </button>
          </div>

          {/* Flashcard / MCQ Question Player */}
          {quiz && quizType === 'flashcard' && (
            <div className="helios-card p-6 flex flex-col items-center">
              <div className="w-full max-w-md aspect-[16/10] perspective-1000 cursor-pointer" onClick={() => setFlipped(!flipped)}>
                <div
                  className="w-full h-full rounded-2xl border p-6 flex flex-col justify-between transition-transform duration-500"
                  style={{
                    background: 'var(--bg-card-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <span className="font-mono-code text-xs text-sky-400">Card {cardIndex + 1} of {quiz.questions.length}</span>
                  <div className="text-center my-auto">
                    <h3 className="text-base sm:text-lg font-bold">
                      {flipped ? quiz.questions[cardIndex]?.correct_answer : quiz.questions[cardIndex]?.question}
                    </h3>
                    <p className="text-xs text-slate-400 mt-2">
                      {flipped ? quiz.questions[cardIndex]?.explanation : 'Click to flip and reveal explanation'}
                    </p>
                  </div>
                  <span className="text-[10px] text-slate-500 text-center">Flip to reveal definition</span>
                </div>
              </div>

              <div className="flex items-center gap-4 mt-4">
                <button
                  type="button"
                  disabled={cardIndex === 0}
                  onClick={() => { setCardIndex(cardIndex - 1); setFlipped(false) }}
                  className="p-2 rounded-xl border cursor-pointer disabled:opacity-40"
                  style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono">{cardIndex + 1} / {quiz.questions.length}</span>
                <button
                  type="button"
                  disabled={cardIndex === quiz.questions.length - 1}
                  onClick={() => { setCardIndex(cardIndex + 1); setFlipped(false) }}
                  className="p-2 rounded-xl border cursor-pointer disabled:opacity-40"
                  style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {quiz && quizType !== 'flashcard' && (
            <div className="flex flex-col gap-4">
              {quiz.questions.map((q, qIdx) => {
                const picked = answers[qIdx]
                const isCorrect = picked === q.correct_answer
                return (
                  <div
                    key={qIdx}
                    className="helios-card p-5"
                  >
                    <p className="text-sm font-bold m-0 mb-3">
                      <span className="text-sky-400 mr-2">Q{qIdx + 1}.</span>
                      {q.question}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {Object.entries(q.options || {}).map(([key, label]) => {
                        const isPicked = picked === key
                        const isAnswer = q.correct_answer === key
                        let bg = 'var(--bg-card-elevated)'
                        let border = 'var(--border-subtle)'
                        let textCol = 'var(--text-primary)'

                        if (picked) {
                          if (isAnswer) {
                            bg = 'var(--emerald-soft)'
                            border = 'rgba(52, 211, 153, 0.55)'
                            textCol = 'var(--emerald)'
                          } else if (isPicked && !isAnswer) {
                            bg = 'rgba(251, 113, 133, 0.14)'
                            border = 'rgba(251, 113, 133, 0.5)'
                            textCol = 'var(--danger)'
                          }
                        }

                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={Boolean(picked)}
                            onClick={() => selectAnswer(qIdx, key)}
                            className="p-3 rounded-xl border text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-all cursor-pointer"
                            style={{ background: bg, borderColor: border, color: textCol }}
                          >
                            <span>
                              <strong className="font-mono-code mr-2">{key}.</strong>
                              {label}
                            </span>
                            {picked && isAnswer && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                            {picked && isPicked && !isAnswer && <XCircle className="w-4 h-4 shrink-0" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
