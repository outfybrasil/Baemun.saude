import http from 'node:http';
import { URL } from 'node:url';
import { BotEngine, parseReactivateCommand } from './engine/botEngine.js';
import { EvolutionProvider } from './providers/evolution.js';
import { MetaCloudProvider } from './providers/metaCloud.js';
import { MockProvider } from './providers/mock.js';
import type { WhatsAppProvider } from './providers/types.js';

const PORT = Number(process.env.PORT ?? 3000);
const SESSION_TTL_MINUTES = Number(process.env.SESSION_TTL_MINUTES ?? 30);
const HANDOFF_PAUSE_MINUTES = Number(process.env.HANDOFF_PAUSE_MINUTES ?? 240);
const PROVIDER_NAME = (process.env.WHATSAPP_PROVIDER ?? 'mock').toLowerCase();
const RACHEL_NOTIFY_NUMBER = process.env.RACHEL_NOTIFY_NUMBER?.replace(/\D/g, '') || undefined;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY?.trim() || undefined;

function createProvider(): WhatsAppProvider {
  switch (PROVIDER_NAME) {
    case 'evolution': {
      const apiUrl = process.env.EVOLUTION_API_URL;
      const apiKey = process.env.EVOLUTION_API_KEY;
      const instance = process.env.EVOLUTION_INSTANCE;
      if (!apiUrl || !apiKey || !instance) {
        throw new Error(
          'Defina EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_INSTANCE para usar o provedor evolution.',
        );
      }
      return new EvolutionProvider({ apiUrl, apiKey, instance });
    }

    case 'meta': {
      const accessToken = process.env.META_ACCESS_TOKEN;
      const phoneNumberId = process.env.META_PHONE_NUMBER_ID;
      if (!accessToken || !phoneNumberId) {
        throw new Error(
          'Defina META_ACCESS_TOKEN e META_PHONE_NUMBER_ID para usar o provedor meta.',
        );
      }
      return new MetaCloudProvider({
        accessToken,
        phoneNumberId,
        apiVersion: process.env.META_API_VERSION ?? 'v21.0',
      });
    }

    case 'mock':
    default:
      return new MockProvider();
  }
}

const provider = createProvider();
const engine = new BotEngine({
  sessionTtlMs: SESSION_TTL_MINUTES * 60 * 1000,
  handoffPauseMs: HANDOFF_PAUSE_MINUTES * 60 * 1000,
});

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  // Healthcheck
  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { status: 'ok', provider: provider.name });
    return;
  }

  // Verificação de webhook da Meta Cloud API
  if (req.method === 'GET' && (url.pathname === '/webhook' || url.pathname === '/webhook/meta')) {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    const expectedToken = process.env.META_VERIFY_TOKEN ?? 'baemun-webhook-token';

    if (mode === 'subscribe' && token === expectedToken && challenge) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(challenge);
      return;
    }

    sendJson(res, 403, { error: 'Token de verificação inválido' });
    return;
  }

  // Endpoint administrativo para Rachel/sistema reativar a automação de um paciente
  if (req.method === 'POST' && url.pathname === '/admin/reactivate') {
    if (ADMIN_API_KEY && req.headers['x-api-key'] !== ADMIN_API_KEY) {
      sendJson(res, 401, { error: 'Não autorizado' });
      return;
    }

    try {
      const body = (await readJsonBody(req)) as { userId?: string } | null;
      const userId = body?.userId?.replace(/\D/g, '');
      if (!userId) {
        sendJson(res, 400, { error: 'Informe o campo userId (somente dígitos com DDI).' });
        return;
      }

      const hadSession = engine.reactivateAutomation(userId);
      sendJson(res, 200, { ok: true, userId, reactivated: true, hadActiveSession: hadSession });
    } catch (error) {
      console.error('Erro ao reativar automação:', error);
      sendJson(res, 500, { error: 'Erro interno ao reativar automação' });
    }
    return;
  }

  // Recebimento de mensagens via webhook
  if (
    req.method === 'POST' &&
    (url.pathname === '/webhook' ||
      url.pathname === `/webhook/${provider.name}` ||
      url.pathname === '/webhook/evolution' ||
      url.pathname === '/webhook/meta' ||
      url.pathname === '/webhook/mock')
  ) {
    try {
      const payload = await readJsonBody(req);
      const messages = provider.parseWebhook(payload);
      const results = [];

      for (const msg of messages) {
        const staffCmd = parseReactivateCommand(msg.text);

        // 1) Comando "#reativar" enviado pela própria conta do WhatsApp (fromMe) dentro da conversa do paciente
        if (msg.fromMe && staffCmd.isCommand) {
          const targetId = staffCmd.targetUserId ?? msg.from;
          engine.reactivateAutomation(targetId);
          results.push({ from: targetId, action: 'reactivated_by_staff_chat' });
          continue;
        }

        // 2) Comando "#reativar <numero>" enviado pelo WhatsApp pessoal da Rachel
        if (RACHEL_NOTIFY_NUMBER && msg.from.replace(/\D/g, '') === RACHEL_NOTIFY_NUMBER && staffCmd.isCommand) {
          if (staffCmd.targetUserId) {
            engine.reactivateAutomation(staffCmd.targetUserId);
            await provider.sendText(
              RACHEL_NOTIFY_NUMBER,
              `✅ Automação reativada para o contato *${staffCmd.targetUserId}*.`,
            );
            results.push({ from: staffCmd.targetUserId, action: 'reactivated_by_rachel' });
          } else {
            await provider.sendText(
              RACHEL_NOTIFY_NUMBER,
              'Informe o número do paciente para reativar. Exemplo: *#reativar 5541999999999*',
            );
            results.push({ from: msg.from, action: 'reactivate_missing_number' });
          }
          continue;
        }

        const reply = engine.handleMessage(msg.from, msg.text);
        for (const text of reply.messages) {
          await provider.sendText(msg.from, text);
        }

        let notifiedRachel = false;
        if (reply.notification) {
          if (RACHEL_NOTIFY_NUMBER) {
            await provider.sendText(RACHEL_NOTIFY_NUMBER, reply.notification.message);
            notifiedRachel = true;
          } else {
            console.log('\n[NOTIFICAÇÃO PENDENTE -> Rachel (defina RACHEL_NOTIFY_NUMBER)]');
            console.log(reply.notification.message, '\n');
          }
        }

        results.push({
          from: msg.from,
          state: reply.state,
          handoffActive: reply.handoffActive,
          selectedModality: reply.selectedModality,
          notifiedRachel,
          replies: reply.messages,
        });
      }

      sendJson(res, 200, { ok: true, processed: results.length, results });
    } catch (error) {
      console.error('Erro ao processar webhook:', error);
      sendJson(res, 500, { error: 'Erro interno ao processar webhook' });
    }
    return;
  }

  sendJson(res, 404, { error: 'Rota não encontrada' });
});

server.listen(PORT, () => {
  console.log(`BAEMUN WhatsApp Bot rodando na porta ${PORT} (provedor: ${provider.name})`);
  console.log(`Webhook: POST http://localhost:${PORT}/webhook/${provider.name}`);
});
