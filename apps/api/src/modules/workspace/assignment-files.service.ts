import { randomUUID } from 'crypto';

import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { StorageService } from '../../common/services/storage.service';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';

import { managers } from './records';
import { SubmissionAttachment, submissionAttachments } from './submission-attachments';
import { WorkspaceService } from './workspace.service';

@Injectable()
export class AssignmentFilesService {
  private readonly logger = new Logger(AssignmentFilesService.name);
  constructor(private db: PrismaService, private tenants: TenantService, private storage: StorageService, private workspace: WorkspaceService) {}

  private async cleanup(files: SubmissionAttachment[], tenantId: string) {
    await Promise.all(files.map(async file => {
      try { await this.storage.deleteFile(file.key, tenantId); }
      catch { this.logger.error(`Unable to remove assignment attachment ${file.id}`); }
    }));
  }

  async submit(user: any, dto: { assignmentId: string; text?: string; retainAttachmentIds: string; expectedUpdatedAt: string }, uploads: Express.Multer.File[]) {
    if (user.role !== 'STUDENT') throw new ForbiddenException('Only students can submit work');
    const tenantId = this.tenants.requireTenantContext();
    const student = await this.db.student.findFirst({ where: { tenantId, userId: user.userId, deletedAt: null } });
    if (!student) throw new ForbiddenException('Student account is not linked');
    const assignment = await this.db.assignment.findFirst({ where: { tenantId, id: dto.assignmentId, classId: student.currentClassId || '' } });
    if (!assignment) throw new NotFoundException('Assignment not found');
    const previous = await this.db.assignmentSubmission.findUnique({ where: { assignmentId_studentId: { assignmentId: assignment.id, studentId: student.id } } });
    if (previous?.status === 'GRADED') throw new BadRequestException('Graded submissions are locked');
    let retained: string[];
    try {
      retained = JSON.parse(dto.retainAttachmentIds);
      if (!Array.isArray(retained) || retained.length > 5 || retained.some(id => typeof id !== 'string') || new Set(retained).size !== retained.length) throw new Error();
    } catch { throw new BadRequestException('Invalid retained attachments'); }
    const oldFiles = submissionAttachments(previous?.attachments);
    if (retained.some(id => !oldFiles.some(file => file.id === id))) throw new BadRequestException('An attached file is no longer available');
    if (retained.length + uploads.length > 5) throw new BadRequestException('Attach up to 5 files');
    if (!dto.text?.trim() && !retained.length && !uploads.length) throw new BadRequestException('Add your work or a photo/PDF');
    // Validate every file before the first upload. MIME headers alone are untrusted.
    const prepared = uploads.map(file => {
      const bytes = file.buffer;
      if (!bytes?.length || bytes.length > 5 * 1024 * 1024) throw new BadRequestException('Each file must be between 1 byte and 5 MB');
      const mimeType = bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) ? 'application/pdf'
        : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg' : '';
      if (!mimeType || mimeType !== file.mimetype) throw new BadRequestException('Choose a valid JPG, PNG or PDF file');
      // eslint-disable-next-line no-control-regex -- Uploaded filenames must not contain control bytes.
      const name = file.originalname.replace(/[\\/\x00-\x1f\x7f]/g, '_').slice(0, 180) || 'Notebook';
      return { file, mimeType, name, id: randomUUID(), extension: mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg' };
    });
    if (uploads.length && !this.storage.isConfigured()) throw new ServiceUnavailableException('Notebook uploads are unavailable. Contact the school or submit text work.');
    const attachments: SubmissionAttachment[] = [];
    try {
      for (const item of prepared) {
        const result = await this.storage.uploadFile(item.file.buffer, { tenantId, category: 'documents', filename: `assignments/${assignment.id}/${student.id}/${item.id}.${item.extension}`, mimeType: item.mimeType, metadata: { assignmentId: assignment.id, studentId: student.id } });
        attachments.push({ id: item.id, key: result.key, name: item.name, mimeType: item.mimeType, size: item.file.buffer.length });
      }
      const result = await this.workspace.submission(user, { assignmentId: dto.assignmentId, text: dto.text || '' }, undefined, { attachments, retainAttachmentIds: retained, expectedUpdatedAt: dto.expectedUpdatedAt });
      await this.cleanup(oldFiles.filter(file => !retained.includes(file.id)), tenantId);
      return result;
    } catch (error) { await this.cleanup(attachments, tenantId); throw error; }
  }

  async open(user: any, submissionId: string, attachmentId: string) {
    const tenantId = this.tenants.requireTenantContext();
    const submission = await this.db.assignmentSubmission.findFirst({ where: { id: submissionId, tenantId }, include: { student: true, assignment: true } });
    if (!submission) throw new NotFoundException('Submission not found');
    if (user.role === 'STUDENT') {
      if (submission.student.userId !== user.userId || submission.student.deletedAt) throw new ForbiddenException('This work belongs to another student');
    } else if ([...managers, 'TEACHER', 'CLASS_TEACHER', 'EXAM_OFFICER'].includes(user.role)) {
      await this.workspace.authorizeClass(user, submission.assignment.classId);
    } else throw new ForbiddenException('Student or teacher access required');
    const file = submissionAttachments(submission.attachments).find(file => file.id === attachmentId);
    if (!file) throw new NotFoundException('Attachment not found');
    if (!this.storage.isConfigured()) throw new ServiceUnavailableException('Notebook files are temporarily unavailable');
    return this.storage.getPresignedUrl(file.key, 300, { tenantId, responseContentDisposition: `inline; filename="notebook.${file.mimeType === 'application/pdf' ? 'pdf' : file.mimeType === 'image/png' ? 'png' : 'jpg'}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/'/g, '%27')}` });
  }
}
