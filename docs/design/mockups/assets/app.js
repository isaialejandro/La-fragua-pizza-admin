/* Shared behaviour for every mockup. Plain JS, no dependencies. */
(function () {
  const root = document.documentElement;
  const body = document.body;

  // Theme: follow the OS until the user chooses; then remember it for the page.
  function applyTheme(t) {
    body.dataset.theme = t;
    document.querySelectorAll("[data-theme-toggle]").forEach((b) => {
      const dark = t === "dark";
      b.setAttribute("aria-pressed", dark);
      b.setAttribute("aria-label", dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
    });
  }
  const osDark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(osDark ? "dark" : "light");
  document.querySelectorAll("[data-theme-toggle]").forEach((b) =>
    b.addEventListener("click", () => applyTheme(body.dataset.theme === "dark" ? "light" : "dark")));

  // Navigation drawer below 1024px.
  const rail = document.querySelector(".rail");
  const scrim = document.querySelector(".scrim-nav");
  function setNav(open) {
    if (!rail) return;
    rail.classList.toggle("open", open);
    if (scrim) scrim.classList.toggle("open", open);
    const b = document.querySelector("[data-burger]");
    if (b) b.setAttribute("aria-expanded", open);
  }
  document.querySelectorAll("[data-burger]").forEach((b) => b.addEventListener("click", () => setNav(!rail.classList.contains("open"))));
  if (scrim) scrim.addEventListener("click", () => setNav(false));
  document.querySelectorAll(".rail a").forEach((a) => a.addEventListener("click", () => setNav(false)));


  // ---------- Validation ----------
  // Each field lists its rules in data-rules ("required phone"). Limits come
  // from data-min, data-max, data-decimals and data-before (a date that must
  // not be later than another). Rules live in validate.js; messages here.
  const MSG = {
    required: "Este campo es obligatorio.", email: "Escribe un correo válido, por ejemplo nombre@correo.com.",
    phone: "Escribe un teléfono de 10 dígitos.", rfc: "El RFC debe tener 12 o 13 caracteres válidos.",
    integer: "Escribe un número entero.", decimal: "Escribe un número con hasta 2 decimales.",
    money: "Escribe un monto mayor que cero, con hasta 2 decimales.", range: "El valor está fuera del rango permitido.",
    time: "Escribe una hora válida, por ejemplo 19:30.", date: "Escribe una fecha válida con el formato AAAA-MM-DD.", dateOrder: "La fecha de inicio no puede ser posterior a la de fin.",
    percent: "Escribe un porcentaje entre 0 y 30.", maxLength: "El texto es demasiado largo.", minLength: "El texto es demasiado corto."
  };
  function fieldError(el) {
    const v = el.value || "";
    const rules = (el.dataset.rules || "").split(/\s+/).filter(Boolean);
    for (const r of rules) {
      let code = null;
      if (r === "required") code = window.V.required(v);
      else if (r === "email") code = window.V.email(v);
      else if (r === "phone") code = window.V.phone(v);
      else if (r === "rfc") code = window.V.rfc(v);
      else if (r === "integer") code = window.V.integer(v);
      else if (r === "decimal") code = window.V.decimal(v);
      else if (r === "money") code = window.V.money(v);
      else if (r === "time") code = window.V.time(v);
      else if (r === "date") code = window.V.date(v.split("T")[0]);
      else if (r === "percent") code = window.V.percent(v);
      else if (r === "range") code = window.V.range(v, Number(el.dataset.min), Number(el.dataset.max));
      else if (r === "dateOrder") {
        const other = document.querySelector(el.dataset.before);
        code = other ? window.V.dateOrder(v, other.value) : null;
      }
      if (code) return MSG[code];
    }
    return "";
  }
  function showFieldError(el, message) {
    const wrap = el.closest(".field");
    let err = wrap && wrap.querySelector(".err");
    if (!err) {
      // Placed after the whole picker box, not inside it: a message inside would
      // make the box taller, and the calendar icon, centred on the box, would move.
      err = document.createElement("span"); err.className = "err"; err.hidden = true;
      (el.closest(".datepick") || el).insertAdjacentElement("afterend", err);
    }
    el.setAttribute("aria-invalid", message ? "true" : "false");
    if (wrap) wrap.dataset.invalid = message ? "true" : "false";
    if (err) { err.textContent = message; err.hidden = !message; }
  }
  function validateForm(scope) {
    let first = null;
    scope.querySelectorAll("[data-rules]").forEach((el) => {
      if (el.closest("[hidden]")) return;
      const message = fieldError(el);
      showFieldError(el, message);
      if (message && !first) first = el;
    });
    if (first) first.focus();
    return !first;
  }

  // ---------- Calendar picker ----------
  // Every date field becomes a text box that takes ISO dates (AAAA-MM-DD) plus
  // a calendar drawn in the palette. Fields with a time (datetime-local) also get
  // hour and minute choices. The value stays ISO, so the form checks read it
  // exactly as before.
  const MONTHS = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const DOW = ["L","M","M","J","V","S","D"];
  const pad2 = (n) => String(n).padStart(2, "0");
  const isoOf = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
  function parseIso(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || "");
    return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
  }
  function enhanceDates() {
    document.querySelectorAll('input[type="date"], input[type="datetime-local"]').forEach((input) => {
      const withTime = input.type === "datetime-local";
      const wrap = document.createElement("div");
      wrap.className = "datepick";
      input.parentNode.insertBefore(wrap, input);
      input.type = "text";
      input.autocomplete = "off";
      // Calendar only: the value comes from the calendar window, never from
      // typing or pasting, so the field cannot hold anything the calendar did not pick.
      input.readOnly = true;
      input.inputMode = "none";
      input.setAttribute("aria-haspopup", "dialog");
      input.placeholder = withTime ? "Elegir fecha y hora" : "Elegir fecha";
      input.dataset.kind = withTime ? "datetime" : "date";
      if (input.dataset.rules && !input.dataset.rules.split(/\s+/).includes("date")) input.dataset.rules = "date " + input.dataset.rules;
      if (!input.dataset.rules) input.dataset.rules = "date";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "datepick-btn";
      btn.setAttribute("aria-label", "Abrir calendario");
      btn.setAttribute("aria-haspopup", "dialog");
      btn.setAttribute("aria-expanded", "false");
      btn.innerHTML = '<svg class="i" aria-hidden="true" focusable="false"><use href="#i-calendar"/></svg>';
      const pop = document.createElement("div");
      pop.className = "datepick-pop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "Calendario");
      pop.hidden = true;
      const shown = document.createElement("span");
      shown.className = "datepick-shown";
      shown.setAttribute("aria-hidden", "true");
      wrap.append(input, shown, btn, pop);
      const MONTHS_SHORT = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
      function paint() {
        const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(input.value || "");
        wrap.classList.toggle("has-value", !!m);
        if (!m) { shown.hidden = true; shown.textContent = ""; return; }
        const day = `${+m[3]} ${MONTHS_SHORT[+m[2] - 1]} ${m[1]}`;
        shown.textContent = m[4] ? `${day} · ${m[4]}:${m[5]}` : day;
        shown.hidden = false;
      }
      input.addEventListener("input", paint);
      paint();

      let view = { y: new Date().getFullYear(), m: new Date().getMonth() };
      let focusDate = null;

      function current() {
        const p = parseIso(input.value);
        return p;
      }
      function render() {
        const sel = current();
        const today = new Date();
        const first = new Date(view.y, view.m, 1);
        const lead = (first.getDay() + 6) % 7; // Monday first
        const start = new Date(view.y, view.m, 1 - lead);
        pop.replaceChildren();

        const head = document.createElement("div");
        head.className = "datepick-head";
        const prev = document.createElement("button");
        prev.type = "button"; prev.className = "datepick-nav"; prev.textContent = "‹";
        prev.setAttribute("aria-label", "Mes anterior");
        prev.onclick = () => { view.m--; if (view.m < 0) { view.m = 11; view.y--; } render(); };
        const next = document.createElement("button");
        next.type = "button"; next.className = "datepick-nav"; next.textContent = "›";
        next.setAttribute("aria-label", "Mes siguiente");
        next.onclick = () => { view.m++; if (view.m > 11) { view.m = 0; view.y++; } render(); };
        const title = document.createElement("strong");
        title.textContent = `${MONTHS[view.m]} ${view.y}`;
        title.setAttribute("aria-live", "polite");
        head.append(prev, title, next);
        pop.append(head);

        const grid = document.createElement("div");
        grid.className = "datepick-grid";
        grid.setAttribute("role", "grid");
        DOW.forEach((d) => { const h = document.createElement("div"); h.className = "dow"; h.textContent = d; grid.append(h); });
        for (let i = 0; i < 42; i++) {
          const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const b = document.createElement("button");
          b.type = "button";
          b.className = "datepick-day";
          b.textContent = day.getDate();
          b.dataset.iso = isoOf(day.getFullYear(), day.getMonth(), day.getDate());
          if (day.getMonth() !== view.m) b.classList.add("is-out");
          if (day.toDateString() === today.toDateString()) b.classList.add("is-today");
          const selected = sel && sel.y === day.getFullYear() && sel.m === day.getMonth() && sel.d === day.getDate();
          b.setAttribute("aria-selected", selected ? "true" : "false");
          b.tabIndex = (focusDate ? focusDate === b.dataset.iso : selected) ? 0 : -1;
          b.onclick = () => pick(day);
          grid.append(b);
        }
        pop.append(grid);

        if (withTime) {
          const row = document.createElement("div");
          row.className = "datepick-time";
          row.style.marginTop = "0.75rem";
          const cur = (input.value.split("T")[1] || "00:00").split(":");
          const hh = document.createElement("select"); hh.setAttribute("aria-label", "Hora");
          const mm = document.createElement("select"); mm.setAttribute("aria-label", "Minutos");
          for (let h = 0; h < 24; h++) hh.append(new Option(pad2(h), pad2(h), false, pad2(h) === cur[0]));
          for (let mi = 0; mi < 60; mi += 5) mm.append(new Option(pad2(mi), pad2(mi), false, pad2(mi) === cur[1]));
          const apply = () => {
            const date = input.value.split("T")[0] || isoOf(view.y, view.m, new Date().getDate());
            input.value = `${date}T${hh.value}:${mm.value}`;
            input.dispatchEvent(new Event("input", { bubbles: true }));
          };
          hh.onchange = apply; mm.onchange = apply;
          const colon = document.createElement("span");
          colon.className = "sep"; colon.textContent = ":";
          row.append(hh, colon, mm);
          pop.append(row);
        }

        const foot = document.createElement("div");
        foot.className = "datepick-foot";
        const today_ = document.createElement("button");
        today_.type = "button"; today_.textContent = "Hoy";
        today_.onclick = () => pick(new Date());
        const clear = document.createElement("button");
        clear.type = "button"; clear.textContent = "Quitar";
        clear.onclick = () => { input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); close(); };
        foot.append(today_, clear);
        pop.append(foot);
      }
      function pick(day) {
        const iso = isoOf(day.getFullYear(), day.getMonth(), day.getDate());
        const time = withTime ? (input.value.split("T")[1] || "00:00") : "";
        input.value = withTime ? `${iso}T${time}` : iso;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("blur"));
        if (!withTime) close();
        else render();
      }
      // The calendar is lifted out of its field while open. A dialog clips what
      // is inside it, so the popover is placed on the page, against the field.
      function place() {
        const r = input.getBoundingClientRect();
        const width = Math.min(296, window.innerWidth - 16);
        const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
        let top = r.bottom + 6;
        const height = pop.offsetHeight || 340;
        if (top + height > window.innerHeight - 8) top = Math.max(8, r.top - height - 6);
        pop.style.position = "fixed";
        pop.style.left = `${left}px`;
        pop.style.top = `${top}px`;
        pop.style.width = `${width}px`;
      }
      function open() {
        const sel = current();
        if (sel) view = { y: sel.y, m: sel.m };
        focusDate = null;
        render();
        document.body.append(pop);
        pop.hidden = false;
        place();
        btn.setAttribute("aria-expanded", "true");
        const selectedBtn = pop.querySelector('[aria-selected="true"]') || pop.querySelector(".datepick-day.is-today");
        if (selectedBtn) selectedBtn.focus();
      }
      function close() {
        pop.hidden = true;
        pop.style.position = "";
        wrap.append(pop);
        btn.setAttribute("aria-expanded", "false");
      }
      btn.addEventListener("click", () => (pop.hidden ? open() : close()));
      // Clicking or focusing the field opens the calendar; typing is ignored.
      input.addEventListener("click", () => { if (pop.hidden) open(); });
      input.addEventListener("keydown", (e) => {
        if (["ArrowDown", "Enter", " "].includes(e.key)) { e.preventDefault(); if (pop.hidden) open(); }
        else if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") e.preventDefault();
      });
      pop.addEventListener("keydown", (e) => {
        const cur = document.activeElement;
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); return; }
        if (!cur || !cur.dataset || !cur.dataset.iso) return;
        const [y, m, d] = cur.dataset.iso.split("-").map(Number);
        const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
        if (move !== undefined) {
          e.preventDefault();
          const date = new Date(y, m - 1, d + move);
          view = { y: date.getFullYear(), m: date.getMonth() };
          focusDate = isoOf(date.getFullYear(), date.getMonth(), date.getDate());
          render();
          const next = pop.querySelector(`[data-iso="${focusDate}"]`);
          if (next) next.focus();
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault(); pick(new Date(y, m - 1, d));
        }
      });
      // Typed dates are checked by the rules attached below (`date`).
      document.addEventListener("click", (e) => {
        // composedPath is fixed when the click starts, so a target that a
        // re-render removed from the page still counts as inside.
        const path = e.composedPath();
        if (!pop.hidden && !path.includes(wrap) && !path.includes(pop)) close();
      });
      window.addEventListener("resize", () => { if (!pop.hidden) place(); });
    });
  }

  enhanceDates();
  // Touched fields re-check as the person types, so the message clears at once.
  document.querySelectorAll("[data-rules]").forEach((el) => {
    el.addEventListener("blur", () => showFieldError(el, fieldError(el)));
    el.addEventListener("input", () => { if (el.getAttribute("aria-invalid") === "true") showFieldError(el, fieldError(el)); });
  });
  // A confirm button inside a dialog only closes it when the form is valid.
  document.querySelectorAll(".scrim .dialog footer .btn.primary[data-close]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const scrim = btn.closest(".scrim");
      if (!validateForm(scrim)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  });
  // Forms submitted by Enter run the same check.
  document.querySelectorAll("form").forEach((f) => f.addEventListener("submit", (e) => {
    if (!validateForm(f)) e.preventDefault();
  }));

  // Dialogs: [data-open="#id"] opens, [data-close] closes, Escape closes the top one.
  // Opening and closing play the smoke transition; a dialog is only hidden once
  // its exit has finished, so the animation is not cut short.
  function animationDone(el, callback) {
    let finished = false;
    const done = () => { if (!finished) { finished = true; el.removeEventListener("animationend", done); callback(); } };
    el.addEventListener("animationend", done);
    setTimeout(done, 700); // fallback when no animation runs (reduced motion, no CSS)
  }
  window.openScrim = function (sel) {
    const scrim = typeof sel === "string" ? document.querySelector(sel) : sel;
    if (!scrim) return;
    scrim.classList.remove("is-closing");
    scrim.hidden = false;
    scrim.classList.add("is-opening");
    scrim.addEventListener("animationend", function clear(e) {
      if (e.target === scrim || e.target.classList.contains("dialog")) {
        scrim.classList.remove("is-opening");
        scrim.removeEventListener("animationend", clear);
      }
    });
    const first = scrim.querySelector("input,select,textarea,button:not([data-close])");
    if (first) first.focus();
    scrim._returnTo = document.activeElement;
  };
  window.closeScrim = function (scrim) {
    if (!scrim || scrim.hidden || scrim.classList.contains("is-closing")) return;
    scrim.classList.remove("is-opening");
    scrim.classList.add("is-closing");
    animationDone(scrim, () => {
      scrim.hidden = true;
      scrim.classList.remove("is-closing");
      if (scrim._returnTo && scrim._returnTo.focus) scrim._returnTo.focus();
    });
  };
  document.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => window.openScrim(b.dataset.open)));
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => window.closeScrim(b.closest(".scrim"))));
  document.querySelectorAll(".scrim").forEach((s) => s.addEventListener("click", (e) => { if (e.target === s) window.closeScrim(s); }));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = [...document.querySelectorAll(".scrim:not([hidden]):not(.is-closing)")].pop();
    if (open) window.closeScrim(open);
    else setNav(false);
  });

  // File pickers: show the chosen name beside the Spanish button.
  document.querySelectorAll('input[type="file"]').forEach((input) => {
    input.addEventListener("change", () => {
      const out = document.querySelector(`[data-file-for="${input.id}"]`);
      if (out) out.textContent = input.files && input.files.length ? [...input.files].map((f) => f.name).join(", ") : "Ningún archivo seleccionado";
    });
  });

  // Searchable lists: every <select data-combo> becomes a text field that filters
  // its options as you type. The select stays in the form, holding the choice, so
  // validation and submission read the same value as before.
  function plain(text) {
    return String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }
  document.querySelectorAll("select[data-combo]").forEach((select) => {
    const wrap = document.createElement("div");
    wrap.className = "combo";
    select.parentNode.insertBefore(wrap, select);
    const input = document.createElement("input");
    input.type = "text";
    input.autocomplete = "off";
    input.id = select.id + "-search";
    input.placeholder = select.dataset.placeholder || "Escribe para buscar";
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", select.id + "-list");
    input.className = "input";
    if (select.dataset.rules) input.dataset.rules = select.dataset.rules;
    select.removeAttribute("data-rules");
    const label = select.closest(".field")?.querySelector("label");
    if (label) label.setAttribute("for", input.id);
    const list = document.createElement("ul");
    list.id = select.id + "-list";
    list.className = "combo-list";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    select.hidden = true;
    select.setAttribute("aria-hidden", "true");
    wrap.append(input, list, select);
    const options = [...select.options].filter((o) => o.value !== "");
    let active = -1;

    function render(query) {
      const q = plain(query.trim());
      const hits = options.filter((o) => !q || plain(o.text).includes(q));
      list.replaceChildren();
      if (!hits.length) {
        const empty = document.createElement("li");
        empty.className = "combo-empty";
        empty.setAttribute("role", "option");
        empty.setAttribute("aria-disabled", "true");
        empty.textContent = "Ningún resultado. Prueba con otra palabra.";
        list.append(empty);
      }
      hits.forEach((o, i) => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.dataset.value = o.value;
        li.setAttribute("aria-selected", "false");
        li.append(document.createTextNode(o.text));
        li.addEventListener("mousedown", (e) => { e.preventDefault(); choose(o); });
        list.append(li);
      });
      active = hits.length ? 0 : -1;
      markActive();
      return hits;
    }
    function markActive() {
      [...list.querySelectorAll("li[role=option]")].forEach((li, i) => {
        const on = i === active;
        li.setAttribute("aria-selected", on);
        if (on) input.setAttribute("aria-activedescendant", li.id || (li.id = select.id + "-opt-" + i));
      });
    }
    function open() { list.hidden = false; input.setAttribute("aria-expanded", "true"); }
    function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
    function choose(option) {
      select.value = option.value;
      input.value = option.text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      close();
    }
    // The typed text is only accepted when it names an option.
    input.addEventListener("focus", () => { render(input.value === select.selectedOptions[0]?.text ? "" : input.value); open(); input.select(); });
    input.addEventListener("input", () => {
      if (select.value && input.value !== select.selectedOptions[0]?.text) select.value = "";
      render(input.value); open();
    });
    input.addEventListener("keydown", (e) => {
      const items = [...list.querySelectorAll("li[role=option][data-value]")];
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); if (list.hidden) open();
        if (!items.length) return;
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        markActive(); items[active].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && !list.hidden && items[active]) {
        e.preventDefault(); choose(options.find((o) => o.value === items[active].dataset.value));
      } else if (e.key === "Escape" && !list.hidden) {
        e.preventDefault(); e.stopPropagation(); close();
      }
    });
    // Validation rules now sit on the text field, so it needs its own checks.
    input.addEventListener("blur", () => showFieldError(input, fieldError(input)));
    input.addEventListener("blur", () => {
      close();
      const current = select.selectedOptions[0];
      if (current && current.value) input.value = current.text; else input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });

  // Single-choice groups: [data-single] buttons toggle aria-pressed inside their group.
  document.querySelectorAll("[data-single]").forEach((btn) => btn.addEventListener("click", () => {
    btn.parentElement.querySelectorAll("[data-single]").forEach((x) => x.setAttribute("aria-pressed", x === btn));
    btn.dispatchEvent(new CustomEvent("choose", { bubbles: true }));
  }));
  // Multi-choice chips.
  document.querySelectorAll("[data-multi]").forEach((c) => c.addEventListener("click", () =>
    c.setAttribute("aria-pressed", c.getAttribute("aria-pressed") !== "true")));
  // Switches.
  document.querySelectorAll(".switch").forEach((s) => {
    const flip = () => s.setAttribute("aria-checked", s.getAttribute("aria-checked") !== "true");
    s.addEventListener("click", flip);
    s.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } });
  });
  // Live filter for tables and lists: <input data-filter="#listId">.
  document.querySelectorAll("input[data-filter]").forEach((inp) => {
    const list = document.querySelector(inp.dataset.filter);
    const count = document.querySelector(inp.dataset.count || "#none");
    if (!list) return;
    const items = [...list.querySelectorAll("[data-search]")];
    inp.addEventListener("input", () => {
      const q = inp.value.trim().toLowerCase();
      let shown = 0;
      items.forEach((it) => {
        const hit = !q || it.dataset.search.toLowerCase().includes(q);
        it.hidden = !hit; if (hit) shown++;
      });
      const empty = list.querySelector("[data-empty]");
      if (empty) empty.hidden = shown !== 0;
      if (count) count.textContent = shown + " de " + items.length;
    });
  });
  // Money formatting helper shared by the pages.
  window.money = (n) => "$" + Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  root.dataset.ready = "1";
})();
