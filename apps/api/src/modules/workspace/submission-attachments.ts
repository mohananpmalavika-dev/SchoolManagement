export interface SubmissionAttachment {
  id: string;
  key: string;
  name: string;
  mimeType: string;
  size: number;
}

export function submissionAttachments(value: unknown): SubmissionAttachment[] {
  return Array.isArray(value) ? value as unknown as SubmissionAttachment[] : [];
}

// Object keys stay on the server. Every file open requires a fresh access check.
export function publicSubmission<T extends { attachments?: unknown }>(row: T) {
  return { ...row, attachments: submissionAttachments(row.attachments).map(({ key, ...file }) => file) };
}
