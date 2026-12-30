/* ============================================================
   Esdeath Web Panel — Cuenta y seguridad
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  initPage('account');

  /* Toggle password (re-usa el de auth) */
  $$('[data-toggle-pw]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePw);
      if (!input) return;
      const isPw = input.type === 'password';
      input.type = isPw ? 'text' : 'password';
      btn.innerHTML = isPw ? ICONS.eye_off : ICONS.eye;
    });
  });

  /* Render sesiones */
  renderSessions();

  /* Medidor de contraseña nueva */
  const newPw = $('#new-pw');
  if (newPw) {
    newPw.addEventListener('input', () => {
      const v = newPw.value;
      let score = 0;
      if (v.length >= 8) score++;
      if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
      if (/\d/.test(v)) score++;
      if (/[^A-Za-z0-9]/.test(v)) score++;
      const bars = $$('.pw-bar', $('[data-pw-meter]'));
      const hint = $('[data-pw-hint]');
      const labels = ['Muy débil', 'Débil', 'Aceptable', 'Buena', 'Fuerte'];
      const cls = ['weak', 'weak', 'medium', 'medium', 'strong'];
      bars.forEach((b, i) => {
        b.className = 'pw-bar';
        if (i < score) b.classList.add('active', cls[score]);
      });
      if (hint) {
        hint.textContent = v ? labels[score] : 'Usa 8+ caracteres con mayúsculas, números y símbolos';
        hint.style.color = score >= 3 ? 'var(--ok)' : 'var(--text-3)';
      }
    });
  }

  /* Form change password */
  $('#changePwForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const cur = $('#cur-pw').value;
    const next = $('#new-pw').value;
    const conf = $('#conf-pw').value;
    if (!cur || !next || !conf) { Toast.warn('Faltan datos'); return; }
    if (next.length < 8) { Toast.danger('Contraseña corta', 'Mínimo 8 caracteres'); return; }
    if (next !== conf) { Toast.danger('No coinciden', 'La nueva contraseña y su confirmación son distintas'); return; }
    Toast.ok('Contraseña actualizada', 'Las demás sesiones se mantienen activas');
    e.target.reset();
    $$('.pw-bar').forEach(b => b.className = 'pw-bar');
  });

  /* 2FA toggle */
  $('#toggle2fa')?.addEventListener('change', e => {
    if (e.target.checked) {
      Toast.ok('2FA activado', 'A partir de ahora, el login pedirá un código de 6 dígitos');
    } else {
      Modal.open({
        title: '¿Desactivar 2FA?',
        body: '<p class="text-sm muted">Tu cuenta será más vulnerable. Cualquiera con tu contraseña podrá entrar sin verificación extra.</p>',
        actions: [
          { id: 'cancel', label: 'Cancelar', onClick: back => { e.target.checked = true; Modal.close(back); } },
          { id: 'ok', label: 'Sí, desactivar', class: 'btn-danger',
            onClick: back => { Modal.close(back); Toast.warn('2FA desactivado', 'Te recomendamos volver a activarlo pronto'); } }
        ]
      });
    }
  });

  $('#toggleLoginAlert')?.addEventListener('change', e => {
    Toast.info(e.target.checked ? 'Avisos activados' : 'Avisos desactivados');
  });

  /* Cerrar otras sesiones */
  $('#closeOthers')?.addEventListener('click', () => {
    Modal.open({
      title: 'Cerrar las demás sesiones',
      body: '<p class="text-sm muted">Se cerrarán <strong>2 sesiones</strong> (Safari iPhone y Firefox Windows). La sesión actual se mantiene.</p>',
      actions: [
        { id: 'cancel', label: 'Cancelar' },
        { id: 'ok', label: 'Cerrar sesiones', class: 'btn-primary',
          onClick: back => {
            Modal.close(back);
            MOCK.sessions = MOCK.sessions.filter(s => s.current);
            renderSessions();
            Toast.ok('Sesiones cerradas', 'Queda solo la sesión actual');
          }
        }
      ]
    });
  });

  /* Editar perfil */
  $('#editProfile')?.addEventListener('click', () => {
    Modal.open({
      title: 'Editar perfil',
      body: `
        <div class="form-group">
          <label class="form-label">Nombre</label>
          <input class="form-control" value="Jinn">
        </div>
        <div class="form-group">
          <label class="form-label">Correo</label>
          <input class="form-control" type="email" value="jinn@esdeath.bot">
        </div>`,
      actions: [
        { id: 'cancel', label: 'Cancelar' },
        { id: 'ok', label: 'Guardar', class: 'btn-primary',
          onClick: back => { Modal.close(back); Toast.ok('Perfil actualizado'); } }
      ]
    });
  });

  /* Exportar datos */
  $('#exportData')?.addEventListener('click', () => {
    const data = { user: MOCK.user, sessions: MOCK.sessions, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'esdeath-mis-datos.json'; a.click();
    URL.revokeObjectURL(url);
    Toast.ok('Exportado', 'Se descargó esdeath-mis-datos.json');
  });

  /* Eliminar cuenta */
  $('#deleteAccount')?.addEventListener('click', () => {
    Modal.open({
      title: 'Eliminar cuenta',
      body: '<p class="text-sm muted">Esta acción es <strong>irreversible</strong>. Se borrarán tu usuario, sub-bots asociados, configuraciones y actividad. Escribe <code class="text-mono">ELIMINAR</code> para confirmar.</p><input class="form-control" id="delConfirm" placeholder="ELIMINAR" style="margin-top: var(--sp-3)">',
      actions: [
        { id: 'cancel', label: 'Cancelar' },
        { id: 'ok', label: 'Eliminar definitivamente', class: 'btn-danger',
          onClick: back => {
            const v = $('#delConfirm', back)?.value.trim();
            if (v !== 'ELIMINAR') {
              Toast.warn('Confirmación incorrecta', 'Escribe ELIMINAR para continuar');
              return;
            }
            Modal.close(back);
            Toast.warn('Cuenta marcada para eliminación', 'Se borrará en 24 horas (demo)');
          }
        }
      ]
    });
  });

  /* FAB */
  const fab = $('#fabTop');
  window.addEventListener('scroll', () => fab.classList.toggle('show', window.scrollY > 400));
  fab.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
});

function renderSessions() {
  const wrap = $('#sessionsList');
  if (!wrap) return;
  wrap.innerHTML = MOCK.sessions.map(s => `
    <div class="session-row">
      <div>
        <div class="device">${s.device} ${s.current ? '<span class="badge badge-ok" style="margin-left: 6px">Actual</span>' : ''}</div>
        <div class="meta">${s.ip} · ${s.location} · ${s.lastActive}</div>
      </div>
      <span data-icon="${s.current === false ? 'warn' : 'check'}" style="color: ${s.current ? 'var(--ok)' : 'var(--text-3)'}"></span>
      ${s.current ? '' : `<button class="btn-icon btn-ghost" data-close-session="${s.id}" data-icon="x" style="color: var(--text-2)"></button>`}
    </div>
  `).join('');
  $$('[data-close-session]', wrap).forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.closeSession;
      MOCK.sessions = MOCK.sessions.filter(s => s.id !== id);
      renderSessions();
      Toast.ok('Sesión cerrada');
    });
  });
  replaceIcons(wrap);
}
