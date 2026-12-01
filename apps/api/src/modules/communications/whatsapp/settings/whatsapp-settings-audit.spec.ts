import { WhatsAppSettingsController } from './whatsapp-settings.controller';
import { WhatsAppSettingsService } from './whatsapp-settings.service';

describe('WhatsApp settings audit attribution', () => {
  function setup(previous: any = null) {
    const auditLog = {
      findFirst: jest.fn().mockResolvedValue(previous),
      create: jest.fn().mockResolvedValue({ id: 'audit-1', createdAt: new Date() }),
    };
    const encryption = { encrypt: jest.fn().mockResolvedValue('encrypted-token') };
    const service = new WhatsAppSettingsService({ auditLog } as any,
      { requireTenantContext: () => 'school-1' } as any, encryption as any);
    return { auditLog, encryption, service, controller: new WhatsAppSettingsController(service) };
  }

  it('records the authenticated actor and scoped school while keeping credentials encrypted', async () => {
    const { auditLog, encryption, controller } = setup();
    const result = await controller.updateSettings({ enabled: true, authToken: 'private-token', userId: 'spoofed' } as any,
      { user: { id: 'actual-actor' } });
    const saved = auditLog.create.mock.calls[0][0].data;
    expect(saved).toMatchObject({ tenantId: 'school-1', userId: 'actual-actor', action: 'WHATSAPP_SETTINGS_UPDATED' });
    expect(encryption.encrypt).toHaveBeenCalledWith('private-token');
    expect(saved.changes.authTokenEncrypted).toBe('encrypted-token');
    expect(JSON.stringify(saved)).not.toContain('private-token');
    expect(saved.changes.userId).toBeUndefined();
    expect(result.authToken).toBe('********');
  });

  it('retains the encrypted token when the settings form returns the masked value', async () => {
    const { auditLog, encryption, service } = setup({ changes: { authTokenEncrypted: 'existing-encrypted-token' } });
    await service.updateSettings({ authToken: '********', enabled: false }, 'actual-actor');
    expect(encryption.encrypt).not.toHaveBeenCalled();
    expect(auditLog.create.mock.calls[0][0].data.changes.authTokenEncrypted).toBe('existing-encrypted-token');
    expect(auditLog.findFirst.mock.calls[0][0].where.tenantId).toBe('school-1');
  });

  it('does not persist settings if token encryption fails', async () => {
    const { auditLog, encryption, service } = setup();
    encryption.encrypt.mockRejectedValue(new Error('Encryption unavailable'));
    await expect(service.updateSettings({ authToken: 'private-token' }, 'actual-actor')).rejects.toThrow('Encryption unavailable');
    expect(auditLog.create).not.toHaveBeenCalled();
  });
});
