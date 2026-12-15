import { parseReactivateCommand } from '../engine/botEngine.js';
import type { IncomingMessage, WhatsAppProvider } from './types.js';

export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
}

interface EvolutionWebhookPayload {
  event?: string;
  data?: {
    key?: {
      remoteJid?: string;
      fromMe?: boolean;
    };
    message?: {
      conversation?: string;
      extendedTextMessage?: {
        text?: string;
      };
    };
  };
}

/**
 * Adaptador para Evolution API (v1/v2).
 * Webhook esperado: evento MESSAGES_UPSERT apontando para POST /webhook/evolution.
 */
export class EvolutionProvider implements WhatsAppProvider {
  readonly name = 'evolution';

  constructor(private readonly config: EvolutionConfig) {}

  parseWebhook(payload: unknown): IncomingMessage[] {
    const body = payload as EvolutionWebhookPayload | null;
    if (!body?.data) return [];

    // Ignora eventos diferentes de recebimento de mensagem (quando o campo event existir)
    if (body.event && body.event.toLowerCase() !== 'messages.upsert' && body.event !== 'MESSAGES_UPSERT') {
      return [];
    }

    const key = body.data.key;
    if (!key?.remoteJid) return [];

    // Ignora mensagens de grupos (@g.us) e transmissões (status@broadcast)
    if (key.remoteJid.endsWith('@g.us') || key.remoteJid === 'status@broadcast') {
      return [];
    }

    const text =
      body.data.message?.conversation ??
      body.data.message?.extendedTextMessage?.text;

    if (!text) return [];

    const number = key.remoteJid.replace(/@s\.whatsapp\.net$/, '');

    // Mensagens enviadas pela própria conta só passam se forem comando administrativo (ex.: #reativar)
    if (key.fromMe) {
      if (parseReactivateCommand(text).isCommand) {
        return [{ from: number, text, fromMe: true }];
      }
      return [];
    }

    return [{ from: number, text }];
  }

  async sendText(to: string, text: string): Promise<void> {
    const baseUrl = this.config.apiUrl.replace(/\/+$/, '');
    const url = `${baseUrl}/message/sendText/${encodeURIComponent(this.config.instance)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: this.config.apiKey,
      },
      body: JSON.stringify({
        number: to,
        text,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Evolution API erro ${response.status}: ${errorBody}`);
    }
  }
}
