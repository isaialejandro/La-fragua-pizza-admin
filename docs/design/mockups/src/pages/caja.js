const TAX = 0.16;
const MENU = [
  { code:"M1", name:"Margarita", price:149, sold:false },
  { code:"D2", name:"Diavola", price:189, sold:false },
  { code:"Q3", name:"Cuatro quesos", price:199, sold:false },
  { code:"V4", name:"Vegetariana", price:169, sold:true },
  { code:"P5", name:"Prosciutto", price:209, sold:false },
  { code:"H6", name:"Hawaiana", price:179, sold:false },
];
const SIZES = [{k:"Chica",d:0},{k:"Mediana",d:30},{k:"Grande",d:60}];
const EXTRAS = [{k:"Queso extra",p:25},{k:"Orilla rellena",p:35},{k:"Tocino",p:30}];
let lines = [], draft = null, method = "cash", tip = 0, orderType = "mesa", nextId = 1;
const $ = (id) => document.getElementById(id);
const unit = (l) => l.base + (SIZES.find(s => s.k === l.size)?.d || 0) + l.extras.reduce((a, e) => a + e.p, 0);
const keyOf = (l) => [l.name, l.size, l.extras.map(e => e.k).sort().join("|"), l.note].join("#");
const discount = () => { const v = $("desc").value.trim(); return v === "" ? 0 : Math.min(Math.max(Number(v) || 0, 0), 30); };
function totals() {
  const sub = lines.reduce((a, l) => a + unit(l) * l.qty, 0);
  const dAmt = Math.round(sub * discount()) / 100;
  const base = sub - dAmt, tax = Math.round(base * TAX * 100) / 100, tipAmt = Math.round(base * tip) / 100;
  return { sub, dAmt, tax, tipAmt, total: base + tax + tipAmt, count: lines.reduce((a, l) => a + l.qty, 0) };
}
function buildGrid() {
  const g = $("grid"); g.replaceChildren();
  for (const p of MENU) {
    const b = document.createElement("button");
    b.className = "pcard"; b.disabled = p.sold;
    b.innerHTML = `<span class="code"></span><span class="name"></span><span class="price"></span>`;
    b.querySelector(".code").textContent = p.code;
    b.querySelector(".name").textContent = p.name;
    b.querySelector(".price").textContent = window.money(p.price) + " desde";
    if (p.sold) { const s = document.createElement("span"); s.className = "tag neutral sold"; s.textContent = "Agotado"; b.append(s); }
    b.addEventListener("click", () => openOptions(p));
    g.append(b);
  }
}
function openOptions(p) {
  draft = { name: p.name, base: p.price, size: "Chica", extras: [], qty: 1, note: "" };
  $("opt-title").textContent = p.name;
  $("opt-sub").textContent = `Desde ${window.money(p.price)}`;
  const sz = $("sizes"); sz.replaceChildren();
  for (const s of SIZES) {
    const b = document.createElement("button"); b.type = "button"; b.className = "opt-btn"; b.setAttribute("role", "radio");
    b.innerHTML = `<span></span><span class="p"></span>`;
    b.firstChild.textContent = s.k; b.lastChild.textContent = s.d ? "+" + window.money(s.d) : "incluido";
    b.onclick = () => { draft.size = s.k; refreshOptions(); };
    sz.append(b);
  }
  const ex = $("extras"); ex.replaceChildren();
  for (const e of EXTRAS) {
    const b = document.createElement("button"); b.type = "button"; b.className = "opt-btn"; b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<span></span><span class="p"></span>`;
    b.firstChild.textContent = e.k; b.lastChild.textContent = "+" + window.money(e.p);
    b.onclick = () => { draft.extras = draft.extras.some(x => x.k === e.k) ? draft.extras.filter(x => x.k !== e.k) : [...draft.extras, e]; refreshOptions(); };
    ex.append(b);
  }
  $("opt-note").value = ""; draft.qty = 1;
  refreshOptions();
  window.openScrim("#opt");
  $("sizes").querySelector("[aria-checked='true']").focus();
}
function refreshOptions() {
  [...$("sizes").children].forEach((b, i) => b.setAttribute("aria-checked", SIZES[i].k === draft.size));
  [...$("extras").children].forEach((b, i) => b.setAttribute("aria-pressed", draft.extras.some(x => x.k === EXTRAS[i].k)));
  $("q-val").textContent = draft.qty;
  $("opt-total").textContent = window.money(unit(draft) * draft.qty);
}
function addDraft() {
  draft.note = $("opt-note").value.trim();
  const hit = lines.find(l => keyOf(l) === keyOf(draft));
  if (hit) hit.qty += draft.qty; else lines.push({ ...draft, id: nextId++ });
  window.closeScrim($("opt")); render();
}
function bump(id, d) { const l = lines.find(x => x.id === id); if (!l) return; l.qty += d; lines = lines.filter(x => x.qty > 0); render(); }
function render() {
  const wrap = $("lines"); wrap.replaceChildren();
  if (!lines.length) { const e = document.createElement("div"); e.className = "empty"; e.textContent = "Elige un producto para empezar la comanda."; wrap.append(e); }
  for (const l of lines) {
    const row = document.createElement("div"); row.className = "line";
    const mods = [l.size !== "Chica" ? l.size : null, ...l.extras.map(e => e.k)].filter(Boolean).join(" · ");
    row.innerHTML = `<span class="n"></span><span class="sub"></span>${mods ? '<span class="mods"></span>' : ""}${l.note ? '<span class="note"></span>' : ""}
      <div class="qty"><button aria-label="Quitar uno de ${l.name}">−</button><span></span><button aria-label="Agregar uno de ${l.name}">+</button></div>`;
    row.querySelector(".n").textContent = l.name;
    row.querySelector(".sub").textContent = `${l.qty} × ${window.money(unit(l))} = ${window.money(unit(l) * l.qty)}`;
    if (mods) row.querySelector(".mods").textContent = mods;
    if (l.note) row.querySelector(".note").textContent = "“" + l.note + "”";
    row.querySelector(".qty span").textContent = l.qty;
    const [m, p] = row.querySelectorAll(".qty button");
    m.onclick = () => bump(l.id, -1); p.onclick = () => bump(l.id, +1);
    wrap.append(row);
  }
  refreshTotals();
}
function refreshTotals() {
  const t = totals();
  $("sub").textContent = window.money(t.sub); $("descAmt").textContent = window.money(t.dAmt);
  $("tax").textContent = window.money(t.tax); $("tipAmt").textContent = window.money(t.tipAmt);
  $("tot").textContent = window.money(t.total); $("mTot").textContent = window.money(t.total);
  const needTable = orderType === "mesa" && !$("mesa").value;
  setInvalid("f-mesa", needTable);
  const needDir = orderType === "domi" && !$("dir").value.trim();
  setInvalid("f-dir", needDir);
  const dv = $("desc").value.trim();
  $("desc-msg").textContent = dv !== "" && Number(dv) > 30 ? "El descuento máximo es 30%. Se aplicará 30%." : "";
  let why = "";
  if (!t.count) why = "Agrega al menos un producto.";
  else if (needTable) why = "Falta elegir la mesa.";
  else if (needDir) why = "Falta la dirección de entrega.";
  $("why").textContent = why;
  $("charge").disabled = !t.count || needTable || needDir;
  $("charge").textContent = `Cobrar · ${t.count} artículo${t.count === 1 ? "" : "s"}`;
}
function setInvalid(id, bad) {
  const f = $(id); f.dataset.invalid = bad; const e = f.querySelector(".err"); if (e) e.hidden = !bad;
}
function setOrderType(t) {
  orderType = t;
  $("f-dir").hidden = t !== "domi"; $("f-mesa").hidden = t !== "mesa";
  refreshTotals();
}
function updatePayment() {
  const t = totals(), raw = $("tender").value.trim();
  const tendered = raw === "" ? null : Number(raw.replace(",", "."));
  const bad = raw !== "" && (Number.isNaN(tendered) || tendered < 0);
  const short = method === "cash" && tendered !== null && !bad && tendered < t.total;
  $("due").textContent = window.money(t.total);
  $("chg").textContent = method === "cash" && tendered !== null && !bad && !short ? window.money(tendered - t.total) : window.money(0);
  setInvalid("f-tender", bad || short);
  const msg = $("tender-msg"); msg.hidden = !(bad || short);
  msg.textContent = bad ? "Escribe un monto válido." : short ? `Faltan ${window.money(t.total - tendered)}` : "";
  $("pay-alert").hidden = !(bad || short);
  $("pay-alert").textContent = bad || short ? "El cobro en efectivo no puede quedar corto." : "";
  $("confirm").disabled = method === "cash" && (bad || short);
  $("f-tender").hidden = method !== "cash";
}
function setMethod(m) {
  method = m;
  $("m-cash").setAttribute("aria-pressed", m === "cash");
  $("m-card").setAttribute("aria-pressed", m === "card");
  $("m-transfer").setAttribute("aria-pressed", m === "transfer");
  updatePayment();
}
document.querySelectorAll("[data-tip]").forEach(b => b.addEventListener("click", () => {
  tip = Number(b.dataset.tip);
  document.querySelectorAll("[data-tip]").forEach(x => x.setAttribute("aria-pressed", x === b));
  refreshTotals();
}));
document.querySelectorAll("[data-type]").forEach(b => b.addEventListener("click", () => setOrderType(b.dataset.type)));
$("mesa").addEventListener("change", refreshTotals);
$("dir").addEventListener("input", refreshTotals);
$("desc").addEventListener("input", refreshTotals);
$("q-minus").onclick = () => { if (draft.qty > 1) { draft.qty--; refreshOptions(); } };
$("q-plus").onclick = () => { draft.qty++; refreshOptions(); };
$("opt-form").addEventListener("submit", e => { e.preventDefault(); addDraft(); });
$("clear").onclick = () => { lines = []; render(); };
$("charge").onclick = () => {
  $("pay-sub").textContent = orderType === "mesa" ? `Mesa ${$("mesa").value}` : orderType === "llevar" ? "Para llevar" : "A domicilio";
  $("tender").value = ""; setMethod("cash"); window.openScrim("#pay");
};
$("m-cash").addEventListener("choose", () => setMethod("cash"));
$("m-card").addEventListener("choose", () => setMethod("card"));
$("m-transfer").addEventListener("choose", () => setMethod("transfer"));
$("tender").addEventListener("input", updatePayment);
$("confirm").onclick = () => { window.closeScrim($("pay")); lines = []; tip = 0; render(); };
buildGrid(); setOrderType("mesa"); render();
