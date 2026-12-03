'use client';
import { useCallback, useState, type SetStateAction } from 'react';
import { useAuth } from '@/contexts/AuthContext';

const keyFor = (tenantId?: string, userId?: string) =>
  `school-child:${tenantId || ''}:${userId || ''}`;
export function preferredStudent(
  tenantId: string | undefined,
  userId: string | undefined,
  choices: { id: string }[]
) {
  let remembered = '';
  try {
    remembered = sessionStorage.getItem(keyFor(tenantId, userId)) || '';
  } catch {
    /* Optional tab preference. */
  }
  return choices.some((child) => child.id === remembered) ? remembered : choices[0]?.id || '';
}
// Store only a choice, never student records. Every caller validates the remembered ID
// against the currently authorized list before fetching the student's records.
export function useStudentPreference() {
  const { user } = useAuth();
  const tenantId = user?.tenantId, userId = user?.id;
  const scope = keyFor(tenantId, userId);
  const [selection, setSelection] = useState({ scope, id: '' });
  // An account switch must not expose the previous family's selection while
  // the new account's authorized child list is loading.
  const id = selection.scope === scope ? selection.id : '';
  const setStudent = useCallback(
    (action: SetStateAction<string>) => {
      setSelection((current) => {
        let candidate = current.scope === scope ? current.id : '';
        if (!candidate) {
          try {
            candidate = sessionStorage.getItem(scope) || '';
          } catch {}
        }
        const next = typeof action === 'function' ? action(candidate) : action;
        try {
          if (next) sessionStorage.setItem(scope, next);
          else sessionStorage.removeItem(scope);
        } catch {}
        return current.scope === scope && current.id === next ? current : { scope, id: next };
      });
    },
    [scope]
  );
  return [id, setStudent] as const;
}
