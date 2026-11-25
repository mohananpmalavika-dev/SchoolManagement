import { apiClient } from './api-client';

export type StoredCertificateType = 'BONAFIDE' | 'TRANSFER' | 'CHARACTER' | 'ID_CARD';
export interface StoredCertificate {
  id: string;
  studentId: string;
  type: StoredCertificateType;
  referenceNumber: string;
  issuedAt: string;
  revokedAt: string | null;
  snapshot: {
    studentName: string;
    admissionNumber: string;
    className: string | null;
    institution: string;
    remarks: string;
    issuedBy: string;
    verificationToken: string;
  };
}
export interface CertificateVerification {
  valid: boolean;
  type?: StoredCertificateType;
  referenceNumber?: string;
  issuedAt?: string;
  institution?: string;
}

// All issuance and verification is performed by the authenticated API.
export const certificateApi = {
  getStudents: async () => (await apiClient.get<{ id: string; name: string }[]>('/certificates/students')).data,
  getIssuedRecords: async () => (await apiClient.get<StoredCertificate[]>('/certificates')).data,
  issue: async (studentId: string, type: StoredCertificateType, remarks: string) =>
    (await apiClient.post<StoredCertificate>('/certificates', { studentId, type, remarks })).data,
  revoke: async (id: string, reason: string) =>
    (await apiClient.post('/certificates/' + encodeURIComponent(id) + '/revoke', { reason })).data,
  verifyCertificate: async (token: string) =>
    (await apiClient.get<CertificateVerification>('/certificates/verify/' + encodeURIComponent(token.trim()))).data,
};
