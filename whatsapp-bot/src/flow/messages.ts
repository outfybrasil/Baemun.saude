import { APPOINTMENT_MODALITY_LABELS, type AppointmentModality, type HandoffRequest } from './types.js';

/**
 * Mensagens oficiais do fluxo de WhatsApp da BAEMUN.
 *
 * Etapa 1 (concluída): Menu Inicial + Menu "Ainda não sou paciente" (1.1 a 1.9).
 * Etapa 2 (concluída): Menu "Já sou paciente" (2.1 a 2.6) + reaproveitamento de 1.4–1.7 em 2.5.
 */

export const MESSAGES = {
  mainMenu: `Olá! Seja bem-vindo(a) à BAEMUN.
Selecione uma das opções abaixo:

1️⃣ Ainda não sou paciente
2️⃣ Já sou paciente`,

  newPatientMenu: `🌿 *Ainda não sou paciente*

Selecione uma das opções abaixo:

1️⃣ Conheça a BAEMUN
2️⃣ Como funciona o atendimento
3️⃣ Áreas de atuação
4️⃣ Valores dos atendimentos
5️⃣ Modalidades e localização
6️⃣ Formas de pagamento
7️⃣ Perguntas frequentes
8️⃣ Agendar atendimento
9️⃣ Falar com a equipe BAEMUN
0️⃣ Voltar ao menu inicial`,

  // 1.1 — Conheça a BAEMUN
  about: `🌿 Conheça a BAEMUN

A BAEMUN nasceu com o propósito de aproximar a ciência das pessoas, promovendo a compreensão das doenças autoimunes, dos exames laboratoriais e dos mecanismos envolvidos na saúde e na doença.

Idealizada por Rachel Valente Gomes, biomédica, pós-graduada em Fitoterapia e graduanda em Nutrição, a BAEMUN oferece acompanhamento biomédico individualizado, fundamentado em evidências científicas e complementar ao acompanhamento médico.

Acreditamos que compreender o próprio organismo é uma parte importante do cuidado com a saúde.

Conheça mais em:
www.baemunsaude.com.br

BAEMUN — Compreender também faz parte do cuidado.

8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.2 — Como funciona o atendimento
  howItWorks: `🔬 Como funciona o atendimento?

O atendimento biomédico da BAEMUN é individualizado, considerando o histórico de saúde, os sintomas relatados, os exames laboratoriais e as particularidades de cada paciente.

O acompanhamento poderá envolver:

* Análise e interpretação de exames laboratoriais, dentro das atribuições biomédicas.
* Compreensão dos mecanismos fisiológicos e fisiopatológicos envolvidos nas doenças autoimunes.
* Avaliação da necessidade de exames laboratoriais complementares, conforme as atribuições profissionais.
* Educação científica em saúde.
* Orientações individualizadas dentro das habilitações profissionais.
* Acompanhamento da evolução dos marcadores laboratoriais.

O atendimento é complementar à assistência médica e não substitui consultas, diagnósticos ou tratamentos médicos.

8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.3 — Áreas de atuação
  areas: `🧬 *Áreas de atuação da BAEMUN*

Nosso trabalho é direcionado especialmente às doenças autoimunes e inflamatórias crônicas, com foco em:

• Doença celíaca.
• Tireoidite de Hashimoto.
• Doença de Crohn.
• Retocolite ulcerativa.
• Artrite reumatoide.

Também abordamos aspectos relacionados a:

• Saúde intestinal.
• Autoimunidade.
• Processos inflamatórios.
• Alterações metabólicas.
• Deficiências nutricionais identificadas laboratorialmente.
• Marcadores laboratoriais e sua evolução.

O acompanhamento é individualizado, fundamentado em evidências científicas e realizado dentro das atribuições profissionais da Biomedicina, de forma complementar ao acompanhamento médico.

8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.4 — Valores dos atendimentos
  pricing: `💳 *Valores dos atendimentos BAEMUN*

*Atendimento inicial*
• Online: R$ 350,00.
• Presencial: R$ 450,00.

*Atendimento de retorno*
• Online: R$ 200,00.
• Presencial: R$ 250,00.

Todos os atendimentos são individualizados, realizados mediante agendamento prévio e exclusivamente particulares.

6️⃣ Consultar formas de pagamento
8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.5 — Modalidades e localização
  modalities: `📍 *Modalidades de atendimento BAEMUN*

💻 *Atendimento online*
Realizado por videochamada, mediante agendamento prévio, proporcionando comodidade e acompanhamento à distância.

📍 *Atendimento presencial*
Realizado em Curitiba/PR.

Ambas as modalidades seguem a mesma proposta de acompanhamento biomédico individualizado, fundamentado em evidências científicas e complementar ao acompanhamento médico.

4️⃣ Consultar valores dos atendimentos
8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.6 — Formas de pagamento
  payment: `💳 *Formas de pagamento BAEMUN*

Os atendimentos são exclusivamente particulares e poderão ser pagos pelas seguintes modalidades:

• Pix.
• Cartão de crédito, por meio de link seguro de pagamento.
• Dinheiro, exclusivamente para atendimentos presenciais.

Os dados para pagamento e as orientações para confirmação do agendamento serão encaminhados no momento da reserva do horário.

4️⃣ Consultar valores dos atendimentos
8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.7 — Perguntas frequentes
  faq: `❓ *Perguntas frequentes — BAEMUN*

*1. A BAEMUN atende por planos de saúde?*
Os atendimentos são exclusivamente particulares.

*2. Preciso realizar exames antes do atendimento?*
Não é necessário realizar novos exames previamente. Entretanto, caso possua exames laboratoriais anteriores, estes deverão ser encaminhados digitalmente, pelo canal indicado pela BAEMUN, com no mínimo 24 horas de antecedência, para preparação individualizada do atendimento.

*3. Preciso ter uma doença autoimune diagnosticada?*
Não. O atendimento também é destinado a pessoas que desejam compreender melhor seus exames laboratoriais e aspectos relacionados à sua saúde, dentro das atribuições biomédicas.

*4. A BAEMUN emite nota fiscal?*
Será fornecido o documento fiscal correspondente ao serviço prestado, conforme a legislação aplicável.

*5. Posso deduzir o valor do atendimento no Imposto de Renda?*
Não. Os atendimentos biomédicos individuais não estão entre as despesas de saúde dedutíveis do Imposto de Renda da Pessoa Física.

*6. Como funciona a confirmação, o cancelamento e o reagendamento?*
A confirmação, o cancelamento ou o reagendamento do atendimento deverão ser realizados com, no mínimo, 24 horas de antecedência. Na ausência de confirmação, o horário reservado poderá ser disponibilizado para outro paciente.

____________________

Ainda possui alguma dúvida?

8️⃣ Agendar atendimento
9️⃣ Voltar ao menu anterior
0️⃣ Voltar ao menu inicial`,

  // 1.8 — Agendar atendimento (todas as 4 modalidades)
  scheduleMenu: `📅 *Agendar atendimento — BAEMUN*

Selecione o tipo de atendimento desejado:

1️⃣ Atendimento *inicial online*.
2️⃣ Atendimento *inicial presencial*.
3️⃣ Atendimento de *retorno online*.
4️⃣ Atendimento de *retorno presencial*.

9️⃣ Voltar ao menu anterior.
0️⃣ Voltar ao menu inicial.`,

  // 2 — Menu "Já sou paciente"
  existingPatientMenu: `💚 *Já sou paciente*

Selecione uma das opções abaixo:

1️⃣ Agendar retorno
2️⃣ Cancelar ou remarcar atendimento
3️⃣ Enviar exames e documentos
4️⃣ Dúvidas sobre orientações recebidas
5️⃣ Informações gerais e perguntas frequentes
6️⃣ Falar com a equipe BAEMUN
0️⃣ Voltar ao menu inicial`,

  // 2.1 — Agendar retorno (somente as duas modalidades de retorno)
  scheduleReturnMenu: `📅 *Agendar retorno — BAEMUN*

Selecione a modalidade de atendimento desejada:

1️⃣ Atendimento de *retorno online*.
2️⃣ Atendimento de *retorno presencial*.

9️⃣ Voltar ao menu anterior.
0️⃣ Voltar ao menu inicial.`,

  // Confirmação após escolha da modalidade (1.8 e 2.1) — suspende automação e inicia atendimento humano
  scheduleHandoff: (modality?: AppointmentModality) => {
    const header = modality
      ? `Modalidade selecionada: *${APPOINTMENT_MODALITY_LABELS[modality]}*.\n\n`
      : '';

    return `${header}🌿 Para prosseguirmos com seu agendamento, informe seu nome completo e data de nascimento.`;
  },

  // 2.2 — Cancelar e/ou remarcar atendimento
  cancelRescheduleHandoff: `📅 *Cancelamento e reagendamento — BAEMUN*

Solicitamos que o cancelamento ou reagendamento seja realizado com, no mínimo, 24 horas de antecedência.

Para prosseguir, informe:

• Nome completo.
• Data e horário do atendimento agendado.
• Se deseja cancelar ou remarcar o atendimento.

A equipe BAEMUN dará continuidade à sua solicitação.`,

  // 2.3 — Enviar exames e documentos
  sendExamsHandoff: `📄 *Envio de exames e documentos — BAEMUN*

Para possibilitar a análise prévia e a preparação individualizada do seu atendimento, solicitamos que os exames laboratoriais sejam encaminhados com, no mínimo, 24 horas de antecedência.

Por gentileza, informe seu nome completo, data da sua consulta e encaminhe os documentos por aqui, preferencialmente em formato PDF.

Certifique-se de que os documentos estejam completos e legíveis, contendo a identificação do paciente, a data de realização e os respectivos resultados.

A equipe BAEMUN confirmará o recebimento dos documentos.`,

  // 2.4 — Dúvidas sobre orientações recebidas
  guidanceQuestionsHandoff: `💬 *Dúvidas sobre orientações recebidas — BAEMUN*

Caso tenha alguma dúvida relacionada às orientações recebidas durante seu atendimento, informe seu nome completo e descreva brevemente sua dúvida.

Sua mensagem será encaminhada à biomédica responsável, que dará continuidade ao atendimento conforme sua disponibilidade.

⚠️ Atenção: este canal não se destina a atendimentos de urgência ou emergência. Nessas situações, procure um serviço de pronto atendimento ou pronto-socorro. Em caso de necessidade de assistência imediata, acione o SAMU pelo telefone 192.`,

  // 2.5 — Informações gerais e perguntas frequentes
  generalInfoMenu: `ℹ️ *Informações gerais — BAEMUN*

Selecione o assunto sobre o qual deseja obter informações:

1️⃣ Valores dos atendimentos.
2️⃣ Formas de pagamento.
3️⃣ Modalidades e localização.
4️⃣ Perguntas frequentes.

9️⃣ Voltar ao menu anterior.
0️⃣ Voltar ao menu inicial.`,

  // 1.9 e 2.6 — Falar com a equipe BAEMUN
  talkToTeamHandoff: `🌿 *Falar com a equipe BAEMUN*

Por gentileza, informe seu nome completo e como podemos ajudar.

Encaminhamos sua conversa para a equipe BAEMUN, que dará continuidade ao seu atendimento em breve.`,

  // Notificação interna enviada para Rachel
  rachelHandoffNotification: (request: HandoffRequest) => {
    const originLabel =
      request.origin === 'existing_patient' ? 'Já sou paciente' : 'Ainda não sou paciente';
    const modalityLine = request.modalityLabel
      ? `\n• *Modalidade:* ${request.modalityLabel}`
      : '';

    return `🔔 *Novo atendimento humano — BAEMUN*

• *Solicitação:* ${request.reasonLabel}${modalityLine}
• *Contato:* ${request.userId}
• *Origem:* ${originLabel}
• *Status:* Automação suspensa

_Para reativar a automação após finalizar o atendimento, envie *#reativar* na conversa do paciente ou *#reativar ${request.userId}* por aqui._`;
  },

  invalidOption: (validOptions: string[]) =>
    `Desculpe, não entendi sua resposta. Por favor, digite apenas o número de uma das opções disponíveis: *${validOptions.join(', ')}*.`,
} as const;
