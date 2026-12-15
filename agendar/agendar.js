(() => {
  const state = {
    whatsapp: '',
    name: '',
    email: '',
    allowedTypes: [],
    type: 'INITIAL',
    modality: null,
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth() + 1, // 1..12
    availableDays: new Set(),
    selectedDate: null,
    selectedSlot: null,
  };

  const errorEl = document.getElementById('global-error');
  const stepEls = [1, 2, 3, 4].map((n) => document.getElementById(`step-${n}`));
  const pillEls = [1, 2, 3, 4].map((n) => document.getElementById(`step-pill-${n}`));

  const inputWhatsapp = document.getElementById('input-whatsapp');
  const inputName = document.getElementById('input-name');
  const inputEmail = document.getElementById('input-email');
  const patientDetailsBox = document.getElementById('patient-details-box');
  const eligibilityBanner = document.getElementById('eligibility-banner');
  const typeOptionsEl = document.getElementById('type-options');

  function showError(msg) {
    if (!msg) {
      errorEl.classList.add('hidden');
      errorEl.textContent = '';
      return;
    }
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }

  function goToStep(stepNum) {
    showError('');
    stepEls.forEach((el, idx) => el.classList.toggle('hidden', idx + 1 !== stepNum));
    pillEls.forEach((el, idx) => {
      const n = idx + 1;
      if (n === stepNum) {
        el.className = 'py-2 px-2 rounded-xl bg-baemun-teal text-white transition-colors';
      } else if (n < stepNum) {
        el.className = 'py-2 px-2 rounded-xl bg-baemun-tealLight text-baemun-teal transition-colors';
      } else {
        el.className = 'py-2 px-2 rounded-xl bg-white text-slate-400 border border-slate-200 transition-colors';
      }
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function formatWhatsappMask(val) {
    const d = val.replace(/\D/g, '').slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  inputWhatsapp.addEventListener('input', (e) => {
    e.target.value = formatWhatsappMask(e.target.value);
  });

  // =========================================================================
  // ETAPA 1 — IDENTIFICAÇÃO
  // =========================================================================
  document.getElementById('identify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const digits = inputWhatsapp.value.replace(/\D/g, '');
    if (digits.length < 10) {
      showError('Informe um número de WhatsApp válido com DDD.');
      return;
    }

    const btn = document.getElementById('btn-identify');
    btn.disabled = true;
    btn.textContent = 'Verificando...';

    try {
      const res = await fetch('/api/public/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsapp: digits }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao identificar paciente.');

      state.whatsapp = digits;
      state.allowedTypes = data.allowedTypes;
      state.type = data.defaultType;

      if (data.found && data.patient) {
        inputName.value = data.patient.name || '';
        inputEmail.value = data.patient.email || '';
      }

      if (data.hasCompletedInitial) {
        eligibilityBanner.className = 'rounded-xl p-3.5 text-xs sm:text-sm bg-emerald-50 border border-emerald-200 text-emerald-900';
        eligibilityBanner.innerHTML = `<strong>Olá, ${data.patient?.name || 'paciente'}!</strong> Identificamos seu cadastro. O <strong>Atendimento de Retorno (1h)</strong> está liberado para você.`;
      } else {
        eligibilityBanner.className = 'rounded-xl p-3.5 text-xs sm:text-sm bg-baemun-tealLight/70 border border-baemun-teal/25 text-baemun-navy';
        eligibilityBanner.innerHTML = `Este será seu <strong>Primeiro Atendimento (2h30)</strong>. Preencha seu nome abaixo para continuar.`;
      }

      renderTypeOptions();
      patientDetailsBox.classList.remove('hidden');
    } catch (err) {
      showError(err.message || 'Não foi possível conectar ao servidor de agendamento.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Continuar';
    }
  });

  function renderTypeOptions() {
    typeOptionsEl.innerHTML = '';
    state.allowedTypes.forEach((opt) => {
      const selected = state.type === opt.type;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selected
        ? 'text-left p-3.5 rounded-xl border-2 border-baemun-teal bg-baemun-tealLight/40 text-baemun-navy'
        : 'text-left p-3.5 rounded-xl border border-slate-200 hover:border-baemun-teal text-slate-700';
      btn.innerHTML = `<span class="block text-xs font-bold">${opt.label}</span><span class="block text-[11px] text-slate-500 mt-0.5">Duração: ${opt.durationMinutes === 150 ? '2h30' : '1h'}</span>`;
      btn.addEventListener('click', () => {
        state.type = opt.type;
        renderTypeOptions();
      });
      typeOptionsEl.appendChild(btn);
    });
  }

  document.getElementById('btn-to-step-2').addEventListener('click', () => {
    const name = inputName.value.trim();
    if (name.length < 3) {
      showError('Informe seu nome completo para continuar.');
      return;
    }
    state.name = name;
    state.email = inputEmail.value.trim();
    goToStep(2);
  });

  // =========================================================================
  // ETAPA 2 — MODALIDADE
  // =========================================================================
  document.querySelectorAll('.modality-card').forEach((card) => {
    card.addEventListener('click', async () => {
      state.modality = card.dataset.modality;
      state.selectedDate = null;
      state.selectedSlot = null;
      document.getElementById('slots-section').classList.add('hidden');
      document.getElementById('btn-confirm-booking').disabled = true;

      const typeLabel = state.type === 'INITIAL' ? 'Primeiro Atendimento (2h30)' : 'Retorno (1h)';
      const modLabel = state.modality === 'ONLINE' ? 'Online' : 'Presencial (Curitiba/PR)';
      document.getElementById('step-3-summary').textContent = `${typeLabel} · ${modLabel}`;

      goToStep(3);
      await loadAvailableDays();
    });
  });

  document.getElementById('btn-back-1').addEventListener('click', () => goToStep(1));
  document.getElementById('btn-back-2').addEventListener('click', () => goToStep(2));

  // =========================================================================
  // ETAPA 3 — CALENDÁRIO E HORÁRIOS
  // =========================================================================
  async function loadAvailableDays() {
    showError('');
    const monthStr = `${state.calYear}-${String(state.calMonth).padStart(2, '0')}`;
    const label = new Date(state.calYear, state.calMonth - 1, 1).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
    document.getElementById('cal-month-label').textContent = label;

    const calGrid = document.getElementById('cal-grid');
    calGrid.innerHTML = '<div class="col-span-7 py-6 text-center text-xs text-slate-400">Carregando disponibilidade...</div>';

    try {
      const res = await fetch(
        `/api/public/available-days?month=${monthStr}&modality=${state.modality}&type=${state.type}`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar calendário.');
      state.availableDays = new Set(data.availableDays || []);
      renderCalendar();
    } catch (err) {
      showError(err.message);
      calGrid.innerHTML = '';
    }
  }

  function renderCalendar() {
    const calGrid = document.getElementById('cal-grid');
    calGrid.innerHTML = '';
    const firstWeekday = new Date(state.calYear, state.calMonth - 1, 1).getDay();
    const daysInMonth = new Date(state.calYear, state.calMonth, 0).getDate();

    for (let i = 0; i < firstWeekday; i++) {
      calGrid.appendChild(document.createElement('div'));
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${state.calYear}-${String(state.calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isAvailable = state.availableDays.has(dateStr);
      const isSelected = state.selectedDate === dateStr;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(d);
      btn.disabled = !isAvailable;

      if (isSelected) {
        btn.className = 'h-10 rounded-xl bg-baemun-navy text-white text-xs font-bold shadow-sm';
      } else if (isAvailable) {
        btn.className = 'h-10 rounded-xl bg-baemun-tealLight/70 hover:bg-baemun-teal hover:text-white text-baemun-navy text-xs font-bold transition-colors';
      } else {
        btn.className = 'h-10 rounded-xl text-slate-300 text-xs cursor-not-allowed';
      }

      if (isAvailable) {
        btn.addEventListener('click', () => selectDate(dateStr));
      }
      calGrid.appendChild(btn);
    }
  }

  async function selectDate(dateStr) {
    state.selectedDate = dateStr;
    state.selectedSlot = null;
    document.getElementById('btn-confirm-booking').disabled = true;
    renderCalendar();

    const slotsSection = document.getElementById('slots-section');
    const slotsGrid = document.getElementById('slots-grid');
    const slotsDateLabel = document.getElementById('slots-date-label');
    const confirmBadge = document.getElementById('slots-confirm-badge');

    const [y, m, d] = dateStr.split('-');
    slotsDateLabel.textContent = `Horários disponíveis em ${d}/${m}/${y}`;
    slotsSection.classList.remove('hidden');
    slotsGrid.innerHTML = '<div class="col-span-full py-4 text-center text-xs text-slate-400">Buscando horários...</div>';

    try {
      const res = await fetch(
        `/api/public/availability?date=${dateStr}&modality=${state.modality}&type=${state.type}`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar horários.');

      slotsGrid.innerHTML = '';
      if (!data.slots || data.slots.length === 0) {
        slotsGrid.innerHTML = '<p class="col-span-full text-xs text-slate-500">Nenhum horário livre neste dia.</p>';
        return;
      }

      const allAuto = data.slots.every((s) => s.autoConfirm);
      if (allAuto) {
        confirmBadge.textContent = 'Confirmação imediata';
        confirmBadge.className = 'text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800';
      } else {
        confirmBadge.textContent = 'Pré-agendamento (confirmação de sala)';
        confirmBadge.className = 'text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800';
      }

      data.slots.forEach((slot) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'slot-btn py-2.5 px-3 rounded-xl border border-slate-300 hover:border-baemun-teal text-xs font-semibold text-baemun-navy transition-colors';
        btn.textContent = `${slot.startTime} – ${slot.endTime}`;
        btn.addEventListener('click', () => {
          state.selectedSlot = slot;
          document.querySelectorAll('.slot-btn').forEach((el) => {
            el.className = 'slot-btn py-2.5 px-3 rounded-xl border border-slate-300 hover:border-baemun-teal text-xs font-semibold text-baemun-navy transition-colors';
          });
          btn.className = 'slot-btn py-2.5 px-3 rounded-xl border-2 border-baemun-teal bg-baemun-teal text-white text-xs font-bold shadow-sm';
          document.getElementById('btn-confirm-booking').disabled = false;
        });
        slotsGrid.appendChild(btn);
      });
    } catch (err) {
      showError(err.message);
    }
  }

  document.getElementById('cal-prev').addEventListener('click', () => {
    state.calMonth -= 1;
    if (state.calMonth < 1) {
      state.calMonth = 12;
      state.calYear -= 1;
    }
    loadAvailableDays();
  });

  document.getElementById('cal-next').addEventListener('click', () => {
    state.calMonth += 1;
    if (state.calMonth > 12) {
      state.calMonth = 1;
      state.calYear += 1;
    }
    loadAvailableDays();
  });

  // =========================================================================
  // ETAPA 4 — FINALIZAR AGENDAMENTO
  // =========================================================================
  document.getElementById('btn-confirm-booking').addEventListener('click', async () => {
    if (!state.selectedDate || !state.selectedSlot) return;
    showError('');

    const btn = document.getElementById('btn-confirm-booking');
    btn.disabled = true;
    btn.textContent = 'Finalizando...';

    try {
      const res = await fetch('/api/public/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: state.name,
          whatsapp: state.whatsapp,
          email: state.email,
          type: state.type,
          modality: state.modality,
          date: state.selectedDate,
          startsAtIso: state.selectedSlot.startsAtIso,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) {
          await selectDate(state.selectedDate);
        }
        throw new Error(data.error || 'Erro ao finalizar agendamento.');
      }

      renderConfirmation(data.appointment, data.whatsappContactNumber);
      goToStep(4);
    } catch (err) {
      showError(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Confirmar agendamento';
    }
  });

  function renderConfirmation(appt, waNumber) {
    const isConfirmed = appt.status === 'CONFIRMED';
    const [y, m, d] = appt.date.split('-');
    const dateBr = `${d}/${m}/${y}`;
    const typeLabel = appt.type === 'INITIAL' ? 'Primeiro Atendimento (2h30)' : 'Atendimento de Retorno (1h)';
    const modLabel = appt.modality === 'ONLINE' ? 'Online (videochamada)' : 'Presencial (Curitiba/PR)';
    const statusLabel = isConfirmed ? 'Confirmado' : 'Aguardando confirmação da sala';

    const iconEl = document.getElementById('confirm-icon');
    const titleEl = document.getElementById('confirm-title');
    const subtitleEl = document.getElementById('confirm-subtitle');

    if (isConfirmed) {
      iconEl.className = 'w-14 h-14 mx-auto rounded-full flex items-center justify-center text-2xl bg-emerald-100 text-emerald-700';
      iconEl.textContent = '✓';
      titleEl.textContent = 'Atendimento Confirmado!';
      subtitleEl.textContent =
        appt.modality === 'ONLINE'
          ? 'Seu horário está reservado. As orientações de acesso à videochamada serão enviadas pelo WhatsApp.'
          : 'Seu horário presencial em Curitiba/PR está confirmado. O endereço será enviado pelo WhatsApp.';
    } else {
      iconEl.className = 'w-14 h-14 mx-auto rounded-full flex items-center justify-center text-2xl bg-amber-100 text-amber-700';
      iconEl.textContent = '⏳';
      titleEl.textContent = 'Pré-agendamento Realizado!';
      subtitleEl.textContent =
        'Seu horário presencial foi reservado provisoriamente. A Rachel confirmará a disponibilidade da sala em breve pelo WhatsApp e enviará o endereço.';
    }

    document.getElementById('confirm-summary').innerHTML = `
      <div class="flex justify-between gap-2"><span class="text-slate-500">Paciente:</span><strong class="text-baemun-navy text-right">${appt.patientName}</strong></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">Tipo:</span><strong class="text-baemun-navy text-right">${typeLabel}</strong></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">Modalidade:</span><strong class="text-baemun-navy text-right">${modLabel}</strong></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">Data:</span><strong class="text-baemun-navy text-right">${dateBr}</strong></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">Horário:</span><strong class="text-baemun-navy text-right">${appt.startTime} às ${appt.endTime}</strong></div>
      <div class="flex justify-between gap-2"><span class="text-slate-500">Status:</span><strong class="${isConfirmed ? 'text-emerald-700' : 'text-amber-700'} text-right">${statusLabel}</strong></div>
    `;

    const waText = `Olá, Rachel! Acabei de realizar meu agendamento pelo site da BAEMUN:\n\n• Nome: ${appt.patientName}\n• Tipo: ${typeLabel}\n• Modalidade: ${modLabel}\n• Data: ${dateBr} (${appt.startTime}–${appt.endTime})\n• Status: ${statusLabel}`;
    document.getElementById('btn-wa-receipt').href = `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`;
  }
})();
