import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BotEngine, normalizeInput, parseReactivateCommand } from '../src/engine/botEngine.js';
import { MESSAGES } from '../src/flow/messages.js';
import { EvolutionProvider } from '../src/providers/evolution.js';
import { MetaCloudProvider } from '../src/providers/metaCloud.js';

describe('normalizeInput & parseReactivateCommand', () => {
  it('normaliza números, emojis de tecla e pontuação simples', () => {
    assert.equal(normalizeInput('1'), '1');
    assert.equal(normalizeInput('  8  '), '8');
    assert.equal(normalizeInput('4️⃣'), '4');
    assert.equal(normalizeInput('9.'), '9');
    assert.equal(normalizeInput('0)'), '0');
    assert.equal(normalizeInput('Menu'), 'menu');
  });

  it('reconhece comandos #reativar e /reativar com ou sem número', () => {
    assert.deepEqual(parseReactivateCommand('#reativar'), { isCommand: true, targetUserId: undefined });
    assert.deepEqual(parseReactivateCommand('/reativar 55 41 99999-0001'), {
      isCommand: true,
      targetUserId: '5541999990001',
    });
    assert.deepEqual(parseReactivateCommand('#encerrar'), { isCommand: true, targetUserId: undefined });
    assert.deepEqual(parseReactivateCommand('Olá, tudo bem?'), { isCommand: false });
  });
});

describe('BotEngine — Etapa 1 (Ainda não sou paciente)', () => {
  it('inicia no menu principal ao receber a primeira mensagem', () => {
    const engine = new BotEngine();
    const reply = engine.handleMessage('5541999990001', 'Olá');

    assert.equal(reply.state, 'main_menu');
    assert.equal(reply.handoffActive, false);
    assert.deepEqual(reply.messages, [MESSAGES.mainMenu]);
  });

  it('percorre todas as opções 1.1 a 1.7 e volta corretamente com 9 e 0', () => {
    const engine = new BotEngine();
    const user = '5541999990002';

    engine.handleMessage(user, 'oi');
    let reply = engine.handleMessage(user, '1');
    assert.equal(reply.state, 'new_patient_menu');
    assert.deepEqual(reply.messages, [MESSAGES.newPatientMenu]);

    const cases: Array<[string, string, string]> = [
      ['1', 'about', MESSAGES.about],
      ['2', 'how_it_works', MESSAGES.howItWorks],
      ['3', 'areas', MESSAGES.areas],
      ['4', 'pricing', MESSAGES.pricing],
      ['5', 'modalities', MESSAGES.modalities],
      ['6', 'payment', MESSAGES.payment],
      ['7', 'faq', MESSAGES.faq],
    ];

    for (const [option, expectedState, expectedMessage] of cases) {
      reply = engine.handleMessage(user, option);
      assert.equal(reply.state, expectedState);
      assert.deepEqual(reply.messages, [expectedMessage]);

      // 9 volta ao menu anterior (new_patient_menu)
      reply = engine.handleMessage(user, '9');
      assert.equal(reply.state, 'new_patient_menu');
    }

    // 0 volta ao menu inicial
    reply = engine.handleMessage(user, '0');
    assert.equal(reply.state, 'main_menu');
  });

  it('suporta os atalhos cruzados entre Valores (1.4), Modalidades (1.5) e Pagamento (1.6)', () => {
    const engine = new BotEngine();
    const user = '5541999990003';

    engine.handleMessage(user, 'oi');
    engine.handleMessage(user, '1');

    let reply = engine.handleMessage(user, '4');
    assert.equal(reply.state, 'pricing');

    reply = engine.handleMessage(user, '6');
    assert.equal(reply.state, 'payment');

    reply = engine.handleMessage(user, '4');
    assert.equal(reply.state, 'pricing');

    engine.handleMessage(user, '9');
    reply = engine.handleMessage(user, '5');
    assert.equal(reply.state, 'modalities');

    reply = engine.handleMessage(user, '4');
    assert.equal(reply.state, 'pricing');
  });

  it('percorre 1.8 (Agendar atendimento), registra modalidade, notifica Rachel e pausa o bot', () => {
    const engine = new BotEngine();
    const user = '5541999990004';

    engine.handleMessage(user, 'oi');
    engine.handleMessage(user, '1');
    engine.handleMessage(user, '1'); // 1.1 Conheça a BAEMUN

    let reply = engine.handleMessage(user, '8');
    assert.equal(reply.state, 'schedule_menu');
    assert.equal(reply.handoffActive, false);
    assert.deepEqual(reply.messages, [MESSAGES.scheduleMenu]);

    reply = engine.handleMessage(user, '1');
    assert.equal(reply.state, 'schedule_handoff');
    assert.equal(reply.handoffActive, true);
    assert.equal(reply.selectedModality, 'inicial_online');
    assert.ok(reply.notification);
    assert.equal(reply.notification.request.modality, 'inicial_online');
    assert.equal(reply.notification.request.origin, 'new_patient');
    assert.match(reply.notification.message, /Atendimento inicial online/);
    assert.match(reply.messages[0], /nome completo e data de nascimento/i);

    assert.equal(engine.getHandoffRequests().length, 1);

    // Mensagens seguintes do paciente não disparam respostas automáticas
    reply = engine.handleMessage(user, 'Maria Silva, 10/05/1990');
    assert.equal(reply.handoffActive, true);
    assert.deepEqual(reply.messages, []);

    // Rachel reativa a automação -> próxima mensagem do paciente volta ao menu inicial
    const hadSession = engine.reactivateAutomation(user);
    assert.equal(hadSession, true);

    reply = engine.handleMessage(user, 'Oi novamente');
    assert.equal(reply.state, 'main_menu');
    assert.equal(reply.handoffActive, false);
  });

  it('oferece "Falar com a equipe BAEMUN" (opção 9) no menu 1', () => {
    const engine = new BotEngine();
    const user = '5541999990008';

    engine.handleMessage(user, 'oi');
    engine.handleMessage(user, '1');
    const reply = engine.handleMessage(user, '9');

    assert.equal(reply.state, 'talk_to_team_handoff');
    assert.equal(reply.handoffActive, true);
    assert.equal(reply.notification?.type, 'talk_to_team');
    assert.equal(reply.notification?.request.origin, 'new_patient');
  });
});

describe('BotEngine — Etapa 2 (Já sou paciente)', () => {
  it('2.1 Agendar retorno exibe apenas as 2 modalidades de retorno e notifica Rachel', () => {
    const engine = new BotEngine();
    const user = '5541999990007';

    engine.handleMessage(user, 'oi');
    let reply = engine.handleMessage(user, '2');
    assert.equal(reply.state, 'existing_patient_menu');

    reply = engine.handleMessage(user, '1');
    assert.equal(reply.state, 'schedule_return_menu');
    assert.deepEqual(reply.messages, [MESSAGES.scheduleReturnMenu]);

    // Opção 3 não existe no menu de retorno
    reply = engine.handleMessage(user, '3');
    assert.equal(reply.state, 'schedule_return_menu');
    assert.match(reply.messages[0], /opções disponíveis/i);

    // 2 -> Atendimento de retorno presencial
    reply = engine.handleMessage(user, '2');
    assert.equal(reply.state, 'schedule_handoff');
    assert.equal(reply.handoffActive, true);
    assert.equal(reply.selectedModality, 'retorno_presencial');
    assert.equal(reply.notification?.request.origin, 'existing_patient');
    assert.match(reply.messages[0], /nome completo e data de nascimento/i);
  });

  it('2.2, 2.3, 2.4 e 2.6 enviam as mensagens oficiais, notificam Rachel e suspendem a automação', () => {
    const cases: Array<[string, string, string, string]> = [
      ['2', 'cancel_reschedule_handoff', MESSAGES.cancelRescheduleHandoff, 'cancel_or_reschedule'],
      ['3', 'send_exams_handoff', MESSAGES.sendExamsHandoff, 'send_exams'],
      ['4', 'guidance_questions_handoff', MESSAGES.guidanceQuestionsHandoff, 'guidance_questions'],
      ['6', 'talk_to_team_handoff', MESSAGES.talkToTeamHandoff, 'talk_to_team'],
    ];

    for (const [option, expectedState, expectedMessage, expectedReason] of cases) {
      const engine = new BotEngine();
      const user = `554199999100${option}`;

      engine.handleMessage(user, 'oi');
      engine.handleMessage(user, '2');
      const reply = engine.handleMessage(user, option);

      assert.equal(reply.state, expectedState);
      assert.equal(reply.handoffActive, true);
      assert.deepEqual(reply.messages, [expectedMessage]);
      assert.equal(reply.notification?.type, expectedReason);
      assert.equal(reply.notification?.request.origin, 'existing_patient');
    }
  });

  it('2.5 Informações gerais reaproveita 1.4–1.7 e o comando 9 respeita o menu de origem', () => {
    const engine = new BotEngine();
    const user = '5541999990009';

    engine.handleMessage(user, 'oi');
    engine.handleMessage(user, '2'); // Já sou paciente

    let reply = engine.handleMessage(user, '5'); // 2.5 Informações gerais
    assert.equal(reply.state, 'general_info_menu');
    assert.deepEqual(reply.messages, [MESSAGES.generalInfoMenu]);

    // 1 -> Valores (1.4) -> 6 -> Formas de pagamento (1.6) -> 9 deve voltar para general_info_menu!
    reply = engine.handleMessage(user, '1');
    assert.equal(reply.state, 'pricing');
    assert.deepEqual(reply.messages, [MESSAGES.pricing]);

    reply = engine.handleMessage(user, '6');
    assert.equal(reply.state, 'payment');

    reply = engine.handleMessage(user, '9');
    assert.equal(reply.state, 'general_info_menu');

    // 3 -> Modalidades (1.5) -> 9 -> general_info_menu
    reply = engine.handleMessage(user, '3');
    assert.equal(reply.state, 'modalities');
    reply = engine.handleMessage(user, '9');
    assert.equal(reply.state, 'general_info_menu');

    // 4 -> FAQ (1.7) -> 9 -> general_info_menu -> 9 -> existing_patient_menu
    reply = engine.handleMessage(user, '4');
    assert.equal(reply.state, 'faq');
    reply = engine.handleMessage(user, '9');
    assert.equal(reply.state, 'general_info_menu');
    reply = engine.handleMessage(user, '9');
    assert.equal(reply.state, 'existing_patient_menu');
  });

  it('expira sessão inativa e reinicia no menu principal', () => {
    let fakeTime = 1_000_000;
    const engine = new BotEngine({
      sessionTtlMs: 60_000,
      now: () => fakeTime,
    });
    const user = '5541999990006';

    engine.handleMessage(user, 'oi');
    engine.handleMessage(user, '1');
    assert.equal(engine.getSession(user)?.currentNodeId, 'new_patient_menu');

    fakeTime += 120_000;
    const reply = engine.handleMessage(user, '4');
    assert.equal(reply.state, 'main_menu');
  });
});

describe('Adaptadores de Webhook', () => {
  it('EvolutionProvider extrai mensagem de texto, ignora fromMe comum mas aceita #reativar', () => {
    const provider = new EvolutionProvider({
      apiUrl: 'https://example.com',
      apiKey: 'secret',
      instance: 'baemun',
    });

    const parsed = provider.parseWebhook({
      event: 'messages.upsert',
      data: {
        key: { remoteJid: '5541988887777@s.whatsapp.net', fromMe: false },
        message: { conversation: '1' },
      },
    });
    assert.deepEqual(parsed, [{ from: '5541988887777', text: '1' }]);

    const ignoredSelf = provider.parseWebhook({
      event: 'messages.upsert',
      data: {
        key: { remoteJid: '5541988887777@s.whatsapp.net', fromMe: true },
        message: { conversation: 'Olá, já te respondo!' },
      },
    });
    assert.deepEqual(ignoredSelf, []);

    const reactivateSelf = provider.parseWebhook({
      event: 'messages.upsert',
      data: {
        key: { remoteJid: '5541988887777@s.whatsapp.net', fromMe: true },
        message: { conversation: '#reativar' },
      },
    });
    assert.deepEqual(reactivateSelf, [{ from: '5541988887777', text: '#reativar', fromMe: true }]);
  });

  it('MetaCloudProvider extrai mensagem de texto do webhook oficial', () => {
    const provider = new MetaCloudProvider({
      accessToken: 'token',
      phoneNumberId: '12345',
    });

    const parsed = provider.parseWebhook({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    from: '5541977776666',
                    type: 'text',
                    text: { body: '4' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    assert.deepEqual(parsed, [{ from: '5541977776666', text: '4' }]);
  });
});
