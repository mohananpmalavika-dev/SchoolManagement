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
  const [id, setId] = useState('');
  const setStudent = useCallback(
    (action: SetStateAction<string>) => {
      setId((current) => {
        let candidate = current;
        if (!candidate) {
          try {
            candidate = sessionStorage.getItem(keyFor(tenantId, userId)) || '';
          } catch {}
        }
        const next = typeof action === 'function' ? action(candidate) : action;
        try {
          if (next) sessionStorage.setItem(keyFor(tenantId, userId), next);
        } catch {}
        return next;
      });
    },
    [tenantId, userId]
  );
  return [id, setStudent] as const;
}
