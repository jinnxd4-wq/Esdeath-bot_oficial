/* ============================================================
   Esdeath Web Panel — Dashboard
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  initPage('dashboard');

  /* Render actividad reciente */
  const list = $('#activityList');
  if (list) {
    const iconMap = {
      sticker: 'image', play: 'play', game: 'game', ai: 'ai',
      plug: 'plug', warn: 'warn', user: 'user'
    };
    list.innerHTML = MOCK.activity.map(a => {
      const iconName = iconMap[a.icon] || 'info';
      return `
        <div class="activity-item">
          <div class="activity-icon ${a.type}">${ICONS[iconName] || ICONS.info}</div>
          <div class="activity-body">
            <div class="activity-text"><strong>${a.who}</strong> ${a.text}</div>
            <div class="activity-meta">${a.time}</div>
          </div>
        </div>`;
    }).join('');
  }

  /* Quick restart */
  const qr = $('#quickRestart');
  if (qr) {
    qr.addEventListener('click', () => {
      Modal.open({
        title: 'Reiniciar bot',
        body: '<p class="text-sm muted">Se cerrará y reconectará la sesión del bot principal. Sub-bots activos no se verán afectados. Confirma para continuar.</p>',
        actions: [
          { id: 'cancel', label: 'Cancelar' },
          { id: 'ok', label: 'Reiniciar', class: 'btn-primary',
            onClick: (back) => {
              Modal.close(back);
              Toast.info('Reiniciando', 'El bot se reconectará en unos segundos…');
              const btn = qr;
              btn.disabled = true;
              btn.innerHTML = '<span class="spinner"></span> Reiniciando…';
              setTimeout(() => {
                btn.disabled = false;
                btn.innerHTML = ICONS.refresh + ' Reiniciar';
                Toast.ok('Reiniciado', 'Bot reconectado correctamente');
              }, 2500);
            }
          }
        ]
      });
    });
  }

  /* FAB volver arriba */
  const fab = $('#fabTop');
  if (fab) {
    window.addEventListener('scroll', () => {
      fab.classList.toggle('show', window.scrollY > 400);
    });
    fab.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  /* ── Integración con el bot real ─────────────────────────── */

  /* Estado real del bot (/api/health es público) */
  (async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) return;
      const h = await res.json();
      const badge = $('#botStatusBadge');
      if (badge) {
        const on = h.online === true;
        const unknown = h.online === null || typeof h.online === 'undefined';
        badge.className = 'badge ' + (on || unknown ? 'badge-ok' : 'badge-danger');
        badge.innerHTML = `<span class="dot ${on || unknown ? 'dot-ok' : 'dot-danger'}"></span>${on ? 'En línea' : unknown ? 'Panel activo' : 'Desconectado'}`;
      }
    } catch { /* sin backend: demo */ }
  })();

  /* Sub-bots reales SOLO si hay sesión iniciada (si no, queda la demo) */
  (async () => {
    try {
      const res = await fetch('/api/subbots/status');
      if (!res.ok || !/json/.test(res.headers.get('content-type') || '')) return;
      const d = await res.json();
      if (!d || d.ok !== true) return;
      const online = (d.bots || []).filter(b => b.key === 'online').length;
      const waiting = (d.bots || []).filter(b => b.key === 'waiting').length;
      const card = $('#statSubbots');
      if (card) {
        card.querySelector('.stat-value').textContent = `${online} / ${d.used}`;
        const trend = card.querySelector('.stat-trend');
        if (trend) trend.textContent = waiting ? `${waiting} esperando` : 'Todos conectados';
      }
      const navBadge = document.querySelector('.nav-item[href="subbots.html"] .nav-badge');
      if (navBadge) navBadge.textContent = online;
    } catch { /* sin sesión o sin backend: demo */ }
  })();
});
