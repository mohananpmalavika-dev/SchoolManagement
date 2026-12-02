import { AssignmentFilesService } from './assignment-files.service';

describe('Private saved assignment files', () => {
  const student = { role: 'STUDENT', userId: 'learner' };
  const dto = { assignmentId: 'task', text: '', retainAttachmentIds: '[]', expectedUpdatedAt: 'new' };
  const file = (buffer = Buffer.from('%PDF-1.4\n%%EOF'), mimetype = 'application/pdf') => ({ buffer, mimetype, originalname: '../Notebook.pdf' } as Express.Multer.File);
  let db: any, storage: any, workspace: any, service: AssignmentFilesService;
  beforeEach(() => {
    db = { student: { findFirst: jest.fn().mockResolvedValue({ id: 'child', currentClassId: 'class' }) }, assignment: { findFirst: jest.fn().mockResolvedValue({ id: 'task' }) }, assignmentSubmission: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn() } };
    storage = { isConfigured: jest.fn(() => true), uploadFile: jest.fn().mockResolvedValue({ key: 'tenant/documents/notebook.pdf' }), deleteFile: jest.fn().mockResolvedValue(undefined), getPresignedUrl: jest.fn().mockResolvedValue({ url: 'https://private.test/signed' }) };
    workspace = { submission: jest.fn().mockResolvedValue({ id: 'saved' }), authorizeClass: jest.fn().mockResolvedValue(undefined) };
    service = new AssignmentFilesService(db, { requireTenantContext: () => 'tenant' } as any, storage, workspace);
  });
  it('saves server-issued metadata with the uploaded bytes and never accepts a client object key', async () => {
    expect(await service.submit(student, dto, [file()])).toEqual({ id: 'saved' });
    expect(storage.uploadFile).toHaveBeenCalledWith(file().buffer, expect.objectContaining({ tenantId: 'tenant', category: 'documents', mimeType: 'application/pdf', metadata: { assignmentId: 'task', studentId: 'child' } }));
    expect(workspace.submission).toHaveBeenCalledWith(student, { assignmentId: 'task', text: '' }, undefined, expect.objectContaining({ attachments: [expect.objectContaining({ name: '.._Notebook.pdf', key: 'tenant/documents/notebook.pdf', mimeType: 'application/pdf' })] }));
  });
  it.each([Buffer.from('<script>fake PDF</script>'), Buffer.alloc(0), Buffer.alloc(5 * 1024 * 1024 + 1)])('rejects invalid or oversized bytes before upload', async bytes => {
    await expect(service.submit(student, dto, [file(bytes)])).rejects.toThrow();
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
  it('checks every file before uploading and rejects MIME spoofing', async () => {
    await expect(service.submit(student, dto, [file(), file(Buffer.from('%PDF-1.4'), 'image/png')])).rejects.toThrow('valid JPG');
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
  it('reports unavailable storage without creating a submission', async () => {
    storage.isConfigured.mockReturnValue(false);
    await expect(service.submit(student, dto, [file()])).rejects.toThrow('uploads are unavailable');
    expect(workspace.submission).not.toHaveBeenCalled();
    expect(await service.submit(student, { ...dto, text: 'Text work' }, [])).toEqual({ id: 'saved' });
  });
  it('cleans uploaded files when saving the database submission fails', async () => {
    workspace.submission.mockRejectedValue(new Error('Submission changed'));
    await expect(service.submit(student, dto, [file()])).rejects.toThrow('Submission changed');
    expect(storage.deleteFile).toHaveBeenCalledWith('tenant/documents/notebook.pdf', 'tenant');
  });
  it('cleans earlier files when a later upload fails', async () => {
    storage.uploadFile.mockResolvedValueOnce({ key: 'tenant/first' }).mockRejectedValueOnce(new Error('Storage down'));
    await expect(service.submit(student, dto, [file(), file()])).rejects.toThrow('Storage down');
    expect(storage.deleteFile).toHaveBeenCalledWith('tenant/first', 'tenant');
    expect(workspace.submission).not.toHaveBeenCalled();
  });
  it('rejects graded work and retained files from another submission', async () => {
    db.assignmentSubmission.findUnique.mockResolvedValueOnce({ status: 'GRADED' });
    await expect(service.submit(student, dto, [file()])).rejects.toThrow('locked');
    await expect(service.submit(student, { ...dto, retainAttachmentIds: '["foreign-file"]' }, [file()])).rejects.toThrow('no longer available');
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
  it('restricts submission creation to the linked student and class', async () => {
    await expect(service.submit({ role: 'PARENT' }, dto, [file()])).rejects.toThrow('Only students');
    db.assignment.findFirst.mockResolvedValue(null);
    await expect(service.submit(student, dto, [file()])).rejects.toThrow('Assignment not found');
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });
  it('authorizes the saved owner or assigned teacher before issuing a five minute private URL', async () => {
    db.assignmentSubmission.findFirst.mockResolvedValue({ student: { userId: 'learner' }, assignment: { classId: 'class' }, attachments: [{ id: 'file', key: 'tenant/private', name: 'Notebook.pdf', mimeType: 'application/pdf', size: 30 }] });
    await expect(service.open({ ...student, userId: 'other' }, 'saved', 'file')).rejects.toThrow('another student');
    expect(storage.getPresignedUrl).not.toHaveBeenCalled();
    await service.open(student, 'saved', 'file');
    expect(storage.getPresignedUrl).toHaveBeenCalledWith('tenant/private', 300, expect.objectContaining({ tenantId: 'tenant' }));
    workspace.authorizeClass.mockRejectedValue(new Error('Unassigned class'));
    await expect(service.open({ role: 'TEACHER' }, 'saved', 'file')).rejects.toThrow('Unassigned class');
    expect(db.assignmentSubmission.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'saved', tenantId: 'tenant' } }));
  });
});
