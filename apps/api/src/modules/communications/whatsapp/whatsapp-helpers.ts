import { PrismaService } from '../../../database/prisma.service';

export function extractPrimaryGuardianPhone(student: any): string | null {
  const links = Array.isArray(student?.guardianLinks) ? student.guardianLinks : [];
  const primary = links.find((link: any) => link.isPrimary && link.guardian?.phone);
  if (primary?.guardian?.phone) return primary.guardian.phone;
  const anyGuardian = links.find((link: any) => link.guardian?.phone);
  return anyGuardian?.guardian?.phone || null;
}

export async function recordWhatsAppDelivery(
  prisma: PrismaService,
  params: {
    tenantId: string;
    messageType: string;
    subject: string;
    body: string;
    recipient: string;
    success: boolean;
    errorMessage?: string;
  },
): Promise<void> {
  const now = new Date();
  await prisma.communication.create({
    data: {
      tenantId: params.tenantId,
      channel: 'WHATSAPP',
      messageType: params.messageType,
      subject: params.subject,
      body: params.body,
      recipientCount: 1,
      status: params.success ? 'SENT' : 'FAILED',
      sentAt: now,
      deliveredCount: params.success ? 1 : 0,
      failedCount: params.success ? 0 : 1,
      logs: {
        create: {
          recipient: params.recipient,
          channel: 'WHATSAPP',
          status: params.success ? 'SENT' : 'FAILED',
          errorMessage: params.errorMessage,
          sentAt: now,
        },
      },
    },
  });
}
