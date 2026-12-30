/* ============================================================
   Esdeath Web Panel — Sub-bots (gestión en vivo)
   ============================================================ */

let currentFilter = 'all';
let pairTimer = null;

document.addEventListener('DOMContentLoaded', () => {
  initPage('subbots');

  renderSubbots();

  /* Filtros */
  $$('#subbotFilters .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      $$('#subbotFilters .chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.dataset.filter;
      renderSubbots();
    });
  });

  /* Refrescar */
  $('#refreshSubbots')?.addEventListener('click', e => {
    const btn = e.currentTarget;
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Refrescando…';
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = orig;
      Toast.ok('Actualizado', 'Lista de sub-bots refrescada');
      renderSubbots();
    }, 900);
  });

  /* Vincular nuevo */
  $('#pairNew')?.addEventListener('click', () => {
    const card = $('#pairCard');
    card.style.display = card.style.display === 'none' ? 'block' : 'none';
    if (card.style.display === 'block') {
      $('#pair-number')?.focus();
    }
  });
  $('#closePair')?.addEventListener('click', () => {
    $('#pairCard').style.display = 'none';
    $('#pairResult').style.display = 'none';
    if (pairTimer) { clearInterval(pairTimer); pairTimer = null; }
  });

  /* Generar código */
  $('#generateCode')?.addEventListener('click', () => {
    const num = $('#pair-number').value.trim().replace(/\D/g, '');
    if (!num || num.length < 10) {
      Toast.warn('Número inválido', 'Ingresa un WhatsApp válido con código de país');
      return;
    }
    const btn = $('#generateCode');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Generando…';
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = orig;
      const code = String(Math.floor(100000 + Math.random() * 900000)) + '-' +
                   String(Math.floor(1000 + Math.random() * 9000));
      $('#pairCodeValue').textContent = code;
      $('#pairResult').style.display = 'block';
      startCountdown(90);
      Toast.ok('Código generado', 'Válido por 90 segundos. Compártelo con el dueño del número.');
    }, 1100);
  });

  /* Copiar código */
  $('#copyCode')?.addEventListener('click', () => {
    const code = $('#pairCodeValue').textContent;
    navigator.clipboard?.writeText(code).then(
      () => Toast.ok('Copiado', 'Código en el portapapeles'),
      () => Toast.warn('No se pudo copiar', 'Cópialo manualmente')
    );
  });

  /* FAB */
  const fab = $('#fabTop');
  if (fab) {
    window.addEventListener('scroll', () => fab.classList.toggle('show', window.scrollY > 400));
    fab.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }
});

function startCountdown(seconds) {
  if (pairTimer) clearInterval(pairTimer);
  let s = seconds;
  const el = $('#pairCountdown');
  el.textContent = s + 's';
  pairTimer = setInterval(() => {
    s--;
    if (s <= 0) {
      clearInterval(pairTimer);
      pairTimer = null;
      el.textContent = 'Expirado';
      $('#pairResult').style.background = 'var(--danger-soft)';
      Toast.warn('Código expirado', 'Genera uno nuevo para vincular');
      return;
    }
    el.textContent = s + 's';
  }, 1000);
}

function renderSubbots() {
  const grid = $('#subbotGrid');
  if (!grid) return;
  const list = MOCK.subbots.filter(s => currentFilter === 'all' || s.status === currentFilter);

  if (!list.length) {
    grid.innerHTML = `
      <div class="empty" style="grid-column: 1 / -1">
        ${ICONS.plug}
        <div class="empty-title">No hay sub-bots en este estado</div>
        <div class="empty-msg">Cambia el filtro o vincula uno nuevo</div>
      </div>`;
    return;
  }

  grid.innerHTML = list.map(s => {
    const ramPct = Math.round((s.ram / 1024) * 100);
    const ramCls = ramPct > 70 ? 'warn' : '';
    return `
      <div class="subbot-card ${s.status}">
        <div class="subbot-head">
          <div>
            <div class="subbot-name">
              ${s.name}
              ${s.premium ? '<span class="badge badge-premium">🔥 Premium</span>' : ''}
            </div>
            <div class="subbot-num">+${s.number}</div>
          </div>
          ${statusBadge(s.status)}
        </div>

        <div class="subbot-stats">
          <div class="subbot-stat">
            <div class="label">Mensajes</div>
            <div class="value">${fmtNum(s.messages)}</div>
          </div>
          <div class="subbot-stat">
            <div class="label">Modo</div>
            <div class="value">${s.mode === 'public' ? 'Público' : 'Privado'}</div>
          </div>
          <div class="subbot-stat">
            <div class="label">Dueño</div>
            <div class="value">${s.owner}</div>
          </div>
          <div class="subbot-stat">
            <div class="label">Última vez</div>
            <div class="value">${s.lastSeen}</div>
          </div>
        </div>

        <div class="ram-bar-wrap">
          <div class="label-row"><span>RAM</span><span>${s.ram} MB</span></div>
          <div class="ram-bar"><div class="ram-bar-fill ${ramCls}" style="width: ${ramPct}%"></div></div>
        </div>

        ${s.status === 'waiting' && s.countdown
          ? `<div style="text-align: center; margin: var(--sp-2) 0">
               <span class="countdown-pill"><span data-icon="clock"></span> Código válido ${s.countdown}s</span>
             </div>`
          : ''}

        <div class="subbot-actions">
          ${actionButtons(s)}
        </div>
      </div>`;
  }).join('');

  // Eventos por botón
  $$('#subbotGrid [data-act]').forEach(btn => {
    btn.addEventListener('click', () => handleAction(btn.dataset.act, btn.dataset.id));
  });

  // Reemplazar data-icons nuevos
  replaceIcons(grid);
}

function actionButtons(s) {
  const base = 'btn-sm ';
  if (s.status === 'online') {
    return `
      <button class="btn btn-secondary ${base}" data-act="restart" data-id="${s.id}">${ICONS.refresh} Reiniciar</button>
      <button class="btn btn-secondary ${base}" data-act="stop" data-id="${s.id}">${ICONS.pause} Detener</button>
      <button class="btn btn-danger ${base}" data-act="unlink" data-id="${s.id}" style="margin-left: auto">${ICONS.trash}</button>`;
  }
  if (s.status === 'offline') {
    return `
      <button class="btn btn-primary ${base}" data-act="start" data-id="${s.id}">${ICONS.play} Iniciar</button>
      <button class="btn btn-secondary ${base}" data-act="restart" data-id="${s.id}">${ICONS.refresh} Reiniciar</button>
      <button class="btn btn-danger ${base}" data-act="unlink" data-id="${s.id}" style="margin-left: auto">${ICONS.trash}</button>`;
  }
  if (s.status === 'waiting') {
    return `
      <button class="btn btn-secondary ${base}" data-act="cancel-pair" data-id="${s.id}">${ICONS.x} Cancelar</button>
      <button class="btn btn-danger ${base}" data-act="unlink" data-id="${s.id}" style="margin-left: auto">${ICONS.trash}</button>`;
  }
  if (s.status === 'expired') {
    return `
      <button class="btn btn-secondary ${base}" data-act="restart" data-id="${s.id}">${ICONS.refresh} Reconectar</button>
      <button class="btn btn-danger ${base}" data-act="unlink" data-id="${s.id}" style="margin-left: auto">${ICONS.trash} Borrar</button>`;
  }
  return '';
}

function handleAction(act, id) {
  const sb = MOCK.subbots.find(s => s.id === id);
  if (!sb) return;

  const labels = {
    stop: 'detener',
    start: 'iniciar',
    restart: 'reiniciar',
    unlink: 'desvincular',
    'cancel-pair': 'cancelar'
  };
  const actLabel = labels[act] || act;

  if (act === 'unlink') {
    Modal.open({
      title: 'Desvincular ' + sb.name,
      body: `<p class="text-sm muted">Esto <strong>borrará la sesión</strong> de <strong>+${sb.number}</strong> por completo. El dueño tendrá que vincularse de nuevo. ¿Confirmar?</p>`,
      actions: [
        { id: 'cancel', label: 'Cancelar' },
        { id: 'ok', label: 'Sí, desvincular', class: 'btn-danger',
          onClick: (back) => {
            Modal.close(back);
            Toast.ok('Desvinculado', sb.name + ' fue eliminado del sistema');
            const idx = MOCK.subbots.findIndex(s => s.id === id);
            if (idx >= 0) {
              MOCK.subbots.splice(idx, 1);
              renderSubbots();
            }
          }
        }
      ]
    });
    return;
  }

  Modal.open({
    title: actLabel.charAt(0).toUpperCase() + actLabel.slice(1) + ' ' + sb.name,
    body: `<p class="text-sm muted">¿Confirmas que quieres <strong>${actLabel}</strong> el sub-bot <strong>${sb.name}</strong> (+${sb.number})?</p>`,
    actions: [
      { id: 'cancel', label: 'Cancelar' },
      { id: 'ok', label: 'Sí, ' + actLabel, class: 'btn-primary',
        onClick: (back) => {
          Modal.close(back);
          Toast.info('Acción en curso', actLabel.charAt(0).toUpperCase() + actLabel.slice(1) + ' ' + sb.name);
          setTimeout(() => {
            if (act === 'stop') sb.status = 'offline';
            if (act === 'start') sb.status = 'online';
            if (act === 'restart') { sb.status = 'online'; sb.lastSeen = 'ahora'; }
            if (act === 'cancel-pair') sb.status = 'expired';
            renderSubbots();
            Toast.ok('Listo', sb.name + ': ' + (sb.status === 'online' ? 'en línea' : sb.status === 'offline' ? 'detenido' : sb.status));
          }, 1200);
        }
      }
    ]
  });
}
