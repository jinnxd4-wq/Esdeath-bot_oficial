/* ============================================================
   Esdeath Web Panel — Lista pública de comandos
   Integrado al bot: carga el catálogo REAL desde /comandos.json
   (catálogo completo de lib/cmdCatalog: menú + switch + plugins +
   reacciones; NSFW oculto, OWNER marcado como "Solo Jinn").
   En vista local (sin servidor del bot) usa los datos de demostración.
   ============================================================ */

let curCat = 'all';
let curSearch = '';
let LIVE = null; // { cats, commands } del catálogo real del bot

const allCommands = () => (LIVE ? LIVE.commands : MOCK.commands);
const allCats = () =>
  LIVE
    ? LIVE.cats
    : [{ key: 'all', label: 'Todos' }, ...Object.entries(CATEGORIES).map(([k, v]) => ({ key: k, label: v.label }))];

document.addEventListener('DOMContentLoaded', async () => {
  initPage('commands');

  renderCats();
  renderList();
  $('#cmdCount').textContent = allCommands().length;
  markSource(false);

  /* Catálogo real (endpoint público, cacheado 5 min en el servidor) */
  try {
    const res = await fetch('/comandos.json');
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (data && Array.isArray(data.categories) && data.categories.length) {
      const clean = (s) => String(s || '').replace(/[`*]+/g, '').replace(/\s+/g, ' ').trim();
      LIVE = {
        cats: [{ key: 'all', label: 'Todos' }].concat(
          data.categories.map(c => ({ key: c.id, label: clean(c.emoji + ' ' + c.title) }))
        ),
        commands: data.categories.flatMap(cat =>
          cat.commands.map(x => ({
            name: '!' + x.name + (x.usage ? ' ' + x.usage : ''),
            aliases: (x.aliases || []).map(a => '!' + a),
            cat: cat.id,
            desc: clean(x.desc),
            access: x.owner ? 'owner' : x.admin ? 'admin' : x.premium ? 'premium' : 'all'
          }))
        )
      };
      curCat = 'all';
      renderCats();
      renderList();
      markSource(true);
    }
  } catch { /* sin backend del bot: se queda en datos de demostración */ }

  /* Search */
  const search = $('#cmdSearch');
  search.addEventListener('input', e => {
    curSearch = e.target.value.toLowerCase().trim();
    renderList();
  });

  /* FAB */
  const fab = $('#fabTop');
  window.addEventListener('scroll', () => fab.classList.toggle('show', window.scrollY > 400));
  fab.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
});

/* Indica de dónde vienen los datos y refresca contadores */
function markSource(isLive) {
  $('#cmdCount').textContent = allCommands().length;
  const catCount = $('#cmdCatCount');
  if (catCount) catCount.textContent = allCats().length - 1; // sin "Todos"
  const chip = $('#dataSource');
  if (chip) {
    chip.textContent = isLive ? 'En vivo desde el bot' : 'Datos de demostración';
    chip.classList.add(isLive ? 'chip-live' : 'chip-demo');
    chip.classList.remove('hidden');
  }
  const badge = document.querySelector('.nav-item[href="comandos.html"] .nav-badge');
  if (badge) badge.textContent = allCommands().length;
}

function renderCats() {
  const wrap = $('#cmdCats');
  const cats = allCats();
  wrap.innerHTML = cats.map(c => {
    const count = c.key === 'all' ? allCommands().length : allCommands().filter(cmd => cmd.cat === c.key).length;
    return `<button class="chip ${c.key === curCat ? 'active' : ''}" data-cat="${c.key}">${escapeHtml(c.label)} (${count})</button>`;
  }).join('');
  wrap.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      wrap.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      curCat = chip.dataset.cat;
      renderList();
    });
  });
}

function renderList() {
  const list = $('#cmdList');
  let filtered = allCommands();

  if (curCat !== 'all') filtered = filtered.filter(c => c.cat === curCat);
  if (curSearch) {
    filtered = filtered.filter(c =>
      c.name.toLowerCase().includes(curSearch) ||
      (c.aliases || []).some(a => a.toLowerCase().includes(curSearch)) ||
      c.desc.toLowerCase().includes(curSearch)
    );
  }

  $('#cmdShown').textContent = filtered.length;

  if (!filtered.length) {
    list.innerHTML = `
      <div class="cmd-empty">
        ${ICONS.search}
        <div class="empty-title">Sin resultados</div>
        <div class="empty-msg">Prueba con otra búsqueda o cambia de categoría</div>
      </div>`;
    return;
  }

  list.innerHTML = filtered.map(c => {
    const accessLabel = c.access === 'admin' ? '<span class="badge badge-warn">Admin</span>'
                       : c.access === 'owner' ? '<span class="badge badge-info">Solo Jinn</span>'
                       : c.access === 'premium' ? '<span class="badge badge-premium">Premium</span>'
                       : '<span class="badge badge-neutral">Todos</span>';
    const aliases = (c.aliases && c.aliases.length)
      ? `<div class="cmd-aliases">también: ${c.aliases.map(escapeHtml).join(' · ')}</div>`
      : '';
    return `
      <div class="cmd-item">
        <div class="cmd-name">${escapeHtml(c.name)}</div>
        ${aliases}
        <div class="cmd-desc">${escapeHtml(c.desc)}</div>
        <div class="cmd-access">${accessLabel}</div>
      </div>`;
  }).join('');
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
