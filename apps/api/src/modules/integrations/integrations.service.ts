import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);
  private openUntil = 0;

  async sendTransactionalEmail(
    to: string,
    subject: string,
    text: string,
  ) {
    if (Date.now() < this.openUntil) {
      throw new Error('Email provider circuit is open');
    }
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey || apiKey.includes('replace')) {
      this.logger.warn('Email provider is not configured; message safely skipped');
      return { skipped: true };
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Aimbeat Test <onboarding@resend.dev>',
          to: [to],
          subject,
          text,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 429 || response.status >= 500) {
        this.openUntil = Date.now() + 30_000;
        throw new Error(`Email provider returned ${response.status}`);
      }
      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Email provider rejected request: ${body.slice(0, 200)}`);
      }
      return await response.json();
    } catch (error) {
      this.openUntil = Date.now() + 30_000;
      throw error;
    }
  }
}
