import axios from 'axios';

import { CommunicationsService } from './communications.service';
import { MessageChannel } from './dto/send-message.dto';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('CommunicationsService Indian TRAI DLT SMS', () => {
  const makeConfig = (values: Record<string, string>) => ({
    get: (key: string, fallback = '') => values[key] ?? fallback,
  });

  const makePrisma = () => {
    let record: any;
    return {
    communication: {
      create: jest.fn(async ({ data }) => (record = { id: 'comm-1', ...data })),
      findUnique: jest.fn(async () => record),
      update: jest.fn(async ({ data }) => (record = { ...record, ...data })),
    },
    communicationLog: {
      create: jest.fn(async ({ data }) => data),
    },
    };
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('rejects MSG91 SMS delivery when TRAI DLT Entity/Sender/Template IDs are missing', async () => {
    const prisma = makePrisma();
    const service = new CommunicationsService(
      prisma as any,
      { requireTenantContext: () => 'tenant-1' } as any,
      makeConfig({ SMS_PROVIDER: 'MSG91', MSG91_AUTH_KEY: 'key-123' }) as any,
    );

    const res = await service.sendMessage({
      channel: MessageChannel.SMS,
      recipients: ['9847012345'],
      subject: 'Notice',
      message: 'School closed tomorrow due to heavy rain.',
    });

    expect(mockedAxios.post).not.toHaveBeenCalled();
    expect(prisma.communicationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          errorMessage: expect.stringContaining('TRAI DLT'),
        }),
      }),
    );
    expect(res?.status).toBe('FAILED');
  });

  it('dispatches MSG91 DLT-compliant SMS with normalized +91 numbers', async () => {
    mockedAxios.post.mockResolvedValue({ data: { type: 'success' } } as any);
    const prisma = makePrisma();
    const service = new CommunicationsService(
      prisma as any,
      { requireTenantContext: () => 'tenant-1' } as any,
      makeConfig({
        SMS_PROVIDER: 'MSG91',
        MSG91_AUTH_KEY: 'msg91-key',
        SMS_SENDER_ID: 'KRYPTN',
        SMS_DLT_ENTITY_ID: '1201159000000000001',
      }) as any,
    );

    await service.sendMessage({
      channel: MessageChannel.SMS,
      recipients: ['9847012345'],
      subject: 'Fee Alert',
      message: 'Dear Parent, tuition fee is due on 10 Dec.',
      dltTemplateId: '1207160000000000002',
    });

    expect(mockedAxios.post).toHaveBeenCalledWith(
      'https://control.msg91.com/api/v5/flow/',
      expect.objectContaining({
        template_id: '1207160000000000002',
        sender: 'KRYPTN',
        PE_ID: '1201159000000000001',
        recipients: [expect.objectContaining({ mobiles: '919847012345' })],
      }),
      expect.any(Object),
    );
    expect(prisma.communicationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'SENT', channel: 'SMS' }),
      }),
    );
  });
});
