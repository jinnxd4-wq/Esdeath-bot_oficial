/* ============================================================
   Esdeath Web Panel — Estadísticas con gráficos SVG
   Sin librerías externas: SVG generado dinámicamente.
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
  initPage('stats');

  const drawAllCharts = () => {
    drawLineChart('chartMessages', MOCK.stats.messagesWeek, MOCK.stats.messagesLabels, '#74c0fc', 'mensajes');
    drawLineChart('chartCommands', MOCK.stats.commandsWeek, MOCK.stats.messagesLabels, '#a5d8ff', 'comandos');
  };

  drawAllCharts();
  renderTopCommands();
  drawDonut();
  renderApiHealth();
  renderSocketRows();

  /* Range chips (demo) */
  $$('[data-range]').forEach(chip => {
    chip.addEventListener('click', () => {
      $$('[data-range]').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      Toast.info('Rango cambiado', 'Mostrando: ' + chip.textContent);
    });
  });

  /* FAB */
  const fab = $('#fabTop');
  window.addEventListener('scroll', () => fab.classList.toggle('show', window.scrollY > 400));
  fab.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  /* Re-dibujar al rotar el móvil o cambiar el tamaño de la ventana (con debounce) */
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(drawAllCharts, 180);
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(drawAllCharts, 250);
  });

  /* Re-dibujar al cambiar tema (colores siguen siendo legibles en ambos) */
  let lastTheme = document.documentElement.getAttribute('data-theme');
  new MutationObserver(() => {
    const t = document.documentElement.getAttribute('data-theme');
    if (t !== lastTheme) {
      lastTheme = t;
      drawAllCharts();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
});

/* ── Gráfico de líneas con área (SVG puro) ─────────────── */
function drawLineChart(containerId, data, labels, color, unit) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  const W = Math.min(wrap.clientWidth || 600, 800);
  const H = 240;
  const pad = { l: 40, r: 16, t: 16, b: 28 };
  const cw = W - pad.l - pad.r;
  const ch = H - pad.t - pad.b;
  const max = Math.max(...data, 1);
  const niceMax = Math.ceil(max / 100) * 100;
  const step = cw / (data.length - 1);
  const pts = data.map((v, i) => [pad.l + i * step, pad.t + ch - (v / niceMax) * ch]);

  // grid + axis labels
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (ch / 4) * i;
    const val = Math.round(niceMax - (niceMax / 4) * i);
    grid += `<line x1="${pad.l}" y1="${y}" x2="${W - pad.r}" y2="${y}" stroke="var(--border)" stroke-width="1" stroke-dasharray="${i === 4 ? '0' : '3 3'}"/>`;
    grid += `<text x="${pad.l - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-2)" font-size="11" font-family="Poppins, sans-serif">${val}</text>`;
  }

  // area path
  const areaD = `M ${pts[0][0]},${pad.t + ch} L ${pts.map(p => p.join(',')).join(' L ')} L ${pts[pts.length - 1][0]},${pad.t + ch} Z`;
  // line path
  const lineD = `M ${pts.map(p => p.join(',')).join(' L ')}`;

  // points + hover labels
  let dots = '';
  pts.forEach((p, i) => {
    dots += `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${color}" stroke="var(--bg-2)" stroke-width="2"/>`;
    // anclar a los bordes para que el número no se salga ni tape el eje Y
    const isFirst = i === 0, isLast = i === pts.length - 1;
    const anchor = isFirst ? 'start' : (isLast ? 'end' : 'middle');
    const tx = isFirst ? p[0] + 8 : (isLast ? p[0] - 8 : p[0]);
    const ty = Math.max(p[1] - 10, 12); // nunca por encima del borde superior
    dots += `<text x="${tx}" y="${ty}" text-anchor="${anchor}" fill="${color}" font-size="10" font-weight="600" font-family="Poppins, sans-serif">${data[i]}</text>`;
  });

  // x labels
  let xlabels = '';
  labels.forEach((l, i) => {
    xlabels += `<text x="${pts[i][0]}" y="${H - 8}" text-anchor="middle" fill="var(--text-2)" font-size="11" font-family="Poppins, sans-serif">${l}</text>`;
  });

  // gradient id unique
  const gid = 'grad-' + containerId;

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="xMidYMid meet" style="max-height: 280px">
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.4"/>
          <stop offset="100%" stop-color="${color}" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid}
      <path d="${areaD}" fill="url(#${gid})"/>
      <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
      ${xlabels}
    </svg>`;
}

/* ── Top comandos (barras horizontales) ────────────────── */
function renderTopCommands() {
  const wrap = $('#topCommands');
  if (!wrap) return;
  const max = Math.max(...MOCK.stats.commandUsage.map(c => c.count));
  wrap.innerHTML = MOCK.stats.commandUsage.map(c => {
    const pct = (c.count / max) * 100;
    return `
      <div class="bar-row">
        <div class="label">${c.cmd}</div>
        <div class="track"><div class="fill" style="width: ${pct}%"></div></div>
        <div class="num">${c.count}</div>
      </div>`;
  }).join('');
}

/* ── Donut categorías ──────────────────────────────────── */
function drawDonut() {
  const wrap = $('#chartDonut');
  if (!wrap) return;
  // Distribución por categoría (inventada pero coherente)
  const data = [
    { cat: 'media', val: 28, color: '#74c0fc' },
    { cat: 'download', val: 18, color: '#4dabf7' },
    { cat: 'ai', val: 16, color: '#a5d8ff' },
    { cat: 'rpg', val: 14, color: '#1971c2' },
    { cat: 'economy', val: 10, color: '#ffd43b' },
    { cat: 'tools', val: 8, color: '#51cf66' },
    { cat: 'group', val: 4, color: '#ff6b6b' },
    { cat: 'socket', val: 2, color: '#9775fa' }
  ];
  const total = data.reduce((s, d) => s + d.val, 0);
  const R = 70, r = 45, cx = 80, cy = 80;
  let acc = 0;
  let paths = '';
  data.forEach(d => {
    const start = (acc / total) * Math.PI * 2 - Math.PI / 2;
    acc += d.val;
    const end = (acc / total) * Math.PI * 2 - Math.PI / 2;
    const large = (end - start) > Math.PI ? 1 : 0;
    const x1 = cx + R * Math.cos(start);
    const y1 = cy + R * Math.sin(start);
    const x2 = cx + R * Math.cos(end);
    const y2 = cy + R * Math.sin(end);
    const x3 = cx + r * Math.cos(end);
    const y3 = cy + r * Math.sin(end);
    const x4 = cx + r * Math.cos(start);
    const y4 = cy + r * Math.sin(start);
    paths += `<path d="M ${x1},${y1} A ${R},${R} 0 ${large},1 ${x2},${y2} L ${x3},${y3} A ${r},${r} 0 ${large},0 ${x4},${y4} Z" fill="${d.color}" stroke="var(--bg-2)" stroke-width="2"/>`;
  });

  const legend = data.map(d => `
    <div class="flex items-center gap-2" style="font-size: var(--fs-xs); margin-bottom: 4px; min-width: 110px">
      <span style="width: 10px; height: 10px; background: ${d.color}; border-radius: 2px; flex-shrink: 0"></span>
      <span style="flex: 1">${CATEGORIES[d.cat]?.label || d.cat}</span>
      <strong style="color: var(--text-1)">${Math.round((d.val / total) * 100)}%</strong>
    </div>
  `).join('');

  wrap.innerHTML = `
    <svg viewBox="0 0 160 160" style="width: 160px; height: 160px; flex-shrink: 0">
      ${paths}
      <text x="80" y="76" text-anchor="middle" fill="var(--text-0)" font-size="11" font-family="Poppins" font-weight="600">Total</text>
      <text x="80" y="92" text-anchor="middle" fill="var(--ice-2)" font-size="16" font-family="Poppins" font-weight="700">${total}%</text>
    </svg>
    <div style="flex: 1; min-width: 180px">
      ${legend}
    </div>`;
}

/* ── Salud APIs ────────────────────────────────────────── */
function renderApiHealth() {
  const wrap = $('#apiHealth');
  if (!wrap) return;
  const apis = [
    { name: 'lempi.lat', uptime: 99.2, color: 'ok' },
    { name: 'alyacore.xyz', uptime: 98.7, color: 'ok' },
    { name: 'Ellen Qwen', uptime: 97.5, color: 'ok' },
    { name: 'PokéAPI', uptime: 99.9, color: 'ok' },
    { name: 'YGOPRODeck', uptime: 99.6, color: 'ok' },
    { name: 'Google Translate', uptime: 96.8, color: 'warn' },
    { name: 'uguu.se', uptime: 95.1, color: 'warn' },
    { name: 'skyzxu-brat.hf', uptime: 88.4, color: 'warn' }
  ];
  wrap.innerHTML = apis.map(a => {
    const pct = a.uptime;
    const cls = pct >= 98 ? '' : 'warn';
    return `
      <div class="bar-row">
        <div class="label">${a.name}</div>
        <div class="track"><div class="ram-bar-fill ${cls}" style="height: 100%; width: ${pct}%; border-radius: var(--r-pill)"></div></div>
        <div class="num">${pct}%</div>
      </div>`;
  }).join('');
}

/* ── Tabla sockets ─────────────────────────────────────── */
function renderSocketRows() {
  const wrap = $('#socketRows');
  if (!wrap) return;
  const total = MOCK.subbots.reduce((s, sb) => s + sb.messages, 0);
  wrap.innerHTML = MOCK.subbots.map(s => {
    const pct = ((s.messages / total) * 100).toFixed(1);
    return `
      <tr>
        <td>
          <strong>${s.name}</strong>
          <div class="dim text-xs mono">+${s.number}</div>
        </td>
        <td>${statusBadge(s.status)}</td>
        <td>${fmtNum(s.messages)}</td>
        <td>${s.ram} MB</td>
        <td>
          <div class="flex items-center gap-2">
            <div style="flex: 1; max-width: 80px; height: 4px; background: var(--bg-3); border-radius: var(--r-pill); overflow: hidden">
              <div class="ram-bar-fill" style="height: 100%; width: ${pct}%"></div>
            </div>
            <span style="font-size: var(--fs-xs); font-variant-numeric: tabular-nums; min-width: 36px">${pct}%</span>
          </div>
        </td>
      </tr>`;
  }).join('');
}
