# BAEMUN — Bot de WhatsApp (Atendimento Automatizado sem IA)

Fluxo determinístico completo em Node.js + TypeScript, sem dependências de runtime, pronto para conectar à **Evolution API** ou à **WhatsApp Cloud API (Meta)**.

## Fluxo implementado

- **Etapa 1 — Ainda não sou paciente (1.1 a 1.9):**
  - `1.1` Conheça a BAEMUN, `1.2` Como funciona, `1.3` Áreas de atuação, `1.4` Valores, `1.5` Modalidades e localização, `1.6` Formas de pagamento, `1.7` Perguntas frequentes
  - `1.8` Agendar atendimento (4 modalidades, registra modalidade, notifica Rachel e suspende automação)
  - `1.9` Falar com a equipe BAEMUN (notifica Rachel e suspende automação)
- **Etapa 2 — Já sou paciente (2.1 a 2.6):**
  - `2.1` Agendar retorno (somente as 2 modalidades de retorno)
  - `2.2` Cancelar e/ou remarcar atendimento
  - `2.3` Enviar exames e documentos
  - `2.4` Dúvidas sobre orientações recebidas (com aviso de urgência/emergência SAMU 192)
  - `2.5` Informações gerais e perguntas frequentes (reaproveita 1.4, 1.5, 1.6 e 1.7 respeitando o menu de origem ao digitar `9`)
  - `2.6` Falar com a equipe BAEMUN

## Como a Rachel reativa a automação após o atendimento humano

Quando o paciente entra em atendimento humano, a automação fica suspensa automaticamente. Ao finalizar, a Rachel pode reativá-la de 3 formas:

1. **Na própria conversa do paciente (Evolution API):** enviar `#reativar` ou `/reativar`.
2. **Pelo WhatsApp da Rachel (`RACHEL_NOTIFY_NUMBER`):** enviar `#reativar 5541999999999`.
3. **Via API HTTP:** `POST /admin/reactivate` com `{ "userId": "5541999999999" }` (opcionalmente com header `x-api-key` se `ADMIN_API_KEY` estiver configurado).

## Como testar agora (sem WhatsApp conectado)

```bash
cd whatsapp-bot
npm install

# Rodar os testes automatizados
npm test

# Abrir o simulador interativo no terminal
npm run sim
```

## Como conectar ao WhatsApp

1. Copie `.env.example` para `.env` e preencha:
   - `RACHEL_NOTIFY_NUMBER` (WhatsApp da Rachel para receber notificações).
   - **Evolution API:** `WHATSAPP_PROVIDER=evolution`, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE` e webhook `MESSAGES_UPSERT` em `POST https://seu-dominio/webhook/evolution`.
   - **WhatsApp Cloud API (Meta):** `WHATSAPP_PROVIDER=meta`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID` e webhook em `https://seu-dominio/webhook/meta`.
2. Compile e inicie:

```bash
npm run build
npm start
```
