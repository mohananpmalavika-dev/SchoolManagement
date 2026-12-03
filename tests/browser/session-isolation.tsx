import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider, useAuth } from '../../apps/web/src/contexts/AuthContext';
import { useStudentPreference } from '../../apps/web/src/hooks/useStudentPreference';
import { fixture } from './session-isolation-mocks';

function Probe() {
  const auth = useAuth();
  const [studentId, setStudent] = useStudentPreference();
  const [draft, setDraft] = useState('');
  useEffect(() => {
    Object.assign((window as any).sessionFixture, { auth, setStudent });
  }, [auth, setStudent]);
  return <>
    <output id="user">{auth.user?.id || 'signed-out'}</output>
    <output id="student">{studentId}</output>
    <input id="draft" value={draft} onChange={event => setDraft(event.target.value)} />
  </>;
}
(window as any).sessionFixture = fixture;
createRoot(document.getElementById('root')!).render(<AuthProvider><Probe /></AuthProvider>);
