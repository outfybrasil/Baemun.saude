import { MESSAGES } from './messages.js';
import type { FlowNode, FlowNodeId } from './types.js';

export const BAEMUN_FLOW: Record<FlowNodeId, FlowNode> = {
  main_menu: {
    id: 'main_menu',
    message: MESSAGES.mainMenu,
    options: {
      '1': { next: 'new_patient_menu', setOriginMenu: 'new_patient_menu' },
      '2': { next: 'existing_patient_menu', setOriginMenu: 'existing_patient_menu' },
    },
  },

  new_patient_menu: {
    id: 'new_patient_menu',
    message: MESSAGES.newPatientMenu,
    options: {
      '1': { next: 'about', setOriginMenu: 'new_patient_menu' },
      '2': { next: 'how_it_works', setOriginMenu: 'new_patient_menu' },
      '3': { next: 'areas', setOriginMenu: 'new_patient_menu' },
      '4': { next: 'pricing', setOriginMenu: 'new_patient_menu' },
      '5': { next: 'modalities', setOriginMenu: 'new_patient_menu' },
      '6': { next: 'payment', setOriginMenu: 'new_patient_menu' },
      '7': { next: 'faq', setOriginMenu: 'new_patient_menu' },
      '8': 'schedule_menu',
      '9': 'talk_to_team_handoff',
      '0': 'main_menu',
    },
  },

  about: {
    id: 'about',
    message: MESSAGES.about,
    options: {
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  how_it_works: {
    id: 'how_it_works',
    message: MESSAGES.howItWorks,
    options: {
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  areas: {
    id: 'areas',
    message: MESSAGES.areas,
    options: {
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  pricing: {
    id: 'pricing',
    message: MESSAGES.pricing,
    options: {
      '6': 'payment',
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  modalities: {
    id: 'modalities',
    message: MESSAGES.modalities,
    options: {
      '4': 'pricing',
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  payment: {
    id: 'payment',
    message: MESSAGES.payment,
    options: {
      '4': 'pricing',
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  faq: {
    id: 'faq',
    message: MESSAGES.faq,
    options: {
      '8': 'schedule_menu',
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  // 1.8 — Agendar atendimento (todas as 4 modalidades)
  schedule_menu: {
    id: 'schedule_menu',
    message: MESSAGES.scheduleMenu,
    options: {
      '1': { next: 'schedule_handoff', modality: 'inicial_online' },
      '2': { next: 'schedule_handoff', modality: 'inicial_presencial' },
      '3': { next: 'schedule_handoff', modality: 'retorno_online' },
      '4': { next: 'schedule_handoff', modality: 'retorno_presencial' },
      '9': '$originMenu',
      '0': 'main_menu',
    },
  },

  // 2 — Menu "Já sou paciente"
  existing_patient_menu: {
    id: 'existing_patient_menu',
    message: MESSAGES.existingPatientMenu,
    options: {
      '1': 'schedule_return_menu',
      '2': 'cancel_reschedule_handoff',
      '3': 'send_exams_handoff',
      '4': 'guidance_questions_handoff',
      '5': 'general_info_menu',
      '6': 'talk_to_team_handoff',
      '0': 'main_menu',
    },
  },

  // 2.1 — Agendar retorno (somente as 2 modalidades de retorno)
  schedule_return_menu: {
    id: 'schedule_return_menu',
    message: MESSAGES.scheduleReturnMenu,
    options: {
      '1': { next: 'schedule_handoff', modality: 'retorno_online' },
      '2': { next: 'schedule_handoff', modality: 'retorno_presencial' },
      '9': 'existing_patient_menu',
      '0': 'main_menu',
    },
  },

  schedule_handoff: {
    id: 'schedule_handoff',
    message: (session) => MESSAGES.scheduleHandoff(session.selectedModality),
    options: {
      '0': 'main_menu',
    },
    handoffReason: 'scheduling',
  },

  // 2.2 — Cancelar e/ou remarcar atendimento
  cancel_reschedule_handoff: {
    id: 'cancel_reschedule_handoff',
    message: MESSAGES.cancelRescheduleHandoff,
    options: {
      '0': 'main_menu',
    },
    handoffReason: 'cancel_or_reschedule',
  },

  // 2.3 — Enviar exames e documentos
  send_exams_handoff: {
    id: 'send_exams_handoff',
    message: MESSAGES.sendExamsHandoff,
    options: {
      '0': 'main_menu',
    },
    handoffReason: 'send_exams',
  },

  // 2.4 — Dúvidas sobre orientações recebidas
  guidance_questions_handoff: {
    id: 'guidance_questions_handoff',
    message: MESSAGES.guidanceQuestionsHandoff,
    options: {
      '0': 'main_menu',
    },
    handoffReason: 'guidance_questions',
  },

  // 2.5 — Informações gerais e perguntas frequentes (reaproveita 1.4, 1.5, 1.6 e 1.7)
  general_info_menu: {
    id: 'general_info_menu',
    message: MESSAGES.generalInfoMenu,
    options: {
      '1': { next: 'pricing', setOriginMenu: 'general_info_menu' },
      '2': { next: 'payment', setOriginMenu: 'general_info_menu' },
      '3': { next: 'modalities', setOriginMenu: 'general_info_menu' },
      '4': { next: 'faq', setOriginMenu: 'general_info_menu' },
      '9': 'existing_patient_menu',
      '0': 'main_menu',
    },
  },

  // 1.9 e 2.6 — Falar com a equipe BAEMUN
  talk_to_team_handoff: {
    id: 'talk_to_team_handoff',
    message: MESSAGES.talkToTeamHandoff,
    options: {
      '0': 'main_menu',
    },
    handoffReason: 'talk_to_team',
  },
};
