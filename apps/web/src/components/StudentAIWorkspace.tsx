'use client';

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  Bot,
  CalendarDays,
  Camera,
  CheckCircle2,
  Compass,
  Copy,
  FileCheck,
  HeartHandshake,
  HelpCircle,
  Lightbulb,
  RefreshCw,
  Send,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import type {
  DoubtSolverMode,
  PracticeQuizDifficulty,
  StudentAIOverview,
  StudentCareerGuideResponse,
  StudentDoubtSolverResponse,
  StudentHomeworkReviewResponse,
  StudentPracticeQuizResponse,
  StudentProgressDigestResponse,
  StudentRevisionPlanResponse,
  StudentWellbeingCheckinResponse,
  TeachingLanguage,
  WellbeingMood,
} from '@krypton/types';
import {
  askDoubtSolver,
  createRevisionPlan,
  fetchCareerGuide,
  fetchProgressDigest,
  fetchStudentAIOverview,
  generatePracticeQuiz,
  reviewHomeworkDraft,
  sendWellbeingCheckin,
} from '@/lib/student-ai-client';
import { dateLabel, messageFor } from '@/lib/workspace';
import { EmptyState, PageHeading, Panel, StatCard, StatusPill } from './WorkspaceUI';
import { Button } from './ui';

type TabKey = 'doubt' | 'practice' | 'homework' | 'revision' | 'career' | 'digest' | 'wellbeing';

const TABS: { key: TabKey; label: string; icon: typeof Sparkles }[] = [
  { key: 'doubt', label: 'Doubt Solver', icon: Bot },
  { key: 'practice', label: 'Practice Quiz', icon: Zap },
  { key: 'homework', label: 'Homework Check', icon: FileCheck },
  { key: 'revision', label: 'Revision & Flashcards', icon: CalendarDays },
  { key: 'career', label: 'Career & NEP Guide', icon: Compass },
  { key: 'digest', label: 'Progress Digest', icon: BookOpen },
  { key: 'wellbeing', label: 'Study Support', icon: HeartHandshake },
];

export function StudentAIWorkspace({ studentId }: { studentId?: string }) {
  const [tab, setTab] = useState<TabKey>('doubt');
  const [language, setLanguage] = useState<TeachingLanguage>('English');
  const [overview, setOverview] = useState<StudentAIOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // 1. Doubt solver state
  const [doubtSubject, setDoubtSubject] = useState('');
  const [doubtChapter, setDoubtChapter] = useState('');
  const [doubtMode, setDoubtMode] = useState<DoubtSolverMode>('SOCRATIC_HINT');
  const [doubtQuestion, setDoubtQuestion] = useState('');
  const [doubtHistory, setDoubtHistory] = useState<{ role: 'student' | 'buddy'; text: string }[]>([]);
  const [doubtReply, setDoubtReply] = useState<StudentDoubtSolverResponse | null>(null);

  // 2. Weak topics & Practice quiz state
  const [quizSubject, setQuizSubject] = useState('');
  const [quizTopic, setQuizTopic] = useState('');
  const [quizDifficulty, setQuizDifficulty] = useState<PracticeQuizDifficulty>('STANDARD');
  const [quizCount, setQuizCount] = useState(5);
  const [practiceQuiz, setPracticeQuiz] = useState<StudentPracticeQuizResponse | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // 3. Homework check state
  const [assignmentId, setAssignmentId] = useState('');
  const [hwSubject, setHwSubject] = useState('');
  const [hwTitle, setHwTitle] = useState('');
  const [draftText, setDraftText] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [imageMimeType, setImageMimeType] = useState<'image/jpeg' | 'image/png' | 'image/webp' | ''>('');
  const [imageName, setImageName] = useState('');
  const [hwReview, setHwReview] = useState<StudentHomeworkReviewResponse | null>(null);

  // 4. Revision plan & flashcards state
  const [daysAhead, setDaysAhead] = useState(7);
  const [dailyMinutes, setDailyMinutes] = useState(60);
  const [focusSubjects, setFocusSubjects] = useState<string[]>([]);
  const [revisionPlan, setRevisionPlan] = useState<StudentRevisionPlanResponse | null>(null);
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});

  // 5. Career guide state
  const [interests, setInterests] = useState('');
  const [targetGoal, setTargetGoal] = useState('');
  const [careerGuide, setCareerGuide] = useState<StudentCareerGuideResponse | null>(null);

  // 6. Progress digest state
  const [digest, setDigest] = useState<StudentProgressDigestResponse | null>(null);

  // 7. Wellbeing & support state
  const [mood, setMood] = useState<WellbeingMood>('OKAY');
  const [stressLevel, setStressLevel] = useState(2);
  const [wellbeingNote, setWellbeingNote] = useState('');
  const [requestCounselorFollowup, setRequestCounselorFollowup] = useState(false);
  const [mentorTeacherId, setMentorTeacherId] = useState('');
  const [wellbeingReply, setWellbeingReply] = useState<StudentWellbeingCheckinResponse | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchStudentAIOverview(studentId);
      setOverview(data);
      const firstSubj = data.weakTopics[0]?.subject || data.subjects[0] || 'Mathematics';
      setDoubtSubject(cur => cur || firstSubj);
      setQuizSubject(cur => cur || firstSubj);
      setQuizTopic(cur => cur || data.weakTopics[0]?.weakestArea || 'Core Concepts');
      setHwSubject(cur => cur || firstSubj);
      setFocusSubjects(cur => (cur.length ? cur : data.subjects.slice(0, 3)));
      setMentorTeacherId(cur => cur || data.teachers[0]?.id || '');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleDoubtSubmit(e: FormEvent, promptOverride?: string) {
    e.preventDefault();
    const q = (promptOverride ?? doubtQuestion).trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await askDoubtSolver({
        studentId,
        question: q,
        subject: doubtSubject || undefined,
        chapter: doubtChapter.trim() || undefined,
        language,
        mode: doubtMode,
        history: doubtHistory.slice(-4),
      });
      setDoubtReply(res);
      setDoubtHistory(prev => [...prev.slice(-4), { role: 'student', text: q }, { role: 'buddy', text: res.answerSummary }]);
      if (!promptOverride) setDoubtQuestion('');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateQuiz(e?: FormEvent, overrideSubject?: string, overrideTopic?: string) {
    e?.preventDefault();
    if (busy) return;
    const subject = overrideSubject || quizSubject || 'General Studies';
    const topic = (overrideTopic || quizTopic || 'Core Concepts').trim();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await generatePracticeQuiz({
        studentId,
        subject,
        topic,
        difficulty: quizDifficulty,
        questionCount: quizCount,
        language,
      });
      setPracticeQuiz(res);
      setSelectedAnswers({});
      setQuizSubmitted(false);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a JPEG, PNG, or WebP notebook image.');
      return;
    }
    if (file.size > 1_400_000) {
      setError('Image size must be under 1.4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageBase64(String(reader.result || ''));
      setImageMimeType(file.type as 'image/jpeg' | 'image/png' | 'image/webp');
      setImageName(file.name);
      setError('');
    };
    reader.readAsDataURL(file);
  }

  async function handleHomeworkReview(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await reviewHomeworkDraft({
        studentId,
        assignmentId: assignmentId || undefined,
        subject: hwSubject || undefined,
        assignmentTitle: hwTitle.trim() || undefined,
        draftText: draftText.trim() || undefined,
        imageBase64: imageBase64 || undefined,
        imageMimeType: imageMimeType || undefined,
        language,
      });
      setHwReview(res);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevisionPlan(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await createRevisionPlan({
        studentId,
        daysAhead,
        dailyMinutes,
        focusSubjects: focusSubjects.length ? focusSubjects : undefined,
        language,
      });
      setRevisionPlan(res);
      setFlippedCards({});
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCareerGuide(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetchCareerGuide({
        studentId,
        interests: interests.trim() || undefined,
        targetGoal: targetGoal.trim() || undefined,
        language,
      });
      setCareerGuide(res);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleProgressDigest() {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetchProgressDigest({ studentId, language });
      setDigest(res);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleWellbeingSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await sendWellbeingCheckin({
        studentId,
        stressLevel,
        mood,
        note: wellbeingNote.trim() || undefined,
        requestCounselorFollowup,
        teacherId: requestCounselorFollowup && mentorTeacherId ? mentorTeacherId : undefined,
        language,
      });
      setWellbeingReply(res);
      if (res.ticketId) {
        setNotice('Support check-in sent to your school mentor / counselor.');
      }
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const quizScore = practiceQuiz
    ? practiceQuiz.questions.filter(q => selectedAnswers[q.id] === q.correctAnswer).length
    : 0;

  return (
    <div className="content-stack">
      <PageHeading
        eyebrow="FREE AI LEARNING COMPANION"
        title="AI Study Buddy"
        description={
          overview
            ? `Active engine: ${overview.aiStatus.provider} (${overview.aiStatus.model}) · Zero paid API required.`
            : 'Multilingual Socratic tutor, weak-topic practice, homework checker, revision planner & career guide.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="ai-language" className="sr-only">Language</label>
            <select
              id="ai-language"
              className="rounded-lg border px-3 py-1.5 text-sm"
              value={language}
              onChange={e => setLanguage(e.target.value as TeachingLanguage)}
            >
              <option value="English">English</option>
              <option value="Malayalam">Malayalam (മലയാളം)</option>
              <option value="Hindi">Hindi (हिंदी)</option>
            </select>
            <Button size="sm" variant="outline" leftIcon={<RefreshCw size={15} />} onClick={() => void loadOverview()} disabled={loading}>
              Refresh
            </Button>
          </div>
        }
      />

      {error && <div className="state-box" role="alert">{error}</div>}
      {notice && <div className="state-box success" role="status">{notice}</div>}

      {loading && !overview ? (
        <div className="skeleton h-48" aria-busy="true" aria-label="Loading AI companion context" />
      ) : overview && (
        <>
          <div className="metric-grid">
            <StatCard label="Student" value={overview.student.name} note={overview.student.className} icon={Sparkles} />
            <StatCard label="Overall Average" value={overview.student.overallAverage !== null ? `${overview.student.overallAverage}%` : '—'} note="Published exams" icon={Target} />
            <StatCard label="Attendance" value={`${overview.student.attendanceRate}%`} note="Last 90 recorded days" icon={CheckCircle2} />
            <StatCard label="Pending Tasks" value={overview.student.pendingAssignmentsCount} note="Open homework items" icon={BookOpen} />
          </div>

          <div className="section-tabs flex flex-wrap gap-2" role="tablist" aria-label="AI Study Buddy tools">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={tab === key ? 'selected flex items-center gap-1.5' : 'flex items-center gap-1.5'}
                onClick={() => setTab(key)}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>

          {tab === 'doubt' && (
            <div className="content-stack">
              <Panel title="24x7 Socratic Doubt Solver" subtitle="Step-by-step guided thinking in English, Malayalam, or Hindi">
                <form className="panel-body space-y-4" onSubmit={e => void handleDoubtSubmit(e)}>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="doubt-subject">Subject</label>
                      <select id="doubt-subject" value={doubtSubject} onChange={e => setDoubtSubject(e.target.value)}>
                        {overview.subjects.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="doubt-chapter">Chapter / Topic (optional)</label>
                      <input id="doubt-chapter" value={doubtChapter} onChange={e => setDoubtChapter(e.target.value)} placeholder="e.g. Photosynthesis, Quadratic Equations" />
                    </div>
                    <div className="field">
                      <label htmlFor="doubt-mode">Tutor Mode</label>
                      <select id="doubt-mode" value={doubtMode} onChange={e => setDoubtMode(e.target.value as DoubtSolverMode)}>
                        <option value="SOCRATIC_HINT">Socratic Hint (Learn step-by-step)</option>
                        <option value="EXPLAIN_CONCEPT">Concept Explainer (Clear breakdown)</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="doubt-question">Ask your doubt</label>
                    <textarea
                      id="doubt-question"
                      rows={3}
                      required
                      maxLength={1500}
                      value={doubtQuestion}
                      onChange={e => setDoubtQuestion(e.target.value)}
                      placeholder="Ask any concept doubt or paste a tricky question you want help understanding..."
                    />
                  </div>
                  <Button type="submit" isLoading={busy} disabled={!doubtQuestion.trim()} leftIcon={<Send size={15} />}>
                    Ask Study Buddy
                  </Button>
                </form>
              </Panel>

              {doubtReply && (
                <Panel title="Tutor Guidance" subtitle={`Generated via ${doubtReply.provider} · ${doubtReply.language}`}>
                  <div className="panel-body space-y-4">
                    <p className="text-sm leading-relaxed">{doubtReply.answerSummary}</p>
                    <div>
                      <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-2"><Lightbulb size={15} /> Step-by-Step Hints</h3>
                      <ol className="list-decimal pl-5 space-y-1 text-sm">
                        {doubtReply.socraticHints.map((hint, idx) => <li key={idx}>{hint}</li>)}
                      </ol>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold mb-2">Key Concepts to Remember</h3>
                      <ul className="list-disc pl-5 space-y-1 text-sm">
                        {doubtReply.keyConceptBullets.map((b, idx) => <li key={idx}>{b}</li>)}
                      </ul>
                    </div>
                    <div className="state-box">
                      <strong className="flex items-center gap-1.5 text-sm"><HelpCircle size={15} /> Check your understanding</strong>
                      <p className="text-sm mt-1">{doubtReply.checkUnderstandingQuestion}</p>
                    </div>
                    {doubtReply.relatedMaterials.length > 0 && (
                      <div>
                        <h3 className="text-sm font-semibold mb-1">Related Class Resources</h3>
                        <ul className="space-y-1 text-sm">
                          {doubtReply.relatedMaterials.map(m => (
                            <li key={m.id}><a className="underline" href={m.url} target="_blank" rel="noopener noreferrer">{m.title}</a></li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {doubtReply.followUpPrompts.map((prompt, idx) => (
                        <Button key={idx} size="sm" variant="outline" disabled={busy} onClick={() => void handleDoubtSubmit({ preventDefault() {} } as FormEvent, prompt)}>
                          {prompt}
                        </Button>
                      ))}
                    </div>
                  </div>
                </Panel>
              )}
            </div>
          )}

          {tab === 'practice' && (
            <div className="content-stack">
              <Panel title="Weak-Topic Radar" subtitle="Detected automatically from your published exam marks">
                <div className="panel-body">
                  {overview.weakTopics.length ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Subject</th>
                            <th scope="col">Average</th>
                            <th scope="col">Status</th>
                            <th scope="col">Focus Area</th>
                            <th scope="col">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {overview.weakTopics.map(t => (
                            <tr key={t.subject}>
                              <td>{t.subject}</td>
                              <td>{t.averagePercentage !== null ? `${t.averagePercentage}%` : '—'}</td>
                              <td><StatusPill value={t.status === 'NEEDS_FOCUS' ? 'PENDING' : t.status === 'BUILDING' ? 'IN_PROGRESS' : 'APPROVED'} /></td>
                              <td>{t.weakestArea}</td>
                              <td>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => {
                                    setQuizSubject(t.subject);
                                    setQuizTopic(t.weakestArea);
                                    void handleGenerateQuiz(undefined, t.subject, t.weakestArea);
                                  }}
                                >
                                  Practice Now
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyState title="No exam scores analyzed yet" description="Choose any subject and topic below to generate a self-practice quiz." />
                  )}
                </div>
              </Panel>

              <Panel title="Custom Practice Quiz Generator" subtitle="Interactive self-check MCQs with instant explanations">
                <form className="panel-body space-y-4" onSubmit={e => void handleGenerateQuiz(e)}>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="quiz-subj">Subject</label>
                      <select id="quiz-subj" value={quizSubject} onChange={e => setQuizSubject(e.target.value)}>
                        {overview.subjects.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="quiz-topic">Chapter / Topic</label>
                      <input id="quiz-topic" required value={quizTopic} onChange={e => setQuizTopic(e.target.value)} placeholder="e.g. Fractions, Optics" />
                    </div>
                    <div className="field">
                      <label htmlFor="quiz-diff">Difficulty</label>
                      <select id="quiz-diff" value={quizDifficulty} onChange={e => setQuizDifficulty(e.target.value as PracticeQuizDifficulty)}>
                        <option value="FOUNDATION">Foundation</option>
                        <option value="STANDARD">Standard</option>
                        <option value="CHALLENGE">Challenge</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="quiz-count">Questions</label>
                      <select id="quiz-count" value={quizCount} onChange={e => setQuizCount(Number(e.target.value))}>
                        <option value={3}>3 Questions</option>
                        <option value={5}>5 Questions</option>
                        <option value={8}>8 Questions</option>
                        <option value={10}>10 Questions</option>
                      </select>
                    </div>
                  </div>
                  <Button type="submit" isLoading={busy} leftIcon={<Zap size={15} />}>Generate Practice Quiz</Button>
                </form>
              </Panel>

              {practiceQuiz && (
                <Panel
                  title={practiceQuiz.title}
                  subtitle={quizSubmitted ? `Score: ${quizScore} / ${practiceQuiz.questions.length}` : `${practiceQuiz.questions.length} interactive questions · ${practiceQuiz.provider}`}
                >
                  <div className="panel-body space-y-5">
                    {practiceQuiz.questions.map((q, idx) => {
                      const chosen = selectedAnswers[q.id];
                      const correct = chosen === q.correctAnswer;
                      return (
                        <fieldset key={q.id} className="panel p-4 space-y-2">
                          <legend className="font-semibold text-sm px-1">{idx + 1}. {q.question}</legend>
                          <div className="space-y-1.5">
                            {q.options.map(opt => (
                              <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer">
                                <input
                                  type="radio"
                                  name={`pq-${q.id}`}
                                  disabled={quizSubmitted}
                                  checked={chosen === opt}
                                  onChange={() => setSelectedAnswers(prev => ({ ...prev, [q.id]: opt }))}
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                          {quizSubmitted && (
                            <div className={correct ? 'state-box success text-sm' : 'state-box text-sm'}>
                              <strong>{correct ? 'Correct!' : `Answer: ${q.correctAnswer}`}</strong>
                              <p className="mt-1">{q.explanation}</p>
                            </div>
                          )}
                        </fieldset>
                      );
                    })}
                    {!quizSubmitted ? (
                      <Button onClick={() => setQuizSubmitted(true)} disabled={Object.keys(selectedAnswers).length === 0}>
                        Check My Answers
                      </Button>
                    ) : (
                      <Button variant="outline" onClick={() => void handleGenerateQuiz()}>Try Another Set</Button>
                    )}
                  </div>
                </Panel>
              )}
            </div>
          )}

          {tab === 'homework' && (
            <div className="content-stack">
              <Panel title="Homework Draft & Notebook Photo Review" subtitle="Pre-submission AI clarity check (Gemini Free Vision supported when configured)">
                <form className="panel-body space-y-4" onSubmit={e => void handleHomeworkReview(e)}>
                  <div className="form-grid">
                    {overview.pendingAssignments.length > 0 && (
                      <div className="field">
                        <label htmlFor="hw-assignment">Pending Assignment (optional)</label>
                        <select
                          id="hw-assignment"
                          value={assignmentId}
                          onChange={e => {
                            const id = e.target.value;
                            setAssignmentId(id);
                            const found = overview.pendingAssignments.find(a => a.id === id);
                            if (found) {
                              setHwSubject(found.subject);
                              setHwTitle(found.title);
                            }
                          }}
                        >
                          <option value="">Custom homework draft</option>
                          {overview.pendingAssignments.map(a => (
                            <option key={a.id} value={a.id}>{a.subject}: {a.title} (Due {dateLabel(a.dueDate)})</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="field">
                      <label htmlFor="hw-subj">Subject</label>
                      <select id="hw-subj" value={hwSubject} onChange={e => setHwSubject(e.target.value)}>
                        {overview.subjects.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="hw-title">Homework Title</label>
                      <input id="hw-title" value={hwTitle} onChange={e => setHwTitle(e.target.value)} placeholder="e.g. Chapter 4 Lab Report" />
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="hw-draft">Paste your draft answer</label>
                    <textarea
                      id="hw-draft"
                      rows={6}
                      maxLength={8000}
                      value={draftText}
                      onChange={e => setDraftText(e.target.value)}
                      placeholder="Write or paste your homework answer here before submitting to your teacher..."
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="hw-photo" className="flex items-center gap-1.5"><Camera size={15} /> Attach Notebook Photo (optional, max 1.4 MB)</label>
                    <input id="hw-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} />
                    {imageName && <p className="muted text-xs mt-1">Attached: {imageName}</p>}
                  </div>

                  <Button type="submit" isLoading={busy} disabled={!draftText.trim() && !imageBase64} leftIcon={<FileCheck size={15} />}>
                    Check My Homework
                  </Button>
                </form>
              </Panel>

              {hwReview && (
                <Panel title={`${hwReview.assignmentTitle} · Readiness ${hwReview.readinessScore}%`} subtitle={`Reviewed by ${hwReview.provider}${hwReview.usedVisionAnalysis ? ' (Vision OCR active)' : ''}`}>
                  <div className="panel-body space-y-4 text-sm">
                    <div>
                      <h3 className="font-semibold mb-1">Strengths</h3>
                      <ul className="list-disc pl-5 space-y-1">{hwReview.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                    </div>
                    <div>
                      <h3 className="font-semibold mb-1">What to Improve Before Submitting</h3>
                      <ul className="list-disc pl-5 space-y-1">{hwReview.missingOrUnclear.map((s, i) => <li key={i}>{s}</li>)}</ul>
                    </div>
                    <div>
                      <h3 className="font-semibold mb-1">Next Steps</h3>
                      <ol className="list-decimal pl-5 space-y-1">{hwReview.stepByStepSuggestions.map((s, i) => <li key={i}>{s}</li>)}</ol>
                    </div>
                    <p><strong>Clarity Notes:</strong> {hwReview.grammarAndClarityNotes}</p>
                  </div>
                </Panel>
              )}
            </div>
          )}

          {tab === 'revision' && (
            <div className="content-stack">
              <Panel title="Exam Revision Planner & Flashcards" subtitle="Auto-prioritizes upcoming exams and weaker subjects">
                <form className="panel-body space-y-4" onSubmit={e => void handleRevisionPlan(e)}>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="rev-days">Plan Horizon (Days)</label>
                      <input id="rev-days" type="number" min={3} max={14} value={daysAhead} onChange={e => setDaysAhead(Number(e.target.value))} />
                    </div>
                    <div className="field">
                      <label htmlFor="rev-mins">Study Time / Day (Minutes)</label>
                      <input id="rev-mins" type="number" min={20} max={240} step={10} value={dailyMinutes} onChange={e => setDailyMinutes(Number(e.target.value))} />
                    </div>
                  </div>
                  <div className="field">
                    <label>Focus Subjects</label>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {overview.subjects.map(subj => {
                        const active = focusSubjects.includes(subj);
                        return (
                          <button
                            key={subj}
                            type="button"
                            className={active ? 'pill cursor-pointer' : 'pill neutral cursor-pointer'}
                            onClick={() => setFocusSubjects(prev => active ? prev.filter(s => s !== subj) : [...prev, subj].slice(0, 6))}
                          >
                            {subj}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <Button type="submit" isLoading={busy} leftIcon={<CalendarDays size={15} />}>Build Study Plan & Flashcards</Button>
                </form>
              </Panel>

              {revisionPlan && (
                <>
                  <Panel title="Daily Revision Schedule" subtitle={revisionPlan.summary}>
                    <div className="panel-body space-y-3">
                      {revisionPlan.schedule.map(day => (
                        <div key={day.day} className="panel p-4">
                          <div className="flex items-center justify-between gap-2">
                            <strong>{day.day} · {day.focusSubject}</strong>
                            <span className="muted text-xs">{day.durationMinutes} mins</span>
                          </div>
                          <ul className="list-disc pl-5 mt-2 space-y-1 text-sm">
                            {day.tasks.map((t, i) => <li key={i}>{t}</li>)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </Panel>

                  <Panel title="Active-Recall Flashcards" subtitle="Click any card to flip between prompt and answer">
                    <div className="panel-body metric-grid">
                      {revisionPlan.flashcards.map(card => {
                        const flipped = Boolean(flippedCards[card.id]);
                        return (
                          <button
                            key={card.id}
                            type="button"
                            className="metric-card text-left cursor-pointer"
                            onClick={() => setFlippedCards(prev => ({ ...prev, [card.id]: !flipped }))}
                          >
                            <div className="metric-top">
                              <span>{card.subject}</span>
                              <span className="text-xs muted">{flipped ? 'Answer' : 'Tap to flip'}</span>
                            </div>
                            <p className="text-sm font-semibold mt-2">{flipped ? card.back : card.front}</p>
                            <p className="metric-foot mt-2">{card.tip}</p>
                          </button>
                        );
                      })}
                    </div>
                  </Panel>
                </>
              )}
            </div>
          )}

          {tab === 'career' && (
            <div className="content-stack">
              <Panel title="NEP 2020 Stream & Career Pathfinder" subtitle="Combines your marks, attendance, and Student Portfolio achievements">
                <form className="panel-body space-y-4" onSubmit={e => void handleCareerGuide(e)}>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="career-interests">Your Interests & Hobbies</label>
                      <input id="career-interests" value={interests} onChange={e => setInterests(e.target.value)} placeholder="e.g. coding, biology, sketching, public speaking" />
                    </div>
                    <div className="field">
                      <label htmlFor="career-goal">Dream Role or Goal (optional)</label>
                      <input id="career-goal" value={targetGoal} onChange={e => setTargetGoal(e.target.value)} placeholder="e.g. Software Engineer, Doctor, Designer" />
                    </div>
                  </div>
                  {overview.portfolioCategories.length > 0 && (
                    <p className="text-xs muted">Detected portfolio strengths: {overview.portfolioCategories.join(', ')}</p>
                  )}
                  <Button type="submit" isLoading={busy} leftIcon={<Compass size={15} />}>Explore Streams & Careers</Button>
                </form>
              </Panel>

              {careerGuide && (
                <Panel title="Recommended Pathways" subtitle={`Generated via ${careerGuide.provider}`}>
                  <div className="panel-body space-y-4">
                    <p className="text-sm">{careerGuide.overview}</p>
                    <div className="space-y-3">
                      {careerGuide.recommendedStreams.map(stream => (
                        <div key={stream.streamName} className="panel p-4 space-y-2 text-sm">
                          <h3 className="font-semibold text-base">{stream.streamName}</h3>
                          <p>{stream.fitReason}</p>
                          <p><strong>Suggested Subjects:</strong> {stream.suggestedSubjects.join(', ')}</p>
                          <p><strong>Career Paths:</strong> {stream.careerPaths.join(', ')}</p>
                        </div>
                      ))}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold mb-1">Next Skill Action Plan</h3>
                      <ol className="list-decimal pl-5 space-y-1 text-sm">{careerGuide.skillActionPlan.map((step, i) => <li key={i}>{step}</li>)}</ol>
                    </div>
                  </div>
                </Panel>
              )}
            </div>
          )}

          {tab === 'digest' && (
            <div className="content-stack">
              <Panel title="Weekly Learning Digest" subtitle="Simple summary and top 3 focus actions in your chosen language">
                <div className="panel-body space-y-4">
                  <Button onClick={() => void handleProgressDigest()} isLoading={busy} leftIcon={<BookOpen size={15} />}>
                    Generate {language} Progress Digest
                  </Button>
                  {digest && (
                    <div className="space-y-4 text-sm">
                      <div className="panel p-4 space-y-2">
                        <h3 className="font-semibold text-base">{digest.headline}</h3>
                        <p>{digest.digestBody}</p>
                        <ol className="list-decimal pl-5 space-y-1">
                          {digest.nextThreeFocusActions.map((a, i) => <li key={i}>{a}</li>)}
                        </ol>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<Copy size={14} />}
                        onClick={() => {
                          void navigator.clipboard?.writeText(digest.whatsAppReadyText);
                          setNotice('Copied WhatsApp digest to clipboard.');
                        }}
                      >
                        Copy Shareable Summary
                      </Button>
                    </div>
                  )}
                </div>
              </Panel>
            </div>
          )}

          {tab === 'wellbeing' && (
            <div className="content-stack">
              <Panel title="Study Check-In & Mentor Support" subtitle="Reflect on workload & optionally request a teacher or counselor follow-up">
                <form className="panel-body space-y-4" onSubmit={e => void handleWellbeingSubmit(e)}>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="wb-mood">How are you feeling about studies today?</label>
                      <select id="wb-mood" value={mood} onChange={e => setMood(e.target.value as WellbeingMood)}>
                        <option value="GREAT">Great & confident</option>
                        <option value="OKAY">Okay / steady</option>
                        <option value="TIRED">A bit tired</option>
                        <option value="STRESSED">Stressed about exams / homework</option>
                        <option value="OVERWHELMED">Overwhelmed — need support</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="wb-stress">Workload / Stress Level ({stressLevel} / 5)</label>
                      <input id="wb-stress" type="range" min={1} max={5} value={stressLevel} onChange={e => setStressLevel(Number(e.target.value))} />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="wb-note">Anything on your mind? (optional)</label>
                    <textarea id="wb-note" rows={3} maxLength={800} value={wellbeingNote} onChange={e => setWellbeingNote(e.target.value)} placeholder="Share what feels tough or what you need help organizing..." />
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <input type="checkbox" checked={requestCounselorFollowup} onChange={e => setRequestCounselorFollowup(e.target.checked)} />
                      Notify school teacher / counselor to schedule a support check-in
                    </label>
                    {requestCounselorFollowup && overview.teachers.length > 0 && (
                      <select className="rounded-lg border px-2 py-1 text-sm" value={mentorTeacherId} onChange={e => setMentorTeacherId(e.target.value)}>
                        {overview.teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    )}
                  </div>
                  <Button type="submit" isLoading={busy} leftIcon={<HeartHandshake size={15} />}>Submit Check-In</Button>
                </form>
              </Panel>

              {wellbeingReply && (
                <Panel title="Supportive Study Plan" subtitle={wellbeingReply.counselorRecommended ? 'Talking with a trusted teacher is encouraged' : 'Keep up your balanced routine'}>
                  <div className="panel-body space-y-3 text-sm">
                    <p>{wellbeingReply.supportiveMessage}</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {wellbeingReply.recommendedBreakPlan.map((tip, i) => <li key={i}>{tip}</li>)}
                    </ul>
                  </div>
                </Panel>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
