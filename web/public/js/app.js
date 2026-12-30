/* Esdeath Web imperial v2.6.212 — JS del cliente (sin dependencias, compatible con CSP script-src 'self'). */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var norm = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add("js");

  /* ── Escarcha: copos de nieve muy ligeros en un canvas (se pausa si la pestaña no se ve) ── */
  (function frost() {
    if (reduceMotion || !document.createElement("canvas").getContext) return;
    var cv = document.createElement("canvas"); cv.id = "frost"; cv.setAttribute("aria-hidden", "true");
    document.body.insertBefore(cv, document.body.firstChild);
    var ctx = cv.getContext("2d"), flakes = [], W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2), raf = 0;
    function size() {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.round(Math.min(70, Math.max(24, W * H / 22000)));
      flakes = [];
      for (var i = 0; i < n; i++) flakes.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.8 + 0.4, s: Math.random() * 0.45 + 0.15, d: Math.random() * 6.28, a: Math.random() * 0.5 + 0.25 });
    }
    function step() {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.25;
        if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fillStyle = "rgba(200,240,255," + f.a + ")"; ctx.fill();
      }
      raf = requestAnimationFrame(step);
    }
    size(); step();
    var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(size, 200); });
    document.addEventListener("visibilitychange", function () { if (document.hidden) cancelAnimationFrame(raf); else { cancelAnimationFrame(raf); step(); } });
  })();

  /* ── Aparición suave al hacer scroll ── */
  (function reveal() {
    var els = $$("[data-reveal]");
    if (!els.length) return;
    if (reduceMotion || !("IntersectionObserver" in window)) { els.forEach(function (e) { e.classList.add("in"); }); return; }
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    els.forEach(function (e) { io.observe(e); });
  })();

  /* ── Contadores animados (cifras del inicio) ── */
  if (!reduceMotion) {
    $$("[data-count]").forEach(function (el) {
      var to = parseInt(el.getAttribute("data-count"), 10);
      if (!(to > 0)) return;
      var t0 = null, dur = 1400;
      el.textContent = "0";
      var tick = function (t) {
        if (t0 === null) t0 = t;
        var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = String(Math.round(to * e));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  /* ── Botón "volver arriba" ── */
  var toTop = $("#to-top");
  if (toTop) {
    var onScroll = function () { toTop.classList.toggle("show", window.scrollY > 900); };
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  }

  /* ── Fechas en la zona horaria del visitante ── */
  $$("time[data-ts]").forEach(function (t) {
    var d = new Date(parseInt(t.getAttribute("data-ts"), 10));
    if (!isNaN(d)) t.textContent = d.toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
  });

  /* ── Toasts ── */
  function dismiss(t) { t.classList.add("hide"); setTimeout(function () { t.remove(); }, 260); }
  function armToast(t) {
    var b = $(".t-close", t);
    if (b) b.addEventListener("click", function () { dismiss(t); });
    setTimeout(function () { dismiss(t); }, t.classList.contains("error") ? 9000 : 5500);
  }
  function toast(type, msg) {
    var box = $("#toasts");
    if (!box) { box = document.createElement("div"); box.id = "toasts"; box.className = "toasts"; box.setAttribute("role", "status"); document.body.appendChild(box); }
    var t = document.createElement("div");
    t.className = "toast " + type;
    var m = document.createElement("div"); m.className = "t-msg"; m.textContent = msg;
    var b = document.createElement("button"); b.type = "button"; b.className = "t-close"; b.setAttribute("aria-label", "Cerrar"); b.textContent = "×";
    t.appendChild(m); t.appendChild(b); box.appendChild(t); armToast(t);
  }
  $$(".toast").forEach(armToast);

  /* ── Mostrar/ocultar contraseña ── */
  $$("[data-pw-toggle]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var inp = document.getElementById(btn.getAttribute("data-pw-toggle"));
      if (!inp) return;
      var show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.textContent = show ? "🙈" : "👁";
      btn.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
    });
  });

  /* ── Medidor de seguridad de la contraseña ── */
  function pwScore(p) {
    var s = 0;
    if (p.length >= 8) s++;
    if (p.length >= 12) s++;
    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
    if (/\d/.test(p)) s++;
    if (/[^A-Za-z0-9]/.test(p)) s++;
    if (/^(.)\1+$/.test(p) || /^(12345|qwert|abcde|password)/i.test(p)) s = Math.min(s, 1);
    return Math.min(s, 4);
  }
  $$("[data-strength]").forEach(function (inp) {
    var meter = $("#" + inp.getAttribute("data-strength") + " > i");
    var label = $("#" + inp.getAttribute("data-strength") + "-label");
    var names = ["Muy débil", "Débil", "Aceptable", "Buena", "Excelente"];
    var colors = ["#fb7185", "#fb923c", "#fbbf24", "#a3e635", "#4ade80"];
    inp.addEventListener("input", function () {
      var v = inp.value, sc = v ? pwScore(v) : -1;
      if (meter) { meter.style.width = sc < 0 ? "0" : ((sc + 1) * 20) + "%"; meter.style.background = sc < 0 ? "" : colors[sc]; }
      if (label) label.textContent = sc < 0 ? "" : "Seguridad: " + names[sc];
    });
  });

  /* ── Copiar al portapapeles (también por HTTP, donde navigator.clipboard no existe) ── */
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, fail) {
      var ta = document.createElement("textarea");
      ta.value = t; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      var done = false;
      try { done = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      done ? ok() : fail(new Error("copy"));
    });
  }
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-copy]");
    if (!btn) return;
    var txt = btn.getAttribute("data-copy");
    var old = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", old);
    copyText(txt).then(function () {
      btn.textContent = "Copiado ✓";
      btn.classList.add("copied");
      setTimeout(function () { btn.textContent = old; btn.classList.remove("copied"); }, 1600);
    }, function () { toast("error", "No se pudo copiar. Selecciónalo manualmente."); });
  });

  /* ── Confirmaciones (diálogo nativo con respaldo a confirm()) ── */
  var dlg = $("#confirm-dialog");
  function ask(msg, title, okLabel) {
    if (!dlg || typeof dlg.showModal !== "function") return Promise.resolve(window.confirm(msg));
    $("#confirm-title", dlg).textContent = title || "¿Seguro?";
    $("#confirm-text", dlg).textContent = msg;
    $("#confirm-ok", dlg).textContent = okLabel || "Confirmar";
    return new Promise(function (resolve) {
      dlg.returnValue = "";
      dlg.addEventListener("close", function h() { dlg.removeEventListener("close", h); resolve(dlg.returnValue === "ok"); });
      dlg.showModal();
    });
  }
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!(f instanceof HTMLFormElement)) return;
    var msg = f.getAttribute("data-confirm");
    if (msg && !f.__ok) {
      e.preventDefault();
      ask(msg, f.getAttribute("data-confirm-title"), f.getAttribute("data-confirm-ok")).then(function (ok) {
        if (!ok) return;
        f.__ok = true;
        if (f.requestSubmit) f.requestSubmit(); else f.submit();
      });
      return;
    }
    // Estado "cargando": evita dobles envíos (por ejemplo, pedir dos códigos)
    var b = $('button[type="submit"]:not([data-no-loading])', f);
    if (b) setTimeout(function () { b.classList.add("loading"); b.disabled = true; }, 0);
  }, true);
  window.addEventListener("pageshow", function () {
    $$("button.loading").forEach(function (b) { b.classList.remove("loading"); b.disabled = false; });
  });

  /* ── Estado en vivo de los sub-bots (panel) ── */
  function fmtLeft(s) { s = Math.max(0, s | 0); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  var live = $("[data-live]");
  if (live) {
    var reloading = false;
    var tick = function () {
      $$("[data-left]", live).forEach(function (el) {
        var n = parseInt(el.getAttribute("data-left"), 10) - 1;
        if (n >= 0) { el.setAttribute("data-left", n); el.textContent = fmtLeft(n); }
      });
    };
    setInterval(tick, 1000);
    var poll = function () {
      if (document.hidden || reloading) return;
      fetch("/api/subbots/status", { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (r) { if (r.status === 401) { location.href = "/login"; return null; } return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) return;
          var cards = $$("[data-id]", live);
          if (cards.length !== d.bots.length) { reloading = true; return location.reload(); }
          for (var i = 0; i < d.bots.length; i++) {
            var b = d.bots[i], card = $('[data-id="' + b.id + '"]', live);
            if (!card || card.getAttribute("data-state") !== b.key) { reloading = true; return location.reload(); }
            var left = $("[data-left]", card);
            if (left && b.secondsLeft) left.setAttribute("data-left", b.secondsLeft);
          }
          var mo = $("#main-online");
          if (mo) { mo.className = "pill " + (d.botOnline ? "ok" : "bad"); mo.textContent = d.botOnline ? "Bot en línea" : "Bot fuera de línea"; }
        }).catch(function () {});
    };
    setInterval(poll, 5000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
  }

  /* ── Página de código: cuenta atrás y detección automática de la vinculación ── */
  var pr = $("#pair-result");
  if (pr) {
    var subId = pr.getAttribute("data-sub-id");
    var total = parseInt(pr.getAttribute("data-ttl"), 10) || 120;
    var left = total, finished = false;
    var bar = $("#timer-bar"), txt = $("#timer-txt"), timer = $("#timer");
    var codeBox = $("#code-box"), okBox = $("#pair-success"), expBox = $("#pair-expired");
    var finish = function (kind) {
      if (finished) return; finished = true;
      if (codeBox) codeBox.hidden = true;
      if (kind === "ok") {
        if (okBox) okBox.hidden = false;
        setTimeout(function () { location.href = "/dashboard"; }, 2600);
      } else if (expBox) expBox.hidden = false;
    };
    var cd = setInterval(function () {
      if (finished) return clearInterval(cd);
      left--;
      if (bar) bar.style.width = Math.max(0, (left / total) * 100) + "%";
      if (txt) txt.textContent = left > 0 ? "El código se cancela solo en " + fmtLeft(left) : "Tiempo agotado";
      if (left <= 0) { if (timer) timer.classList.add("expired"); }
    }, 1000);
    var pp = function () {
      if (finished) return;
      fetch("/api/subbots/status", { credentials: "same-origin", headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d || !d.bots) return;
          var me = d.bots.filter(function (b) { return b.id === subId; })[0];
          if (!me) return;
          if (me.key === "online") finish("ok");
          else if (me.key === "expired" || me.key === "deleted") finish("expired");
        }).catch(function () {});
    };
    setInterval(pp, 3000); pp();
  }

  /* ── Formulario de número (país → prefijo y ayuda) ── */
  var pf = $("#pair-form");
  if (pf) {
    var sel = $("#country"), nat = $("#national"), prefix = $("#dial-prefix"), hint = $("#phone-hint");
    var sync = function () {
      var opt = sel.options[sel.selectedIndex];
      var code = opt.getAttribute("data-code") || "", ex = opt.getAttribute("data-example") || "";
      var min = opt.getAttribute("data-min") || "8", max = opt.getAttribute("data-max") || "12";
      prefix.textContent = "+" + code; nat.placeholder = ex;
      hint.textContent = opt.textContent.trim() + ": suele tener " + min + (min !== max ? "–" + max : "") + " dígitos. Ejemplo: " + ex + " → +" + code + ex;
    };
    var autodetect = function () {
      var raw = nat.value.replace(/\D/g, "");
      if (raw.length < 9) return;
      var opts = $$("option", sel).sort(function (a, b) { return (b.getAttribute("data-code") || "").length - (a.getAttribute("data-code") || "").length; });
      for (var i = 0; i < opts.length; i++) {
        var c = opts[i].getAttribute("data-code"), mn = parseInt(opts[i].getAttribute("data-min"), 10), mx = parseInt(opts[i].getAttribute("data-max"), 10);
        if (c && raw.indexOf(c) === 0) {
          var rest = raw.slice(c.length);
          if (rest.length >= mn && rest.length <= mx) { sel.value = opts[i].value; nat.value = rest; sync(); return; }
        }
      }
    };
    sel.addEventListener("change", sync);
    nat.addEventListener("input", function () {
      var mx = parseInt(sel.options[sel.selectedIndex].getAttribute("data-max"), 10);
      if (nat.value.replace(/\D/g, "").length > mx) autodetect();
    });
    sync();
  }

  /* ── Comandos: búsqueda + categorías ── */
  var search = $("#cmd-search");
  if (search) {
    var cats = $$(".cat"), chips = $$(".chip"), count = $("#cmd-count"), empty = $("#cmd-empty");
    var activeCat = "";
    var apply = function () {
      var terms = norm(search.value).split(/\s+/).filter(Boolean), shown = 0, searching = terms.length > 0;
      cats.forEach(function (c) {
        var inCat = !activeCat || c.getAttribute("data-cat") === activeCat, n = 0;
        $$(".cmd", c).forEach(function (cmd) {
          if (cmd.__s === undefined) cmd.__s = norm(cmd.textContent + " " + c.getAttribute("data-cat"));
          var hay = cmd.__s, ok = inCat && terms.every(function (t) { return hay.indexOf(t) !== -1; });
          cmd.hidden = !ok; if (ok) n++;
        });
        c.hidden = n === 0; shown += n;
        if (n && (searching || activeCat)) c.open = true;
      });
      if (count) count.textContent = shown + (shown === 1 ? " comando" : " comandos");
      if (empty) empty.hidden = shown !== 0;
    };
    chips.forEach(function (ch) {
      ch.addEventListener("click", function () {
        activeCat = ch.getAttribute("data-cat") || "";
        chips.forEach(function (x) { x.setAttribute("aria-pressed", String(x === ch)); });
        if (!activeCat && !search.value) cats.forEach(function (c, i) { c.open = i === 0; });
        apply();
        if (activeCat) { var t = $('.cat[data-cat="' + activeCat + '"]'); if (t && t.scrollIntoView) t.scrollIntoView({ behavior: "smooth", block: "start" }); }
      });
    });
    search.addEventListener("input", apply);
    // Atajo: "/" enfoca la búsqueda (en escritorio)
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && document.activeElement !== search && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) { e.preventDefault(); search.focus(); }
      else if (e.key === "Escape" && document.activeElement === search && search.value) { search.value = ""; apply(); }
    });
    // Con JS: categorías plegadas (sin JS se ven todas abiertas)
    var hash = decodeURIComponent((location.hash || "").slice(1));
    cats.forEach(function (c, i) { c.open = hash ? c.getAttribute("data-cat") === hash : i === 0; });
    if (hash) { var hc = $('.chip[data-cat="' + hash + '"]'); if (hc) hc.click(); }
    apply();
  }
})();

/* v2.6.213 · Sin zoom con los dedos (pellizco ni doble toque).
 * El viewport ya lleva user-scalable=no; esto cubre Safari de iPhone y
 * navegadores que lo ignoran. */
(function () {
  try {
    var block = function (e) { e.preventDefault(); };
    document.addEventListener("gesturestart", block, { passive: false });
    document.addEventListener("gesturechange", block, { passive: false });
    document.addEventListener("touchmove", function (e) {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    var last = 0;
    document.addEventListener("touchend", function (e) {
      var now = Date.now();
      if (now - last < 300 && !(e.target && e.target.closest && e.target.closest("input, textarea, select"))) e.preventDefault();
      last = now;
    }, { passive: false });
  } catch (_) {}
})();
