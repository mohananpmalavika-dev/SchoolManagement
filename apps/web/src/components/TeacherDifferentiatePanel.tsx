'use client';

import { useState, type FormEvent } from 'react';
import { Sparkles, Layers, Target } from 'lucide-react';
import type {
  DifferentiateMode,
  ReadingLevelBand,
  TeacherDifferentiateResponse,
  TeacherQuickToolMode,
  TeacherQuickToolResponse,
  TeachingLanguage,
} from '@krypton/types';
import { differentiateClassroomText, runTeacherQuickTool } from '@/lib/copilot-client';
import { messageFor } from '@/lib/workspace';
import { Panel } from './WorkspaceUI';
import { Button } from './ui';

export function TeacherDifferentiatePanel({ language }: { language: TeachingLanguage }) {
  const [diffMode, setDiffMode] = useState<DifferentiateMode>('LEVELER');
  const [targetLevel, setTargetLevel] = useState<ReadingLevelBand>('MIDDLE');
  const [diffSubject, setDiffSubject] = useState('Science');
  const [studentInterest, setStudentInterest] = useState('Cricket, Space Missions, Everyday Cooking');
  const [sourceText, setSourceText] = useState('');
  const [diffResult, setDiffResult] = useState<TeacherDifferentiateResponse | null>(null);

  const [quickMode, setQuickMode] = useState<TeacherQuickToolMode>('RUBRIC');
  const [quickSubject, setQuickSubject] = useState('Mathematics');
  const [quickTopic, setQuickTopic] = useState('Quadratic Equations');
  const [quickGrade, setQuickGrade] = useState('Class 10');
  const [quickResult, setQuickResult] = useState<TeacherQuickToolResponse | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleDifferentiate(e: FormEvent) {
    e.preventDefault();
    if (busy || sourceText.trim().length < 20) return;
    setBusy(true);
    setError('');
    try {
      const res = await differentiateClassroomText({
        mode: diffMode,
        targetLevel,
        subject: diffSubject.trim() || 'General Studies',
        sourceText: sourceText.trim(),
        studentInterest: diffMode === 'MAKE_RELEVANT' ? studentInterest.trim() : undefined,
        language,
      });
      setDiffResult(res);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickTool(e: FormEvent) {
    e.preventDefault();
    if (busy || !quickTopic.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await runTeacherQuickTool({
        mode: quickMode,
        subject: quickSubject.trim() || 'General Studies',
        topic: quickTopic.trim(),
        gradeLevel: quickGrade.trim() || 'School Class',
        language,
      });
      setQuickResult(res);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content-stack">
      {error && <div className="state-box" role="alert">{error}</div>}

      <Panel
        title="Classroom Text Differentiation (Leveler · Chunk Text · Make It Relevant!)"
        subtitle="Adapt textbook paragraphs for diverse readers, scaffold reading chunks, or hook lessons to student interests using free AI"
      >
        <form className="panel-body space-y-4" onSubmit={e => void handleDifferentiate(e)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="diff-mode">Differentiation Tool</label>
              <select id="diff-mode" value={diffMode} onChange={e => setDiffMode(e.target.value as DifferentiateMode)}>
                <option value="LEVELER">Reading Leveler (Adjust Complexity)</option>
                <option value="CHUNK_TEXT">Chunk Text (Break into Scaffolded Steps)</option>
                <option value="MAKE_RELEVANT">Make It Relevant! (Real-World Hooks)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="diff-level">Target Reading Band</label>
              <select id="diff-level" value={targetLevel} onChange={e => setTargetLevel(e.target.value as ReadingLevelBand)}>
                <option value="SIMPLIFIED">Simplified / Extra Support</option>
                <option value="PRIMARY">Primary (Classes 1–5)</option>
                <option value="MIDDLE">Middle School (Classes 6–8)</option>
                <option value="HIGH">High School (Classes 9–12)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="diff-subj">Subject</label>
              <input id="diff-subj" value={diffSubject} onChange={e => setDiffSubject(e.target.value)} />
            </div>
            {diffMode === 'MAKE_RELEVANT' && (
              <div className="field">
                <label htmlFor="diff-interest">Student Interests / Local Context</label>
                <input id="diff-interest" value={studentInterest} onChange={e => setStudentInterest(e.target.value)} />
              </div>
            )}
          </div>
          <div className="field">
            <label htmlFor="diff-source">Textbook Passage / Notes (min 20 chars)</label>
            <textarea
              id="diff-source"
              rows={4}
              required
              minLength={20}
              maxLength={12000}
              value={sourceText}
              onChange={e => setSourceText(e.target.value)}
              placeholder="Paste a NCERT/CBSE paragraph or worksheet explanation to level, chunk, or connect to everyday interests..."
            />
          </div>
          <Button type="submit" isLoading={busy} disabled={sourceText.trim().length < 20} leftIcon={<Layers size={15} />}>
            Generate Adapted Material
          </Button>
        </form>

        {diffResult && (
          <div className="panel-body border-t space-y-4 text-sm">
            <h3 className="font-semibold text-base">{diffResult.title}</h3>
            <div className="space-y-2">
              {diffResult.sections.map((sec, idx) => (
                <div key={idx} className="panel p-3">
                  <strong>{sec.heading}</strong>
                  <p className="mt-1">{sec.content}</p>
                  <p className="muted mt-1">Check question: {sec.checkQuestion}</p>
                </div>
              ))}
            </div>
            {diffResult.vocabularySupport.length > 0 && (
              <div>
                <strong>Key Vocabulary Support:</strong>
                <ul className="list-disc pl-5 mt-1 space-y-1">
                  {diffResult.vocabularySupport.map((v, idx) => (
                    <li key={idx}><strong>{v.term}:</strong> {v.simpleMeaning}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="state-box"><strong>Teacher Tip:</strong> {diffResult.teacherTip}</div>
          </div>
        )}
      </Panel>

      <Panel
        title="Quick Instructional Prep (Rubric Builder · Exit Ticket · Refresh Knowledge · IEP SMART Goals)"
        subtitle="Rapid classroom prep tools inspired by Khanmigo Teacher Copilot"
      >
        <form className="panel-body space-y-4" onSubmit={e => void handleQuickTool(e)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="qt-mode">Prep Tool</label>
              <select id="qt-mode" value={quickMode} onChange={e => setQuickMode(e.target.value as TeacherQuickToolMode)}>
                <option value="RUBRIC">NEP 2020 Grading Rubric Builder</option>
                <option value="EXIT_TICKET">5-Min Exit Ticket Generator</option>
                <option value="REFRESH_KNOWLEDGE">Refresh My Knowledge (Concept Briefing)</option>
                <option value="IEP_SMART_GOALS">IEP / Individualized SMART Goals</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="qt-subj">Subject</label>
              <input id="qt-subj" value={quickSubject} onChange={e => setQuickSubject(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="qt-topic">Chapter / Skill Topic</label>
              <input id="qt-topic" required value={quickTopic} onChange={e => setQuickTopic(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="qt-grade">Class / Grade Band</label>
              <input id="qt-grade" value={quickGrade} onChange={e => setQuickGrade(e.target.value)} />
            </div>
          </div>
          <Button type="submit" isLoading={busy} disabled={!quickTopic.trim()} leftIcon={<Sparkles size={15} />}>
            Generate Prep Resource
          </Button>
        </form>

        {quickResult && (
          <div className="panel-body border-t space-y-4 text-sm">
            <div>
              <h3 className="font-semibold text-base flex items-center gap-1.5"><Target size={16} /> {quickResult.title}</h3>
              <p className="muted mt-1">{quickResult.summary}</p>
            </div>
            {quickResult.rubricRows && quickResult.rubricRows.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Criterion</th>
                      <th scope="col">Exceeding</th>
                      <th scope="col">Meeting</th>
                      <th scope="col">Approaching</th>
                      <th scope="col">Developing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quickResult.rubricRows.map((row, idx) => (
                      <tr key={idx}>
                        <td><strong>{row.criterion}</strong></td>
                        <td>{row.exceeding}</td>
                        <td>{row.meeting}</td>
                        <td>{row.approaching}</td>
                        <td>{row.developing}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <div className="space-y-2">
              {quickResult.items.map((item, idx) => (
                <div key={idx} className="panel p-3">
                  <strong>{item.label}</strong>
                  <p className="mt-1">{item.detail}</p>
                  {item.answerOrMetric && <p className="muted text-xs mt-1">{item.answerOrMetric}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
