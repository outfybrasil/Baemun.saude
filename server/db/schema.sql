-- =============================================================================
-- BAEMUN | Modelagem do Banco de Dados (PostgreSQL 16)
-- LGPD (MVP enxuto): apenas dados cadastrais básicos e agendamentos.
-- Sem prontuário, sem upload de exames e sem dados clínicos sensíveis.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Administradores (acesso ao painel /admin)
CREATE TABLE IF NOT EXISTS admin_users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Pacientes (dados cadastrais básicos — LGPD)
CREATE TABLE IF NOT EXISTS patients (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  TEXT NOT NULL,
  whatsapp              TEXT NOT NULL UNIQUE, -- somente dígitos com DDI (ex.: 5541999999999)
  email                 TEXT,
  cpf                   TEXT UNIQUE,          -- opcional, somente dígitos (11)
  has_completed_initial BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patients_name ON patients (LOWER(name));
CREATE INDEX IF NOT EXISTS idx_patients_email ON patients (LOWER(email)) WHERE email IS NOT NULL;

-- 3. Agendamentos (com trava no banco contra sobreposição de horários)
CREATE TABLE IF NOT EXISTS appointments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id       UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  type             TEXT NOT NULL CHECK (type IN ('INITIAL', 'RETURN')),
  modality         TEXT NOT NULL CHECK (modality IN ('ONLINE', 'IN_PERSON')),
  status           TEXT NOT NULL CHECK (status IN ('PENDING_CONFIRMATION', 'CONFIRMED', 'COMPLETED', 'CANCELLED')),
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes IN (60, 150)),
  created_by       TEXT NOT NULL DEFAULT 'PATIENT' CHECK (created_by IN ('PATIENT', 'ADMIN')),
  admin_note       TEXT, -- nota operacional (ex.: sala/logística), nunca prontuário clínico
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_appointment_time_range CHECK (ends_at > starts_at),
  -- Trava absoluta contra agendamento duplicado/sobreposto em horários ativos
  CONSTRAINT no_overlapping_active_appointments
    EXCLUDE USING gist (
      tstzrange(starts_at, ends_at, '[)') WITH &&
    )
    WHERE (status IN ('PENDING_CONFIRMATION', 'CONFIRMED'))
);

CREATE INDEX IF NOT EXISTS idx_appointments_starts_at ON appointments (starts_at);
CREATE INDEX IF NOT EXISTS idx_appointments_patient_id ON appointments (patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments (status);

-- 4. Regras de disponibilidade por dia da semana (0 = Domingo ... 6 = Sábado)
CREATE TABLE IF NOT EXISTS availability_rules (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day_of_week            SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time             TIME NOT NULL,
  end_time               TIME NOT NULL,
  allowed_modality       TEXT NOT NULL DEFAULT 'BOTH' CHECK (allowed_modality IN ('ONLINE', 'IN_PERSON', 'BOTH')),
  in_person_auto_confirm BOOLEAN NOT NULL DEFAULT FALSE,
  active                 BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_rule_time_range CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_availability_day ON availability_rules (day_of_week) WHERE active = TRUE;

-- 5. Bloqueios pontuais (feriados, compromissos, férias)
CREATE TABLE IF NOT EXISTS blocked_slots (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_at  TIMESTAMPTZ NOT NULL,
  ends_at    TIMESTAMPTZ NOT NULL,
  reason     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_blocked_time_range CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_blocked_slots_range ON blocked_slots (starts_at, ends_at);

-- 6. Configurações globais (registro único id = 1)
CREATE TABLE IF NOT EXISTS settings (
  id                             SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  initial_duration_minutes       INTEGER NOT NULL DEFAULT 150,
  return_duration_minutes        INTEGER NOT NULL DEFAULT 60,
  min_notice_hours               INTEGER NOT NULL DEFAULT 24,
  buffer_minutes                 INTEGER NOT NULL DEFAULT 15,
  slot_step_minutes              INTEGER NOT NULL DEFAULT 30,
  timezone                       TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  allow_returning_initial        BOOLEAN NOT NULL DEFAULT TRUE,
  default_in_person_auto_confirm BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_contact_number        TEXT NOT NULL DEFAULT '5541999999999',
  updated_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
