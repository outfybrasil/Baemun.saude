export type FlowNodeId =
  | 'main_menu'
  | 'new_patient_menu'
  | 'about'
  | 'how_it_works'
  | 'areas'
  | 'pricing'
  | 'modalities'
  | 'payment'
  | 'faq'
  | 'schedule_menu'
  | 'schedule_return_menu'
  | 'schedule_handoff'
  | 'existing_patient_menu'
  | 'cancel_reschedule_handoff'
  | 'send_exams_handoff'
  | 'guidance_questions_handoff'
  | 'general_info_menu'
  | 'talk_to_team_handoff';

export type AppointmentModality =
  | 'inicial_online'
  | 'inicial_presencial'
  | 'retorno_online'
  | 'retorno_presencial';

export const APPOINTMENT_MODALITY_LABELS: Record<AppointmentModality, string> = {
  inicial_online: 'Atendimento inicial online',
  inicial_presencial: 'Atendimento inicial presencial',
  retorno_online: 'Atendimento de retorno online',
  retorno_presencial: 'Atendimento de retorno presencial',
};

export type HandoffReason =
  | 'scheduling'
  | 'cancel_or_reschedule'
  | 'send_exams'
  | 'guidance_questions'
  | 'talk_to_team';

export const HANDOFF_REASON_LABELS: Record<HandoffReason, string> = {
  scheduling: 'Solicitação de agendamento',
  cancel_or_reschedule: 'Cancelamento ou reagendamento',
  send_exams: 'Envio de exames e documentos',
  guidance_questions: 'Dúvidas sobre orientações recebidas',
  talk_to_team: 'Falar com a equipe BAEMUN',
};

export interface HandoffRequest {
  userId: string;
  reason: HandoffReason;
  reasonLabel: string;
  modality?: AppointmentModality;
  modalityLabel?: string;
  origin: 'new_patient' | 'existing_patient';
  requestedAt: number;
}

export interface StaffNotification {
  type: HandoffReason;
  message: string;
  request: HandoffRequest;
}

export interface FlowOptionTransition {
  next: FlowNodeId;
  /** Modalidade registrada quando esta opção leva ao agendamento. */
  modality?: AppointmentModality;
  /** Atualiza o menu de origem para o comando 9 ("Voltar ao menu anterior"). */
  setOriginMenu?: FlowNodeId;
}

/** Alvo especial "$originMenu" retorna ao menu de origem salvo na sessão. */
export type FlowOptionTarget = FlowNodeId | '$originMenu' | FlowOptionTransition;

export interface FlowNode {
  id: FlowNodeId;
  /** Mensagem enviada ao entrar neste nó. */
  message: string | ((session: UserSession) => string);
  /** Mapa de opção digitada (ex.: "1", "8", "0") -> próximo nó ou transição com metadados. */
  options: Record<string, FlowOptionTarget>;
  /** Se definido, suspende a automação, registra a solicitação e notifica Rachel. */
  handoffReason?: HandoffReason;
}

export interface UserSession {
  userId: string;
  currentNodeId: FlowNodeId;
  updatedAt: number;
  handedOffUntil?: number;
  selectedModality?: AppointmentModality;
  patientOrigin?: 'new_patient' | 'existing_patient';
  /** Menu de origem para respeitar o caminho percorrido pelo paciente ao digitar 9. */
  originMenuId?: FlowNodeId;
}

export interface BotReply {
  /** Mensagens a serem enviadas ao paciente (vazio quando o bot está pausado em atendimento humano). */
  messages: string[];
  /** Estado atual da sessão após o processamento. */
  state: FlowNodeId;
  /** Indica se a conversa está em atendimento humano (bot pausado). */
  handoffActive: boolean;
  /** Modalidade selecionada no agendamento, quando aplicável. */
  selectedModality?: AppointmentModality;
  /** Notificação a ser enviada para Rachel/equipe, quando aplicável. */
  notification?: StaffNotification;
}
