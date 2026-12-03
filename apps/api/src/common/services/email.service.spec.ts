import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

import { EmailService } from './email.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

describe('Recovery email delivery',()=>{
 it('does not claim success or log a reset secret when SMTP is absent',async()=>{
  const log=jest.spyOn(Logger.prototype,'log').mockImplementation(()=>{});
  const warn=jest.spyOn(Logger.prototype,'warn').mockImplementation(()=>{});
  try {
   const config={get:(key:string,fallback?:string)=>(({WEB_URL:'https://school.example.test',NODE_ENV:'production'} as Record<string,string>)[key]||fallback)};
   const service=new EmailService(config as any);
   expect(await service.sendPasswordReset('family@example.test','PRIVATE-RESET-TOKEN','Family')).toBe(false);
   expect(JSON.stringify([...log.mock.calls,...warn.mock.calls])).not.toContain('PRIVATE-RESET-TOKEN');
  } finally {log.mockRestore();warn.mockRestore();}
 });
 it('delivers through a configured transport even during development',async()=>{
  const config={get:(key:string,fallback?:string)=>(({WEB_URL:'https://school.example.test',NODE_ENV:'development'} as Record<string,string>)[key]||fallback)};
  const service=new EmailService(config as any);
  const sendMail=jest.fn().mockResolvedValue({});(service as any).transporter={sendMail};
  expect(await service.sendPasswordReset('family@example.test','token','Family')).toBe(true);
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({to:'family@example.test',subject:expect.stringContaining('Password Reset')}));
 });
});

describe('Recovery email transport', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires encrypted SMTP in production even when using STARTTLS rather than implicit TLS', () => {
    const verify = jest.fn().mockResolvedValue(true);
    jest.mocked(nodemailer.createTransport).mockReturnValue({ verify } as any);
    const settings = { NODE_ENV: 'production', SMTP_HOST: 'smtp.school.test', SMTP_PORT: '587', SMTP_USER: 'school', SMTP_PASS: 'private' };
    const service = new EmailService(new ConfigService(settings));
    expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      secure: false, requireTLS: true, auth: { user: 'school', pass: 'private' },
      disableFileAccess: true, disableUrlAccess: true,
    }));
    return expect(service.checkConnectivity()).resolves.toBe('healthy');
  });

  it('allows local development mail servers without STARTTLS', () => {
    jest.mocked(nodemailer.createTransport).mockReturnValue({} as any);
    new EmailService(new ConfigService({ NODE_ENV: 'development', SMTP_HOST: '127.0.0.1' }));
    expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({ requireTLS: false }));
  });
});
