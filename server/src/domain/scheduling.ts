export type AppointmentType = 'INITIAL' | 'RETURN';
export type AppointmentModality = 'ONLINE' | 'IN_PERSON';
export type AppointmentStatus = 'PENDING_CONFIRMATION' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';
export type AllowedModality = 'ONLINE' | 'IN_PERSON' | 'BOTH';

export interface AvailabilityRule {
  id: string;
  dayOfWeek: number; // 0 (Dom) a 6 (Sáb)
  startTime: string; // "HH:MM" ou "HH:MM:SS"
  endTime: string;
  allowedModality: AllowedModality;
  inPersonAutoConfirm: boolean;
  active: boolean;
}

export interface TimeInterval {
  startsAt: Date;
  endsAt: Date;
}

export interface SchedulingSettings {
  initialDurationMinutes: number; // 150 (2h30)
  returnDurationMinutes: number; // 60 (1h)
  minNoticeHours: number;
  bufferMinutes: number;
  slotStepMinutes: number;
  timezoneOffsetMinutes: number; // -180 para America/Sao_Paulo (UTC-3)
  allowReturningInitial: boolean;
  defaultInPersonAutoConfirm: boolean;
}

export interface AvailableSlot {
  startTime: string; // "HH:MM" no horário de Brasília
  endTime: string; // "HH:MM" no horário de Brasília
  startsAtIso: string;
  endsAtIso: string;
  autoConfirm: boolean;
}

/** Normaliza número de WhatsApp para somente dígitos com DDI 55 (Brasil). */
export function normalizeWhatsApp(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

/** Normaliza CPF para somente 11 dígitos (ou null se vazio). */
export function normalizeCpf(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length === 11 ? digits : null;
}

/** Determina os tipos de atendimento permitidos para o paciente. */
export function determineEligibility(
  hasCompletedInitial: boolean,
  settings: Pick<SchedulingSettings, 'initialDurationMinutes' | 'returnDurationMinutes' | 'allowReturningInitial'>,
): {
  allowedTypes: Array<{ type: AppointmentType; label: string; durationMinutes: number }>;
  defaultType: AppointmentType;
} {
  if (!hasCompletedInitial) {
    return {
      allowedTypes: [
        {
          type: 'INITIAL',
          label: 'Primeiro Atendimento (2h30)',
          durationMinutes: settings.initialDurationMinutes,
        },
      ],
      defaultType: 'INITIAL',
    };
  }

  const allowedTypes: Array<{ type: AppointmentType; label: string; durationMinutes: number }> = [
    {
      type: 'RETURN',
      label: 'Atendimento de Retorno (1h)',
      durationMinutes: settings.returnDurationMinutes,
    },
  ];

  if (settings.allowReturningInitial) {
    allowedTypes.push({
      type: 'INITIAL',
      label: 'Primeiro Atendimento (2h30)',
      durationMinutes: settings.initialDurationMinutes,
    });
  }

  return {
    allowedTypes,
    defaultType: 'RETURN',
  };
}

/** Define o status inicial conforme modalidade e regra de confirmação automática no presencial. */
export function determineInitialStatus(
  modality: AppointmentModality,
  ruleAutoConfirmInPerson: boolean,
  defaultInPersonAutoConfirm: boolean,
): AppointmentStatus {
  if (modality === 'ONLINE') {
    return 'CONFIRMED';
  }
  return ruleAutoConfirmInPerson || defaultInPersonAutoConfirm ? 'CONFIRMED' : 'PENDING_CONFIRMATION';
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Converte data local "YYYY-MM-DD" + minutos do dia para Date em UTC,
 * respeitando o offset configurado (padrão -180 min = America/Sao_Paulo UTC-3).
 */
export function localDateMinutesToUtc(dateStr: string, minutesFromMidnight: number, tzOffsetMinutes = -180): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcMs = Date.UTC(year, month - 1, day, 0, minutesFromMidnight - tzOffsetMinutes, 0, 0);
  return new Date(utcMs);
}

/** Retorna o dia da semana (0=Dom..6=Sáb) para uma data "YYYY-MM-DD". */
export function getDayOfWeek(dateStr: string): number {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Calcula os horários disponíveis para uma data, modalidade e tipo de atendimento,
 * garantindo que TODO o bloco (150 min ou 60 min) + intervalo (buffer) esteja livre.
 */
export function computeAvailableSlots(params: {
  dateStr: string; // "YYYY-MM-DD"
  modality: AppointmentModality;
  type: AppointmentType;
  rules: AvailabilityRule[];
  busyAppointments: TimeInterval[];
  blockedSlots: TimeInterval[];
  settings: SchedulingSettings;
  now?: Date;
}): AvailableSlot[] {
  const { dateStr, modality, type, rules, busyAppointments, blockedSlots, settings } = params;
  const now = params.now ?? new Date();

  const dayOfWeek = getDayOfWeek(dateStr);
  const durationMinutes =
    type === 'INITIAL' ? settings.initialDurationMinutes : settings.returnDurationMinutes;
  const step = Math.max(15, settings.slotStepMinutes);
  const bufferMs = Math.max(0, settings.bufferMinutes) * 60_000;
  const minAllowedStartMs = now.getTime() + settings.minNoticeHours * 60 * 60_000;

  const matchingRules = rules.filter(
    (r) =>
      r.active &&
      r.dayOfWeek === dayOfWeek &&
      (r.allowedModality === 'BOTH' || r.allowedModality === modality),
  );

  const slots: AvailableSlot[] = [];
  const seenStarts = new Set<string>();

  for (const rule of matchingRules) {
    const windowStart = parseTimeToMinutes(rule.startTime);
    const windowEnd = parseTimeToMinutes(rule.endTime);

    for (let startMin = windowStart; startMin + durationMinutes <= windowEnd; startMin += step) {
      const endMin = startMin + durationMinutes;
      const startsAt = localDateMinutesToUtc(dateStr, startMin, settings.timezoneOffsetMinutes);
      const endsAt = localDateMinutesToUtc(dateStr, endMin, settings.timezoneOffsetMinutes);

      const startMs = startsAt.getTime();
      const endMs = endsAt.getTime();

      if (startMs < minAllowedStartMs) continue;

      const startKey = startsAt.toISOString();
      if (seenStarts.has(startKey)) continue;

      // Verifica conflito com agendamentos existentes (aplicando buffer nas bordas)
      const conflictsWithAppointment = busyAppointments.some((appt) =>
        intervalsOverlap(startMs, endMs, appt.startsAt.getTime() - bufferMs, appt.endsAt.getTime() + bufferMs),
      );
      if (conflictsWithAppointment) continue;

      // Verifica conflito com bloqueios manuais
      const conflictsWithBlock = blockedSlots.some((blk) =>
        intervalsOverlap(startMs, endMs, blk.startsAt.getTime(), blk.endsAt.getTime()),
      );
      if (conflictsWithBlock) continue;

      seenStarts.add(startKey);
      const autoConfirm =
        modality === 'ONLINE' || rule.inPersonAutoConfirm || settings.defaultInPersonAutoConfirm;

      slots.push({
        startTime: formatMinutesToHHMM(startMin),
        endTime: formatMinutesToHHMM(endMin),
        startsAtIso: startKey,
        endsAtIso: endsAt.toISOString(),
        autoConfirm,
      });
    }
  }

  return slots.sort((a, b) => a.startsAtIso.localeCompare(b.startsAtIso));
}
