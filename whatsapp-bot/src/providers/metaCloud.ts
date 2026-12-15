import type { IncomingMessage, WhatsAppProvider } from './types.js';

export interface MetaCloudConfig {
  accessToken: string;
  phoneNumberId: string;
  apiVersion?: string;
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from?: string;
          type?: string;
          text?: {
            body?: string;
          };
        }>;
      };
    }>;
  }>;
}

/**
 * Adaptador para a API oficial do WhatsApp Cloud (Meta).
 * Webhook: GET /webhook/meta (verificação) e POST /webhook/meta (mensagens).
 */
export class MetaCloudProvider implements WhatsAppProvider {
  readonly name = 'meta';
  private readonly apiVersion: string;

  constructor(private readonly config: MetaCloudConfig) {
    this.apiVersion = config.apiVersion ?? 'v21.0';
  }

  parseWebhook(payload: unknown): IncomingMessage[] {
    const body = payload as MetaWebhookPayload | null;
    if (!body?.entry) return [];

    const incoming: IncomingMessage[] = [];

    for (const entry of body.entry) {
      for (const change of entry.changes ?? []) {
        for (const msg of change.value?.messages ?? []) {
          if (msg.type === 'text' && msg.from && msg.text?.body) {
            incoming.push({
              from: msg.from,
              text: msg.text.body,
            });
          }
        }
      }
    }

    return incoming;
  }

  async sendText(to: string, text: string): Promise<void> {
    const url = `https://graph.facebook.com/${this.apiVersion}/${this.config.phoneNumberId}/messages`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: {
          preview_url: false,
          body: text,
        },
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Meta Cloud API erro ${response.status}: ${errorBody}`);
    }
  }
}
