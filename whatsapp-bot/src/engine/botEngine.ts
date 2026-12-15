import { BAEMUN_FLOW } from '../flow/baemunFlow.js';
import { MESSAGES } from '../flow/messages.js';
import {
  APPOINTMENT_MODALITY_LABELS,
  HANDOFF_REASON_LABELS,
  type AppointmentModality,
  type BotReply,
  type FlowNode,
  type FlowNodeId,
  type FlowOptionTarget,
  type HandoffRequest,
  type StaffNotification,
  type UserSession,
} from '../flow/types.js';

export interface BotEngineOptions {
  /** Tempo em ms para expirar uma sessão inativa e retornar ao menu inicial. */
  sessionTtlMs?: number;
  /** Tempo em ms em que o bot fica silencioso após encaminhar para humano. */
  handoffPauseMs?: number;
  /** Função de relógio injetável para testes determinísticos. */
  now?: () => number;
  /** Fluxo customizado (padrão: BAEMUN_FLOW). */
  flow?: Record<FlowNodeId, FlowNode>;
}

const DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutos
const DEFAULT_HANDOFF_PAUSE_MS = 240 * 60 * 1000; // 4 horas

const MENU_RESET_KEYWORDS = new Set(['menu', 'inicio', 'início', 'voltar ao menu', 'comecar', 'começar']);

/**
 * Normaliza a entrada do usuário (remove emojis de tecla como "1️⃣", espaços e pontuação simples).
 */
export function normalizeInput(rawText: string): string {
  const cleaned = rawText
    .trim()
    .toLowerCase()
    // Remove variation selector (U+FE0F) e combining enclosing keycap (U+20E3)
    .replace(/[\uFE0F\u20E3]/g, '')
    .trim();

  // Aceita formatos como "1.", "1)", "1 -"
  const digitMatch = cleaned.match(/^(\d)[\.\)\-\s]*$/);
  if (digitMatch) {
    return digitMatch[1];
  }

  return cleaned;
}

/**
 * Interpreta comandos administrativos da Rachel/equipe para reativar a automação.
 * Exemplos: "#reativar", "/reativar", "#reativar 5541999999999", "#encerrar".
 */
export function parseReactivateCommand(rawText: string): { isCommand: boolean; targetUserId?: string } {
  const match = rawText.trim().match(/^[#\/](?:reativar|encerrar)(?:\s+([\d+\-\s()]+))?$/i);
  if (!match) {
    return { isCommand: false };
  }

  const digits = match[1]?.replace(/\D/g, '');
  return {
    isCommand: true,
    targetUserId: digits || undefined,
  };
}

function resolveTarget(
  target: FlowOptionTarget,
  session: UserSession,
): {
  next: FlowNodeId;
  modality?: AppointmentModality;
  setOriginMenu?: FlowNodeId;
} {
  if (target === '$originMenu') {
    return { next: session.originMenuId ?? 'new_patient_menu' };
  }
  if (typeof target === 'string') {
    return { next: target };
  }
  return target;
}

export class BotEngine {
  private readonly sessions = new Map<string, UserSession>();
  private readonly handoffRequests: HandoffRequest[] = [];
  private readonly sessionTtlMs: number;
  private readonly handoffPauseMs: number;
  private readonly now: () => number;
  private readonly flow: Record<FlowNodeId, FlowNode>;

  constructor(options: BotEngineOptions = {}) {
    this.sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
    this.handoffPauseMs = options.handoffPauseMs ?? DEFAULT_HANDOFF_PAUSE_MS;
    this.now = options.now ?? (() => Date.now());
    this.flow = options.flow ?? BAEMUN_FLOW;
  }

  /**
   * Processa uma mensagem recebida de um contato e retorna a resposta do fluxo.
   */
  handleMessage(userId: string, rawText: string): BotReply {
    const timestamp = this.now();
    const input = normalizeInput(rawText);
    const existing = this.sessions.get(userId);

    // Se a conversa está em atendimento humano, mantém silêncio até Rachel reativar, expirar ou o usuário digitar "0"/"menu".
    if (existing?.handedOffUntil && timestamp < existing.handedOffUntil) {
      if (input === '0' || MENU_RESET_KEYWORDS.has(input)) {
        return this.transitionTo(userId, 'main_menu', timestamp);
      }
      return {
        messages: [],
        state: existing.currentNodeId,
        handoffActive: true,
        selectedModality: existing.selectedModality,
      };
    }

    // Novo contato ou sessão expirada -> envia menu inicial
    const isExpired = !existing || timestamp - existing.updatedAt > this.sessionTtlMs;
    if (isExpired) {
      return this.transitionTo(userId, 'main_menu', timestamp);
    }

    // Palavra-chave de reinício do menu
    if (MENU_RESET_KEYWORDS.has(input)) {
      return this.transitionTo(userId, 'main_menu', timestamp);
    }

    const currentNode = this.flow[existing.currentNodeId];
    const target = currentNode.options[input];

    if (!target) {
      existing.updatedAt = timestamp;
      const validOptions = Object.keys(currentNode.options);
      return {
        messages: [MESSAGES.invalidOption(validOptions)],
        state: currentNode.id,
        handoffActive: false,
      };
    }

    const { next, modality, setOriginMenu } = resolveTarget(target, existing);

    let patientOrigin = existing.patientOrigin;
    if (next === 'new_patient_menu') {
      patientOrigin = 'new_patient';
    } else if (next === 'existing_patient_menu') {
      patientOrigin = 'existing_patient';
    } else if (next === 'main_menu') {
      patientOrigin = undefined;
    }

    const originMenuId =
      next === 'main_menu'
        ? undefined
        : setOriginMenu ?? existing.originMenuId;

    return this.transitionTo(userId, next, timestamp, {
      modality,
      patientOrigin,
      originMenuId,
    });
  }

  /**
   * Reativa a automação para um paciente após a equipe/Rachel finalizar o atendimento humano.
   * Retorna true se havia uma sessão ativa/pausada para esse contato.
   */
  reactivateAutomation(userId: string): boolean {
    const normalized = userId.replace(/\D/g, '') || userId;
    return this.sessions.delete(normalized);
  }

  /** Alias para compatibilidade. */
  resetSession(userId: string): void {
    this.reactivateAutomation(userId);
  }

  getSession(userId: string): UserSession | undefined {
    return this.sessions.get(userId);
  }

  /** Retorna todas as solicitações de atendimento humano/agendamento registradas em memória. */
  getHandoffRequests(): readonly HandoffRequest[] {
    return this.handoffRequests;
  }

  private transitionTo(
    userId: string,
    nodeId: FlowNodeId,
    timestamp: number,
    meta: {
      modality?: AppointmentModality;
      patientOrigin?: 'new_patient' | 'existing_patient';
      originMenuId?: FlowNodeId;
    } = {},
  ): BotReply {
    const node = this.flow[nodeId];
    const isHandoff = Boolean(node.handoffReason);
    const handedOffUntil = isHandoff ? timestamp + this.handoffPauseMs : undefined;

    const session: UserSession = {
      userId,
      currentNodeId: node.id,
      updatedAt: timestamp,
      handedOffUntil,
      selectedModality: meta.modality,
      patientOrigin: meta.patientOrigin,
      originMenuId: meta.originMenuId,
    };

    this.sessions.set(userId, session);

    let notification: StaffNotification | undefined;
    if (node.handoffReason) {
      const request: HandoffRequest = {
        userId,
        reason: node.handoffReason,
        reasonLabel: HANDOFF_REASON_LABELS[node.handoffReason],
        modality: meta.modality,
        modalityLabel: meta.modality ? APPOINTMENT_MODALITY_LABELS[meta.modality] : undefined,
        origin: meta.patientOrigin ?? 'new_patient',
        requestedAt: timestamp,
      };
      this.handoffRequests.push(request);
      notification = {
        type: node.handoffReason,
        message: MESSAGES.rachelHandoffNotification(request),
        request,
      };
    }

    const messageText = typeof node.message === 'function' ? node.message(session) : node.message;

    return {
      messages: [messageText],
      state: node.id,
      handoffActive: isHandoff,
      selectedModality: meta.modality,
      notification,
    };
  }
}
