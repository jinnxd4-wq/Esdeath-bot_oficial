/* ============================================================
   Esdeath Web Panel — Lógica de auth (login/registro)
   Demo: simula el login sin backend. Al integrar, sustituye
   handleSubmit por fetch(POST /login) real.
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  /* Tabs */
  $$('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      $$('.auth-tab').forEach(t => t.classList.toggle('active', t === tab));
      $$('.auth-form').forEach(f => f.classList.toggle('active', f.dataset.form === target));
    });
  });

  /* Toggle password visibility */
  $$('[data-toggle-pw]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePw);
      if (!input) return;
      const isPw = input.type === 'password';
      input.type = isPw ? 'text' : 'password';
      btn.innerHTML = isPw ? ICONS.eye_off : ICONS.eye;
    });
  });

  /* Medidor de contraseña (registro) */
  const regPw = $('#reg-pw');
  if (regPw) {
    regPw.addEventListener('input', () => {
      const v = regPw.value;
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
        hint.textContent = v ? labels[score] + ' — ' + suggest(score) : 'Usa 8+ caracteres con mayúsculas, números y símbolos';
        hint.style.color = score >= 3 ? 'var(--ok)' : 'var(--text-3)';
      }
    });
  }
  function suggest(score) {
    if (score < 2) return 'añade mayúsculas y números';
    if (score < 3) return 'añade un símbolo para más fuerza';
    if (score < 4) return 'casi perfecta, añade un símbolo';
    return 'contraseña fuerte';
  }

  /* Submit login */
  const loginForm = $('[data-form="login"]');
  if (loginForm) {
    loginForm.addEventListener('submit', e => {
      e.preventDefault();
      const email = $('#login-email').value.trim();
      const pw = $('#login-pw').value;
      if (!email || !pw) {
        Toast.warn('Faltan datos', 'Completa correo y contraseña');
        return;
      }
      const btn = loginForm.querySelector('button[type="submit"]');
      const original = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Verificando…';

      // Simulación de auth (2s)
      setTimeout(() => {
        btn.disabled = false;
        btn.innerHTML = original;
        Toast.ok('Bienvenida', 'Sesión iniciada como Jinn');
        setTimeout(() => location.href = 'dashboard.html', 600);
      }, 1200);
    });
  }

  /* Submit register */
  const regForm = $('[data-form="register"]');
  if (regForm) {
    regForm.addEventListener('submit', e => {
      e.preventDefault();
      const name = $('#reg-name').value.trim();
      const email = $('#reg-email').value.trim();
      const pw = $('#reg-pw').value;
      const terms = $('#reg-terms').checked;
      if (!name || !email || !pw) {
        Toast.warn('Faltan datos', 'Completa todos los campos');
        return;
      }
      if (pw.length < 8) {
        Toast.danger('Contraseña corta', 'Mínimo 8 caracteres');
        return;
      }
      if (!terms) {
        Toast.warn('Términos', 'Debes aceptar los términos para continuar');
        return;
      }
      const btn = regForm.querySelector('button[type="submit"]');
      const original = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Creando…';
      setTimeout(() => {
        btn.disabled = false;
        btn.innerHTML = original;
        Toast.ok('Cuenta creada', 'Te damos la bienvenida, ' + name);
        setTimeout(() => location.href = 'dashboard.html', 700);
      }, 1400);
    });
  }

  /* Google (demo) */
  $$('[data-google]').forEach(btn => {
    btn.addEventListener('click', () => {
      Toast.info('Google', 'Aquí abriría el flujo OAuth de Google (configura GOOGLE_CLIENT_ID)');
    });
  });
});
