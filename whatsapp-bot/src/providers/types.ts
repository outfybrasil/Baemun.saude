export interface IncomingMessage {
  /** Identificador único do contato (ex.: número com DDI, sem espaços). */
  from: string;
  /** Texto recebido do contato (ou comando enviado pela própria equipe quando fromMe=true). */
  text: string;
  /** Indica se a mensagem foi enviada pela própria conta do WhatsApp (usado para comandos como #reativar). */
  fromMe?: boolean;
}

export interface WhatsAppProvider {
  readonly name: string;
  /** Extrai mensagens de texto recebidas a partir do payload do webhook do provedor. */
  parseWebhook(payload: unknown): IncomingMessage[];
  /** Envia uma mensagem de texto para o contato. */
  sendText(to: string, text: string): Promise<void>;
}
