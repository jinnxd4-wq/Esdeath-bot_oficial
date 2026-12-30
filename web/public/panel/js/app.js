/* ============================================================
   Esdeath Web Panel — Lógica principal
   - Toasts
   - Tema claro/oscuro
   - Sidebar móvil
   - Iconos SVG
   - Helpers de render
   ============================================================ */

/* ── Iconos SVG (sin librerías) ─────────────────────────── */
const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>',
  subbots: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>',
  commands: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12" y2="17"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="8"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  eye_off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  plug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  game: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="11" x2="10" y2="11"/><line x1="8" y1="9" x2="8" y2="13"/><line x1="15" y1="12" x2="15.01" y2="12"/><line x1="18" y1="10" x2="18.01" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.05-.079.78-.142 1.547a14.9 14.9 0 0 0-.022 1.716c.053 1.07.18 2.07.18 2.07a4 4 0 0 0 3.962 3.477H10.5l1.5-2 1.5 2h3.82a4 4 0 0 0 3.97-3.51l.36-3.06a4 4 0 0 0-1.13-3.21A4 4 0 0 0 17.32 5z"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3c0 1.31.83 2.42 2 2.83V20l-4-4H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2l-4 4V7.83c1.17-.41 2-1.52 2-2.83a3 3 0 0 0-3-3z"/></svg>',
  coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v12M9 9h4.5a2.5 2.5 0 0 1 0 5H9"/></svg>',
  group: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  sticker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9l7-7V5a2 2 0 0 0-2-2z"/><polyline points="14 21 14 14 21 14"/></svg>',
  snowflake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="2" x2="12" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  arrow_up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>',
  arrow_down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2" ry="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>',
  database: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>'
};

/* ── Toasts ─────────────────────────────────────────────── */
const Toast = {
  wrap: null,
  init() {
    if (!this.wrap) {
      this.wrap = document.createElement('div');
      this.wrap.className = 'toast-wrap';
      document.body.appendChild(this.wrap);
    }
  },
  show({ type = 'info', title = '', msg = '', duration = 4000 } = {}) {
    this.init();
    const icons = { ok: ICONS.check, warn: ICONS.warn, danger: ICONS.warn, info: ICONS.info };
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `
      <span class="toast-icon">${icons[type] || ICONS.info}</span>
      <div class="toast-body">
        ${title ? `<div class="toast-title">${title}</div>` : ''}
        ${msg ? `<div class="toast-msg">${msg}</div>` : ''}
      </div>`;
    this.wrap.appendChild(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 240);
    }, duration);
  },
  ok(title, msg, d) { this.show({ type: 'ok', title, msg, duration: d }); },
  warn(title, msg, d) { this.show({ type: 'warn', title, msg, duration: d }); },
  danger(title, msg, d) { this.show({ type: 'danger', title, msg, duration: d }); },
  info(title, msg, d) { this.show({ type: 'info', title, msg, duration: d }); }
};

/* ── Tema claro/oscuro ──────────────────────────────────── */
const Theme = {
  KEY: 'esdeath-theme',
  init() {
    const saved = localStorage.getItem(this.KEY) || 'dark';
    this.set(saved);
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.addEventListener('click', () => this.toggle());
    });
  },
  set(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(this.KEY, theme);
    document.querySelectorAll('[data-theme-icon]').forEach(el => {
      el.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon;
    });
  },
  toggle() {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    this.set(cur === 'dark' ? 'light' : 'dark');
  }
};

/* ── Sidebar móvil ──────────────────────────────────────── */
const Sidebar = {
  isOpen: false,
  setOpen(open) {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    sidebar.classList.toggle('open', open);
    document.querySelector('.sidebar-overlay')?.classList.toggle('show', open);
    document.body.classList.toggle('no-scroll', open);
    this.isOpen = open;
  },
  init() {
    const btn = document.querySelector('[data-sidebar-toggle]');
    const sidebar = document.querySelector('.sidebar');
    if (!btn || !sidebar) return;
    btn.addEventListener('click', () => this.setOpen(!this.isOpen));
    document.querySelector('.sidebar-overlay')?.addEventListener('click', () => this.setOpen(false));

    // Cerrar al pulsar un enlace del menú (en móvil)
    document.querySelectorAll('.sidebar .nav-item').forEach(a => {
      a.addEventListener('click', () => {
        if (window.innerWidth <= 768) this.setOpen(false);
      });
    });

    // Cerrar con tecla Escape
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isOpen) this.setOpen(false);
    });

    // Al pasar a escritorio, limpiar estado del menú
    let lastW = window.innerWidth;
    window.addEventListener('resize', () => {
      if (window.innerWidth > 768 && lastW <= 768) this.setOpen(false);
      lastW = window.innerWidth;
    });
  }
};

/* ── Modal helper ───────────────────────────────────────── */
const Modal = {
  open({ title = '', body = '', actions = [] } = {}) {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    const acts = actions.map(a =>
      `<button class="btn ${a.class || 'btn-secondary'}" data-act="${a.id}">${a.label}</button>`
    ).join('');
    back.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="h-3">${title}</div>
          <button class="btn-icon btn-ghost" data-act="close">${ICONS.x}</button>
        </div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">${acts}</div>
      </div>`;
    document.body.appendChild(back);
    back.addEventListener('click', e => {
      if (e.target === back) this.close(back);
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'close') this.close(back);
      const action = actions.find(a => a.id === act);
      if (action?.onClick) action.onClick(back);
    });
    return back;
  },
  close(node) {
    if (!node) return;
    node.style.animation = 'fade-in 0.2s reverse forwards';
    setTimeout(() => node.remove(), 200);
  }
};

/* ── Helpers ────────────────────────────────────────────── */
function $(sel, ctx = document) { return ctx.querySelector(sel); }
function $$(sel, ctx = document) { return [...ctx.querySelectorAll(sel)]; }
function el(tag, attrs = {}, html = '') {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  });
  if (html) node.innerHTML = html;
  return node;
}
function fmtNum(n) { return n.toLocaleString('es-MX'); }
function statusBadge(status) {
  const map = {
    online:   { cls: 'badge-ok',     label: 'En línea', dot: 'dot-ok' },
    offline:  { cls: 'badge-neutral',label: 'Detenido', dot: 'dot-idle' },
    waiting:  { cls: 'badge-warn',   label: 'Esperando', dot: 'dot-warn' },
    expired:  { cls: 'badge-danger', label: 'Caducado', dot: 'dot-danger' }
  };
  const s = map[status] || map.offline;
  return `<span class="badge ${s.cls}"><span class="dot ${s.dot}"></span>${s.label}</span>`;
}

/* ── Sidebar compartido (paginas internas) ──────────────── */
function buildSidebar(active) {
  const items = [
    { id: 'dashboard', href: 'dashboard.html', label: 'Dashboard', icon: 'dashboard' },
    { id: 'subbots',   href: 'subbots.html',   label: 'Sub-bots',  icon: 'subbots', badge: MOCK.subbots.filter(s => s.status === 'online').length },
    { id: 'stats',     href: 'stats.html',     label: 'Estadísticas', icon: 'stats' },
    { id: 'commands',  href: 'comandos.html',  label: 'Comandos',  icon: 'commands', badge: MOCK.commands.length },
    { id: 'account',   href: 'account.html',   label: 'Cuenta',    icon: 'account' }
  ];
  const nav = items.map(it =>
    `<a href="${it.href}" class="nav-item ${active === it.id ? 'active' : ''}">
      ${ICONS[it.icon]}
      <span>${it.label}</span>
      ${it.badge ? `<span class="nav-badge">${it.badge}</span>` : ''}
    </a>`
  ).join('');

  return `
    <aside class="sidebar">
      <div class="sidebar-brand">
        <div class="brand-mark">E</div>
        <div>
          <div class="brand-text">Esdeath</div>
          <div class="brand-sub">Web Panel v17</div>
        </div>
      </div>
      <nav class="sidebar-nav">
        <div class="nav-section-label">Principal</div>
        ${nav}
      </nav>
      <div class="sidebar-foot">
        <div class="user-card">
          <div class="avatar">${MOCK.user.avatar}</div>
          <div class="meta">
            <div class="name">${MOCK.user.name}</div>
            <div class="role">${MOCK.user.role}</div>
          </div>
          <a href="index.html" class="btn-icon btn-ghost" title="Cerrar sesión">${ICONS.logout}</a>
        </div>
      </div>
    </aside>
    <div class="sidebar-overlay"></div>`;
}

/* ── Topbar compartido ──────────────────────────────────── */
function buildTopbar() {
  return `
    <header class="topbar">
      <button class="menu-btn" data-sidebar-toggle aria-label="Abrir menú">${ICONS.menu}</button>
      <div class="brand-mark" style="width:32px;height:32px;font-size:14px">E</div>
      <button class="menu-btn" data-theme-toggle aria-label="Cambiar tema">
        <span data-theme-icon>${ICONS.sun}</span>
      </button>
    </header>`;
}

/* ── Bottom nav compartido (solo móvil, estilo app) ───── */
function buildBottomNav(active) {
  const items = [
    { id: 'dashboard', href: 'dashboard.html', label: 'Inicio',    icon: 'dashboard' },
    { id: 'subbots',   href: 'subbots.html',   label: 'Sub-bots', icon: 'subbots' },
    { id: 'stats',     href: 'stats.html',     label: 'Stats',     icon: 'stats' },
    { id: 'commands',  href: 'comandos.html',  label: 'Comandos',  icon: 'commands' },
    { id: 'account',   href: 'account.html',   label: 'Cuenta',    icon: 'account' }
  ];
  const links = items.map(it =>
    `<a href="${it.href}" class="bn-item ${active === it.id ? 'active' : ''}" aria-label="${it.label}">
      ${ICONS[it.icon]}<span>${it.label}</span>
    </a>`
  ).join('');
  return `<nav class="bottom-nav" aria-label="Navegación principal móvil"><div class="bn-list">${links}</div></nav>`;
}

/* ── Reemplazo de iconos [data-icon] ───────────────────── */
function replaceIcons(ctx = document) {
  $$('[data-icon]', ctx).forEach(node => {
    const name = node.dataset.icon;
    if (ICONS[name]) node.innerHTML = ICONS[name];
  });
}

/* ── Init común (páginas internas) ──────────────────────── */
function initPage(active) {
  const shell = document.querySelector('.app-shell');
  if (shell) {
    // Insertar sidebar como primer hijo del .app-shell (para que el grid lo aplique)
    shell.insertAdjacentHTML('afterbegin', buildSidebar(active));
    // Topbar al inicio del body
    document.body.insertAdjacentHTML('afterbegin', buildTopbar());
  } else {
    // Fallback: si no hay .app-shell, inserta todo al inicio del body
    document.body.insertAdjacentHTML('afterbegin', buildTopbar() + buildSidebar(active));
  }
  // Bottom nav al final del body (solo visible en móvil)
  document.body.insertAdjacentHTML('beforeend', buildBottomNav(active));
  Theme.init();
  Sidebar.init();
  replaceIcons();
}

/* ── Snow layer (decorativo) ────────────────────────────── */
function addSnow(container = document.body) {
  const layer = document.createElement('div');
  layer.className = 'snow-layer';
  layer.innerHTML = '<span></span>'.repeat(12);
  container.appendChild(layer);
}

/* Exponer al global */
window.ICONS = ICONS;
window.Toast = Toast;
window.Theme = Theme;
window.Sidebar = Sidebar;
window.Modal = Modal;
if (typeof MOCK !== 'undefined') window.MOCK = MOCK;
if (typeof CATEGORIES !== 'undefined') window.CATEGORIES = CATEGORIES;
window.initPage = initPage;
window.buildBottomNav = buildBottomNav;
window.replaceIcons = replaceIcons;
window.addSnow = addSnow;
window.statusBadge = statusBadge;
window.fmtNum = fmtNum;
window.$ = $;
window.$$ = $$;
window.el = el;

/* ── Auto-reemplazo de iconos al cargar (para páginas que no llaman initPage) ─ */
document.addEventListener('DOMContentLoaded', () => {
  replaceIcons();
});
