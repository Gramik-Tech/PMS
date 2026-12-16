import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(private config: ConfigService) {}

  isConfigured() {
    const host = this.config.get<string>('SES_SMTP_HOST')?.trim();
    const user = this.config.get<string>('SES_SMTP_USER')?.trim();
    const pass = this.config.get<string>('SES_SMTP_PASS')?.trim();
    const gmailUser = this.config.get<string>('EMAIL_USER')?.trim();
    const gmailPass = this.config.get<string>('EMAIL_PASS')?.trim();
    return Boolean((host && user && pass) || (gmailUser && gmailPass));
  }

  private getFrom() {
    const fromEmail =
      this.config.get<string>('SES_FROM_EMAIL')?.trim() ||
      this.config.get<string>('EMAIL_USER')?.trim() ||
      'noreply@gramik.in';
    const fromName =
      this.config.get<string>('SES_FROM_NAME')?.trim() || 'Gramik PMS';
    return `"${fromName}" <${fromEmail}>`;
  }

  private getTransporter(): Transporter | null {
    if (this.transporter) return this.transporter;

    const host = this.config.get<string>('SES_SMTP_HOST')?.trim();
    const user = this.config.get<string>('SES_SMTP_USER')?.trim();
    const pass = this.config.get<string>('SES_SMTP_PASS')?.trim();
    const port = Number(this.config.get('SES_SMTP_PORT') || 587) || 587;

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: port === 587,
        auth: { user, pass },
        connectionTimeout: 20_000,
        greetingTimeout: 20_000,
        socketTimeout: 20_000,
      });
      this.logger.log(`Using SES SMTP ${host}:${port}`);
      return this.transporter;
    }

    const gmailUser = this.config.get<string>('EMAIL_USER')?.trim();
    const gmailPass = this.config.get<string>('EMAIL_PASS')?.trim();
    if (gmailUser && gmailPass) {
      this.transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: gmailUser, pass: gmailPass },
      });
      this.logger.log('Using Gmail SMTP');
      return this.transporter;
    }

    return null;
  }

  async sendHtmlEmail(opts: {
    to: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    subject: string;
    html: string;
    text?: string;
  }) {
    const transporter = this.getTransporter();
    if (!transporter) {
      this.logger.warn(`Mail not configured — skipped: ${opts.subject}`);
      return { delivered: false, error: 'Mail not configured' as string | null };
    }

    try {
      await transporter.sendMail({
        from: this.getFrom(),
        to: opts.to,
        cc: opts.cc?.length ? opts.cc : undefined,
        bcc: opts.bcc?.length ? opts.bcc : undefined,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      });
      this.logger.log(`HTML email delivered: ${opts.subject}`);
      return { delivered: true, error: null as string | null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown mail error';
      this.logger.error(`HTML email failed (${opts.subject}): ${message}`);
      return { delivered: false, error: message };
    }
  }

  async sendAccountCredentialsEmail(opts: {
    to: string;
    fullName?: string;
    password: string;
    loginUrl?: string;
  }) {
    const loginUrl = (opts.loginUrl || 'https://ticket.gramik.in').replace(/\/$/, '');
    const email = opts.to.trim().toLowerCase();
    const greeting = opts.fullName?.trim() ? `Hi ${opts.fullName.trim()},` : 'Hi,';
    const subject = 'Your login details — Project Management & Task Tracking System';
    const text = [
      greeting,
      '',
      'Your account for the Project Management & Task Tracking System has been successfully created.',
      '',
      'Please find your login credentials below:',
      '',
      'Login URL:',
      loginUrl,
      '',
      'Email:',
      email,
      '',
      'Password:',
      opts.password,
      '',
      'Please log in using the above credentials and change your password after the first login.',
      '',
      'For any login-related assistance, please contact the IT Team.',
    ].join('\n');

    const esc = (v: string) =>
      v
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const html = `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1f2937;line-height:1.5">
        <h2 style="margin:0 0 16px;color:#134a39;font-size:20px">Project Management &amp; Task Tracking System</h2>
        <p style="margin:0 0 12px">${esc(greeting)}</p>
        <p style="margin:0 0 16px">Your account for the Project Management &amp; Task Tracking System has been successfully created.</p>
        <p style="margin:0 0 12px">Please find your login credentials below:</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border:1px solid #e5e7eb;border-radius:10px;background:#f8faf9;margin:0 0 16px">
          <tr><td style="padding:14px 16px 4px;font-size:13px;color:#6b7280">Login URL</td></tr>
          <tr><td style="padding:0 16px 12px"><a href="${esc(loginUrl)}" style="color:#2f6f57;font-weight:600">${esc(loginUrl)}</a></td></tr>
          <tr><td style="padding:0 16px 4px;font-size:13px;color:#6b7280">Email</td></tr>
          <tr><td style="padding:0 16px 12px;font-weight:600">${esc(email)}</td></tr>
          <tr><td style="padding:0 16px 4px;font-size:13px;color:#6b7280">Password</td></tr>
          <tr><td style="padding:0 16px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700;letter-spacing:.02em">${esc(opts.password)}</td></tr>
        </table>
        <p style="margin:0 0 12px">Please log in using the above credentials and change your password after the first login.</p>
        <p style="margin:0;color:#6b7280;font-size:14px">For any login-related assistance, please contact the IT Team.</p>
      </div>
    `;

    return this.sendHtmlEmail({ to: email, subject, html, text });
  }

  async sendOtpEmail(to: string, otp: string, purposeLabel: string) {
    const subject = `Gramik PMS — ${purposeLabel} OTP`;
    const text = [
      `Your Gramik PMS verification code is ${otp}.`,
      '',
      `Use this code to ${purposeLabel.toLowerCase()}.`,
      'It expires in 10 minutes. Do not share this code.',
    ].join('\n');
    const html = `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1f2937">
        <h2 style="margin:0 0 12px;color:#134a39">Gramik PMS</h2>
        <p style="margin:0 0 16px">Your verification code for <strong>${purposeLabel}</strong>:</p>
        <div style="font-size:32px;letter-spacing:8px;font-weight:700;color:#2f6f57;margin:8px 0 20px">${otp}</div>
        <p style="margin:0;color:#6b7280;font-size:14px">Expires in 10 minutes. Do not share this code.</p>
      </div>
    `;

    const transporter = this.getTransporter();
    if (!transporter) {
      this.logger.warn(
        `Mail not configured — OTP for ${to}: ${otp} (${purposeLabel})`,
      );
      return { delivered: false, logged: true };
    }

    try {
      await transporter.sendMail({
        from: this.getFrom(),
        to,
        subject,
        text,
        html,
      });
      this.logger.log(`OTP email delivered to ${to} (${purposeLabel})`);
      return { delivered: true, logged: false };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'unknown mail error';
      this.logger.error(`OTP email failed for ${to}: ${message}`);
      return { delivered: false, logged: true };
    }
  }
}
