'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookOpen,
  History,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  ParentAIControls,
  ParentHomeActivityResponse,
  ParentOversightResponse,
  StudentProgressDigestResponse,
  TeachingLanguage,
} from '@krypton/types';
import { useStudentPreference } from '@/hooks/useStudentPreference';
import { apiClient } from '@/lib/api-client';
import {
  fetchParentOversight,
  fetchProgressDigest,
  generateParentHomeActivity,
  saveParentAIControls,
} from '@/lib/student-ai-client';
import { dateLabel, messageFor } from '@/lib/workspace';
import { EmptyState, PageHeading, Panel, StatCard, StatusPill } from './WorkspaceUI';
import { Button } from './ui';

export function ParentAICompanionWorkspace() {
  const [children, setChildren] = useState<any[]>([]);
  const [studentId, setStudentId] = useStudentPreference();
  const [oversight, setOversight] = useState<ParentOversightResponse | null>(null);
  const [controls, setControls] = useState<ParentAIControls>({
    paused: false,
    socraticOnly: false,
    allowRoleplay: true,
    allowDebate: true,
    dailyPromptLimit: 40,
  });
  const [language, setLanguage] = useState<TeachingLanguage>('English');
  const [activitySubject, setActivitySubject] = useState('Mathematics & Everyday Logic');
  const [activityGoal, setActivityGoal] = useState('Build confidence with real-life examples');
  const [homeActivity, setHomeActivity] = useState<ParentHomeActivityResponse | null>(null);
  const [digest, setDigest] = useState<StudentProgressDigestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadChildren = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/workspace/children');
      setChildren(data);
      setStudentId(cur => (data.some((c: any) => c.id === cur) ? cur : data[0]?.id || ''));
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setLoading(false);
    }
  }, [setStudentId]);

  const loadOversight = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchParentOversight(studentId);
      setOversight(data);
      setControls(data.controls);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void loadChildren();
  }, [loadChildren]);

  useEffect(() => {
    if (studentId) void loadOversight();
  }, [studentId, loadOversight]);

  async function handleSaveControls(e: FormEvent) {
    e.preventDefault();
    if (!studentId || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await saveParentAIControls({ studentId, ...controls });
      setControls(updated);
      setNotice('Child AI safety controls saved.');
      await loadOversight();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateActivity(e: FormEvent) {
    e.preventDefault();
    if (!studentId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await generateParentHomeActivity({
        studentId,
        subject: activitySubject.trim() || undefined,
        goalFocus: activityGoal.trim() || undefined,
        language,
      });
      setHomeActivity(res);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDigest(sendWhatsApp = false) {
    if (!studentId || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetchProgressDigest({ studentId, language, sendWhatsApp });
      setDigest(res);
      if (sendWhatsApp && res.sentToGuardianPhone) {
        setNotice(`Progress digest sent to ${res.sentToGuardianPhone}.`);
      }
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const childPicker = children.length > 0 && (
    <div className="family-context">
      <div className="student-summary">
        <span className="avatar"><Users size={18} /></span>
        <div className="flex-1 min-w-0">
          <label className="text-xs muted" htmlFor="parent-ai-child">Child</label>
          <select
            id="parent-ai-child"
            className="block bg-transparent font-semibold mt-1"
            value={studentId}
            onChange={e => { setStudentId(e.target.value); setHomeActivity(null); setDigest(null); }}
          >
            {children.map((c: any) => (
              <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="content-stack">
      <PageHeading
        eyebrow="FAMILY AI OVERSIGHT & PARENT TOOLS"
        title="Parent AI Companion & Safety Hub"
        description="Monitor your child’s AI Study Buddy activity, configure Socratic safety guardrails, and generate zero-cost home learning activities."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {childPicker}
            <select
              aria-label="Preferred language"
              className="rounded-lg border px-3 py-1.5 text-sm"
              value={language}
              onChange={e => setLanguage(e.target.value as TeachingLanguage)}
            >
              <option value="English">English</option>
              <option value="Malayalam">Malayalam (മലയാളം)</option>
              <option value="Hindi">Hindi (हिंदी)</option>
            </select>
            <Button size="sm" variant="outline" leftIcon={<RefreshCw size={15} />} onClick={() => void loadOversight()} disabled={loading}>
              Refresh
            </Button>
          </div>
        }
      />

      {error && <div className="state-box" role="alert">{error}</div>}
      {notice && <div className="state-box success" role="status">{notice}</div>}

      {!loading && children.length === 0 ? (
        <EmptyState title="No linked children found" description="Ask your school office to link your guardian profile to your child." />
      ) : oversight && (
        <>
          <div className="metric-grid">
            <StatCard label="Child" value={oversight.studentName} note={oversight.className} icon={Users} />
            <StatCard label="AI Status" value={controls.paused ? 'Paused' : controls.socraticOnly ? 'Socratic Only' : 'Active'} note={`${controls.dailyPromptLimit}/day cap`} icon={ShieldCheck} />
            <StatCard label="Today’s Prompts" value={oversight.todayUsageCount} note="Across Study Buddy tools" icon={History} />
            <StatCard label="Moderation Alerts" value={oversight.flaggedCount} note="Auto-checked by safety guard" icon={AlertTriangle} />
          </div>

          <Panel title="Child AI Guardrails & Safety Controls" subtitle="Khanmigo-style parent oversight: manage mode, interactive features & daily cap">
            <form className="panel-body space-y-4" onSubmit={e => void handleSaveControls(e)}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={controls.paused} onChange={e => setControls(c => ({ ...c, paused: e.target.checked }))} />
                  <span>Pause AI Study Buddy access temporarily</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={controls.socraticOnly} onChange={e => setControls(c => ({ ...c, socraticOnly: e.target.checked }))} />
                  <span>Enforce Socratic Hint-Only mode (never give direct solutions)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={controls.allowDebate} onChange={e => setControls(c => ({ ...c, allowDebate: e.target.checked }))} />
                  <span>Allow Guided Debate Arena</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={controls.allowRoleplay} onChange={e => setControls(c => ({ ...c, allowRoleplay: e.target.checked }))} />
                  <span>Allow Historical & Literary Character Roleplay</span>
                </label>
              </div>
              <div className="field max-w-xs">
                <label htmlFor="daily-limit">Daily Prompt Limit</label>
                <input
                  id="daily-limit"
                  type="number"
                  min={1}
                  max={200}
                  value={controls.dailyPromptLimit}
                  onChange={e => setControls(c => ({ ...c, dailyPromptLimit: Number(e.target.value) }))}
                />
              </div>
              <Button type="submit" isLoading={busy} leftIcon={<ShieldCheck size={15} />}>Save Parent Guardrails</Button>
            </form>
          </Panel>

          <Panel title="Parent Tools: Home Discussion & Activity Planner" subtitle="Generate dinner-table questions, 15-min activities & stream/college planning prompts">
            <form className="panel-body space-y-4" onSubmit={e => void handleGenerateActivity(e)}>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="home-subj">Topic or Weak Subject</label>
                  <input id="home-subj" value={activitySubject} onChange={e => setActivitySubject(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="home-goal">Parent Goal</label>
                  <input id="home-goal" value={activityGoal} onChange={e => setActivityGoal(e.target.value)} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" isLoading={busy} leftIcon={<Lightbulb size={15} />}>Generate Home Activity</Button>
                <Button type="button" variant="outline" isLoading={busy} leftIcon={<BookOpen size={15} />} onClick={() => void handleDigest(false)}>
                  Generate {language} Learning Digest
                </Button>
              </div>
            </form>

            {homeActivity && (
              <div className="panel-body border-t space-y-3 text-sm">
                <h3 className="font-semibold text-base">{homeActivity.title}</h3>
                <div>
                  <strong>Conversation Starters:</strong>
                  <ul className="list-disc pl-5 space-y-1 mt-1">{homeActivity.discussionPrompts.map((p, i) => <li key={i}>{p}</li>)}</ul>
                </div>
                <div>
                  <strong>15-Minute Activity Steps:</strong>
                  <ol className="list-decimal pl-5 space-y-1 mt-1">{homeActivity.handsOnActivitySteps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                </div>
                <p><strong>Materials Needed:</strong> {homeActivity.householdMaterials.join(' · ')}</p>
                <p><strong>Growth Mindset Tip:</strong> {homeActivity.encouragementTip}</p>
                <div className="state-box">{homeActivity.collegeOrStreamNote}</div>
              </div>
            )}

            {digest && (
              <div className="panel-body border-t space-y-2 text-sm">
                <h3 className="font-semibold text-base">{digest.headline}</h3>
                <p>{digest.digestBody}</p>
                <ol className="list-decimal pl-5 space-y-1">{digest.nextThreeFocusActions.map((a, i) => <li key={i}>{a}</li>)}</ol>
              </div>
            )}
          </Panel>

          <Panel title="Child AI Interaction & Safety Log" subtitle="Recent Study Buddy sessions and automatic moderation alerts">
            <div className="panel-body">
              {oversight.activities.length === 0 ? (
                <EmptyState title="No AI sessions logged yet" description="Once your child asks questions in AI Study Buddy, summaries and safety flags appear here." />
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Tool</th>
                        <th scope="col">Student Prompt</th>
                        <th scope="col">Tutor Summary</th>
                        <th scope="col">Safety</th>
                      </tr>
                    </thead>
                    <tbody>
                      {oversight.activities.map(item => (
                        <tr key={item.id}>
                          <td>{dateLabel(item.createdAt)}</td>
                          <td>{item.tool}{item.subject ? ` (${item.subject})` : ''}</td>
                          <td>{item.promptPreview}</td>
                          <td>{item.replySummary}</td>
                          <td><StatusPill value={item.flagged ? 'URGENT' : 'APPROVED'} />{item.flagReason ? <span className="block text-xs muted mt-1">{item.flagReason}</span> : null}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
