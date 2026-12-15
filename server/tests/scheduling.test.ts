import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, signJwt, verifyJwt, verifyPassword } from '../src/auth/crypto.js';
import {
  computeAvailableSlots,
  determineEligibility,
  determineInitialStatus,
  localDateMinutesToUtc,
  normalizeWhatsApp,
  type AvailabilityRule,
  type SchedulingSettings,
} from '../src/domain/scheduling.js';

const BASE_SETTINGS: SchedulingSettings = {
  initialDurationMinutes: 150, // 2h30
  returnDurationMinutes: 60,   // 1h
  minNoticeHours: 24,
  bufferMinutes: 15,
  slotStepMinutes: 30,
  timezoneOffsetMinutes: -180,
  allowReturningInitial: true,
  defaultInPersonAutoConfirm: false,
};

const MONDAY_RULE: AvailabilityRule = {
  id: 'r1',
  dayOfWeek: 1, // Segunda-feira
  startTime: '08:30',
  endTime: '12:00',
  allowedModality: 'BOTH',
  inPersonAutoConfirm: true,
  active: true,
};

const TUESDAY_RULE: AvailabilityRule = {
  id: 'r2',
  dayOfWeek: 2, // Terça-feira
  startTime: '09:00',
  endTime: '12:00',
  allowedModality: 'BOTH',
  inPersonAutoConfirm: false,
  active: true,
};

describe('Normalização e elegibilidade', () => {
  it('normaliza WhatsApp com e sem DDI', () => {
    assert.equal(normalizeWhatsApp('(41) 99999-1234'), '5541999991234');
    assert.equal(normalizeWhatsApp('+55 41 99999-1234'), '5541999991234');
  });

  it('paciente novo só pode agendar Primeiro Atendimento (2h30)', () => {
    const res = determineEligibility(false, BASE_SETTINGS);
    assert.equal(res.defaultType, 'INITIAL');
    assert.equal(res.allowedTypes.length, 1);
    assert.equal(res.allowedTypes[0].durationMinutes, 150);
  });

  it('paciente com 1º atendimento concluído libera Retorno (1h)', () => {
    const res = determineEligibility(true, BASE_SETTINGS);
    assert.equal(res.defaultType, 'RETURN');
    assert.equal(res.allowedTypes[0].type, 'RETURN');
    assert.equal(res.allowedTypes[0].durationMinutes, 60);
    assert.equal(res.allowedTypes.length, 2);
  });

  it('status inicial: Online sempre confirma; Presencial segue regra do dia ou padrão', () => {
    assert.equal(determineInitialStatus('ONLINE', false, false), 'CONFIRMED');
    assert.equal(determineInitialStatus('IN_PERSON', false, false), 'PENDING_CONFIRMATION');
    assert.equal(determineInitialStatus('IN_PERSON', true, false), 'CONFIRMED');
    assert.equal(determineInitialStatus('IN_PERSON', false, true), 'CONFIRMED');
  });
});

describe('computeAvailableSlots — bloqueio inteligente de 150min e 60min', () => {
  it('calcula slots de 2h30 (150 min) dentro da janela de 08:30–12:00 respeitando buffer e agendamentos', () => {
    // 2027-01-04 é segunda-feira
    const now = new Date('2027-01-01T12:00:00Z');
    const slots = computeAvailableSlots({
      dateStr: '2027-01-04',
      modality: 'IN_PERSON',
      type: 'INITIAL',
      rules: [MONDAY_RULE],
      busyAppointments: [],
      blockedSlots: [],
      settings: BASE_SETTINGS,
      now,
    });

    // Janela 08:30–12:00 (210 min) com bloco de 150 min e step de 30 min -> 08:30, 09:00, 09:30
    assert.deepEqual(
      slots.map((s) => `${s.startTime}-${s.endTime}`),
      ['08:30-11:00', '09:00-11:30', '09:30-12:00'],
    );
    // Segunda tem inPersonAutoConfirm = true
    assert.equal(slots[0].autoConfirm, true);
  });

  it('bloqueia toda a faixa quando há conflito com agendamento existente ou bloqueio manual', () => {
    // 2027-01-05 é terça-feira (09:00–12:00)
    const now = new Date('2027-01-01T12:00:00Z');
    // Agendamento existente das 10:00 às 11:00 (com buffer de 15 min -> ocupa 09:45–11:15)
    const busy = [
      {
        startsAt: localDateMinutesToUtc('2027-01-05', 10 * 60, -180),
        endsAt: localDateMinutesToUtc('2027-01-05', 11 * 60, -180),
      },
    ];

    // Para retorno (60 min): 09:00–10:00 colide com buffer 09:45; 10:30 e 11:00 colidem -> nenhum slot livre
    const returnSlots = computeAvailableSlots({
      dateStr: '2027-01-05',
      modality: 'ONLINE',
      type: 'RETURN',
      rules: [TUESDAY_RULE],
      busyAppointments: busy,
      blockedSlots: [],
      settings: BASE_SETTINGS,
      now,
    });
    assert.equal(returnSlots.length, 0);

    // Sem buffer: 09:00–10:00 e 11:00–12:00 ficam livres!
    const returnSlotsNoBuffer = computeAvailableSlots({
      dateStr: '2027-01-05',
      modality: 'ONLINE',
      type: 'RETURN',
      rules: [TUESDAY_RULE],
      busyAppointments: busy,
      blockedSlots: [],
      settings: { ...BASE_SETTINGS, bufferMinutes: 0 },
      now,
    });
    assert.deepEqual(
      returnSlotsNoBuffer.map((s) => `${s.startTime}-${s.endTime}`),
      ['09:00-10:00', '11:00-12:00'],
    );
  });

  it('respeita antecedência mínima de 24h', () => {
    const now = localDateMinutesToUtc('2027-01-04', 9 * 60, -180); // 09:00 de segunda
    const slots = computeAvailableSlots({
      dateStr: '2027-01-05', // terça (24h depois = 09:00)
      modality: 'ONLINE',
      type: 'RETURN',
      rules: [TUESDAY_RULE],
      busyAppointments: [],
      blockedSlots: [],
      settings: BASE_SETTINGS,
      now,
    });
    assert.equal(slots[0].startTime, '09:00');
  });
});

describe('Auth crypto (scrypt + JWT)', () => {
  it('gera e valida hash de senha e JWT corretamente', () => {
    const hash = hashPassword('SenhaForte#2026');
    assert.equal(verifyPassword('SenhaForte#2026', hash), true);
    assert.equal(verifyPassword('errada', hash), false);

    const token = signJwt({ sub: 'u1', email: 'rachel@baemunsaude.com.br', name: 'Rachel' }, 'segredo');
    const decoded = verifyJwt(token, 'segredo');
    assert.equal(decoded?.email, 'rachel@baemunsaude.com.br');
    assert.equal(verifyJwt(token, 'outro-segredo'), null);
  });
});
