import type { IncomingMessage, WhatsAppProvider } from './types.js';

/**
 * Provedor local para testes de webhook (POST /webhook/mock com { from, text }).
 */
export class MockProvider implements WhatsAppProvider {
  readonly name = 'mock';

  parseWebhook(payload: unknown): IncomingMessage[] {
    const body = payload as { from?: string; text?: string } | null;
    if (!body?.from || typeof body.text !== 'string') return [];
    return [{ from: body.from, text: body.text }];
  }

  async sendText(to: string, text: string): Promise<void> {
    console.log(`\n[MOCK -> ${to}]\n${text}\n`);
  }
}
