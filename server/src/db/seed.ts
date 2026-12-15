import { fileURLToPath } from 'node:url';
import { hashPassword } from '../auth/crypto.js';
import { pool } from './pool.js';
import { runMigrations } from './migrate.js';

export async function runSeed(): Promise<void> {
  await runMigrations();

  // 1. Cria usuário admin padrão da Rachel (se não existir)
  const adminEmail = (process.env.ADMIN_EMAIL ?? 'rachel@baemunsaude.com.br').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'Baemun@2026';
  const adminName = process.env.ADMIN_NAME ?? 'Rachel Valente Gomes';

  const existingAdmin = await pool.query('SELECT id FROM admin_users WHERE email = $1', [adminEmail]);
  if (existingAdmin.rowCount === 0) {
    await pool.query(
      'INSERT INTO admin_users (name, email, password_hash) VALUES ($1, $2, $3)',
      [adminName, adminEmail, hashPassword(adminPassword)],
    );
    console.log(`Admin criado: ${adminEmail}`);
  }

  // 2. Cria grade padrão (Segunda a Sexta, 08:30–12:00 e 13:30–18:00) se não houver nenhuma regra
  const existingRules = await pool.query('SELECT COUNT(*)::int AS total FROM availability_rules');
  if (existingRules.rows[0].total === 0) {
    const defaultDays = [1, 2, 3, 4, 5]; // Seg a Sex
    for (const day of defaultDays) {
      await pool.query(
        `INSERT INTO availability_rules (day_of_week, start_time, end_time, allowed_modality, in_person_auto_confirm, active)
         VALUES ($1, '08:30', '12:00', 'BOTH', FALSE, TRUE),
                ($1, '13:30', '18:00', 'BOTH', FALSE, TRUE)`,
        [day],
      );
    }
    console.log('Regras padrão de disponibilidade criadas (Seg-Sex).');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runSeed()
    .then(() => {
      console.log('Seed concluído.');
      return pool.end();
    })
    .catch((err) => {
      console.error('Erro ao executar seed:', err);
      process.exit(1);
    });
}
