import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  JWT_COOKIE_NAME,
  parseCookies,
  signJwt,
  verifyJwt,
  verifyPassword,
  type AdminTokenPayload,
} from './auth/crypto.js';
import { pool } from './db/pool.js';
import { runSeed } from './db/seed.js';
import {
  computeAvailableSlots,
  determineEligibility,
  determineInitialStatus,
  localDateMinutesToUtc,
  normalizeCpf,
  normalizeWhatsApp,
  type AllowedModality,
  type AppointmentModality,
  type AppointmentStatus,
  type AppointmentType,
  type AvailabilityRule,
  type SchedulingSettings,
} from './domain/scheduling.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATIC_ROOT = path.resolve(process.env.STATIC_ROOT ?? path.resolve(__dirname, '../..'));
const PORT = Number(process.env.PORT ?? 3001);
const JWT_SECRET = process.env.JWT_SECRET ?? 'baemun-dev-secret-change-in-production';
const IS_PROD = process.env.NODE_ENV === 'production';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

function sendJson(res: http.ServerResponse, status: number, data: unknown, extraHeaders: Record<string, string> = {}): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody<T = Record<string, unknown>>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error('Payload muito grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({} as T);
        return;
      }
      try {
        resolve(JSON.parse(raw) as T);
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthenticatedAdmin(req: http.IncomingMessage): AdminTokenPayload | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[JWT_COOKIE_NAME];
  if (!token) return null;
  return verifyJwt(token, JWT_SECRET);
}

async function loadSettings(): Promise<SchedulingSettings & { whatsappContactNumber: string }> {
  const res = await pool.query('SELECT * FROM settings WHERE id = 1');
  const row = res.rows[0];
  return {
    initialDurationMinutes: row?.initial_duration_minutes ?? 150,
    returnDurationMinutes: row?.return_duration_minutes ?? 60,
    minNoticeHours: row?.min_notice_hours ?? 24,
    bufferMinutes: row?.buffer_minutes ?? 15,
    slotStepMinutes: row?.slot_step_minutes ?? 30,
    timezoneOffsetMinutes: -180,
    allowReturningInitial: row?.allow_returning_initial ?? true,
    defaultInPersonAutoConfirm: row?.default_in_person_auto_confirm ?? false,
    whatsappContactNumber: row?.whatsapp_contact_number ?? '5541999999999',
  };
}

async function loadRules(): Promise<AvailabilityRule[]> {
  const res = await pool.query(
    `SELECT id, day_of_week, start_time::text, end_time::text, allowed_modality, in_person_auto_confirm, active
     FROM availability_rules
     ORDER BY day_of_week ASC, start_time ASC`,
  );
  return res.rows.map((r) => ({
    id: r.id,
    dayOfWeek: Number(r.day_of_week),
    startTime: r.start_time.slice(0, 5),
    endTime: r.end_time.slice(0, 5),
    allowedModality: r.allowed_modality as AllowedModality,
    inPersonAutoConfirm: Boolean(r.in_person_auto_confirm),
    active: Boolean(r.active),
  }));
}

async function getDaySlots(dateStr: string, modality: AppointmentModality, type: AppointmentType) {
  const [settings, rules] = await Promise.all([loadSettings(), loadRules()]);
  const dayStart = localDateMinutesToUtc(dateStr, 0, settings.timezoneOffsetMinutes);
  const dayEnd = localDateMinutesToUtc(dateStr, 24 * 60, settings.timezoneOffsetMinutes);
  // Margem de 1 dia para garantir captura de buffers na virada
  const queryStart = new Date(dayStart.getTime() - 24 * 60 * 60_000);
  const queryEnd = new Date(dayEnd.getTime() + 24 * 60 * 60_000);

  const [apptsRes, blocksRes] = await Promise.all([
    pool.query(
      `SELECT starts_at, ends_at FROM appointments
       WHERE status IN ('PENDING_CONFIRMATION', 'CONFIRMED')
         AND starts_at < $2 AND ends_at > $1`,
      [queryStart, queryEnd],
    ),
    pool.query(
      `SELECT starts_at, ends_at FROM blocked_slots
       WHERE starts_at < $2 AND ends_at > $1`,
      [queryStart, queryEnd],
    ),
  ]);

  return computeAvailableSlots({
    dateStr,
    modality,
    type,
    rules,
    busyAppointments: apptsRes.rows.map((r) => ({ startsAt: new Date(r.starts_at), endsAt: new Date(r.ends_at) })),
    blockedSlots: blocksRes.rows.map((r) => ({ startsAt: new Date(r.starts_at), endsAt: new Date(r.ends_at) })),
    settings,
  });
}

async function serveStatic(res: http.ServerResponse, pathname: string): Promise<boolean> {
  // Bloqueia acesso direto às pastas internas do servidor/bot/deploy
  if (
    pathname.startsWith('/server') ||
    pathname.startsWith('/whatsapp-bot') ||
    pathname.startsWith('/deploy') ||
    pathname.includes('..')
  ) {
    return false;
  }

  let filePath = path.join(STATIC_ROOT, pathname === '/' ? 'index.html' : pathname);
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method ?? 'GET';

  try {
    // =========================================================================
    // HEALTHCHECK
    // =========================================================================
    if (method === 'GET' && pathname === '/api/health') {
      await pool.query('SELECT 1');
      sendJson(res, 200, { ok: true, service: 'baemun-scheduling' });
      return;
    }

    // =========================================================================
    // ROTAS PÚBLICAS (/api/public/*)
    // =========================================================================
    if (method === 'GET' && pathname === '/api/public/settings') {
      const settings = await loadSettings();
      sendJson(res, 200, {
        initialDurationMinutes: settings.initialDurationMinutes,
        returnDurationMinutes: settings.returnDurationMinutes,
        minNoticeHours: settings.minNoticeHours,
        allowReturningInitial: settings.allowReturningInitial,
        whatsappContactNumber: settings.whatsappContactNumber,
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/public/identify') {
      const body = await readJsonBody<{ whatsapp?: string; email?: string; cpf?: string }>(req);
      const whatsapp = body.whatsapp ? normalizeWhatsApp(body.whatsapp) : '';
      const email = body.email?.trim().toLowerCase() || '';
      const cpf = normalizeCpf(body.cpf);

      if (!whatsapp && !email && !cpf) {
        sendJson(res, 400, { error: 'Informe WhatsApp, e-mail ou CPF para identificação.' });
        return;
      }

      const settings = await loadSettings();
      const queryRes = await pool.query(
        `SELECT p.id, p.name, p.whatsapp, p.email, p.has_completed_initial,
                EXISTS (
                  SELECT 1 FROM appointments a
                  WHERE a.patient_id = p.id AND a.status = 'COMPLETED'
                ) AS has_completed_appt
         FROM patients p
         WHERE ($1 <> '' AND p.whatsapp = $1)
            OR ($2 <> '' AND LOWER(p.email) = $2)
            OR ($3::text IS NOT NULL AND p.cpf = $3)
         LIMIT 1`,
        [whatsapp, email, cpf],
      );

      if (queryRes.rowCount === 0) {
        const eligibility = determineEligibility(false, settings);
        sendJson(res, 200, {
          found: false,
          hasCompletedInitial: false,
          ...eligibility,
        });
        return;
      }

      const patient = queryRes.rows[0];
      const hasCompletedInitial = Boolean(patient.has_completed_initial || patient.has_completed_appt);
      const eligibility = determineEligibility(hasCompletedInitial, settings);

      sendJson(res, 200, {
        found: true,
        patient: {
          name: patient.name,
          whatsapp: patient.whatsapp,
          email: patient.email ?? '',
        },
        hasCompletedInitial,
        ...eligibility,
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/public/availability') {
      const dateStr = url.searchParams.get('date') ?? '';
      const modality = url.searchParams.get('modality') as AppointmentModality;
      const type = url.searchParams.get('type') as AppointmentType;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        sendJson(res, 400, { error: 'Parâmetro date inválido (use YYYY-MM-DD).' });
        return;
      }
      if (modality !== 'ONLINE' && modality !== 'IN_PERSON') {
        sendJson(res, 400, { error: 'Modalidade inválida.' });
        return;
      }
      if (type !== 'INITIAL' && type !== 'RETURN') {
        sendJson(res, 400, { error: 'Tipo de atendimento inválido.' });
        return;
      }

      const slots = await getDaySlots(dateStr, modality, type);
      sendJson(res, 200, { date: dateStr, modality, type, slots });
      return;
    }

    if (method === 'GET' && pathname === '/api/public/available-days') {
      const monthStr = url.searchParams.get('month') ?? '';
      const modality = url.searchParams.get('modality') as AppointmentModality;
      const type = url.searchParams.get('type') as AppointmentType;

      if (!/^\d{4}-\d{2}$/.test(monthStr) || (modality !== 'ONLINE' && modality !== 'IN_PERSON') || (type !== 'INITIAL' && type !== 'RETURN')) {
        sendJson(res, 400, { error: 'Parâmetros inválidos.' });
        return;
      }

      const [year, month] = monthStr.split('-').map(Number);
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const [settings, rules] = await Promise.all([loadSettings(), loadRules()]);

      const monthStart = localDateMinutesToUtc(`${monthStr}-01`, 0, settings.timezoneOffsetMinutes);
      const monthEnd = localDateMinutesToUtc(
        `${monthStr}-${String(daysInMonth).padStart(2, '0')}`,
        24 * 60,
        settings.timezoneOffsetMinutes,
      );

      const [apptsRes, blocksRes] = await Promise.all([
        pool.query(
          `SELECT starts_at, ends_at FROM appointments
           WHERE status IN ('PENDING_CONFIRMATION', 'CONFIRMED')
             AND starts_at < $2 AND ends_at > $1`,
          [new Date(monthStart.getTime() - 86_400_000), new Date(monthEnd.getTime() + 86_400_000)],
        ),
        pool.query(
          `SELECT starts_at, ends_at FROM blocked_slots
           WHERE starts_at < $2 AND ends_at > $1`,
          [new Date(monthStart.getTime() - 86_400_000), new Date(monthEnd.getTime() + 86_400_000)],
        ),
      ]);

      const busyAppointments = apptsRes.rows.map((r) => ({ startsAt: new Date(r.starts_at), endsAt: new Date(r.ends_at) }));
      const blockedSlots = blocksRes.rows.map((r) => ({ startsAt: new Date(r.starts_at), endsAt: new Date(r.ends_at) }));
      const now = new Date();
      const availableDays: string[] = [];

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${monthStr}-${String(d).padStart(2, '0')}`;
        const slots = computeAvailableSlots({
          dateStr,
          modality,
          type,
          rules,
          busyAppointments,
          blockedSlots,
          settings,
          now,
        });
        if (slots.length > 0) availableDays.push(dateStr);
      }

      sendJson(res, 200, { month: monthStr, availableDays });
      return;
    }

    if (method === 'POST' && pathname === '/api/public/appointments') {
      const body = await readJsonBody<{
        name?: string;
        whatsapp?: string;
        email?: string;
        cpf?: string;
        type?: AppointmentType;
        modality?: AppointmentModality;
        date?: string;
        startsAtIso?: string;
      }>(req);

      const name = body.name?.trim() ?? '';
      const whatsapp = normalizeWhatsApp(body.whatsapp ?? '');
      const email = body.email?.trim().toLowerCase() || null;
      const cpf = normalizeCpf(body.cpf);
      const modality = body.modality;
      const requestedType = body.type;
      const dateStr = body.date ?? '';
      const startsAtIso = body.startsAtIso ?? '';

      if (name.length < 3) {
        sendJson(res, 400, { error: 'Informe seu nome completo.' });
        return;
      }
      if (whatsapp.length < 12) {
        sendJson(res, 400, { error: 'Informe um número de WhatsApp válido com DDD.' });
        return;
      }
      if (modality !== 'ONLINE' && modality !== 'IN_PERSON') {
        sendJson(res, 400, { error: 'Modalidade inválida.' });
        return;
      }
      if (requestedType !== 'INITIAL' && requestedType !== 'RETURN') {
        sendJson(res, 400, { error: 'Tipo de atendimento inválido.' });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !startsAtIso) {
        sendJson(res, 400, { error: 'Data e horário obrigatórios.' });
        return;
      }

      const settings = await loadSettings();

      // Busca ou cria paciente (dados cadastrais básicos — LGPD)
      let patientRes = await pool.query(
        `SELECT id, name, whatsapp, email, has_completed_initial,
                EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = patients.id AND a.status = 'COMPLETED') AS has_completed_appt
         FROM patients WHERE whatsapp = $1 LIMIT 1`,
        [whatsapp],
      );

      let patientId: string;
      let hasCompletedInitial = false;

      if (patientRes.rowCount === 0) {
        const insertPatient = await pool.query(
          `INSERT INTO patients (name, whatsapp, email, cpf)
           VALUES ($1, $2, $3, $4)
           RETURNING id, has_completed_initial`,
          [name, whatsapp, email, cpf],
        );
        patientId = insertPatient.rows[0].id;
      } else {
        patientId = patientRes.rows[0].id;
        hasCompletedInitial = Boolean(
          patientRes.rows[0].has_completed_initial || patientRes.rows[0].has_completed_appt,
        );
        // Atualiza nome/e-mail se enviados
        await pool.query(
          `UPDATE patients SET name = $2, email = COALESCE($3, email), cpf = COALESCE($4, cpf), updated_at = NOW()
           WHERE id = $1`,
          [patientId, name, email, cpf],
        );
      }

      // Garante elegibilidade no servidor (impede burlar Retorno 1h sem 1º atendimento concluído)
      const eligibility = determineEligibility(hasCompletedInitial, settings);
      const isAllowed = eligibility.allowedTypes.some((t) => t.type === requestedType);
      if (!isAllowed) {
        sendJson(res, 400, {
          error: 'Atendimento de retorno disponível apenas após a conclusão do primeiro atendimento.',
        });
        return;
      }

      // Revalida se o bloco inteiro (150min ou 60min) ainda está disponível
      const slots = await getDaySlots(dateStr, modality, requestedType);
      const chosenSlot = slots.find((s) => s.startsAtIso === startsAtIso);
      if (!chosenSlot) {
        sendJson(res, 409, {
          error: 'Este horário acabou de ficar indisponível. Por favor, escolha outro horário.',
        });
        return;
      }

      const durationMinutes =
        requestedType === 'INITIAL' ? settings.initialDurationMinutes : settings.returnDurationMinutes;
      const status = determineInitialStatus(
        modality,
        chosenSlot.autoConfirm,
        settings.defaultInPersonAutoConfirm,
      );

      try {
        const apptRes = await pool.query(
          `INSERT INTO appointments (patient_id, type, modality, status, starts_at, ends_at, duration_minutes, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'PATIENT')
           RETURNING id, type, modality, status, starts_at, ends_at, duration_minutes`,
          [patientId, requestedType, modality, status, chosenSlot.startsAtIso, chosenSlot.endsAtIso, durationMinutes],
        );

        const appt = apptRes.rows[0];
        sendJson(res, 201, {
          appointment: {
            id: appt.id,
            patientName: name,
            type: appt.type,
            modality: appt.modality,
            status: appt.status,
            date: dateStr,
            startTime: chosenSlot.startTime,
            endTime: chosenSlot.endTime,
            durationMinutes: appt.duration_minutes,
            startsAt: appt.starts_at,
            endsAt: appt.ends_at,
          },
          whatsappContactNumber: settings.whatsappContactNumber,
        });
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr.code === '23P01') {
          sendJson(res, 409, {
            error: 'Este horário acabou de ser reservado por outro paciente. Escolha outro horário disponível.',
          });
          return;
        }
        throw err;
      }
      return;
    }

    // =========================================================================
    // AUTENTICAÇÃO ADMIN (/api/auth/*)
    // =========================================================================
    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody<{ email?: string; password?: string }>(req);
      const email = body.email?.trim().toLowerCase() ?? '';
      const password = body.password ?? '';

      const userRes = await pool.query(
        'SELECT id, name, email, password_hash FROM admin_users WHERE email = $1 LIMIT 1',
        [email],
      );

      if (userRes.rowCount === 0 || !verifyPassword(password, userRes.rows[0].password_hash)) {
        sendJson(res, 401, { error: 'E-mail ou senha inválidos.' });
        return;
      }

      const user = userRes.rows[0];
      const token = signJwt({ sub: user.id, email: user.email, name: user.name }, JWT_SECRET);
      const isHttps = req.headers['x-forwarded-proto'] === 'https';
      sendJson(
        res,
        200,
        { user: { id: user.id, name: user.name, email: user.email } },
        { 'Set-Cookie': buildSessionCookie(token, isHttps) },
      );
      return;
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const isHttps = req.headers['x-forwarded-proto'] === 'https';
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildClearSessionCookie(isHttps) });
      return;
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const admin = getAuthenticatedAdmin(req);
      if (!admin) {
        sendJson(res, 401, { error: 'Não autenticado.' });
        return;
      }
      sendJson(res, 200, { user: { id: admin.sub, name: admin.name, email: admin.email } });
      return;
    }

    // =========================================================================
    // ROTAS PROTEGIDAS DO PAINEL (/api/admin/*)
    // =========================================================================
    if (pathname.startsWith('/api/admin/')) {
      const admin = getAuthenticatedAdmin(req);
      if (!admin) {
        sendJson(res, 401, { error: 'Sessão expirada ou não autenticada.' });
        return;
      }

      // Listar agendamentos com filtros
      if (method === 'GET' && pathname === '/api/admin/appointments') {
        const status = url.searchParams.get('status') || '';
        const modality = url.searchParams.get('modality') || '';
        const from = url.searchParams.get('from') || '';
        const to = url.searchParams.get('to') || '';

        const conditions: string[] = [];
        const params: unknown[] = [];

        if (status && status !== 'ALL') {
          params.push(status);
          conditions.push(`a.status = $${params.length}`);
        }
        if (modality && modality !== 'ALL') {
          params.push(modality);
          conditions.push(`a.modality = $${params.length}`);
        }
        if (from) {
          params.push(from);
          conditions.push(`a.starts_at >= $${params.length}::timestamptz`);
        }
        if (to) {
          params.push(to);
          conditions.push(`a.starts_at <= $${params.length}::timestamptz`);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
        const apptsRes = await pool.query(
          `SELECT a.id, a.type, a.modality, a.status, a.starts_at, a.ends_at, a.duration_minutes,
                  a.created_by, a.admin_note, a.created_at,
                  p.id AS patient_id, p.name AS patient_name, p.whatsapp AS patient_whatsapp, p.email AS patient_email
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
           ${whereClause}
           ORDER BY a.starts_at ASC`,
          params,
        );

        sendJson(res, 200, { appointments: apptsRes.rows });
        return;
      }

      // Agendamento manual pela Rachel
      if (method === 'POST' && pathname === '/api/admin/appointments') {
        const body = await readJsonBody<{
          patientId?: string;
          patientName?: string;
          patientWhatsapp?: string;
          patientEmail?: string;
          type?: AppointmentType;
          modality?: AppointmentModality;
          status?: AppointmentStatus;
          startsAt?: string;
          adminNote?: string;
        }>(req);

        const settings = await loadSettings();
        let patientId = body.patientId;

        if (!patientId) {
          const name = body.patientName?.trim() ?? '';
          const whatsapp = normalizeWhatsApp(body.patientWhatsapp ?? '');
          if (name.length < 3 || whatsapp.length < 12) {
            sendJson(res, 400, { error: 'Informe nome e WhatsApp válidos ou selecione um paciente.' });
            return;
          }
          const upsert = await pool.query(
            `INSERT INTO patients (name, whatsapp, email)
             VALUES ($1, $2, $3)
             ON CONFLICT (whatsapp) DO UPDATE SET name = EXCLUDED.name, email = COALESCE(EXCLUDED.email, patients.email), updated_at = NOW()
             RETURNING id`,
            [name, whatsapp, body.patientEmail?.trim().toLowerCase() || null],
          );
          patientId = upsert.rows[0].id;
        }

        const type: AppointmentType = body.type === 'RETURN' ? 'RETURN' : 'INITIAL';
        const modality: AppointmentModality = body.modality === 'IN_PERSON' ? 'IN_PERSON' : 'ONLINE';
        const status: AppointmentStatus = body.status ?? 'CONFIRMED';
        const durationMinutes =
          type === 'INITIAL' ? settings.initialDurationMinutes : settings.returnDurationMinutes;

        const startsAt = new Date(body.startsAt ?? '');
        if (Number.isNaN(startsAt.getTime())) {
          sendJson(res, 400, { error: 'Data/horário de início inválido.' });
          return;
        }
        const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);

        try {
          const inserted = await pool.query(
            `INSERT INTO appointments (patient_id, type, modality, status, starts_at, ends_at, duration_minutes, created_by, admin_note)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'ADMIN', $8)
             RETURNING *`,
            [patientId, type, modality, status, startsAt.toISOString(), endsAt.toISOString(), durationMinutes, body.adminNote?.trim() || null],
          );

          if (status === 'COMPLETED') {
            await pool.query('UPDATE patients SET has_completed_initial = TRUE, updated_at = NOW() WHERE id = $1', [patientId]);
          }

          sendJson(res, 201, { appointment: inserted.rows[0] });
        } catch (err: unknown) {
          const pgErr = err as { code?: string };
          if (pgErr.code === '23P01') {
            sendJson(res, 409, { error: 'Conflito de horário: já existe um atendimento ativo nessa faixa.' });
            return;
          }
          throw err;
        }
        return;
      }

      // Atualizar status ou reagendar (PATCH /api/admin/appointments/:id)
      const apptMatch = pathname.match(/^\/api\/admin\/appointments\/([0-9a-f-]+)$/i);
      if (method === 'PATCH' && apptMatch) {
        const apptId = apptMatch[1];
        const body = await readJsonBody<{
          status?: AppointmentStatus;
          startsAt?: string;
          adminNote?: string;
        }>(req);

        const currentRes = await pool.query('SELECT * FROM appointments WHERE id = $1', [apptId]);
        if (currentRes.rowCount === 0) {
          sendJson(res, 404, { error: 'Agendamento não encontrado.' });
          return;
        }
        const current = currentRes.rows[0];

        const nextStatus = body.status ?? current.status;
        const nextStartsAt = body.startsAt ? new Date(body.startsAt) : new Date(current.starts_at);
        if (Number.isNaN(nextStartsAt.getTime())) {
          sendJson(res, 400, { error: 'Nova data/horário inválida.' });
          return;
        }
        const nextEndsAt = new Date(nextStartsAt.getTime() + Number(current.duration_minutes) * 60_000);
        const nextNote = body.adminNote !== undefined ? body.adminNote : current.admin_note;

        try {
          const updated = await pool.query(
            `UPDATE appointments
             SET status = $2, starts_at = $3, ends_at = $4, admin_note = $5, updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [apptId, nextStatus, nextStartsAt.toISOString(), nextEndsAt.toISOString(), nextNote],
          );

          // Marcar como Concluído habilita automaticamente o paciente para Retorno de 1h no futuro
          if (nextStatus === 'COMPLETED') {
            await pool.query(
              'UPDATE patients SET has_completed_initial = TRUE, updated_at = NOW() WHERE id = $1',
              [current.patient_id],
            );
          }

          sendJson(res, 200, { appointment: updated.rows[0] });
        } catch (err: unknown) {
          const pgErr = err as { code?: string };
          if (pgErr.code === '23P01') {
            sendJson(res, 409, { error: 'Conflito: já existe outro atendimento ativo neste horário.' });
            return;
          }
          throw err;
        }
        return;
      }

      // Disponibilidade: regras + bloqueios + configurações
      if (method === 'GET' && pathname === '/api/admin/availability') {
        const [rules, settings, blocksRes] = await Promise.all([
          loadRules(),
          loadSettings(),
          pool.query('SELECT id, starts_at, ends_at, reason FROM blocked_slots WHERE ends_at >= NOW() - INTERVAL \'7 days\' ORDER BY starts_at ASC'),
        ]);
        sendJson(res, 200, { rules, settings, blockedSlots: blocksRes.rows });
        return;
      }

      if (method === 'PUT' && pathname === '/api/admin/availability/rules') {
        const body = await readJsonBody<{
          rules?: Array<{
            dayOfWeek: number;
            startTime: string;
            endTime: string;
            allowedModality: AllowedModality;
            inPersonAutoConfirm: boolean;
            active: boolean;
          }>;
        }>(req);

        if (!Array.isArray(body.rules)) {
          sendJson(res, 400, { error: 'Envie um array de regras.' });
          return;
        }

        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('DELETE FROM availability_rules');
          for (const rule of body.rules) {
            await client.query(
              `INSERT INTO availability_rules (day_of_week, start_time, end_time, allowed_modality, in_person_auto_confirm, active)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                Number(rule.dayOfWeek),
                rule.startTime,
                rule.endTime,
                rule.allowedModality,
                Boolean(rule.inPersonAutoConfirm),
                Boolean(rule.active),
              ],
            );
          }
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }

        const updatedRules = await loadRules();
        sendJson(res, 200, { rules: updatedRules });
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/availability/blocks') {
        const body = await readJsonBody<{ startsAt?: string; endsAt?: string; reason?: string }>(req);
        const startsAt = new Date(body.startsAt ?? '');
        const endsAt = new Date(body.endsAt ?? '');
        if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
          sendJson(res, 400, { error: 'Informe início e fim válidos para o bloqueio.' });
          return;
        }

        const inserted = await pool.query(
          `INSERT INTO blocked_slots (starts_at, ends_at, reason) VALUES ($1, $2, $3) RETURNING *`,
          [startsAt.toISOString(), endsAt.toISOString(), body.reason?.trim() || null],
        );
        sendJson(res, 201, { block: inserted.rows[0] });
        return;
      }

      const blockMatch = pathname.match(/^\/api\/admin\/availability\/blocks\/([0-9a-f-]+)$/i);
      if (method === 'DELETE' && blockMatch) {
        await pool.query('DELETE FROM blocked_slots WHERE id = $1', [blockMatch[1]]);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'PUT' && pathname === '/api/admin/settings') {
        const body = await readJsonBody<{
          minNoticeHours?: number;
          bufferMinutes?: number;
          allowReturningInitial?: boolean;
          defaultInPersonAutoConfirm?: boolean;
          whatsappContactNumber?: string;
        }>(req);

        await pool.query(
          `UPDATE settings
           SET min_notice_hours = COALESCE($1, min_notice_hours),
               buffer_minutes = COALESCE($2, buffer_minutes),
               allow_returning_initial = COALESCE($3, allow_returning_initial),
               default_in_person_auto_confirm = COALESCE($4, default_in_person_auto_confirm),
               whatsapp_contact_number = COALESCE($5, whatsapp_contact_number),
               updated_at = NOW()
           WHERE id = 1`,
          [
            body.minNoticeHours !== undefined ? Math.max(0, Number(body.minNoticeHours)) : null,
            body.bufferMinutes !== undefined ? Math.max(0, Number(body.bufferMinutes)) : null,
            body.allowReturningInitial ?? null,
            body.defaultInPersonAutoConfirm ?? null,
            body.whatsappContactNumber ? normalizeWhatsApp(body.whatsappContactNumber) : null,
          ],
        );
        const settings = await loadSettings();
        sendJson(res, 200, { settings });
        return;
      }

      // Pacientes: listar/buscar, criar, editar, histórico
      if (method === 'GET' && pathname === '/api/admin/patients') {
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
        const digits = q.replace(/\D/g, '');
        const patientsRes = await pool.query(
          `SELECT p.id, p.name, p.whatsapp, p.email, p.cpf, p.has_completed_initial, p.created_at,
                  COUNT(a.id)::int AS total_appointments,
                  MAX(a.starts_at) AS last_appointment_at
           FROM patients p
           LEFT JOIN appointments a ON a.patient_id = p.id
           WHERE ($1 = '' OR LOWER(p.name) LIKE '%' || $1 || '%' OR ($2 <> '' AND p.whatsapp LIKE '%' || $2 || '%'))
           GROUP BY p.id
           ORDER BY p.name ASC`,
          [q, digits],
        );
        sendJson(res, 200, { patients: patientsRes.rows });
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/patients') {
        const body = await readJsonBody<{
          name?: string;
          whatsapp?: string;
          email?: string;
          cpf?: string;
          hasCompletedInitial?: boolean;
        }>(req);

        const name = body.name?.trim() ?? '';
        const whatsapp = normalizeWhatsApp(body.whatsapp ?? '');
        if (name.length < 3 || whatsapp.length < 12) {
          sendJson(res, 400, { error: 'Informe nome completo e WhatsApp com DDD.' });
          return;
        }

        const inserted = await pool.query(
          `INSERT INTO patients (name, whatsapp, email, cpf, has_completed_initial)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [name, whatsapp, body.email?.trim().toLowerCase() || null, normalizeCpf(body.cpf), Boolean(body.hasCompletedInitial)],
        );
        sendJson(res, 201, { patient: inserted.rows[0] });
        return;
      }

      const patientMatch = pathname.match(/^\/api\/admin\/patients\/([0-9a-f-]+)$/i);
      if (method === 'PATCH' && patientMatch) {
        const patientId = patientMatch[1];
        const body = await readJsonBody<{
          name?: string;
          whatsapp?: string;
          email?: string;
          hasCompletedInitial?: boolean;
        }>(req);

        const updated = await pool.query(
          `UPDATE patients
           SET name = COALESCE($2, name),
               whatsapp = COALESCE($3, whatsapp),
               email = COALESCE($4, email),
               has_completed_initial = COALESCE($5, has_completed_initial),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            patientId,
            body.name?.trim() || null,
            body.whatsapp ? normalizeWhatsApp(body.whatsapp) : null,
            body.email !== undefined ? body.email.trim().toLowerCase() || null : null,
            body.hasCompletedInitial ?? null,
          ],
        );

        if (updated.rowCount === 0) {
          sendJson(res, 404, { error: 'Paciente não encontrado.' });
          return;
        }
        sendJson(res, 200, { patient: updated.rows[0] });
        return;
      }

      const patientHistoryMatch = pathname.match(/^\/api\/admin\/patients\/([0-9a-f-]+)\/appointments$/i);
      if (method === 'GET' && patientHistoryMatch) {
        const historyRes = await pool.query(
          `SELECT id, type, modality, status, starts_at, ends_at, duration_minutes, created_by, admin_note
           FROM appointments
           WHERE patient_id = $1
           ORDER BY starts_at DESC`,
          [patientHistoryMatch[1]],
        );
        sendJson(res, 200, { appointments: historyRes.rows });
        return;
      }

      sendJson(res, 404, { error: 'Endpoint administrativo não encontrado.' });
      return;
    }

    // =========================================================================
    // ARQUIVOS ESTÁTICOS (Site Institucional + /agendar + /admin + /teste-whatsapp)
    // =========================================================================
    if (method === 'GET' || method === 'HEAD') {
      const served = await serveStatic(res, pathname);
      if (served) return;
    }

    sendJson(res, 404, { error: 'Recurso não encontrado.' });
  } catch (err) {
    console.error('Erro na requisição:', method, pathname, err);
    sendJson(res, 500, { error: 'Erro interno no servidor.' });
  }
});

async function bootstrap(): Promise<void> {
  if (process.env.AUTO_MIGRATE !== 'false') {
    await runSeed();
  }
  server.listen(PORT, () => {
    console.log(`BAEMUN Server rodando na porta ${PORT} (static: ${STATIC_ROOT})`);
  });
}

bootstrap().catch((err) => {
  console.error('Falha ao iniciar servidor:', err);
  process.exit(1);
});
