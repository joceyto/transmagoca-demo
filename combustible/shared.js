/* TRANSMAGOCA · Control de combustible · Capa de datos compartida
   Cada equipo guarda una copia local (funciona sin señal) y la sincroniza con Supabase.
   La app de campo y el panel de la oficina se avisan de los cambios en tiempo real. */
(function () {
  'use strict';
  const KEY = 'tmg_comb_v1', QKEY = 'tmg_comb_queue_v1', THEME_KEY = 'tmg_theme', NET_KEY = 'tmg_net_off', GPS_KEY = 'tmg_gps_real';

  const pad = n => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
  const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fmtTime = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDate = ts => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const fmtDateTime = ts => { const d = new Date(ts); return `${fmtDate(ts)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const fmtNum = (n, dec = 2) => Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const fmtUSD = n => '$\u00a0' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtVES = n => 'Bs.\u00a0' + fmtNum(n, 2);
  const fmtMoney = (cur, n) => cur === 'usd' ? fmtUSD(n) : fmtVES(n);
  const clone = o => JSON.parse(JSON.stringify(o));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function haversine(a, b) {
    const R = 6371, r = x => x * Math.PI / 180;
    const dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function jitter(p, km) {
    const rr = (km / 111) * Math.sqrt(Math.random()), t = Math.random() * 2 * Math.PI;
    return { lat: +(p.lat + rr * Math.cos(t)).toFixed(6), lng: +(p.lng + rr * Math.sin(t) / Math.cos(p.lat * Math.PI / 180)).toFixed(6) };
  }

  /* ---------- Iconos ---------- */
  const IC = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    fuel: '<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
    list: '<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    dollar: '<line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>'
  };
  const icon = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;

  /* ---------- Constantes del negocio ---------- */
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtIso = iso => iso ? iso.split('-').reverse().join('/') : '—';
  const ROLE = { chofer: 'Chofer / operador', supervisor: 'Supervisor de campo', analista: 'Analista / Operaciones', admin: 'Administrador' };
  const FUEL = { gasoil: 'Gasoil', gasolina: 'Gasolina' };
  const LEVELS = [{ v: 0, t: 'Vacío' }, { v: 0.25, t: '1/4' }, { v: 0.5, t: '1/2' }, { v: 0.75, t: '3/4' }, { v: 1, t: 'Lleno' }];
  const levelText = v => v == null ? '—' : (LEVELS.find(l => Math.abs(l.v - v) < 0.01) || { t: Math.round(v * 100) + '%' }).t;
  const fmtRead = (kind, n) => n == null || isNaN(n) ? '—' : kind === 'h' ? fmtNum(n, 1) + ' h' : fmtNum(n, 0) + ' km';
  const HSE_ITEMS = [
    { id: 'niveles', t: 'Niveles y fugas', d: 'Aceite, refrigerante, hidráulico. Sin fugas visibles.' },
    { id: 'frenos', t: 'Frenos y cauchos', d: 'Estado de frenos, presión y desgaste de cauchos.' },
    { id: 'luces', t: 'Luces y alarmas', d: 'Luces, alarma de retroceso y limpiaparabrisas.' },
    { id: 'carroceria', t: 'Carrocería y vidrios', d: 'Golpes, rayones, vidrios y retrovisores.' },
    { id: 'extintor', t: 'Extintor y kit de seguridad', d: 'Extintor vigente y kit de seguridad completo.' }
  ];

  /* ---------- Tasa BCV ---------- */
  // Tasa del día (o la última anterior conocida). Se guarda en cada registro al momento de hacerlo.
  function rateOn(db, day) {
    const r = db.rates || {};
    if (r[day]) return r[day].usd;
    const prev = Object.keys(r).filter(k => k <= day).sort().pop();
    return prev ? r[prev].usd : db.rate;
  }
  const rateInfo = (db, day) => (db.rates || {})[day] || null;
  // Trae la tasa oficial publicada por el BCV (vía bcv.today, que lee bcv.org.ve a diario)
  async function fetchRate(day) {
    const r = await fetch(`https://bcv.today/api/v1/history/${day}.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error('tasa ' + r.status);
    const j = await r.json();
    if (!(j.USD > 0)) throw new Error('tasa vacía');
    return { usd: +Number(j.USD).toFixed(4), eff: j.effective_date || day };
  }
  async function ensureRate(day) {
    day = day || dayKey(Date.now());
    if ((load().rates || {})[day]) return false;
    try {
      const t = await fetchRate(day), db = load();
      if ((db.rates || {})[day]) return false;
      (db.rates = db.rates || {})[day] = { usd: t.usd, eff: t.eff, src: 'bcv', ts: Date.now() };
      db.rate = t.usd; save(db); return true;
    } catch (e) { return false; }
  }

  /* ---------- Tanque de gasoil del proyecto ---------- */
  // Nivel según sistema: última medición con varilla + llenados − despachos
  function tankLevel(db, until) {
    const t = db.tank, lim = until || Infinity;
    let lv = t.baseLiters;
    db.records.forEach(r => {
      if (r.ts <= t.baseTs || r.ts > lim || r.status === 'rechazado') return;
      if (r.type === 'llenado') lv += r.liters;
      if (r.type === 'fuel' && r.dispatch === 'interna') lv -= r.liters;
    });
    return Math.round(lv * 10) / 10;
  }
  function tankStatus(db) {
    const lv = tankLevel(db), top = db.tank.top || db.tank.cap, pct = lv / top;
    const meds = db.records.filter(r => r.type === 'medicion').sort((a, b) => b.ts - a.ts), lastMed = meds[0] || null;
    const lastFill = db.records.filter(r => r.type === 'llenado').sort((a, b) => b.ts - a.ts)[0] || null;
    const medDays = lastMed ? (Date.now() - lastMed.ts) / 864e5 : Infinity;
    return { level: lv, top, room: Math.max(0, top - lv), pct, state: pct < 0.10 ? 'red' : pct < 0.25 ? 'amber' : 'ok', lastMed, lastFill, medDue: medDays > 7, short: !!(lastMed && lastMed.short) };
  }

  /* ---------- Bitácora, rendimiento, avisos ---------- */
  function log(db, by, text) { (db.audit = db.audit || []).push({ id: uid(), ts: Date.now(), by: by || '—', text }); if (db.audit.length > 200) db.audit.shift(); }
  function fuelPerf(u, r) {
    if (r.full === false) return null;
    const dist = r.reading - (u.lastFull != null ? u.lastFull : u.last), lit = (u.acc || 0) + r.liters;
    return (dist > 0 && lit > 0) ? (u.kind === 'km' ? dist / lit : lit / dist) : null;
  }
  function notify(db, userId, kind, msg, ts) {
    (db.notices[userId] = db.notices[userId] || []).push({ id: uid(), ts: ts || Date.now(), kind, msg, seen: false });
  }
  const unseen = (db, userId) => (db.notices[userId] || []).filter(n => !n.seen);
  const bal = (db, id) => db.balances[id] || (db.balances[id] = { bs: 0, pend: 0 });
  const usdOf = r => r.amount / (r.rate || 1);

  /* ---------- Datos base ---------- */
  function baseData() {
    return {
      version: 'c1',
      users: [
        { id: 'd1', user: 'jperez', pass: '1234', name: 'José Pérez', role: 'chofer', cedula: 'V-18.456.902', phone: '0414-812 3345', active: true },
        { id: 'd2', user: 'lrodriguez', pass: '1234', name: 'Luis Rodríguez', role: 'chofer', cedula: 'V-15.902.117', phone: '0424-305 7781', active: true },
        { id: 'd3', user: 'cmarcano', pass: '1234', name: 'Carlos Marcano', role: 'chofer', cedula: 'V-20.334.561', phone: '0416-598 2210', active: true },
        { id: 'f1', user: 'supervisor', pass: '1234', name: 'Ramón Villarroel', role: 'supervisor', cedula: 'V-14.551.208', phone: '0414-390 6672', active: true },
        { id: 's1', user: 'admin', pass: 'admin', name: 'María González', role: 'admin', cedula: 'V-12.776.430', phone: '0414-700 1122', active: true },
        { id: 's2', user: 'analista', pass: 'analista', name: 'Pedro Salazar', role: 'analista', cedula: 'V-17.220.845', phone: '0424-118 9034', active: true }
      ],
      units: [
        { id: 'U1', name: 'Camioneta Toyota Hilux', plate: 'A12BC3D', kind: 'km', fuel: 'gasolina', tank: 80, last: 151480, min: 6, max: 10, svc: 5000, lastSvc: 147600 },
        { id: 'U2', name: 'Chuto Mack Granite', plate: 'A45KM8P', kind: 'km', fuel: 'gasoil', tank: 400, last: 283200, min: 1.8, max: 3, svc: 10000, lastSvc: 273900 },
        { id: 'U3', name: 'Camión Vacuum International', plate: 'A77VC2T', kind: 'km', fuel: 'gasoil', tank: 300, last: 61240, min: 2, max: 3.5, svc: 8000, lastSvc: 55600 },
        { id: 'U4', name: 'Retroexcavadora CAT 416F', plate: 'MAQ-0416', kind: 'h', fuel: 'gasoil', tank: 160, last: 5194, min: 6, max: 10, svc: 250, lastSvc: 4950 },
        { id: 'U5', name: 'Toyota Land Cruiser', plate: 'A98LC5R', kind: 'km', fuel: 'gasolina', tank: 90, last: 98760, min: 5, max: 8, svc: 5000, lastSvc: 95000 }
      ],
      stations: [
        { id: 'E1', name: 'EDS Anaco Centro', lat: 9.4386, lng: -64.4728 },
        { id: 'E2', name: 'EDS El Tigre Av. Intercomunal', lat: 8.8869, lng: -64.2450 },
        { id: 'E3', name: 'EDS San Tomé', lat: 8.9496, lng: -64.1503 }
      ],
      base: { name: 'Oficina El Tigre', lat: 8.9050, lng: -64.2600 },
      tank: { name: 'Tanque de gasoil · patio del proyecto', lat: 9.4012, lng: -64.3851, cap: 20000, top: 19000, fuel: 'gasoil', priceBs: 0, priceUsd: 0, meter: 0, baseTs: 0, baseLiters: 0 },
      providers: [],
      notices: {},
      balances: { d1: { bs: 0, pend: 0 }, d2: { bs: 0, pend: 0 }, d3: { bs: 0, pend: 0 } },
      rate: 935.48,
      rates: {},
      priceRange: { min: 0.3, max: 0.9 },
      maxKmh: 90,
      audit: [],
      maint: [],
      records: [],
      shifts: {}
    };
  }

  /* ---------- Reglas antifraude ---------- */
  function impossibleHours(u, reading, ts, maxKmh) {
    if (!u.lastTs || !(reading > u.last)) return null;
    const diff = reading - u.last, el = (ts - u.lastTs) / 3600e3;
    if (u.kind === 'h') {
      if (diff <= el + 0.5) return null;
      return `Horas imposibles: el horómetro subió ${fmtNum(diff, 1)} h, pero desde la última lectura solo pasaron ${fmtNum(Math.max(el, 0), 1)} h de reloj`;
    }
    const v = maxKmh || 90, lim = Math.max(el, 0) * v + 20;
    if (diff <= lim) return null;
    return `Km imposibles: el odómetro subió ${fmtNum(diff, 0)} km, pero en ${fmtNum(Math.max(el, 0), 1)} h a ${v} km/h solo se pueden recorrer ${fmtNum(lim, 0)} km`;
  }
  // Unidades tomadas hoy por otros choferes y aún no entregadas
  function unitsInUse(db, except) {
    const m = {};
    Object.entries(db.shifts).forEach(([d, sh]) => { if (d !== except && sh && sh.unitId) { const us = db.users.find(x => x.id === d); m[sh.unitId] = us ? us.name : d; } });
    return m;
  }
  function maintStatus(u) {
    if (!u.svc) return null;
    const next = (u.lastSvc || 0) + u.svc, left = next - u.last, soonAt = u.kind === 'h' ? 25 : 500;
    return { next, left, state: left <= 0 ? 'over' : left <= soonAt ? 'soon' : 'ok' };
  }
  const avgPerf = u => (u.min + u.max) / 2;
  // Nivel con el que debería entregar: nivel al tomar + cargas − consumo estimado por lo recorrido
  function expectedLevel(db, u, toma, reading, until) {
    if (!toma || toma.level == null || !(u.tank > 0)) return null;
    const loads = db.records.filter(r => r.type === 'fuel' && r.unitId === u.id && r.ts > toma.ts && r.ts <= until && r.status !== 'rechazado').reduce((t, r) => t + r.liters, 0);
    const dist = Math.max(0, reading - (toma.reading != null ? toma.reading : reading));
    const used = u.kind === 'h' ? dist * avgPerf(u) : dist / avgPerf(u);
    const lit = toma.level * u.tank + loads - used;
    return Math.max(0, Math.min(1, lit / u.tank));
  }
  function computeAlerts(db, r) {
    const a = [], u = db.units.find(x => x.id === r.unitId), sh = db.shifts[r.driverId];
    const actor = db.users.find(x => x.id === r.driverId) || {};
    if (r.type === 'fuel' && u) {
      if (actor.role === 'chofer' && !(sh && sh.day === dayKey(r.ts) && sh.unitId === r.unitId))
        a.push({ code: 'toma', msg: 'Carga registrada sin toma de la unidad en el turno de hoy' });
      const perf = fuelPerf(u, r);
      if (perf != null && (perf < u.min || perf > u.max)) a.push({ code: 'perf', msg: `Rendimiento anómalo: ${fmtNum(perf)} ${u.kind === 'km' ? 'km/L' : 'L/h'} (esperado ${fmtNum(u.min, 1)}–${fmtNum(u.max, 1)})` });
      if (r.liters > u.tank) a.push({ code: 'tank', msg: `Carga de ${fmtNum(r.liters, 0)} L supera la capacidad del tanque (${u.tank} L)` });
      const imp = impossibleHours(u, r.reading, r.ts, db.maxKmh); if (imp) a.push({ code: 'hours', msg: imp });
      if (r.dispatch === 'externa') {
        const ppl = usdOf(r) / r.liters;
        if (r.liters > 0 && (ppl < db.priceRange.min || ppl > db.priceRange.max)) a.push({ code: 'price', msg: `Precio por litro fuera de rango: ${fmtVES(r.amount / r.liters)}/L equivale a ${fmtUSD(ppl)}/L (esperado ${fmtUSD(db.priceRange.min)}–${fmtUSD(db.priceRange.max)})` });
        const b = db.balances[r.driverId];
        if (b && r.amount > b.bs + 0.001) a.push({ code: 'reemb', msg: `Pagó más de lo que tenía asignado: la empresa le debe ${fmtVES(r.amount - Math.max(b.bs, 0))}` });
        if (r.noInvoice) a.push({ code: 'nofact', msg: 'Carga sin factura: revisar la foto del soporte' });
      } else {
        const m = db.tank.meter;
        if (m && r.meterStart != null && Math.abs(r.meterStart - m) > 1) a.push({ code: 'meter', msg: r.meterStart > m ? `El contador arrancó en ${fmtNum(r.meterStart, 0)}, pero el último despacho terminó en ${fmtNum(m, 0)}: ${fmtNum(r.meterStart - m, 0)} L salieron del tanque sin registrar` : `El contador arrancó en ${fmtNum(r.meterStart, 0)}, por debajo del último registrado (${fmtNum(m, 0)}): revisar la lectura` });
        if (r.approved != null && r.liters > r.approved * 1.02 + 2) a.push({ code: 'over', msg: `Despachó ${fmtNum(r.liters, 0)} L, más de los ${fmtNum(r.approved, 0)} L aprobados por el supervisor` });
        const lv = tankLevel(db, r.ts); if (r.liters > lv) a.push({ code: 'tanklow', msg: `El despacho (${fmtNum(r.liters, 0)} L) supera lo que el sistema tiene en el tanque (${fmtNum(lv, 0)} L)` });
      }
    }
    if (r.type === 'toma' && u) {
      const p = u.park;
      if (p && r.level != null && p.level != null) {
        const d = r.level - p.level, who = (db.users.find(x => x.id === p.driverId) || {}).name || 'el chofer anterior';
        const loaded = db.records.some(x => x.type === 'fuel' && x.unitId === u.id && x.ts > p.ts && x.ts < r.ts && x.status !== 'rechazado');
        if (d <= -0.25) a.push({ code: 'drop', msg: `Bajó el combustible con la unidad parada: ${who} la entregó con ${levelText(p.level)} y ahora tiene ${levelText(r.level)} (≈ ${fmtNum(-d * u.tank, 0)} L)` });
        if (d >= 0.25 && !loaded) a.push({ code: 'rise', msg: `Subió el combustible sin carga registrada: de ${levelText(p.level)} a ${levelText(r.level)}` });
      }
      if (p && r.reading != null && r.reading - p.reading > (u.kind === 'h' ? 0.3 : 3)) a.push({ code: 'moved', msg: `${u.kind === 'h' ? 'Subieron las horas' : 'Subió el kilometraje'} con la unidad parada: de ${fmtRead(u.kind, p.reading)} a ${fmtRead(u.kind, r.reading)}. Posible uso fuera de turno.` });
      if (r.agree === false) a.push({ code: 'disagree', msg: 'No coincide con la entrega anterior: ' + (r.disagreeNote || 'sin detalle') });
      if (r.fails && r.fails.length) a.push({ code: 'hsefail', msg: 'Inspección con fallas: ' + r.fails.join(', ') });
      if (sh && sh.unitId && sh.day !== dayKey(r.ts)) a.push({ code: 'noentrega', msg: `No entregó la unidad el ${fmtDate(sh.ts)}: no hay lectura ni nivel de cierre de ese turno` });
      const other = unitsInUse(db, r.driverId)[r.unitId];
      if (other) a.push({ code: 'conflict', msg: `Tomó una unidad que ya tenía ${other} (registro hecho sin señal)` });
    }
    if (r.type === 'entrega' && u) {
      const imp = impossibleHours(u, r.reading, r.ts, db.maxKmh); if (imp) a.push({ code: 'hours', msg: imp });
      const toma = sh && sh.tomaId && db.records.find(x => x.id === sh.tomaId);
      const exp = expectedLevel(db, u, toma, r.reading, r.ts);
      if (exp != null && r.level != null) { r.expLevel = +exp.toFixed(2); if (r.level < exp - 0.25) a.push({ code: 'low', msg: `Entregó con menos combustible del esperado: reportó ${levelText(r.level)}, y por lo cargado y recorrido debía tener cerca de ${Math.round(exp * 100)}% (≈ ${fmtNum((exp - r.level) * u.tank, 0)} L de diferencia)` }); }
      if (r.estado === 'novedad') a.push({ code: 'novedad', msg: 'Entregó la unidad con novedad: ' + (r.obs || '') });
    }
    if (r.type === 'llenado') {
      const lv = tankLevel(db, r.ts), top = db.tank.top || db.tank.cap;
      if (lv + r.liters > top + 1) a.push({ code: 'top', msg: `El llenado deja el tanque en ${fmtNum(lv + r.liters, 0)} L, por encima del tope (${fmtNum(top, 0)} L)` });
      if (r.varBefore != null && r.varAfter != null) {
        const got = r.varAfter - r.varBefore, tol = Math.max(50, r.liters * 0.02);
        if (got < r.liters - tol) a.push({ code: 'shortfill', msg: `La varilla muestra ${fmtNum(got, 0)} L recibidos, pero la guía dice ${fmtNum(r.liters, 0)} L: faltan ${fmtNum(r.liters - got, 0)} L` });
      }
    }
    if (r.type === 'medicion') {
      r.expected = tankLevel(db, r.ts); r.diff = +(r.liters - r.expected).toFixed(1);
      r.short = r.diff < -Math.max(50, db.tank.cap * 0.005);
      if (r.short) a.push({ code: 'tankshort', msg: `Faltante en el tanque: la varilla marca ${fmtNum(r.liters, 0)} L y el sistema esperaba ${fmtNum(r.expected, 0)} L (faltan ${fmtNum(-r.diff, 0)} L)` });
    }
    if (r.type === 'intento') a.push({ code: 'block', msg: r.reason });
    if (r.gpsDenied) a.push({ code: 'gps', msg: 'Registro sin GPS real: el teléfono no dio la ubicación' });
    return a;
  }
  const readingUpd = (u, r) => { r.prevReading = u.last; r.kind = u.kind; if (r.reading > u.last) { u.last = r.reading; u.lastTs = r.ts; } };

  function applyRecord(db, r) {
    if (r.rate == null) r.rate = rateOn(db, dayKey(r.ts));
    if (!r.alerts) r.alerts = computeAlerts(db, r);
    const u = db.units.find(x => x.id === r.unitId), b = r.driverId && db.balances[r.driverId];
    if (r.type === 'fuel' && u) {
      r.fuel = u.fuel;
      const pf = fuelPerf(u, r); r.perf = pf != null ? +pf.toFixed(2) : null;
      if (r.full === false) u.acc = +((u.acc || 0) + r.liters).toFixed(1);
      else { r.perfFrom = u.lastFull != null ? u.lastFull : u.last; r.perfLiters = +((u.acc || 0) + r.liters).toFixed(1); u.lastFull = r.reading; u.acc = 0; }
      readingUpd(u, r);
      if (r.dispatch === 'externa' && b) b.bs = +(b.bs - r.amount).toFixed(2);
      if (r.dispatch === 'interna') {
        r.costBs = +(r.liters * (db.tank.priceBs || 0)).toFixed(2); r.costUsd = +(r.liters * (db.tank.priceUsd || 0)).toFixed(2);
        if (r.meterEnd != null) db.tank.meter = r.meterEnd;
        const q = r.requestId && db.records.find(x => x.id === r.requestId); if (q) { q.status = 'despachada'; q.fuelId = r.id; }
      }
    }
    if (r.type === 'toma' && u) {
      r.prev = u.park ? { ...u.park } : null;
      readingUpd(u, r); u.park = null;
      db.shifts[r.driverId] = { day: dayKey(r.ts), ts: r.ts, unitId: r.unitId, tomaId: r.id };
    }
    if (r.type === 'entrega' && u) {
      readingUpd(u, r);
      u.park = { ts: r.ts, level: r.level, reading: r.reading, driverId: r.driverId, recId: r.id };
      const sh = db.shifts[r.driverId]; if (sh) { sh.unitId = null; sh.doneTs = r.ts; }
    }
    if (r.type === 'asignacion' && b) { b.bs = +(b.bs + r.amount).toFixed(2); b.pend = +(b.pend - (r.planned - r.amount)).toFixed(2); }
    if (r.type === 'devolucion' && b) r.expected = +b.bs.toFixed(2);
    if (r.type === 'llenado') {
      const lv = Math.max(0, tankLevel(db, r.ts)), t = db.tank, costL = r.liters > 0 ? r.costBs / r.liters : 0;
      r.costUsd = +(r.costBs / (r.rate || 1)).toFixed(2);
      t.priceBs = +(((lv * (t.priceBs || costL)) + r.costBs) / (lv + r.liters)).toFixed(4);
      t.priceUsd = +(((lv * (t.priceUsd || costL / (r.rate || 1))) + r.costUsd) / (lv + r.liters)).toFixed(4);
      if (r.provider && !db.providers.includes(r.provider)) db.providers.push(r.provider);
    }
    if (r.type === 'medicion') { db.tank.baseTs = r.ts; db.tank.baseLiters = r.liters; }
    db.records.push(r);
    return r;
  }
  // Confirmación de devolución en oficina: lo que falte pasa como deuda; si pagó de más, la empresa le debe
  function confirmReturn(db, recId, received, by) {
    const r = db.records.find(x => x.id === recId); if (!r) return null;
    // Se cierra lo que tenía al declarar la devolución; lo asignado después (otro día) sigue en sus manos
    const b = bal(db, r.driverId), exp = +(r.expected != null ? r.expected : b.bs).toFixed(2), diff = +(exp - received).toFixed(2);
    b.pend = +(b.pend + diff).toFixed(2); b.bs = +(b.bs - exp).toFixed(2);
    r.status = 'confirmada'; r.conf = { ts: Date.now(), by, expected: exp, received, diff };
    if (diff > 0.004) r.alerts = (r.alerts || []).concat({ code: 'faltante', msg: `Devolvió ${fmtVES(received)} de ${fmtVES(exp)}: faltan ${fmtVES(diff)}, quedan como deuda para la próxima asignación` });
    notify(db, r.driverId, 'devolucion', diff > 0.004 ? `La oficina recibió ${fmtVES(received)}. Faltan ${fmtVES(diff)}: se descuentan de tu próxima asignación.` : diff < -0.004 ? `La oficina recibió ${fmtVES(received)}. La empresa te debe ${fmtVES(-diff)}: se suma a tu próxima asignación.` : `La oficina confirmó tu devolución de ${fmtVES(received)}. Día cerrado sin diferencias.`);
    return r;
  }
  function rejectRecord(db, r, by) {
    const b = db.balances[r.driverId];
    if (r.status !== 'rechazado' && b && r.type === 'fuel' && r.dispatch === 'externa') b.bs = +(b.bs + r.amount).toFixed(2);
    r.status = 'rechazado'; r.reviewedAt = Date.now(); r.reviewedBy = by || 'Oficina';
  }
  // Km u horas recorridos que suma cada registro con lectura (toma, carga, entrega)
  const distOf = r => (r.prevReading != null && r.reading > r.prevReading && r.status !== 'rechazado') ? r.reading - r.prevReading : 0;

  /* ---------- Datos de ejemplo ---------- */
  function seed() {
    const db = baseData();
    const now = Date.now(), H = 3600e3, D = 24 * H;
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); const T0 = d0.getTime();
    const names = { d1: 'José Pérez', d2: 'Luis Rodríguez', d3: 'Carlos Marcano', f1: 'Ramón Villarroel' };
    const recs = []; let inv = 48210, meter = 0;
    // Tasas BCV de los últimos 35 días
    for (let i = 35; i >= 0; i--) { const t = new Date(T0 - i * D); db.rates[isoDay(t)] = { usd: +(880 + (35 - i) * 1.6 + (i % 3) * 0.4).toFixed(2), src: 'bcv', ts: t.getTime() }; }
    db.rate = db.rates[isoDay(d0)].usd;
    const rd = {}; db.units.forEach(u => { rd[u.id] = u.last; u.lastTs = T0 - 33 * D; u.lastFull = u.last; u.acc = 0; });
    const L = (p, km) => jitter(p, km), st = id => db.stations.find(s => s.id === id);
    const tab = (u, v, label, ts, l) => ({ demo: 'tablero', kind: u.kind, value: fmtRead(u.kind, v), label, ts, lat: l.lat, lng: l.lng });
    const checks = () => Object.fromEntries(HSE_ITEMS.map(i => [i.id, 'ok']));
    recs.push({ id: uid(), type: 'medicion', status: 'registrado', driverId: 'f1', ts: T0 - 32 * D, liters: 2400, ...L(db.tank, 0.02), gpsSim: true });
    recs.push({ id: uid(), type: 'llenado', status: 'registrado', driverId: 'f1', ts: T0 - 31 * D + 9 * H, liters: 14000, costBs: Math.round(14000 * 0.5 * 882), provider: 'Transporte Guaraguao C.A.', guia: 'GD-004512', varBefore: 2400, varAfter: 16380, ...L(db.tank, 0.02), gpsSim: true,
      photo: { demo: 'recibo', head: 'GUÍA DE DESPACHO', title: 'Gasoil 14.000 L', amount: 'GD-004512', label: 'Guía de despacho · Cisterna', ts: T0 - 31 * D + 9 * H, lat: db.tank.lat, lng: db.tank.lng } });
    const plan = { d1: { unit: 'U1', amt: 40000, k: [120, 190] }, d2: { unit: 'U2', amt: 120000, k: [160, 240] }, d3: { unit: 'U4', amt: 0, k: [6, 9] } };
    for (let day = 30; day >= 0; day--) {
      const t0 = T0 - day * D; if (day > 0 && new Date(t0).getDay() === 0) continue;
      const today = day === 0, rate = db.rates[isoDay(new Date(t0))].usd;
      Object.entries(plan).forEach(([did, p]) => {
        if (today && did === 'd3') return;
        const u = db.units.find(x => x.id === p.unit);
        if (p.amt) recs.push({ id: uid(), type: 'asignacion', status: 'aplicado', driverId: did, ts: t0 + 5.8 * H, planned: p.amt, amount: p.amt, ref: 'Banesco · Ref. ' + (58210000 + day * 13 + did.charCodeAt(1)), by: 'María González' });
        const s0 = rd[u.id] + (did === 'd2' && day === 2 ? 35 : 0), ta = t0 + 6.2 * H + (did === 'd2' ? 0.2 * H : did === 'd3' ? 0.4 * H : 0);
        recs.push({ id: uid(), type: 'toma', status: 'firmado', driverId: did, unitId: u.id, ts: ta, reading: s0, level: 1, _drop: did === 'd1' && day === 5, agree: true, checks: checks(), obs: {}, fails: [], ...L(db.base, 0.1), gpsSim: true,
          photo: tab(u, s0, 'Toma · ' + u.name, ta, db.base), signature: { demo: 'firma', name: names[did] } });
        const dist = u.kind === 'h' ? p.k[0] + ((day * 7) % 30) / 10 : p.k[0] + ((day * 37) % (p.k[1] - p.k[0]));
        const mid = +(s0 + dist * 0.55).toFixed(u.kind === 'h' ? 1 : 0), tf = t0 + (u.kind === 'h' ? 10.5 : 11) * H;
        if (u.fuel === 'gasolina' || (did === 'd2' && day % 2 === 0 && !today)) {
          const lit = Math.round(u.fuel === 'gasolina' ? dist * 0.55 / avgPerf(u) + 18 : dist / avgPerf(u) * 1.6), amount = Math.round(lit * 0.5 * rate), l = L(st(u.fuel === 'gasolina' ? 'E1' : 'E2'), 0.1);
          recs.push({ id: uid(), type: 'fuel', status: today ? 'pendiente' : 'aprobado', dispatch: 'externa', driverId: did, unitId: u.id, ts: tf, reading: mid, liters: lit, amount, full: true, invoice: 'F-' + (inv += 37), ...l, gpsSim: true,
            photos: { tablero: tab(u, mid, 'Odómetro · ' + u.name, tf, l), factura: { demo: 'surtidor', fuel: u.fuel, liters: lit, amount: fmtVES(amount), label: 'Surtidor / Factura', ts: tf, lat: l.lat, lng: l.lng } } });
        } else if (!(today && did === 'd2')) {
          const lit = Math.round(u.kind === 'h' ? dist * 0.55 * avgPerf(u) + 25 : dist / avgPerf(u) * 1.3), l = L(db.tank, 0.03), qid = uid();
          recs.push({ id: qid, type: 'solicitud', status: 'aprobada', driverId: did, unitId: u.id, ts: tf - 0.5 * H, liters: lit, approved: lit, decidedBy: 'Ramón Villarroel', decidedAt: tf - 0.4 * H });
          recs.push({ id: uid(), type: 'fuel', status: today ? 'pendiente' : 'aprobado', dispatch: 'interna', driverId: did, unitId: u.id, ts: tf, reading: mid, liters: lit, full: true, requestId: qid, approved: lit, meterStart: meter, meterEnd: meter + lit, ...l, gpsSim: true,
            _skip: did === 'd3' && day === 6, photos: { tablero: tab(u, mid, (u.kind === 'h' ? 'Horómetro · ' : 'Odómetro · ') + u.name, tf, l), contador: { demo: 'surtidor', fuel: 'gasoil', liters: lit, amount: 'Contador ' + fmtNum(meter + lit, 0), label: 'Contador del tanque', ts: tf, lat: l.lat, lng: l.lng } } });
          meter += lit;
        }
        rd[u.id] = mid;
        if (today) return;
        const end = +(s0 + dist).toFixed(u.kind === 'h' ? 1 : 0), te = t0 + 17 * H, nov = did === 'd2' && day === 4;
        recs.push({ id: uid(), type: 'entrega', status: nov ? 'pendiente' : 'entregada', driverId: did, unitId: u.id, ts: te, reading: end, level: 0.5, _low: did === 'd1' && day === 9, estado: nov ? 'novedad' : 'ok', obs: nov ? 'Caucho trasero derecho con corte lateral' : '', ...L(db.base, 0.05), gpsSim: true,
          photo: tab(u, end, 'Entrega · ' + u.name, te, db.base), signature: { demo: 'firma', name: names[did] } });
        rd[u.id] = end;
        if (p.amt) {
          recs.push({ id: uid(), type: 'devolucion', status: 'por_confirmar', driverId: did, ts: te + 0.3 * H, amount: 0, ref: 'Pago Móvil · Ref. ' + (7700000 + day * 7 + did.charCodeAt(1)), ...L(db.base, 0.05), gpsSim: true, _back: did === 'd1' && day === 3 ? 2500 : 0, _confirm: !(did === 'd2' && day === 1) });
        }
      });
    }
    recs.push({ id: uid(), type: 'llenado', status: 'registrado', driverId: 'f1', ts: T0 - 12 * D + 14 * H, liters: 4000, costBs: Math.round(4000 * 0.52 * 917), provider: 'Distribuidora El Furrial C.A.', guia: 'GD-004731', _var: true, ...L(db.tank, 0.02), gpsSim: true,
      photo: { demo: 'recibo', head: 'GUÍA DE DESPACHO', title: 'Gasoil 4.000 L', amount: 'GD-004731', label: 'Guía de despacho · Cisterna', ts: T0 - 12 * D + 14 * H, lat: db.tank.lat, lng: db.tank.lng } });
    recs.push({ id: uid(), type: 'medicion', status: 'registrado', driverId: 'f1', ts: T0 - 3 * D + 16 * H, liters: 0, ...L(db.tank, 0.02), gpsSim: true, _short: 280 });
    recs.push({ id: uid(), type: 'solicitud', status: 'pendiente', driverId: 'd2', unitId: 'U2', ts: now - Math.min(0.4 * H, (now - T0) / 3), liters: 180 });
    // Se ajustan al aplicar en orden para que litros, niveles, contador y dinero cuadren entre sí
    const q4 = v => Math.max(0, Math.min(1, Math.round(v * 4) / 4));
    recs.sort((a, b) => a.ts - b.ts).forEach(r => {
      const conf = r._confirm; delete r._confirm;
      const u = db.units.find(x => x.id === r.unitId);
      if (r._var) { r.varBefore = Math.round(tankLevel(db, r.ts)); r.varAfter = r.varBefore + r.liters - 20; delete r._var; }
      if (r._short != null) { r.liters = Math.round(tankLevel(db, r.ts) - r._short); delete r._short; }
      if (r.type === 'asignacion') { const bb = bal(db, r.driverId); r.pendApplied = bb.pend; r.amount = Math.max(0, +(r.planned - bb.pend).toFixed(2)); }
      if (r.type === 'fuel' && u) {
        const d = r.reading - (u.lastFull != null ? u.lastFull : u.last);
        r.liters = Math.max(10, Math.round(u.kind === 'h' ? d * avgPerf(u) : d / avgPerf(u)));
        if (r.dispatch === 'externa') { r.amount = Math.round(r.liters * 0.5 * rateOn(db, dayKey(r.ts))); r.photos.factura.liters = r.liters; r.photos.factura.amount = fmtVES(r.amount); }
        else { r.meterStart = db.tank.meter + (r._skip ? 60 : 0); r.meterEnd = r.meterStart + r.liters; delete r._skip; r.photos.contador.liters = r.liters; r.photos.contador.amount = 'Contador ' + fmtNum(r.meterEnd, 0); const q = db.records.find(x => x.id === r.requestId); if (q) { q.liters = q.approved = r.approved = r.liters; } }
      }
      if (r.type === 'toma' && u) { if (u.park) r.level = r._drop ? Math.max(0, u.park.level - 0.5) : u.park.level; delete r._drop; }
      if (r.type === 'entrega' && u) { const sh = db.shifts[r.driverId], tm = sh && db.records.find(x => x.id === sh.tomaId), e = expectedLevel(db, u, tm, r.reading, r.ts); if (e != null) r.level = r._low ? Math.max(0, q4(e) - 0.5) : q4(e); delete r._low; }
      if (r.type === 'devolucion') { r.amount = Math.max(0, +(bal(db, r.driverId).bs - r._back).toFixed(2)); delete r._back; }
      applyRecord(db, r);
      if (r.type === 'devolucion' && conf) confirmReturn(db, r.id, r.amount, 'María González');
    });
    db.notices = {};
    notify(db, 'd1', 'devolucion', 'La oficina recibió tu devolución. Faltan Bs. 2.500,00: se descuentan de tu próxima asignación.', T0 - 3 * D + 18 * H);
    db.maint.push({ id: uid(), unitId: 'U5', ts: T0 - 40 * D, reading: 95000, by: 'María González', note: 'Cambio de aceite y filtros' });
    // Estado del mantenimiento para la demostración: uno próximo, uno vencido, el resto al día
    const svcLeft = { U1: 320, U2: 4200, U3: 3100, U4: -6, U5: 1240 };
    db.units.forEach(u => { u.lastSvc = +(u.last - u.svc + svcLeft[u.id]).toFixed(1); });
    db.units.find(u => u.id === 'U5').park = { ts: T0 - 9 * D + 17 * H, level: 0.75, reading: 98760, driverId: 'd1' };
    log(db, 'María González', 'Cargó los datos iniciales del tanque del proyecto');
    return db;
  }

  /* ---------- Almacenamiento ---------- */
  // Copia local en el equipo (funciona sin señal) + copia central en Supabase cuando está configurada
  function load() {
    try { const s = localStorage.getItem(KEY); if (s) { const d = JSON.parse(s); if (d && d.version === 'c1') return d; } } catch (e) { }
    const d = seed(); saveLocal(d); return d;
  }
  function saveLocal(db) {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch (e) { console.warn('Almacenamiento lleno', e); return false; }
  }
  function save(db) {
    if (!saveLocal(db)) return false;
    if (CLOUD) { localStorage.setItem(DIRTY_KEY, '1'); schedulePush(); }
    return true;
  }
  function reset() {
    localStorage.removeItem(KEY); localStorage.removeItem(QKEY);
    const d = seed(); saveLocal(d);
    if (CLOUD) forceCloud(d);
    return d;
  }

  /* ---------- Nube (Supabase) ---------- */
  const SB_URL = 'https://jqhncvdvwyoiabihwwbd.supabase.co', SB_KEY = 'sb_publishable_bXuSa2w4OFSXBSWzimx6ww_NR8PnP9e';
  const CLOUD = !!(SB_URL && SB_KEY);
  const BASE_KEY = 'tmg_comb_base_v1', REV_KEY = 'tmg_comb_rev_v1', DIRTY_KEY = 'tmg_comb_dirty_v1', ROW = 'combustible', BUCKET = 'fotos';
  let pushing = false, pushTimer = null, cloudState = CLOUD ? 'conectando' : 'local', readyFn;
  const ready = new Promise(r => { readyFn = r; });
  if (!CLOUD) readyFn();
  const sbHead = extra => Object.assign({ apikey: SB_KEY }, SB_KEY.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + SB_KEY }, extra || {});
  const sbRest = (q, opt) => fetch(SB_URL + '/rest/v1/state' + q, Object.assign({ cache: 'no-store' }, opt, { headers: sbHead(Object.assign({ 'Content-Type': 'application/json' }, (opt || {}).headers)) }))
    .then(async r => { if (!r.ok) throw new Error('nube ' + r.status); const t = await r.text(); return t ? JSON.parse(t) : null; });
  const getRev = () => +(localStorage.getItem(REV_KEY) || 0);
  const getBase = () => { try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null'); } catch (e) { return null; } };
  function setSynced(data, rev) {
    try { localStorage.setItem(BASE_KEY, JSON.stringify(data)); } catch (e) { }
    localStorage.setItem(REV_KEY, String(rev));
  }
  function setCloudState(st) {
    if (st === cloudState) return;
    cloudState = st; window.dispatchEvent(new CustomEvent('tmg:cloud', { detail: st }));
  }
  // Avisa a las pantallas abiertas que llegaron datos nuevos (mismo aviso que entre pestañas)
  function announce() { try { window.dispatchEvent(new StorageEvent('storage', { key: KEY })); } catch (e) { } }

  // Unión de cambios: lo que cambió aquí + lo que cambió en la nube desde la última sincronización
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function deq(a, b) {
    if (a === b) return true;
    if (typeof a !== typeof b || !a || !b || typeof a !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deq(x, b[i]));
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => k in b && deq(a[k], b[k]));
  }
  const idArr = a => Array.isArray(a) && a.length > 0 && a.every(x => isObj(x) && x.id != null);
  function merge3(b, l, r, path) {
    if (deq(l, b)) return clone(r);
    if (deq(r, b)) return clone(l);
    if (deq(l, r)) return clone(l);
    if (typeof l === 'number' && typeof r === 'number' && typeof b === 'number' && path.indexOf('.balances.') === 0) return +(r + (l - b)).toFixed(2);
    if (Array.isArray(l) && Array.isArray(r)) {
      if ((idArr(l) || !l.length) && (idArr(r) || !r.length) && (b == null || idArr(b) || (Array.isArray(b) && !b.length))) {
        const B = new Map((b || []).map(x => [x.id, x])), L = new Map(l.map(x => [x.id, x])), R = new Map(r.map(x => [x.id, x])), out = [];
        r.forEach(x => {
          if (L.has(x.id)) out.push(merge3(B.get(x.id), L.get(x.id), x, path + '[]'));
          else if (!B.has(x.id) || !deq(x, B.get(x.id))) out.push(clone(x));
        });
        l.forEach(x => {
          if (R.has(x.id)) return;
          if (!B.has(x.id) || !deq(x, B.get(x.id))) out.push(clone(x));
        });
        return out;
      }
      return clone(l);
    }
    if (isObj(l) && isObj(r)) {
      const bo = isObj(b) ? b : {}, out = {};
      new Set([...Object.keys(r), ...Object.keys(l)]).forEach(k => {
        const inB = k in bo, inL = k in l, inR = k in r;
        if (!inL) { if (!(inB && deq(r[k], bo[k]))) out[k] = clone(r[k]); return; }
        if (!inR) { if (!(inB && deq(l[k], bo[k]))) out[k] = clone(l[k]); return; }
        out[k] = merge3(inB ? bo[k] : undefined, l[k], r[k], path + '.' + k);
      });
      return out;
    }
    return clone(l);
  }

  // Las fotos se suben al almacenamiento de archivos y en los datos queda solo su enlace
  async function uploadPhotos(db) {
    const found = [];
    (function walk(o) {
      if (!o || typeof o !== 'object') return;
      for (const k in o) {
        const v = o[k];
        if (typeof v === 'string' && v.length > 1500 && v.indexOf('data:image/') === 0) found.push([o, k, v]);
        else if (v && typeof v === 'object') walk(v);
      }
    })(db);
    let n = 0;
    for (const [o, k, v] of found) {
      const mime = v.slice(5, v.indexOf(';')), name = uid() + (mime === 'image/png' ? '.png' : '.jpg');
      const blob = await (await fetch(v)).blob();
      const res = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${name}`, { method: 'POST', headers: sbHead({ 'Content-Type': mime }), body: blob });
      if (!res.ok && res.status !== 409) throw new Error('foto ' + res.status);
      o[k] = `${SB_URL}/storage/v1/object/public/${BUCKET}/${name}`; n++;
    }
    return n;
  }

  function schedulePush() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 250); }
  async function push() {
    if (!CLOUD || pushing || !isOnline() || localStorage.getItem(DIRTY_KEY) !== '1') return;
    pushing = true; setCloudState('guardando');
    try {
      for (let i = 0; i < 5; i++) {
        let local = load();
        if (await uploadPhotos(local)) saveLocal(local);
        local = load();
        const rev = getRev();
        const rows = await sbRest(`?id=eq.${ROW}&rev=eq.${rev}&select=rev`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ data: local, rev: rev + 1, updated_at: new Date().toISOString() }) });
        if (rows && rows.length) {
          setSynced(local, rev + 1);
          if (deq(load(), local)) localStorage.removeItem(DIRTY_KEY);
          setCloudState('ok'); return;
        }
        // Otro equipo guardó primero: se unen los cambios y se vuelve a intentar
        const remote = await fetchRemote();
        if (!remote) { await createRow(local); continue; }
        const base = getBase(), merged = base ? merge3(base, local, remote.data, '') : remote.data;
        saveLocal(merged); setSynced(remote.data, remote.rev); announce();
      }
      setCloudState('error');
    } catch (e) { console.warn(e); setCloudState(isOnline() ? 'error' : 'sinred'); }
    finally { pushing = false; }
  }
  async function fetchRemote() {
    const rows = await sbRest(`?id=eq.${ROW}&select=data,rev`);
    return rows && rows.length ? rows[0] : null;
  }
  const createRow = data => sbRest('', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ id: ROW, data, rev: 1 }) }).then(() => setSynced(data, 1));
  async function pull() {
    if (!CLOUD || pushing || !isOnline()) return;
    try {
      const head = await sbRest(`?id=eq.${ROW}&select=rev`);
      if (!head || !head.length) {
        const first = load(); if (await uploadPhotos(first)) saveLocal(first);
        await createRow(first); localStorage.removeItem(DIRTY_KEY); setCloudState('ok'); return;
      }
      if (head[0].rev === getRev() && getBase()) { setCloudState('ok'); if (localStorage.getItem(DIRTY_KEY) === '1') push(); return; }
      const remote = await fetchRemote(); if (!remote || pushing) return;
      const dirty = localStorage.getItem(DIRTY_KEY) === '1', base = getBase();
      const next = dirty && base ? merge3(base, load(), remote.data, '') : remote.data;
      saveLocal(next); setSynced(remote.data, remote.rev);
      if (!dirty || !base) localStorage.removeItem(DIRTY_KEY);
      setCloudState('ok'); announce();
      if (localStorage.getItem(DIRTY_KEY) === '1') push();
    } catch (e) { console.warn(e); setCloudState(isOnline() ? 'error' : 'sinred'); }
  }
  async function forceCloud(data) {
    try {
      const remote = await fetchRemote();
      if (!remote) { await createRow(data); return; }
      await sbRest(`?id=eq.${ROW}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ data, rev: remote.rev + 1, updated_at: new Date().toISOString() }) });
      setSynced(data, remote.rev + 1); localStorage.removeItem(DIRTY_KEY); setCloudState('ok');
    } catch (e) { console.warn(e); setCloudState('error'); }
  }
  const cloudStatus = () => cloudState;

  /* ---------- Red / cola sin señal ---------- */
  const getQueue = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch (e) { return []; } };
  const setQueue = q => { try { localStorage.setItem(QKEY, JSON.stringify(q)); return true; } catch (e) { return false; } };
  const isForcedOffline = () => localStorage.getItem(NET_KEY) === '1';
  const isOnline = () => navigator.onLine && !isForcedOffline();
  function setForcedOffline(v) { if (v) localStorage.setItem(NET_KEY, '1'); else localStorage.removeItem(NET_KEY); }

  function effectiveDb() { const db = load(); getQueue().forEach(r => applyRecord(db, clone(r))); return db; }

  function submit(rec) {
    rec.id = rec.id || uid();
    if (rec.gpsSim && useRealGPS()) rec.gpsDenied = true;
    if (isOnline()) {
      const db = load(); applyRecord(db, rec);
      if (!save(db)) throw new Error('quota');
      return 'sent';
    }
    rec.offline = true;
    const q = getQueue(); q.push(rec);
    if (!setQueue(q)) throw new Error('quota');
    return 'queued';
  }
  function sync() {
    const q = getQueue();
    if (!q.length || !isOnline()) return 0;
    const db = load();
    q.sort((a, b) => a.ts - b.ts).forEach(r => { delete r.alerts; r.syncedAt = Date.now(); applyRecord(db, r); });
    if (!save(db)) return 0;
    setQueue([]);
    return q.length;
  }

  /* ---------- Tema día / noche ---------- */
  const autoTheme = () => { const h = new Date().getHours(); return (h >= 6 && h < 18) ? 'day' : 'night'; };
  const currentTheme = () => localStorage.getItem(THEME_KEY) || autoTheme();
  function applyTheme() { document.documentElement.dataset.theme = currentTheme(); document.querySelectorAll('[data-theme-icon]').forEach(el => el.innerHTML = icon(currentTheme() === 'day' ? 'moon' : 'sun', 20)); }
  function toggleTheme() { const t = currentTheme() === 'day' ? 'night' : 'day'; if (t === autoTheme()) localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); applyTheme(); }
  setInterval(applyTheme, 60000);
  window.addEventListener('storage', e => { if (e.key === THEME_KEY) applyTheme(); });

  /* ---------- GPS ---------- */
  const useRealGPS = () => localStorage.getItem(GPS_KEY) === '1';
  const setRealGPS = v => { if (v) localStorage.setItem(GPS_KEY, '1'); else localStorage.removeItem(GPS_KEY); };
  function getGPS(fallback) {
    const sim = () => ({ ...jitter(fallback, 0.12), sim: true });
    if (!useRealGPS() || !navigator.geolocation) return Promise.resolve(sim());
    return new Promise(res => {
      navigator.geolocation.getCurrentPosition(
        p => res({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy), sim: false }),
        () => res({ ...sim(), failed: true }),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 20000 });
    });
  }

  /* ---------- Fotos: estampado de metadatos ---------- */
  function stamp(ctx, w, h, p) {
    const bh = Math.round(h * 0.13), fs = Math.round(bh * 0.3);
    ctx.fillStyle = 'rgba(14,4,52,.82)'; ctx.fillRect(0, h - bh, w, bh);
    ctx.fillStyle = '#E4002B'; ctx.fillRect(0, h - bh, Math.round(w * 0.012), bh);
    ctx.fillStyle = '#fff'; ctx.font = `700 ${fs}px Inter, Arial, sans-serif`; ctx.textBaseline = 'middle';
    ctx.fillText('TRANSMAGOCA · ' + (p.label || 'Foto'), Math.round(w * 0.03), h - bh * 0.68);
    ctx.font = `500 ${Math.round(fs * 0.9)}px Inter, Arial, sans-serif`; ctx.fillStyle = '#D6E2F0';
    const gps = (p.lat != null) ? `${Number(p.lat).toFixed(5)}, ${Number(p.lng).toFixed(5)}` : 'sin GPS';
    ctx.fillText(`${fmtDateTime(p.ts || Date.now())}  ·  GPS ${gps}`, Math.round(w * 0.03), h - bh * 0.3);
  }

  const cache = {};
  function demoPhoto(p) {
    const key = JSON.stringify(p);
    if (cache[key]) return cache[key];
    const w = 800, h = 600, c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    if (p.demo === 'tablero') {
      const g = x.createRadialGradient(400, 260, 40, 400, 260, 520); g.addColorStop(0, '#2a2f36'); g.addColorStop(1, '#0b0d10'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#3d4450'; x.lineWidth = 14; x.beginPath(); x.arc(400, 270, 190, Math.PI * 0.8, Math.PI * 2.2); x.stroke();
      x.strokeStyle = '#e8eef5'; x.lineWidth = 3;
      for (let i = 0; i <= 12; i++) { const a = Math.PI * 0.8 + i * (Math.PI * 1.4 / 12); x.beginPath(); x.moveTo(400 + Math.cos(a) * 165, 270 + Math.sin(a) * 165); x.lineTo(400 + Math.cos(a) * 180, 270 + Math.sin(a) * 180); x.stroke(); }
      x.strokeStyle = '#ff5a3c'; x.lineWidth = 6; x.beginPath(); x.moveTo(400, 270); const na = Math.PI * 1.25; x.lineTo(400 + Math.cos(na) * 150, 270 + Math.sin(na) * 150); x.stroke();
      x.fillStyle = '#ff5a3c'; x.beginPath(); x.arc(400, 270, 12, 0, 7); x.fill();
      x.fillStyle = '#05070a'; x.fillRect(250, 330, 300, 70); x.strokeStyle = '#4b5563'; x.lineWidth = 2; x.strokeRect(250, 330, 300, 70);
      x.fillStyle = '#7CFC9A'; x.font = '700 40px "Courier New", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.value || '', 400, 366);
      x.fillStyle = '#9aa4b2'; x.font = '600 18px Inter, Arial'; x.fillText(p.kind === 'h' ? 'HORÓMETRO' : 'ODÓMETRO', 400, 425); x.textAlign = 'left';
    } else if (p.demo === 'surtidor') {
      x.fillStyle = '#c8ccd2'; x.fillRect(0, 0, w, h); x.fillStyle = '#d71f26'; x.fillRect(120, 40, 560, 470);
      x.fillStyle = '#1b1e22'; x.fillRect(170, 90, 460, 300);
      x.fillStyle = '#9aa4b2'; x.font = '600 20px Inter, Arial'; x.fillText('LITROS', 200, 135); x.fillText('TOTAL', 200, 265);
      x.fillStyle = '#ffd25a'; x.font = '700 64px "Courier New", monospace'; x.textAlign = 'right';
      x.fillText(fmtNum(p.liters || 0, 2), 600, 195); x.font = '700 44px "Courier New", monospace'; x.fillText(p.amount || '', 600, 320); x.textAlign = 'left';
      x.fillStyle = '#fff'; x.font = '800 26px Inter, Arial'; x.textAlign = 'center'; x.fillText((p.fuel || 'gasoil').toUpperCase(), 400, 450); x.textAlign = 'left';
    } else if (p.demo === 'recibo') {
      x.fillStyle = '#6b5a45'; x.fillRect(0, 0, w, h);
      x.save(); x.translate(400, 290); x.rotate(-0.04); x.fillStyle = '#fbfaf6'; x.fillRect(-190, -260, 380, 520);
      x.fillStyle = '#222'; x.textAlign = 'center'; x.font = '800 24px "Courier New", monospace'; x.fillText(p.head || 'NOTA DE ENTREGA', 0, -215);
      x.font = '500 16px "Courier New", monospace'; x.fillText('RIF J-00000000-0', 0, -188);
      x.textAlign = 'left'; x.font = '600 19px "Courier New", monospace'; x.fillText((p.title || 'Gasto').toUpperCase(), -160, -130);
      x.strokeStyle = '#bbb'; x.setLineDash([6, 5]); for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(-160, -95 + i * 38); x.lineTo(160, -95 + i * 38); x.stroke(); }
      x.setLineDash([]); x.font = '800 24px "Courier New", monospace'; x.fillText('TOTAL', -160, 160); x.textAlign = 'right'; x.fillText(p.amount || '', 160, 160);
      x.restore(); x.textAlign = 'left';
    } else if (p.demo === 'firma') {
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#180161'; x.lineWidth = 6; x.lineCap = 'round'; x.lineJoin = 'round';
      let s = 0; for (const ch of (p.name || 'x')) s += ch.charCodeAt(0);
      const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      x.beginPath(); x.moveTo(130, 330);
      for (let i = 0; i < 9; i++) x.bezierCurveTo(150 + i * 60 + rnd() * 40, 180 + rnd() * 120, 170 + i * 60 + rnd() * 40, 380 + rnd() * 90, 200 + i * 62, 300 + rnd() * 60);
      x.stroke(); x.lineWidth = 3; x.beginPath(); x.moveTo(140, 430); x.lineTo(660, 420); x.stroke();
      const url = c.toDataURL('image/png'); cache[key] = url; return url;
    }
    stamp(x, w, h, p);
    const url = c.toDataURL('image/jpeg', 0.82); cache[key] = url; return url;
  }
  const photoSrc = p => !p ? '' : (typeof p === 'string' ? p : demoPhoto(p));

  function stampFile(file, info) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const max = 960, sc = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h); stamp(x, w, h, info);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.6));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }

  /* ---------- Textos ---------- */
  const TYPE = { fuel: 'Combustible', toma: 'Toma de unidad', entrega: 'Entrega de unidad', asignacion: 'Asignación diaria', devolucion: 'Devolución', solicitud: 'Solicitud de gasoil', llenado: 'Llenado del tanque', medicion: 'Medición con varilla', intento: 'Intento bloqueado' };
  function describe(db, r) {
    const u = db.units.find(x => x.id === r.unitId), d = db.users.find(x => x.id === r.driverId);
    const k = r.kind || (u && u.kind);
    let detail = '', amount = '';
    if (r.type === 'fuel') {
      detail = `${fmtNum(r.liters, 1)} L ${FUEL[r.fuel || (u && u.fuel)] || ''}${r.full === false ? ' (parcial)' : ''} · ${r.dispatch === 'externa' ? 'Estación' : 'Tanque del proyecto'} · ${fmtRead(k, r.reading)}${r.operator ? ' · operador ' + r.operator : ''}`;
      amount = r.dispatch === 'externa' ? fmtVES(r.amount) : r.costBs ? fmtVES(r.costBs) : '—';
    } else if (r.type === 'toma') detail = `${fmtRead(k, r.reading)} · combustible ${levelText(r.level)} · ${r.fails && r.fails.length ? r.fails.length + ' falla(s)' : 'inspección conforme'}${r.agree === false ? ' · no coincide con la entrega anterior' : ''}`;
    else if (r.type === 'entrega') detail = `${fmtRead(k, r.reading)} · combustible ${levelText(r.level)} · ${r.estado === 'novedad' ? 'Con novedad: ' + (r.obs || '') : 'Sin novedad'}`;
    else if (r.type === 'asignacion') { detail = `${r.ref || ''}${r.pendApplied > 0.004 ? ` · descontada deuda de ${fmtVES(r.pendApplied)}` : r.pendApplied < -0.004 ? ` · incluye ${fmtVES(-r.pendApplied)} que la empresa le debía` : ''}`; amount = '+ ' + fmtVES(r.amount); }
    else if (r.type === 'devolucion') { detail = r.status === 'confirmada' ? (r.conf.diff > 0.004 ? `Faltaron ${fmtVES(r.conf.diff)} · pasan como deuda` : r.conf.diff < -0.004 ? `La empresa le debe ${fmtVES(-r.conf.diff)}` : 'Confirmada sin diferencias') : `${r.ref || 'Sin referencia'} · por confirmar en oficina`; amount = fmtVES(r.status === 'confirmada' ? r.conf.received : r.amount); }
    else if (r.type === 'solicitud') detail = `${fmtNum(r.liters, 0)} L pedidos${r.approved != null && r.status !== 'pendiente' ? ` · ${fmtNum(r.approved, 0)} L aprobados` : ''}${r.decidedBy ? ' · ' + r.decidedBy : ''}`;
    else if (r.type === 'llenado') { detail = `${fmtNum(r.liters, 0)} L · ${r.provider || 'Proveedor sin nombre'} · Guía ${r.guia || '—'}`; amount = fmtVES(r.costBs); }
    else if (r.type === 'medicion') detail = `${fmtNum(r.liters, 0)} L medidos · el sistema esperaba ${fmtNum(r.expected, 0)} L`;
    else if (r.type === 'intento') detail = r.reason;
    return { driver: d ? d.name : '—', unit: u ? u.name : '—', detail, amount };
  }
  function statusBadge(r) {
    const m = { pendiente: ['b-amber', 'Pendiente'], aprobado: ['b-green', 'Aprobado'], rechazado: ['b-red', 'Rechazado'], firmado: ['b-blue', 'Firmado'], revisado: ['b-gray', 'Revisado'], aplicado: ['b-blue', 'Aplicado'], entregada: ['b-blue', 'Entregada'], por_confirmar: ['b-amber', 'Por confirmar'], confirmada: ['b-green', 'Confirmada'], aprobada: ['b-green', 'Aprobada'], rechazada: ['b-red', 'Rechazada'], despachada: ['b-blue', 'Despachada'], registrado: ['b-gray', 'Registrado'] };
    const [c, t] = m[r.status] || ['b-gray', r.status];
    return `<span class="badge ${c}">${t}</span>`;
  }
  function toast(msg, kind = '', ms = 3200) {
    let w = document.querySelector('.toast-wrap');
    if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.appendChild(w); }
    const t = document.createElement('div'); t.className = 'toast ' + kind;
    t.innerHTML = (kind === 'err' ? icon('alert', 18) : kind === 'ok' ? icon('check', 18) : icon('activity', 18)) + `<span>${msg}</span>`;
    w.appendChild(t); setTimeout(() => t.remove(), ms);
  }
  // Cambio obligatorio de clave temporal en el primer ingreso
  function askNewPass(userId, done) {
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal"><h3>Crea tu clave</h3><p class="muted" style="margin-bottom:14px">Entraste con una clave temporal. Por seguridad, crea una clave propia para continuar.</p>
      <div class="field"><label>Nueva clave (mínimo 4 caracteres)</label><input class="input" id="np1" type="password"></div>
      <div class="field"><label>Repite la clave</label><input class="input" id="np2" type="password"></div>
      <button class="btn btn-primary btn-block" id="npok">Guardar y entrar</button></div>`;
    document.body.appendChild(o);
    o.querySelector('#npok').onclick = () => {
      const a = o.querySelector('#np1').value, b = o.querySelector('#np2').value;
      if (a.length < 4) return toast('La clave debe tener al menos 4 caracteres', 'err');
      if (a !== b) return toast('Las claves no coinciden', 'err');
      const db = load(), u = db.users.find(x => x.id === userId);
      if (u.pass === a) return toast('Usa una clave distinta a la temporal', 'err');
      u.pass = a; u.tempPass = false; log(db, u.name, 'Cambió su clave temporal'); save(db); o.remove(); toast('Clave actualizada', 'ok'); done();
    };
  }
  function lightbox(src) {
    const o = document.createElement('div'); o.className = 'overlay lightbox';
    o.innerHTML = `<img src="${src}" alt="Foto">`; o.onclick = () => o.remove(); document.body.appendChild(o);
  }

  /* ---------- Arranque de la nube ---------- */
  if (CLOUD) {
    pull().finally(readyFn);
    setTimeout(readyFn, 5000);
    setInterval(() => { if (document.visibilityState !== 'hidden') pull(); }, 4000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); });
    window.addEventListener('online', () => { pull(); push(); });
  }

  window.TMG = {
    KEY, QKEY, CLOUD, ready, cloudStatus, pull, uid, dayKey, isoDay, fmtTime, fmtDate, fmtDateTime, fmtNum, fmtUSD, fmtVES, fmtIso, fmtRead, clone, esc, haversine, jitter,
    icon, HSE_ITEMS, LEVELS, levelText, TYPE, ROLE, FUEL, rateOn, rateInfo, fetchRate, ensureRate, tankLevel, tankStatus, log, fuelPerf, notify, unseen, bal, usdOf,
    impossibleHours, unitsInUse, maintStatus, expectedLevel, computeAlerts, applyRecord, confirmReturn, rejectRecord, distOf, askNewPass,
    load, save, reset, getQueue, isOnline, isForcedOffline, setForcedOffline, effectiveDb, submit, sync,
    currentTheme, applyTheme, toggleTheme, useRealGPS, setRealGPS, getGPS,
    demoPhoto, photoSrc, stampFile, describe, statusBadge, toast, lightbox
  };
})();
