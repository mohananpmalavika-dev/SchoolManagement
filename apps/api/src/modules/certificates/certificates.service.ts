import { Injectable } from '@nestjs/common';

import { OperationsService, Actor } from '../operations/operations.service';

/** Legacy routes share persisted issuance and access checks with the school workspace. */
@Injectable()
export class CertificatesService {
  constructor(private readonly operations: OperationsService) {}

  async getStudents(user: Actor) {
    return (await this.operations.options(user)).students;
  }

  getIssuedRecords(user: Actor) {
    return this.operations.list(user, 'certificates');
  }

  getClearance(user: Actor, studentId: string) {
    return this.operations.getCertificateClearance(user, studentId);
  }

  issue(user: Actor, input: Record<string, unknown>) {
    return this.operations.issueCertificate(user, input);
  }

  revoke(user: Actor, id: string, reason: string) {
    return this.operations.action(user, 'certificates', id, 'revoke', { reason });
  }

  verifyCertificate(token: string) {
    return this.operations.verifyCertificate(token);
  }
}
