import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

/** Dev switch: lets local scripts read OTPs and captcha answers from API responses. Never allowed in production. */
export const devExpose = () => process.env.DEV_EXPOSE_SECRETS === 'true' && process.env.NODE_ENV !== 'production';

@Injectable()
export class OtpMailer {
  private readonly log = new Logger('OtpMailer');
  private transport?: nodemailer.Transporter;

  async send(to: string, otp: string): Promise<void> {
    const mode = process.env.OTP_DELIVERY ?? 'smtp';
    if (mode === 'console') {
      // Local development only (startup refuses this in production).
      this.log.warn(`[DEV] OTP for ${to}: ${otp}`);
      return;
    }
    this.transport ??= nodemailer.createTransport(process.env.SMTP_URL!);
    await this.transport.sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject: 'Your Smart Table Counter sign-in code',
      text:
        `Your verification code is ${otp}.\n\nIt expires in 5 minutes. Never share it with anyone.\n` +
        `If you did not try to sign in, change your password now.`,
    });
  }
}
