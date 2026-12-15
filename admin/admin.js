(() => {
  const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const STATUS_MAP = {
    PENDING_CONFIRMATION: { label: 'Aguardando confirmação', cls: 'bg-amber-100 text-amber-800' },
    CONFIRMED: { label: 'Confirmado', cls: 'bg-emerald-100 text-emerald-800' },
    COMPLETED: { label: 'Concluído', cls: 'bg-sky-100 text-sky-800' },
    CANCELLED: { label: 'Cancelado', cls: 'bg-slate-200 text-slate-600' },
  };

  let currentAppointments = [];
  let currentRules = [];
  let currentView = 'list';
  let adminCalYear = new Date().getFullYear();
  let adminCalMonth = new Date().getMonth() + 1;
  let rescheduleId = null;

  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  const toastEl = document.getElementById('toast');

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.add('hidden'), 3200);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== '/api/auth/login') {
      showLogin();
      throw new Error('Sessão expirada.');
    }
    if (!res.ok) throw new Error(data.error || 'Erro na requisição.');
    return data;
  }

  function showLogin() {
    appView.classList.add('hidden');
    loginView.classList.remove('hidden');
  }

  function showApp(user) {
    document.getElementById('admin-user-label').textContent = `${user.name} · ${user.email}`;
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
    loadAgenda();
    loadAvailability();
    loadPatients();
  }

  // =========================================================================
  // AUTH
  // =========================================================================
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('login-email').value,
          password: document.getElementById('login-password').value,
        }),
      });
      showApp(data.user);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('btn-logout').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    showLogin();
  });

  // Abas
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.className =
          b.dataset.tab === tab
            ? 'tab-btn px-4 py-3 border-b-2 border-teal-400 text-white shrink-0'
            : 'tab-btn px-4 py-3 border-b-2 border-transparent text-slate-300 hover:text-white shrink-0';
      });
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
      document.getElementById(`tab-${tab}`).classList.remove('hidden');
    });
  });

  // =========================================================================
  // ABA 1 — AGENDA
  // =========================================================================
  async function loadAgenda() {
    const status = document.getElementById('filter-status').value;
    const modality = document.getElementById('filter-modality').value;
    const data = await api(`/api/admin/appointments?status=${status}&modality=${modality}`);
    currentAppointments = data.appointments || [];
    renderAgendaList();
    renderAgendaCalendar();
  }

  function formatDateTimeBr(iso) {
    const d = new Date(iso);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function renderAgendaList() {
    const container = document.getElementById('agenda-list-view');
    if (currentAppointments.length === 0) {
      container.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">Nenhum agendamento encontrado com os filtros selecionados.</div>';
      return;
    }

    container.innerHTML = '';
    currentAppointments.forEach((a) => {
      const st = STATUS_MAP[a.status] || { label: a.status, cls: 'bg-slate-100 text-slate-700' };
      const typeLabel = a.type === 'INITIAL' ? '1º Atendimento (2h30)' : 'Retorno (1h)';
      const modLabel = a.modality === 'ONLINE' ? '💻 Online' : '📍 Presencial';

      const card = document.createElement('div');
      card.className = 'bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4';
      card.innerHTML = `
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <strong class="text-sm text-baemun-navy">${a.patient_name}</strong>
            <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${st.cls}">${st.label}</span>
            <span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-baemun-tealLight text-baemun-teal">${modLabel}</span>
          </div>
          <p class="text-xs text-slate-600">
            <strong>${formatDateTimeBr(a.starts_at)}</strong> · ${typeLabel} · WhatsApp: <a class="text-baemun-teal underline" target="_blank" href="https://wa.me/${a.patient_whatsapp}">${a.patient_whatsapp}</a>
          </p>
          ${a.admin_note ? `<p class="text-[11px] text-slate-500 italic">Nota: ${a.admin_note}</p>` : ''}
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          ${a.status === 'PENDING_CONFIRMATION' ? `<button data-action="approve" class="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg">Aprovar</button>` : ''}
          ${a.status === 'CONFIRMED' ? `<button data-action="complete" class="text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg">Concluir</button>` : ''}
          ${a.status !== 'CANCELLED' && a.status !== 'COMPLETED' ? `<button data-action="reschedule" class="text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-baemun-navy px-3 py-1.5 rounded-lg">Reagendar</button>` : ''}
          ${a.status !== 'CANCELLED' && a.status !== 'COMPLETED' ? `<button data-action="cancel" class="text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 rounded-lg">Cancelar</button>` : ''}
        </div>
      `;

      card.querySelectorAll('button[data-action]').forEach((btn) => {
        btn.addEventListener('click', () => handleAppointmentAction(a, btn.dataset.action));
      });
      container.appendChild(card);
    });
  }

  async function handleAppointmentAction(appt, action) {
    try {
      if (action === 'approve') {
        await api(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'CONFIRMED' }),
        });
        toast('Agendamento aprovado!');
      } else if (action === 'complete') {
        await api(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'COMPLETED' }),
        });
        toast('Atendimento concluído! Retorno (1h) liberado para este paciente.');
      } else if (action === 'cancel') {
        if (!confirm(`Cancelar o atendimento de ${appt.patient_name}? O horário será liberado.`)) return;
        await api(`/api/admin/appointments/${appt.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'CANCELLED' }),
        });
        toast('Agendamento cancelado e horário liberado.');
      } else if (action === 'reschedule') {
        rescheduleId = appt.id;
        document.getElementById('reschedule-modal').classList.remove('hidden');
        return;
      }
      await loadAgenda();
      await loadPatients();
    } catch (err) {
      toast(err.message);
    }
  }

  document.getElementById('reschedule-cancel').addEventListener('click', () => {
    document.getElementById('reschedule-modal').classList.add('hidden');
    rescheduleId = null;
  });

  document.getElementById('reschedule-save').addEventListener('click', async () => {
    const val = document.getElementById('reschedule-datetime').value;
    if (!rescheduleId || !val) return;
    try {
      await api(`/api/admin/appointments/${rescheduleId}`, {
        method: 'PATCH',
        body: JSON.stringify({ startsAt: new Date(val).toISOString() }),
      });
      document.getElementById('reschedule-modal').classList.add('hidden');
      toast('Agendamento reagendado!');
      await loadAgenda();
    } catch (err) {
      toast(err.message);
    }
  });

  function renderAgendaCalendar() {
    const label = new Date(adminCalYear, adminCalMonth - 1, 1).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
    document.getElementById('admin-cal-label').textContent = label;
    const grid = document.getElementById('admin-cal-grid');
    grid.innerHTML = '';

    const firstDay = new Date(adminCalYear, adminCalMonth - 1, 1).getDay();
    const daysInMonth = new Date(adminCalYear, adminCalMonth, 0).getDate();

    for (let i = 0; i < firstDay; i++) grid.appendChild(document.createElement('div'));

    for (let d = 1; d <= daysInMonth; d++) {
      const cell = document.createElement('div');
      cell.className = 'min-h-[82px] border border-slate-200 rounded-xl p-1.5 text-[11px] space-y-1 bg-slate-50/50';
      const dayAppts = currentAppointments.filter((a) => {
        const dt = new Date(a.starts_at);
        return dt.getFullYear() === adminCalYear && dt.getMonth() + 1 === adminCalMonth && dt.getDate() === d;
      });
      cell.innerHTML = `<div class="font-bold text-slate-500">${d}</div>` + dayAppts.map((a) => {
        const hm = new Date(a.starts_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const cls = a.status === 'PENDING_CONFIRMATION' ? 'bg-amber-100 text-amber-900' : a.status === 'CONFIRMED' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-600';
        return `<div class="${cls} rounded px-1 py-0.5 truncate" title="${a.patient_name}">${hm} ${a.patient_name.split(' ')[0]}</div>`;
      }).join('');
      grid.appendChild(cell);
    }
  }

  document.getElementById('filter-status').addEventListener('change', loadAgenda);
  document.getElementById('filter-modality').addEventListener('change', loadAgenda);
  document.getElementById('btn-refresh-agenda').addEventListener('click', loadAgenda);
  document.getElementById('view-list-btn').addEventListener('click', () => {
    currentView = 'list';
    document.getElementById('agenda-list-view').classList.remove('hidden');
    document.getElementById('agenda-cal-view').classList.add('hidden');
  });
  document.getElementById('view-cal-btn').addEventListener('click', () => {
    currentView = 'cal';
    document.getElementById('agenda-list-view').classList.add('hidden');
    document.getElementById('agenda-cal-view').classList.remove('hidden');
  });
  document.getElementById('admin-cal-prev').addEventListener('click', () => {
    adminCalMonth--;
    if (adminCalMonth < 1) { adminCalMonth = 12; adminCalYear--; }
    renderAgendaCalendar();
  });
  document.getElementById('admin-cal-next').addEventListener('click', () => {
    adminCalMonth++;
    if (adminCalMonth > 12) { adminCalMonth = 1; adminCalYear++; }
    renderAgendaCalendar();
  });

  // =========================================================================
  // ABA 2 — AGENDAMENTO MANUAL
  // =========================================================================
  document.getElementById('manual-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const startsAtLocal = document.getElementById('manual-starts-at').value;
      await api('/api/admin/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patientId: document.getElementById('manual-patient-select').value || undefined,
          patientName: document.getElementById('manual-name').value,
          patientWhatsapp: document.getElementById('manual-whatsapp').value,
          patientEmail: document.getElementById('manual-email').value,
          type: document.getElementById('manual-type').value,
          modality: document.getElementById('manual-modality').value,
          status: document.getElementById('manual-status').value,
          startsAt: new Date(startsAtLocal).toISOString(),
          adminNote: document.getElementById('manual-note').value,
        }),
      });
      e.target.reset();
      toast('Agendamento manual salvo com sucesso!');
      await loadAgenda();
      await loadPatients();
    } catch (err) {
      toast(err.message);
    }
  });

  // =========================================================================
  // ABA 3 — DISPONIBILIDADE & REGRAS
  // =========================================================================
  async function loadAvailability() {
    const data = await api('/api/admin/availability');
    currentRules = data.rules || [];
    renderRules();
    renderBlocks(data.blockedSlots || []);

    const s = data.settings;
    document.getElementById('set-notice').value = s.minNoticeHours;
    document.getElementById('set-buffer').value = s.bufferMinutes;
    document.getElementById('set-whatsapp').value = s.whatsappContactNumber;
    document.getElementById('set-allow-initial').checked = Boolean(s.allowReturningInitial);
    document.getElementById('set-default-inperson-auto').checked = Boolean(s.defaultInPersonAutoConfirm);
  }

  function renderRules() {
    const container = document.getElementById('rules-container');
    container.innerHTML = '';
    currentRules.forEach((rule, idx) => {
      const row = document.createElement('div');
      row.className = 'grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs';
      row.innerHTML = `
        <select data-field="dayOfWeek" class="sm:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 bg-white">
          ${DAYS.map((d, i) => `<option value="${i}" ${rule.dayOfWeek === i ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
        <input data-field="startTime" type="time" value="${rule.startTime}" class="sm:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 bg-white" />
        <input data-field="endTime" type="time" value="${rule.endTime}" class="sm:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 bg-white" />
        <select data-field="allowedModality" class="sm:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 bg-white">
          <option value="BOTH" ${rule.allowedModality === 'BOTH' ? 'selected' : ''}>Ambos</option>
          <option value="ONLINE" ${rule.allowedModality === 'ONLINE' ? 'selected' : ''}>Só Online</option>
          <option value="IN_PERSON" ${rule.allowedModality === 'IN_PERSON' ? 'selected' : ''}>Só Presencial</option>
        </select>
        <label class="sm:col-span-3 flex items-center gap-1.5 text-[11px] cursor-pointer">
          <input data-field="inPersonAutoConfirm" type="checkbox" ${rule.inPersonAutoConfirm ? 'checked' : ''} />
          <span>Auto-confirmar presencial</span>
        </label>
        <button type="button" class="sm:col-span-1 text-rose-600 hover:text-rose-800 font-bold text-right">✕</button>
      `;

      row.querySelectorAll('[data-field]').forEach((el) => {
        el.addEventListener('change', () => {
          const f = el.dataset.field;
          rule[f] = el.type === 'checkbox' ? el.checked : f === 'dayOfWeek' ? Number(el.value) : el.value;
        });
      });
      row.querySelector('button').addEventListener('click', () => {
        currentRules.splice(idx, 1);
        renderRules();
      });
      container.appendChild(row);
    });
  }

  document.getElementById('btn-add-rule').addEventListener('click', () => {
    currentRules.push({
      dayOfWeek: 1,
      startTime: '08:30',
      endTime: '12:00',
      allowedModality: 'BOTH',
      inPersonAutoConfirm: false,
      active: true,
    });
    renderRules();
  });

  document.getElementById('btn-save-rules').addEventListener('click', async () => {
    try {
      await api('/api/admin/availability/rules', {
        method: 'PUT',
        body: JSON.stringify({ rules: currentRules }),
      });
      toast('Grade semanal salva!');
    } catch (err) {
      toast(err.message);
    }
  });

  function renderBlocks(blocks) {
    const el = document.getElementById('blocks-list');
    if (blocks.length === 0) {
      el.innerHTML = '<p class="text-xs text-slate-400 italic">Nenhum bloqueio ativo.</p>';
      return;
    }
    el.innerHTML = '';
    blocks.forEach((b) => {
      const row = document.createElement('div');
      row.className = 'flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs';
      row.innerHTML = `
        <div>
          <strong>${formatDateTimeBr(b.starts_at)}</strong> até <strong>${formatDateTimeBr(b.ends_at)}</strong>
          ${b.reason ? `<span class="block text-[11px] text-slate-600">${b.reason}</span>` : ''}
        </div>
        <button type="button" class="text-rose-700 font-semibold">Remover</button>
      `;
      row.querySelector('button').addEventListener('click', async () => {
        await api(`/api/admin/availability/blocks/${b.id}`, { method: 'DELETE' });
        toast('Bloqueio removido.');
        loadAvailability();
      });
      el.appendChild(row);
    });
  }

  document.getElementById('block-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/availability/blocks', {
        method: 'POST',
        body: JSON.stringify({
          startsAt: new Date(document.getElementById('block-start').value).toISOString(),
          endsAt: new Date(document.getElementById('block-end').value).toISOString(),
          reason: document.getElementById('block-reason').value,
        }),
      });
      e.target.reset();
      toast('Período bloqueado!');
      loadAvailability();
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          minNoticeHours: Number(document.getElementById('set-notice').value),
          bufferMinutes: Number(document.getElementById('set-buffer').value),
          whatsappContactNumber: document.getElementById('set-whatsapp').value,
          allowReturningInitial: document.getElementById('set-allow-initial').checked,
          defaultInPersonAutoConfirm: document.getElementById('set-default-inperson-auto').checked,
        }),
      });
      toast('Configurações salvas!');
    } catch (err) {
      toast(err.message);
    }
  });

  // =========================================================================
  // ABA 4 — PACIENTES
  // =========================================================================
  async function loadPatients() {
    const q = encodeURIComponent(document.getElementById('patient-search').value || '');
    const data = await api(`/api/admin/patients?q=${q}`);
    const patients = data.patients || [];

    // Atualiza select do agendamento manual
    const select = document.getElementById('manual-patient-select');
    select.innerHTML = '<option value="">— Cadastrar novo paciente abaixo —</option>' +
      patients.map((p) => `<option value="${p.id}">${p.name} (${p.whatsapp})</option>`).join('');

    const container = document.getElementById('patients-list');
    if (patients.length === 0) {
      container.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-400">Nenhum paciente encontrado.</div>';
      return;
    }

    container.innerHTML = '';
    patients.forEach((p) => {
      const card = document.createElement('div');
      card.className = 'bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
      card.innerHTML = `
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <strong class="text-sm text-baemun-navy">${p.name}</strong>
            ${p.has_completed_initial
              ? '<span class="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">Retorno 1h liberado</span>'
              : '<span class="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">1º Atendimento (2h30)</span>'}
          </div>
          <p class="text-xs text-slate-600">WhatsApp: ${p.whatsapp}${p.email ? ` · ${p.email}` : ''} · ${p.total_appointments} agendamento(s)</p>
        </div>
        <label class="flex items-center gap-2 text-xs font-semibold text-baemun-navy cursor-pointer shrink-0">
          <input type="checkbox" ${p.has_completed_initial ? 'checked' : ''} />
          <span>Já realizou 1º atendimento</span>
        </label>
      `;
      const toggle = card.querySelector('input[type="checkbox"]');
      toggle.addEventListener('change', async () => {
        try {
          await api(`/api/admin/patients/${p.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ hasCompletedInitial: toggle.checked }),
          });
          toast('Elegibilidade de retorno atualizada!');
          loadPatients();
        } catch (err) {
          toast(err.message);
        }
      });
      container.appendChild(card);
    });
  }

  document.getElementById('btn-search-patients').addEventListener('click', loadPatients);

  // Verifica sessão inicial ao abrir /admin
  api('/api/auth/me')
    .then((data) => showApp(data.user))
    .catch(() => showLogin());
})();
