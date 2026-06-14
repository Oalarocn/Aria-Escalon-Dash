/* ============================================================
   Presupuesto Personal — app de uso personal, sin servidor.
   Persistencia: localStorage. Login simple por usuario/contraseña.
   ============================================================ */

(() => {
  "use strict";

  /* ----------------------- Constantes ----------------------- */
  const CATEGORIES = [
    { key: "casa",          name: "Casa",                      min: 20, max: 30, color: "#6366f1" },
    { key: "super",         name: "Supermercado",              min: 7,  max: 12, color: "#22c55e" },
    { key: "transporte",    name: "Transporte",                min: 5,  max: 10, color: "#06b6d4" },
    { key: "riesgos",       name: "Gestión de riesgos",        min: 2,  max: 6,  color: "#f59e0b" },
    { key: "entretenimiento", name: "Entretenimiento",         min: 4,  max: 9,  color: "#ec4899" },
    { key: "emergencia",    name: "Ahorro de emergencia",      min: 5,  max: 5,  color: "#14b8a6" },
    { key: "deudas",        name: "Deudas",                    min: 5,  max: 5,  color: "#ef4444" },
    { key: "ropa",          name: "Ropa",                      min: 1,  max: 3,  color: "#a855f7" },
    { key: "medicos",       name: "Gastos médicos",            min: 2,  max: 8,  color: "#f43f5e" },
    { key: "educacion",     name: "Educación",                 min: 8,  max: 20, color: "#3b82f6" },
    { key: "miscelaneos",   name: "Misceláneos",               min: 6,  max: 12, color: "#eab308" },
    { key: "inversiones",   name: "Inversiones a largo plazo", min: 5,  max: 10, color: "#10b981" },
  ];

  const CAP_OPTIONS = [
    { key: "weekly",  label: "Semanal",  n: 52 },
    { key: "monthly", label: "Mensual",  n: 12 },
    { key: "annual",  label: "Anual",    n: 1 },
    { key: "custom",  label: "Personalizado (meses)", n: null },
  ];

  const LS_AUTH = "budget_auth_users";
  const SS_SESSION = "budget_session_user";
  const dataKey = (u) => `budget_data_${u}`;

  /* ----------------------- Estado --------------------------- */
  let currentUser = null;
  let state = null;

  function defaultState() {
    const allocations = {};
    CATEGORIES.forEach((c) => (allocations[c.key] = +((c.min + c.max) / 2).toFixed(2)));
    return {
      currency: "$",
      income: 0,
      allocations,            // % por categoría
      savings: 0,             // saldo inicial de ahorros
      investments: [],        // {id,name,amount,nominalAnnual,cap,customMonths}
      provisions: [],         // {id,name,amount,times}
      transactions: [],       // {id,date,type:'add'|'sub',amount,category,note}
    };
  }

  /* ----------------------- Utilidades ----------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function money(n) {
    const cur = state ? state.currency : "$";
    const v = Number(n) || 0;
    return cur + v.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  const pct = (n) => (Number(n) || 0).toFixed(2) + "%";

  async function sha256(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /* --------------------- Persistencia ----------------------- */
  function loadUsers() {
    try { return JSON.parse(localStorage.getItem(LS_AUTH)) || {}; }
    catch { return {}; }
  }
  function saveUsers(u) { localStorage.setItem(LS_AUTH, JSON.stringify(u)); }

  function saveState() {
    if (!currentUser) return;
    localStorage.setItem(dataKey(currentUser), JSON.stringify(state));
  }
  function loadState(user) {
    try {
      const raw = JSON.parse(localStorage.getItem(dataKey(user)));
      return raw ? { ...defaultState(), ...raw } : defaultState();
    } catch { return defaultState(); }
  }

  /* ----------------------- Cálculos ------------------------- */
  // Saldo de ahorros = saldo inicial + (entradas) - (salidas)
  function savingsBalance() {
    let bal = Number(state.savings) || 0;
    for (const t of state.transactions) {
      bal += t.type === "add" ? Number(t.amount) : -Number(t.amount);
    }
    return bal;
  }

  function totalAllocPct() {
    return CATEGORIES.reduce((s, c) => s + (Number(state.allocations[c.key]) || 0), 0);
  }

  // Rendimiento efectivo de un instrumento de inversión
  function investmentReturns(inv) {
    const nominal = (Number(inv.nominalAnnual) || 0) / 100; // tasa nominal anual
    let n;
    if (inv.cap === "custom") {
      const months = Math.max(0.0001, Number(inv.customMonths) || 1);
      n = 12 / months; // periodos por año
    } else {
      n = (CAP_OPTIONS.find((o) => o.key === inv.cap) || { n: 12 }).n;
    }
    const periodic = nominal / n;                 // tasa por periodo
    const ear = Math.pow(1 + periodic, n) - 1;    // efectiva anual (TEA)
    const monthly = Math.pow(1 + ear, 1 / 12) - 1; // efectiva mensual
    const amount = Number(inv.amount) || 0;
    return {
      annualPct: ear * 100,
      monthlyPct: monthly * 100,
      annualGain: amount * ear,
      monthlyGain: amount * monthly,
      periodsPerYear: n,
    };
  }

  function provisionsAnnual() {
    return state.provisions.reduce((s, p) => s + (Number(p.amount) || 0) * (Number(p.times) || 1), 0);
  }
  const provisionsMonthly = () => provisionsAnnual() / 12;

  /* ====================== AUTENTICACIÓN ====================== */
  function showAuth() {
    $("#auth-view").classList.remove("hidden");
    $("#app-view").classList.add("hidden");
  }
  function showApp() {
    $("#auth-view").classList.add("hidden");
    $("#app-view").classList.remove("hidden");
    $("#who").textContent = "👤 " + currentUser;
    renderAll();
  }

  function initAuthUI() {
    $("#to-register").addEventListener("click", (e) => {
      e.preventDefault();
      $("#login-form").classList.add("hidden");
      $("#register-form").classList.remove("hidden");
    });
    $("#to-login").addEventListener("click", (e) => {
      e.preventDefault();
      $("#register-form").classList.add("hidden");
      $("#login-form").classList.remove("hidden");
    });

    $("#register-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("#reg-error");
      const u = $("#reg-user").value.trim();
      const p = $("#reg-pass").value;
      const p2 = $("#reg-pass2").value;
      err.textContent = "";
      if (!u) return (err.textContent = "Escribe un usuario.");
      if (p.length < 3) return (err.textContent = "La contraseña debe tener al menos 3 caracteres.");
      if (p !== p2) return (err.textContent = "Las contraseñas no coinciden.");
      const users = loadUsers();
      if (users[u]) return (err.textContent = "Ese usuario ya existe.");
      const salt = uid() + uid();
      users[u] = { salt, hash: await sha256(salt + p) };
      saveUsers(users);
      currentUser = u;
      sessionStorage.setItem(SS_SESSION, u);
      state = loadState(u);
      saveState();
      showApp();
    });

    $("#login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const err = $("#login-error");
      const u = $("#login-user").value.trim();
      const p = $("#login-pass").value;
      err.textContent = "";
      const users = loadUsers();
      const rec = users[u];
      if (!rec) return (err.textContent = "Usuario no encontrado.");
      const hash = await sha256(rec.salt + p);
      if (hash !== rec.hash) return (err.textContent = "Contraseña incorrecta.");
      currentUser = u;
      sessionStorage.setItem(SS_SESSION, u);
      state = loadState(u);
      showApp();
    });

    $("#logout").addEventListener("click", () => {
      sessionStorage.removeItem(SS_SESSION);
      currentUser = null;
      state = null;
      $("#login-pass").value = "";
      showAuth();
    });
  }

  /* ====================== NAVEGACIÓN ======================== */
  function initTabs() {
    $$(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        $$(".tab").forEach((t) => t.classList.remove("active"));
        $$(".panel").forEach((p) => p.classList.remove("active"));
        tab.classList.add("active");
        $("#panel-" + tab.dataset.tab).classList.add("active");
      });
    });
  }

  /* ====================== RENDER GLOBAL ===================== */
  function renderAll() {
    renderDashboard();
    renderBudget();
    renderInvestments();
    renderProvisions();
    renderMovements();
    renderSettings();
  }

  /* ---------------------- DASHBOARD ------------------------- */
  function renderDashboard() {
    const income = Number(state.income) || 0;
    const bal = savingsBalance();
    const totalInvested = state.investments.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const invMonthly = state.investments.reduce((s, i) => s + investmentReturns(i).monthlyGain, 0);
    const invAnnual = state.investments.reduce((s, i) => s + investmentReturns(i).annualGain, 0);
    const provMonthly = provisionsMonthly();
    const allocPct = totalAllocPct();

    const stats = `
      <div class="grid grid-4">
        <div class="stat"><div class="label">Ingreso mensual</div><div class="value">${money(income)}</div></div>
        <div class="stat"><div class="label">Ahorros disponibles</div><div class="value ${bal < 0 ? "red" : "green"}">${money(bal)}</div></div>
        <div class="stat"><div class="label">Total invertido</div><div class="value">${money(totalInvested)}</div>
          <div class="hint">+${money(invMonthly)}/mes · +${money(invAnnual)}/año</div></div>
        <div class="stat"><div class="label">Provisión mensual</div><div class="value amber">${money(provMonthly)}</div>
          <div class="hint">${money(provisionsAnnual())} al año</div></div>
      </div>`;

    // Donut de presupuesto
    const donut = income > 0 ? budgetDonut() : `<p class="empty">Define tu ingreso en la pestaña <b>Presupuesto</b> para ver el desglose.</p>`;

    const allocBadge = Math.abs(allocPct - 100) < 0.01
      ? `<span class="badge ok">Asignado 100%</span>`
      : `<span class="badge warn">Asignado ${pct(allocPct)}</span>`;

    // Resumen de presupuesto por categoría
    let rows = "";
    if (income > 0) {
      CATEGORIES.forEach((c) => {
        const p = Number(state.allocations[c.key]) || 0;
        const amt = (income * p) / 100;
        const within = p >= c.min - 0.001 && p <= c.max + 0.001;
        rows += `<tr>
          <td><span class="legend-dot" style="display:inline-block;background:${c.color}"></span> ${c.name}</td>
          <td class="num">${pct(p)}</td>
          <td class="num">${money(amt)}</td>
          <td class="num">${c.min}–${c.max}%</td>
          <td class="num">${within ? '<span class="badge ok">En rango</span>' : '<span class="badge bad">Fuera</span>'}</td>
        </tr>`;
      });
    }

    // Últimos movimientos
    const recent = [...state.transactions].slice(-5).reverse();
    const movRows = recent.length
      ? recent.map((t) => `<tr>
          <td>${t.date}</td>
          <td>${t.type === "add" ? "➕ Entrada" : "➖ Salida"}</td>
          <td>${esc(catName(t.category))}</td>
          <td class="num ${t.type === "add" ? "green" : "red"}">${t.type === "add" ? "+" : "−"}${money(t.amount)}</td>
        </tr>`).join("")
      : `<tr><td colspan="4" class="empty">Sin movimientos todavía.</td></tr>`;

    $("#panel-dashboard").innerHTML = `
      <h1 class="section-title">Dashboard</h1>
      ${stats}
      <div class="card">
        <div class="flex-between"><h2>Distribución del presupuesto</h2>${allocBadge}</div>
        <p class="sub">Ingreso mensual: ${money(income)}</p>
        ${donut}
      </div>
      ${income > 0 ? `<div class="card">
        <h2>Detalle por categoría</h2>
        <div class="table-scroll"><table>
          <thead><tr><th>Categoría</th><th class="num">%</th><th class="num">Monto</th><th class="num">Rango sug.</th><th class="num">Estado</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </div>` : ""}
      <div class="grid grid-2">
        <div class="card">
          <h2>Inversiones</h2>
          ${investmentSummaryTable()}
        </div>
        <div class="card">
          <h2>Últimos movimientos</h2>
          <div class="table-scroll"><table>
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th class="num">Monto</th></tr></thead>
            <tbody>${movRows}</tbody>
          </table></div>
        </div>
      </div>`;
  }

  function catName(key) {
    if (!key || key === "general") return "Ahorros generales";
    const c = CATEGORIES.find((x) => x.key === key);
    return c ? c.name : key;
  }

  function budgetDonut() {
    const income = Number(state.income) || 0;
    const size = 180, r = 70, cx = 90, cy = 90, circ = 2 * Math.PI * r;
    let offset = 0;
    let segs = "", legend = "";
    CATEGORIES.forEach((c) => {
      const p = Number(state.allocations[c.key]) || 0;
      const frac = p / 100;
      const len = frac * circ;
      segs += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c.color}"
        stroke-width="26" stroke-dasharray="${len} ${circ - len}"
        stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})"></circle>`;
      offset += len;
      legend += `<div class="legend-item">
        <span class="legend-dot" style="background:${c.color}"></span>
        <span>${c.name} · ${pct(p)}</span>
        <span class="amt">${money((income * p) / 100)}</span>
      </div>`;
    });
    return `<div class="donut-wrap">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#0f172a" stroke-width="26"></circle>
        ${segs}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#e2e8f0" font-size="13">Ingreso</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="#e2e8f0" font-size="15" font-weight="700">${esc(money(income))}</text>
      </svg>
      <div class="legend">${legend}</div>
    </div>`;
  }

  function investmentSummaryTable() {
    if (!state.investments.length) return `<p class="empty">Sin instrumentos registrados.</p>`;
    let rows = "";
    state.investments.forEach((i) => {
      const r = investmentReturns(i);
      rows += `<tr>
        <td>${esc(i.name)}</td>
        <td class="num">${money(i.amount)}</td>
        <td class="num">${pct(r.monthlyPct)}</td>
        <td class="num">${pct(r.annualPct)}</td>
      </tr>`;
    });
    return `<div class="table-scroll"><table>
      <thead><tr><th>Instrumento</th><th class="num">Capital</th><th class="num">Rend. mes</th><th class="num">Rend. año</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  /* ---------------------- PRESUPUESTO ----------------------- */
  function renderBudget() {
    const income = Number(state.income) || 0;
    const allocPct = totalAllocPct();
    const diff = 100 - allocPct;

    let rows = "";
    CATEGORIES.forEach((c) => {
      const p = Number(state.allocations[c.key]) || 0;
      const amt = (income * p) / 100;
      const within = p >= c.min - 0.001 && p <= c.max + 0.001;
      const minAmt = (income * c.min) / 100, maxAmt = (income * c.max) / 100;
      // barra con marca de rango (0–35% de escala visual)
      const scaleMax = 35;
      const fillW = Math.min(100, (p / scaleMax) * 100);
      const rangeLeft = (c.min / scaleMax) * 100;
      const rangeW = ((c.max - c.min) / scaleMax) * 100;
      rows += `<tr>
        <td><span class="legend-dot" style="display:inline-block;background:${c.color}"></span> ${c.name}</td>
        <td><div class="bar-track" style="width:140px">
            <div class="bar-range" style="left:${rangeLeft}%;width:${Math.max(rangeW, 1)}%"></div>
            <div class="bar-fill" style="width:${fillW}%;background:${within ? c.color : "#ef4444"}"></div>
          </div></td>
        <td class="num">${c.min}–${c.max}%</td>
        <td class="num"><input class="table-input alloc" data-key="${c.key}" type="number" step="0.5" min="0" value="${p}"></td>
        <td class="num">${money(amt)}</td>
        <td class="num tag">${money(minAmt)}–${money(maxAmt)}</td>
        <td class="num">${within ? '<span class="badge ok">OK</span>' : '<span class="badge bad">Fuera</span>'}</td>
      </tr>`;
    });

    let badge;
    if (Math.abs(diff) < 0.01) badge = `<span class="badge ok">Asignado 100% ✓</span>`;
    else if (diff > 0) badge = `<span class="badge warn">Falta por asignar ${pct(diff)}</span>`;
    else badge = `<span class="badge bad">Sobreasignado ${pct(-diff)}</span>`;

    $("#panel-budget").innerHTML = `
      <h1 class="section-title">Presupuesto</h1>
      <div class="card">
        <h2>Ingreso mensual</h2>
        <p class="sub">Base para calcular el reparto por categorías.</p>
        <div class="row">
          <div class="field" style="max-width:220px">
            <label>Ingreso mensual (${esc(state.currency)})</label>
            <input id="income-input" type="number" min="0" step="any" value="${income}">
          </div>
          <button id="reset-alloc" class="btn btn-ghost btn-sm">Restaurar % recomendados</button>
        </div>
      </div>
      <div class="card">
        <div class="flex-between"><h2>Reparto por categoría</h2>${badge}</div>
        <p class="sub">Ajusta el % de cada categoría. La barra muestra el rango recomendado (zona clara) y tu asignación.</p>
        <div class="table-scroll"><table>
          <thead><tr>
            <th>Categoría</th><th>Asignación vs rango</th><th class="num">Rango</th>
            <th class="num">Tu %</th><th class="num">Monto</th><th class="num">Rango (monto)</th><th class="num">Estado</th>
          </tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr>
            <th>Total</th><th></th><th></th>
            <th class="num">${pct(allocPct)}</th>
            <th class="num">${money((income * allocPct) / 100)}</th><th></th><th></th>
          </tr></tfoot>
        </table></div>
      </div>`;

    $("#income-input").addEventListener("change", (e) => {
      state.income = Math.max(0, Number(e.target.value) || 0);
      saveState(); renderBudget(); renderDashboard();
    });
    $("#reset-alloc").addEventListener("click", () => {
      CATEGORIES.forEach((c) => (state.allocations[c.key] = +((c.min + c.max) / 2).toFixed(2)));
      saveState(); renderBudget(); renderDashboard();
    });
    $$(".alloc").forEach((inp) => {
      inp.addEventListener("change", (e) => {
        state.allocations[e.target.dataset.key] = Math.max(0, Number(e.target.value) || 0);
        saveState(); renderBudget(); renderDashboard();
      });
    });
  }

  /* ---------------------- INVERSIONES ----------------------- */
  function renderInvestments() {
    const capOpts = CAP_OPTIONS.map((o) => `<option value="${o.key}">${o.label}</option>`).join("");

    let rows = "";
    state.investments.forEach((i) => {
      const r = investmentReturns(i);
      const capLabel = i.cap === "custom"
        ? `cada ${Number(i.customMonths) || 1} mes(es)`
        : (CAP_OPTIONS.find((o) => o.key === i.cap) || {}).label;
      rows += `<tr>
        <td>${esc(i.name)}</td>
        <td class="num">${money(i.amount)}</td>
        <td class="num">${pct(i.nominalAnnual)}</td>
        <td>${capLabel}</td>
        <td class="num">${pct(r.monthlyPct)}</td>
        <td class="num">${pct(r.annualPct)}</td>
        <td class="num green">+${money(r.monthlyGain)}</td>
        <td class="num green">+${money(r.annualGain)}</td>
        <td><button class="btn btn-danger-ghost btn-sm del-inv" data-id="${i.id}">✕</button></td>
      </tr>`;
    });
    const body = state.investments.length ? rows
      : `<tr><td colspan="9" class="empty">Aún no has agregado instrumentos.</td></tr>`;

    const totalInvested = state.investments.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const totMonthly = state.investments.reduce((s, i) => s + investmentReturns(i).monthlyGain, 0);
    const totAnnual = state.investments.reduce((s, i) => s + investmentReturns(i).annualGain, 0);

    $("#panel-investments").innerHTML = `
      <h1 class="section-title">Inversiones</h1>
      <div class="grid grid-3">
        <div class="stat"><div class="label">Capital invertido</div><div class="value">${money(totalInvested)}</div></div>
        <div class="stat"><div class="label">Rendimiento estimado / mes</div><div class="value green">+${money(totMonthly)}</div></div>
        <div class="stat"><div class="label">Rendimiento estimado / año</div><div class="value green">+${money(totAnnual)}</div></div>
      </div>
      <div class="card">
        <h2>Agregar instrumento</h2>
        <p class="sub">Indica la tasa nominal anual y la capitalización; se calcula el rendimiento efectivo mensual y anual (TEA).</p>
        <div class="row">
          <div class="field"><label>Nombre</label><input id="inv-name" type="text" placeholder="Ej. CETES, fondo, plazo fijo"></div>
          <div class="field"><label>Capital (${esc(state.currency)})</label><input id="inv-amount" type="number" min="0" step="any" placeholder="0"></div>
          <div class="field"><label>Tasa nominal anual (%)</label><input id="inv-rate" type="number" step="any" placeholder="0"></div>
          <div class="field"><label>Capitalización</label><select id="inv-cap">${capOpts}</select></div>
          <div class="field hidden" id="inv-custom-field"><label>Cada cuántos meses</label><input id="inv-custom" type="number" min="1" step="1" value="3"></div>
          <button id="add-inv" class="btn btn-primary" style="max-width:140px">Agregar</button>
        </div>
      </div>
      <div class="card">
        <h2>Mis instrumentos</h2>
        <div class="table-scroll"><table>
          <thead><tr>
            <th>Instrumento</th><th class="num">Capital</th><th class="num">Tasa nom.</th><th>Capitaliz.</th>
            <th class="num">Rend. efect. mes</th><th class="num">Rend. efect. año</th>
            <th class="num">Ganancia/mes</th><th class="num">Ganancia/año</th><th></th>
          </tr></thead>
          <tbody>${body}</tbody>
        </table></div>
      </div>`;

    $("#inv-cap").addEventListener("change", (e) => {
      $("#inv-custom-field").classList.toggle("hidden", e.target.value !== "custom");
    });
    $("#add-inv").addEventListener("click", () => {
      const name = $("#inv-name").value.trim();
      if (!name) return alert("Escribe el nombre del instrumento.");
      state.investments.push({
        id: uid(),
        name,
        amount: Math.max(0, Number($("#inv-amount").value) || 0),
        nominalAnnual: Number($("#inv-rate").value) || 0,
        cap: $("#inv-cap").value,
        customMonths: Math.max(1, Number($("#inv-custom").value) || 1),
      });
      saveState(); renderInvestments(); renderDashboard();
    });
    $$(".del-inv").forEach((b) => b.addEventListener("click", (e) => {
      state.investments = state.investments.filter((i) => i.id !== e.target.dataset.id);
      saveState(); renderInvestments(); renderDashboard();
    }));
  }

  /* ---------------------- PROVISIONES ----------------------- */
  function renderProvisions() {
    let rows = "";
    state.provisions.forEach((p) => {
      const times = Number(p.times) || 1;
      const annual = (Number(p.amount) || 0) * times;
      rows += `<tr>
        <td>${esc(p.name)}</td>
        <td class="num">${money(p.amount)}</td>
        <td class="num">${times}× al año</td>
        <td class="num">${money(annual)}</td>
        <td class="num amber">${money(annual / 12)}</td>
        <td><button class="btn btn-danger-ghost btn-sm del-prov" data-id="${p.id}">✕</button></td>
      </tr>`;
    });
    const body = state.provisions.length ? rows
      : `<tr><td colspan="6" class="empty">Agrega los gastos anuales que quieres provisionar (seguros, impuestos, regalos, vacaciones, suscripciones...).</td></tr>`;

    const annual = provisionsAnnual();
    const monthly = provisionsMonthly();

    $("#panel-provisions").innerHTML = `
      <h1 class="section-title">Provisiones</h1>
      <div class="grid grid-2">
        <div class="stat"><div class="label">Total anual a provisionar</div><div class="value">${money(annual)}</div></div>
        <div class="stat"><div class="label">A guardar cada mes</div><div class="value amber">${money(monthly)}</div>
          <div class="hint">Total anual ÷ 12</div></div>
      </div>
      <div class="card">
        <h2>Agregar provisión</h2>
        <p class="sub">Gastos que ocurren una o pocas veces al año. Se calcula cuánto guardar mensualmente para tenerlos cubiertos.</p>
        <div class="row">
          <div class="field"><label>Concepto</label><input id="prov-name" type="text" placeholder="Ej. Seguro del coche"></div>
          <div class="field"><label>Monto por evento (${esc(state.currency)})</label><input id="prov-amount" type="number" min="0" step="any" placeholder="0"></div>
          <div class="field"><label>Veces al año</label><input id="prov-times" type="number" min="1" step="1" value="1"></div>
          <button id="add-prov" class="btn btn-primary" style="max-width:140px">Agregar</button>
        </div>
      </div>
      <div class="card">
        <h2>Lista de provisiones</h2>
        <div class="table-scroll"><table>
          <thead><tr><th>Concepto</th><th class="num">Monto</th><th class="num">Frecuencia</th><th class="num">Anual</th><th class="num">Mensual</th><th></th></tr></thead>
          <tbody>${body}</tbody>
          <tfoot><tr><th>Total</th><th></th><th></th><th class="num">${money(annual)}</th><th class="num">${money(monthly)}</th><th></th></tr></tfoot>
        </table></div>
      </div>`;

    $("#add-prov").addEventListener("click", () => {
      const name = $("#prov-name").value.trim();
      if (!name) return alert("Escribe el concepto.");
      state.provisions.push({
        id: uid(),
        name,
        amount: Math.max(0, Number($("#prov-amount").value) || 0),
        times: Math.max(1, Number($("#prov-times").value) || 1),
      });
      saveState(); renderProvisions(); renderDashboard();
    });
    $$(".del-prov").forEach((b) => b.addEventListener("click", (e) => {
      state.provisions = state.provisions.filter((p) => p.id !== e.target.dataset.id);
      saveState(); renderProvisions(); renderDashboard();
    }));
  }

  /* ---------------------- MOVIMIENTOS ----------------------- */
  function renderMovements() {
    const bal = savingsBalance();
    const catOpts = `<option value="general">Ahorros generales</option>` +
      CATEGORIES.map((c) => `<option value="${c.key}">${c.name}</option>`).join("");

    // gasto acumulado por categoría (salidas)
    const spentByCat = {};
    state.transactions.filter((t) => t.type === "sub").forEach((t) => {
      spentByCat[t.category] = (spentByCat[t.category] || 0) + Number(t.amount);
    });
    const spentRows = Object.keys(spentByCat).length
      ? Object.entries(spentByCat).sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `<tr><td>${esc(catName(k))}</td><td class="num red">${money(v)}</td></tr>`).join("")
      : `<tr><td colspan="2" class="empty">Sin salidas registradas.</td></tr>`;

    const txRows = state.transactions.length
      ? [...state.transactions].reverse().map((t) => `<tr>
          <td>${t.date}</td>
          <td>${t.type === "add" ? "➕ Entrada" : "➖ Salida"}</td>
          <td>${esc(catName(t.category))}</td>
          <td>${esc(t.note || "")}</td>
          <td class="num ${t.type === "add" ? "green" : "red"}">${t.type === "add" ? "+" : "−"}${money(t.amount)}</td>
          <td><button class="btn btn-danger-ghost btn-sm del-tx" data-id="${t.id}">✕</button></td>
        </tr>`).join("")
      : `<tr><td colspan="6" class="empty">Sin movimientos.</td></tr>`;

    $("#panel-movements").innerHTML = `
      <h1 class="section-title">Movimientos y ahorros</h1>
      <div class="grid grid-2">
        <div class="stat"><div class="label">Ahorros disponibles</div><div class="value ${bal < 0 ? "red" : "green"}">${money(bal)}</div>
          <div class="hint">Saldo inicial ${money(state.savings)} + entradas − salidas</div></div>
        <div class="card" style="margin:0">
          <h2>Saldo inicial de ahorros</h2>
          <div class="row">
            <div class="field" style="max-width:220px"><label>Saldo base (${esc(state.currency)})</label>
              <input id="savings-base" type="number" step="any" value="${state.savings}"></div>
          </div>
        </div>
      </div>
      <div class="card">
        <h2>Registrar movimiento</h2>
        <p class="sub">Agrega dinero a tus ahorros o réstalo indicando de qué categoría sale.</p>
        <div class="row">
          <div class="field"><label>Tipo</label>
            <select id="tx-type"><option value="add">➕ Agregar dinero</option><option value="sub">➖ Sustraer dinero</option></select></div>
          <div class="field"><label>Monto (${esc(state.currency)})</label><input id="tx-amount" type="number" min="0" step="any" placeholder="0"></div>
          <div class="field"><label>Categoría</label><select id="tx-cat">${catOpts}</select></div>
          <div class="field"><label>Nota (opcional)</label><input id="tx-note" type="text" placeholder="Descripción"></div>
          <button id="add-tx" class="btn btn-primary" style="max-width:130px">Registrar</button>
        </div>
      </div>
      <div class="grid grid-2">
        <div class="card">
          <h2>Gasto por categoría</h2>
          <div class="table-scroll"><table>
            <thead><tr><th>Categoría</th><th class="num">Total salidas</th></tr></thead>
            <tbody>${spentRows}</tbody></table></div>
        </div>
        <div class="card">
          <h2>Historial</h2>
          <div class="table-scroll"><table>
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th>Nota</th><th class="num">Monto</th><th></th></tr></thead>
            <tbody>${txRows}</tbody></table></div>
        </div>
      </div>`;

    $("#savings-base").addEventListener("change", (e) => {
      state.savings = Number(e.target.value) || 0;
      saveState(); renderMovements(); renderDashboard();
    });
    $("#add-tx").addEventListener("click", () => {
      const amount = Math.max(0, Number($("#tx-amount").value) || 0);
      if (amount <= 0) return alert("Ingresa un monto mayor a 0.");
      const type = $("#tx-type").value;
      state.transactions.push({
        id: uid(),
        date: new Date().toISOString().slice(0, 10),
        type,
        amount,
        category: $("#tx-cat").value,
        note: $("#tx-note").value.trim(),
      });
      saveState(); renderMovements(); renderDashboard();
    });
    $$(".del-tx").forEach((b) => b.addEventListener("click", (e) => {
      if (!confirm("¿Eliminar este movimiento?")) return;
      state.transactions = state.transactions.filter((t) => t.id !== e.target.dataset.id);
      saveState(); renderMovements(); renderDashboard();
    }));
  }

  /* ------------------------ AJUSTES ------------------------- */
  function renderSettings() {
    $("#panel-settings").innerHTML = `
      <h1 class="section-title">Ajustes</h1>
      <div class="card">
        <h2>Moneda</h2>
        <div class="row">
          <div class="field" style="max-width:160px"><label>Símbolo</label>
            <input id="currency-input" type="text" maxlength="4" value="${esc(state.currency)}"></div>
        </div>
      </div>
      <div class="card">
        <h2>Datos</h2>
        <p class="sub">Tus datos se guardan en este navegador. Puedes exportarlos como copia de seguridad o importarlos en otro dispositivo.</p>
        <div class="inline-actions">
          <button id="export-data" class="btn btn-ghost btn-sm">⬇ Exportar copia</button>
          <label class="btn btn-ghost btn-sm" style="cursor:pointer">⬆ Importar copia
            <input id="import-data" type="file" accept="application/json" class="hidden"></label>
          <button id="wipe-data" class="btn btn-danger-ghost btn-sm">🗑 Borrar mis datos</button>
        </div>
      </div>
      <div class="card">
        <h2>Cuenta</h2>
        <p class="sub">Sesión iniciada como <b>${esc(currentUser)}</b>.</p>
        <div class="row">
          <div class="field"><label>Nueva contraseña</label><input id="new-pass" type="password" placeholder="Dejar vacío para no cambiar"></div>
          <button id="change-pass" class="btn btn-ghost btn-sm">Cambiar contraseña</button>
        </div>
      </div>`;

    $("#currency-input").addEventListener("change", (e) => {
      state.currency = (e.target.value || "$").trim() || "$";
      saveState(); renderAll();
    });
    $("#export-data").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `presupuesto-${currentUser}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    $("#import-data").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          state = { ...defaultState(), ...data };
          saveState(); renderAll();
          alert("Datos importados correctamente.");
        } catch { alert("Archivo no válido."); }
      };
      reader.readAsText(file);
    });
    $("#wipe-data").addEventListener("click", () => {
      if (!confirm("Esto borrará todos tus datos de presupuesto. ¿Continuar?")) return;
      state = defaultState();
      saveState(); renderAll();
    });
    $("#change-pass").addEventListener("click", async () => {
      const np = $("#new-pass").value;
      if (np.length < 3) return alert("La contraseña debe tener al menos 3 caracteres.");
      const users = loadUsers();
      const salt = uid() + uid();
      users[currentUser] = { salt, hash: await sha256(salt + np) };
      saveUsers(users);
      $("#new-pass").value = "";
      alert("Contraseña actualizada.");
    });
  }

  /* ------------------------- INIT --------------------------- */
  function init() {
    initAuthUI();
    initTabs();
    const sess = sessionStorage.getItem(SS_SESSION);
    if (sess && loadUsers()[sess]) {
      currentUser = sess;
      state = loadState(sess);
      showApp();
    } else {
      // si no hay usuarios aún, mostrar registro directamente
      if (Object.keys(loadUsers()).length === 0) {
        $("#login-form").classList.add("hidden");
        $("#register-form").classList.remove("hidden");
      }
      showAuth();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
