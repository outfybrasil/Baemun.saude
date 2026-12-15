import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { BotEngine } from './engine/botEngine.js';

const engine = new BotEngine();
const userId = '5541999999999';

async function main(): Promise<void> {
  const rl = readline.createInterface({ input, output });

  console.log('====================================================');
  console.log('  BAEMUN | Simulador de WhatsApp (Etapas 1 e 2)');
  console.log('  Digite qualquer mensagem para iniciar (ex.: "oi").');
  console.log('  Comandos: /reativar (Rachel reativa) | /reset | /sair');
  console.log('====================================================\n');

  try {
    while (true) {
      const text = await rl.question('Você > ');
      const trimmed = text.trim();

      if (trimmed === '/sair') {
        break;
      }

      if (trimmed === '/reset' || trimmed === '/reativar') {
        engine.reactivateAutomation(userId);
        console.log('\n[Automação reativada pela equipe — próxima mensagem reinicia no menu inicial]\n');
        continue;
      }

      const reply = engine.handleMessage(userId, trimmed);

      if (reply.messages.length === 0 && reply.handoffActive) {
        console.log('\n[Bot pausado — conversa em atendimento humano. Digite "0" para voltar ao menu.]\n');
        continue;
      }

      for (const message of reply.messages) {
        console.log(`\nBAEMUN [${reply.state}] >\n${message}\n`);
      }

      if (reply.notification) {
        console.log(`[NOTIFICAÇÃO -> Rachel]\n${reply.notification.message}\n`);
      }
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
