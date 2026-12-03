/* TRANSMAGOCA · Demo · Capa de datos compartida
   En la demo, la "base de datos en la nube" se simula con el almacenamiento del navegador.
   La app del chofer y el panel del supervisor leen y escriben el mismo almacén, y se avisan
   en tiempo real mediante el evento "storage" (funciona entre pestañas y entre marcos). */
(function () {
  'use strict';
  const KEY = 'tmg_demo_v5', QKEY = 'tmg_queue_v2', THEME_KEY = 'tmg_theme', NET_KEY = 'tmg_net_off', GPS_KEY = 'tmg_gps_real';

  const pad = n => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
  const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fmtTime = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDate = ts => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const fmtDateTime = ts => { const d = new Date(ts); return `${fmtDate(ts)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const fmtNum = (n, dec = 2) => Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const fmtUSD = n => '$ ' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtVES = n => 'Bs. ' + fmtNum(n, 2);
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
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>'
  };
  const icon = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;

  /* ---------- Datos base ---------- */
  function baseData() {
    return {
      version: 5,
      users: [
        { id: 'd1', user: 'jperez', pass: '1234', name: 'José Pérez', role: 'chofer' },
        { id: 'd2', user: 'lrodriguez', pass: '1234', name: 'Luis Rodríguez', role: 'chofer' },
        { id: 'd3', user: 'cmarcano', pass: '1234', name: 'Carlos Marcano', role: 'chofer' },
        { id: 's1', user: 'admin', pass: 'admin', name: 'María González', role: 'supervisor' }
      ],
      units: [
        { id: 'U1', name: 'Camioneta Toyota Hilux', plate: 'A12BC3D', kind: 'km', tank: 80, last: 151480, min: 6, max: 10, svc: 5000, lastSvc: 147600 },
        { id: 'U2', name: 'Chuto Mack Granite', plate: 'A45KM8P', kind: 'km', tank: 400, last: 283200, min: 1.8, max: 3, svc: 10000, lastSvc: 273900 },
        { id: 'U3', name: 'Camión Vacuum International', plate: 'A77VC2T', kind: 'h', tank: 300, last: 8412, min: 12, max: 20, svc: 250, lastSvc: 8190 },
        { id: 'U4', name: 'Retroexcavadora CAT 416F', plate: 'MAQ-0416', kind: 'h', tank: 160, last: 5194, min: 6, max: 10, svc: 250, lastSvc: 4950 },
        { id: 'U5', name: 'Toyota Land Cruiser', plate: 'A98LC5R', kind: 'km', tank: 90, last: 98760, min: 5, max: 8, svc: 5000, lastSvc: 95000 }
      ],
      projects: [
        { id: 'P1', name: 'Taladro PDV-118', area: 'Anaco', lat: 9.4012, lng: -64.3851 },
        { id: 'P2', name: 'Pozo JM-245', area: 'El Tigre', lat: 8.9213, lng: -64.2987 },
        { id: 'P3', name: 'Patio Base Anaco', area: 'Anaco', lat: 9.4300, lng: -64.4600 },
        { id: 'P4', name: 'Mantenimiento San Tomé', area: 'San Tomé', lat: 8.9621, lng: -64.1402 }
      ],
      stations: [
        { id: 'E1', name: 'EDS Anaco Centro', lat: 9.4386, lng: -64.4728 },
        { id: 'E2', name: 'EDS El Tigre Av. Intercomunal', lat: 8.8869, lng: -64.2450 },
        { id: 'E3', name: 'EDS San Tomé', lat: 8.9496, lng: -64.1503 }
      ],
      patio: { name: 'Tanque interno · Patio Base Anaco', lat: 9.4300, lng: -64.4600 },
      gpsRadiusKm: 0.5,
      balances: {
        d1: { usd: 370, ves: 9500 },
        d2: { usd: 230, ves: 20000 },
        d3: { usd: 285, ves: 1500 }
      },
      viatLimit: { usd: 40, ves: 6000 },
      maxKmh: 90,
      records: [],
      shifts: {}
    };
  }

  const HSE_ITEMS = [
    { id: 'niveles', t: 'Niveles y fugas', d: 'Aceite, refrigerante, hidráulico. Sin fugas visibles.' },
    { id: 'frenos', t: 'Frenos y cauchos', d: 'Estado de frenos, presión y desgaste de cauchos.' },
    { id: 'luces', t: 'Luces y alarmas', d: 'Luces, alarma de retroceso y limpiaparabrisas.' },
    { id: 'extintor', t: 'Extintor y kit de seguridad', d: 'Extintor vigente y kit de seguridad completo.' }
  ];

  /* ---------- Reglas antifraude ---------- */
  // Horas imposibles: el horómetro no puede subir más horas de las que pasaron en el reloj
  // Km imposibles: el odómetro no puede subir más de lo que se puede recorrer a velocidad máxima en ese tiempo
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
  // Unidades en uso por otros choferes hoy
  function unitsInUse(db, exceptDriver) {
    const m = {}, today = dayKey(Date.now());
    Object.entries(db.shifts).forEach(([d, sh]) => { if (d !== exceptDriver && sh && sh.day === today && sh.unitId) { const us = db.users.find(x => x.id === d); m[sh.unitId] = us ? us.name : d; } });
    return m;
  }
  // Mantenimiento preventivo por horas (o km)
  function maintStatus(u) {
    if (!u.svc) return null;
    const next = (u.lastSvc || 0) + u.svc, left = next - u.last, soonAt = Math.max(u.svc * 0.1, u.kind === 'h' ? 25 : 500);
    return { next, left, state: left <= 0 ? 'over' : left <= soonAt ? 'soon' : 'ok' };
  }
  function computeAlerts(db, r) {
    const a = [];
    const sh = db.shifts[r.driverId];
    if ((r.type === 'fuel' || r.type === 'expense') && !(sh && sh.day === dayKey(r.ts)))
      a.push({ code: 'hse', msg: 'Operación registrada sin checklist HSE firmado en el turno' });
    if (r.type === 'fuel') {
      const u = db.units.find(x => x.id === r.unitId);
      const diff = r.reading - u.last;
      let perf = null;
      if (diff > 0 && r.liters > 0) perf = u.kind === 'km' ? diff / r.liters : r.liters / diff;
      if (perf != null && (perf < u.min || perf > u.max))
        a.push({ code: 'perf', msg: `Rendimiento anómalo: ${fmtNum(perf)} ${u.kind === 'km' ? 'km/L' : 'L/h'} (histórico de la unidad: ${fmtNum(u.min, 1)}–${fmtNum(u.max, 1)})` });
      if (r.liters > u.tank) a.push({ code: 'tank', msg: `Carga de ${fmtNum(r.liters, 0)} L supera la capacidad del tanque (${u.tank} L)` });
      const imp = impossibleHours(u, r.reading, r.ts, db.maxKmh);
      if (imp) a.push({ code: 'hours', msg: imp });
    }
    if (r.type === 'entrega') {
      const u = db.units.find(x => x.id === r.unitId);
      if (u) { const imp = impossibleHours(u, r.reading, r.ts, db.maxKmh); if (imp) a.push({ code: 'hours', msg: imp }); }
      if (r.estado === 'novedad') a.push({ code: 'novedad', msg: 'Entregó la unidad con novedad: ' + (r.obs || '') });
    }
    const b = db.balances[r.driverId];
    const spends = r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa');
    if (spends && b && r.amount > b[r.currency] + 0.001) {
      const owe = r.amount - Math.max(b[r.currency], 0);
      a.push({ code: 'reemb', msg: `Gasto sin saldo suficiente: la empresa le debe ${fmtMoney(r.currency, owe)} al chofer (reembolso)` });
    }
    if (r.type === 'expense' && db.viatLimit && db.viatLimit[r.currency]) {
      const day = dayKey(r.ts), tot = db.records.filter(x => x.type === 'expense' && x.driverId === r.driverId && x.currency === r.currency && x.status !== 'rechazado' && dayKey(x.ts) === day).reduce((t, x) => t + x.amount, 0) + r.amount;
      if (tot > db.viatLimit[r.currency]) a.push({ code: 'viatday', msg: `Viáticos del día: ${fmtMoney(r.currency, tot)}, pasa el límite de ${fmtMoney(r.currency, db.viatLimit[r.currency])}` });
    }
    if (r.type === 'intento') a.push({ code: 'block', msg: r.reason });
    if (r.type === 'hse' && r.fails && r.fails.length) a.push({ code: 'hsefail', msg: 'Checklist con fallas: ' + r.fails.join(', ') });
    return a;
  }

  function applyRecord(db, r) {
    if (!r.alerts) r.alerts = computeAlerts(db, r);
    const b = db.balances[r.driverId];
    if (r.type === 'fuel') {
      const u = db.units.find(x => x.id === r.unitId);
      r.prevReading = u.last;
      r.kind = u.kind;
      const diff = r.reading - u.last;
      r.perf = (diff > 0 && r.liters > 0) ? +(u.kind === 'km' ? diff / r.liters : r.liters / diff).toFixed(2) : null;
      if (r.reading > u.last) { u.last = r.reading; u.lastTs = r.ts; }
      if (r.dispatch === 'externa' && b) b[r.currency] = +(b[r.currency] - r.amount).toFixed(2);
    }
    if (r.type === 'expense' && b) b[r.currency] = +(b[r.currency] - r.amount).toFixed(2);
    if (r.type === 'hse') { const prev = db.shifts[r.driverId], day = dayKey(r.ts); db.shifts[r.driverId] = { day, ts: prev && prev.day === day ? prev.ts : r.ts, unitId: r.unitId }; }
    if (r.type === 'entrega') {
      const u = db.units.find(x => x.id === r.unitId);
      if (u) { r.prevReading = u.last; r.kind = u.kind; if (r.reading > u.last) { u.last = r.reading; u.lastTs = r.ts; } }
      if (db.shifts[r.driverId]) db.shifts[r.driverId].unitId = null;
    }
    if (r.type === 'recarga') {
      if (!db.balances[r.driverId]) db.balances[r.driverId] = { usd: 0, ves: 0 };
      const bb = db.balances[r.driverId];
      bb[r.currency] = +(bb[r.currency] + r.amount).toFixed(2);
    }
    if (r.type === 'cierre' && b) {
      r.retUsd = +b.usd.toFixed(2);
      r.retVes = +b.ves.toFixed(2);
      b.usd = 0; b.ves = 0;
      delete db.shifts[r.driverId];
    }
    db.records.push(r);
    return r;
  }

  function rejectRecord(db, r, by) {
    const b = db.balances[r.driverId];
    if (r.status !== 'rechazado' && b) {
      if (r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa')) b[r.currency] = +(b[r.currency] + r.amount).toFixed(2);
    }
    r.status = 'rechazado'; r.reviewedAt = Date.now(); r.reviewedBy = by || 'Supervisor';
  }

  /* ---------- Datos de ejemplo ---------- */
  function seed() {
    const db = baseData();
    const now = Date.now(), H = 3600e3;
    const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(0, 0, 0, 0);
    const Y = y.getTime();
    const P = id => db.projects.find(p => p.id === id);
    const S = id => db.stations.find(s => s.id === id);
    const names = { d1: 'José Pérez', d2: 'Luis Rodríguez', d3: 'Carlos Marcano' };
    const ok = () => ({ niveles: 'ok', frenos: 'ok', luces: 'ok', extintor: 'ok' });
    db.units.forEach(u => { u.lastTs = Y - 6 * H; });
    const recs = [];

    const hse = (driverId, unitId, ts, pid) => {
      const loc = jitter(P(pid), 0.1);
      recs.push({ id: uid(), type: 'hse', status: 'firmado', driverId, unitId, projectId: pid, ts, ...loc, gpsSim: true, checks: ok(), fails: [], obs: {}, signature: { demo: 'firma', name: names[driverId] } });
    };
    const fuel = o => {
      const u = db.units.find(x => x.id === o.unitId);
      const loc = o.loc || (o.dispatch === 'externa' ? jitter(S(o.stationId), 0.12) : jitter(db.patio, 0.08));
      delete o.loc; delete o.stationId;
      const rd = u.kind === 'km' ? fmtNum(o.reading, 0) + ' km' : fmtNum(o.reading, 1) + ' h';
      recs.push(Object.assign({ id: uid(), type: 'fuel', status: 'pendiente', gpsSim: true }, o, loc, {
        photos: {
          tablero: { demo: 'tablero', value: rd, kind: u.kind, label: (u.kind === 'km' ? 'Odómetro · ' : 'Horómetro · ') + u.name, ts: o.ts, ...loc },
          surtidor: { demo: 'surtidor', liters: o.liters, amount: o.dispatch === 'externa' ? fmtMoney(o.currency, o.amount) : 'Despacho interno', label: o.dispatch === 'externa' ? 'Surtidor / Factura' : 'Surtidor · Tanque patio', ts: o.ts, ...loc }
        }
      }));
    };
    const exp = o => {
      const loc = jitter(P(o.projectId), 2);
      recs.push(Object.assign({ id: uid(), type: 'expense', status: 'pendiente', gpsSim: true }, o, loc, {
        photo: { demo: 'recibo', title: o.category, amount: fmtMoney(o.currency, o.amount), label: 'Recibo · ' + o.category, ts: o.ts, ...loc }
      }));
    };

    // Ayer
    hse('d1', 'U1', Y + 6.2 * H, 'P3');
    hse('d2', 'U2', Y + 6.4 * H, 'P3');
    hse('d3', 'U4', Y + 6.6 * H, 'P1');
    fuel({ driverId: 'd1', unitId: 'U1', projectId: 'P1', ts: Y + 9.1 * H, dispatch: 'externa', stationId: 'E1', reading: 151910, liters: 55, currency: 'usd', amount: 27.5, method: 'efectivo', final: 'aprobado' });
    fuel({ driverId: 'd3', unitId: 'U4', projectId: 'P1', ts: Y + 10.3 * H, dispatch: 'interna', reading: 5202, liters: 68, currency: 'usd', amount: 0, method: '', final: 'aprobado' });
    exp({ driverId: 'd2', projectId: 'P2', ts: Y + 12.5 * H, category: 'Comida', currency: 'ves', method: 'pago_movil', amount: 800, reason: 'Almuerzo en ruta a El Tigre', final: 'aprobado' });
    exp({ driverId: 'd3', projectId: 'P1', ts: Y + 14 * H, category: 'Reparación menor', currency: 'usd', method: 'efectivo', amount: 35, reason: 'Cambio de manguera hidráulica', final: 'rechazado' });
    // Hoy
    hse('d1', 'U1', now - 5 * H, 'P1');
    hse('d2', 'U2', now - 4.8 * H, 'P3');
    fuel({ driverId: 'd1', unitId: 'U1', projectId: 'P1', ts: now - 4.5 * H, dispatch: 'externa', stationId: 'E1', reading: 152340, liters: 52, currency: 'usd', amount: 26, method: 'efectivo', final: 'aprobado' });
    recs.push({ id: uid(), type: 'intento', status: 'pendiente', driverId: 'd2', unitId: 'U2', projectId: 'P2', ts: now - 4.15 * H, ...jitter(db.patio, 0.08), gpsSim: true, liters: 450, reading: 284110, reason: 'Intento bloqueado: 450 L supera la capacidad del tanque de Chuto Mack Granite (400 L)' });
    fuel({ driverId: 'd2', unitId: 'U2', projectId: 'P2', ts: now - 4 * H, dispatch: 'interna', reading: 284110, liters: 395, currency: 'usd', amount: 0, method: '' });
    exp({ driverId: 'd1', projectId: 'P1', ts: now - 3.5 * H, category: 'Comida', currency: 'usd', method: 'efectivo', amount: 12, reason: 'Almuerzo en ruta', final: 'aprobado' });
    exp({ driverId: 'd2', projectId: 'P2', ts: now - 3.2 * H, category: 'Peaje', currency: 'ves', method: 'pago_movil', amount: 450, reason: 'Peaje vía Anaco – El Tigre' });
    { const t = now - 2.6 * H, el = (t - (Y + 10.3 * H)) / H, rd = Math.ceil(5202 + el + 18);
      recs.push({ id: uid(), type: 'intento', status: 'pendiente', driverId: 'd3', unitId: 'U4', projectId: 'P1', ts: t, ...jitter(db.patio, 0.08), gpsSim: true, liters: 90, reading: rd,
        reason: `Intento bloqueado: el horómetro (${fmtNum(rd, 1)} h) subió ${fmtNum(rd - 5202, 1)} h, pero desde la última lectura solo pasaron ${fmtNum(el, 1)} h de reloj.` }); }
    fuel({ driverId: 'd3', unitId: 'U4', projectId: 'P1', ts: now - 2.5 * H, dispatch: 'interna', reading: 5210, liters: 140, currency: 'usd', amount: 0, method: '' });
    const e2 = S('E2');
    fuel({ driverId: 'd2', unitId: 'U3', projectId: 'P2', ts: now - 1.5 * H, dispatch: 'externa', stationId: 'E2', reading: 8420, liters: 120, currency: 'ves', amount: 3600, method: 'pago_movil', loc: { lat: +(e2.lat + 0.0205).toFixed(6), lng: +(e2.lng + 0.0081).toFixed(6) } });
    exp({ driverId: 'd2', projectId: 'P2', ts: now - 2.2 * H, category: 'Reparación menor', currency: 'ves', method: 'pago_movil', amount: 5800, reason: 'Abrazaderas y manguera de radiador' });
    exp({ driverId: 'd3', projectId: 'P1', ts: now - 1.8 * H, category: 'Cauchera', currency: 'ves', method: 'pago_movil', amount: 2300, reason: 'Parche de caucho delantero' });
    exp({ driverId: 'd1', projectId: 'P1', ts: now - 1 * H, category: 'Cauchera', currency: 'ves', method: 'pago_movil', amount: 1200, reason: 'Reparación de caucho trasero' });

    recs.sort((a, b) => a.ts - b.ts).forEach(r => {
      const fin = r.final; delete r.final;
      applyRecord(db, r);
      if (fin === 'aprobado') { r.status = 'aprobado'; r.reviewedAt = r.ts + 1.2 * H; r.reviewedBy = 'María González'; }
      if (fin === 'rechazado') { rejectRecord(db, r, 'María González'); r.reviewedAt = r.ts + 2 * H; r.rejectReason = 'Sin orden de trabajo de mantenimiento'; }
    });
    return db;
  }

  /* ---------- Almacenamiento ---------- */
  function load() {
    try { const s = localStorage.getItem(KEY); if (s) { const d = JSON.parse(s); if (d && d.version === 5) return d; } } catch (e) { }
    const d = seed(); save(d); return d;
  }
  function save(db) {
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch (e) { console.warn('Almacenamiento lleno', e); return false; }
  }
  function reset() { localStorage.removeItem(KEY); localStorage.removeItem(QKEY); const d = seed(); save(d); return d; }

  /* ---------- Red / cola sin señal ---------- */
  const getQueue = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch (e) { return []; } };
  const setQueue = q => { try { localStorage.setItem(QKEY, JSON.stringify(q)); return true; } catch (e) { return false; } };
  const isForcedOffline = () => localStorage.getItem(NET_KEY) === '1';
  const isOnline = () => navigator.onLine && !isForcedOffline();
  function setForcedOffline(v) { if (v) localStorage.setItem(NET_KEY, '1'); else localStorage.removeItem(NET_KEY); }

  function effectiveDb() { const db = load(); getQueue().forEach(r => applyRecord(db, clone(r))); return db; }

  function submit(rec) {
    rec.id = rec.id || uid();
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
      x.fillStyle = '#fff'; x.font = '800 26px Inter, Arial'; x.fillText('GASOIL', 330, 450);
    } else if (p.demo === 'recibo') {
      x.fillStyle = '#6b5a45'; x.fillRect(0, 0, w, h);
      x.save(); x.translate(400, 290); x.rotate(-0.04); x.fillStyle = '#fbfaf6'; x.fillRect(-190, -260, 380, 520);
      x.fillStyle = '#222'; x.textAlign = 'center'; x.font = '800 24px "Courier New", monospace'; x.fillText('NOTA DE ENTREGA', 0, -215);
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
  const TYPE = { fuel: 'Combustible', expense: 'Viático', hse: 'Checklist HSE', intento: 'Intento bloqueado', recarga: 'Recarga de saldo', cierre: 'Cierre de guardia', entrega: 'Entrega de unidad' };
  const METHOD = { efectivo: 'Efectivo', pago_movil: 'Pago Móvil / Transf.', otro: 'Otro' };
  function describe(db, r) {
    const u = db.units.find(x => x.id === r.unitId), p = db.projects.find(x => x.id === r.projectId), d = db.users.find(x => x.id === r.driverId);
    let detail = '', amount = '';
    if (r.type === 'fuel') {
      const k = r.kind || (u && u.kind);
      detail = `${fmtNum(r.liters, 1)} L · ${r.dispatch === 'externa' ? 'Estación externa' : 'Tanque interno patio'} · ${k === 'km' ? fmtNum(r.reading, 0) + ' km' : fmtNum(r.reading, 1) + ' h'}`;
      amount = r.dispatch === 'externa' ? fmtMoney(r.currency, r.amount) : '—';
    } else if (r.type === 'expense') { detail = `${r.category} · ${r.reason || ''}`; amount = fmtMoney(r.currency, r.amount); }
    else if (r.type === 'hse') detail = r.noUnit ? 'Inicio de turno sin unidad de la empresa · solo gastos' : (r.fails && r.fails.length) ? `${r.fails.length} punto(s) con falla · firmado` : 'Todo conforme · firmado';
    else if (r.type === 'intento') detail = r.reason;
    else if (r.type === 'recarga') { detail = 'Saldo para combustible y viáticos'; amount = '+ ' + fmtMoney(r.currency, r.amount); }
    else if (r.type === 'cierre') { const p2 = (v, f) => v < 0 ? `se le reembolsa ${f(-v)}` : `entrega ${f(v)}`; detail = `En $ ${p2(r.retUsd, fmtUSD)} · en Bs. ${p2(r.retVes, fmtVES)}`; }
    else if (r.type === 'entrega') { const k = r.kind || (u && u.kind); detail = `Lectura final ${k === 'h' ? fmtNum(r.reading, 1) + ' h' : fmtNum(r.reading, 0) + ' km'} · ${r.estado === 'novedad' ? 'Con novedad: ' + (r.obs || '') : 'Sin novedad'}`; }
    return { driver: d ? d.name : '—', unit: u ? u.name : '—', project: p ? p.name : '—', detail, amount };
  }
  function statusBadge(r) {
    const m = { pendiente: ['b-amber', 'Pendiente'], aprobado: ['b-green', 'Aprobado'], rechazado: ['b-red', 'Rechazado'], firmado: ['b-blue', 'Firmado'], revisado: ['b-gray', 'Revisado'], aplicado: ['b-blue', 'Aplicado'], cerrado: ['b-gray', 'Cerrado'], entregada: ['b-blue', 'Entregada'] };
    const [c, t] = m[r.status] || ['b-gray', r.status];
    return `<span class="badge ${c}">${t}</span>`;
  }

  // Liquidación: positivo = el chofer entrega a caja; negativo = la empresa le reembolsa
  const settle = (cur, v) => v < -0.004 ? { who: 'La empresa te debe', short: 'Reembolsar', amt: fmtMoney(cur, -v), neg: true } : { who: 'Entregar a caja', short: 'Por reintegrar', amt: fmtMoney(cur, v), neg: false };
  function toast(msg, kind = '', ms = 3200) {
    let w = document.querySelector('.toast-wrap');
    if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.appendChild(w); }
    const t = document.createElement('div'); t.className = 'toast ' + kind;
    t.innerHTML = (kind === 'err' ? icon('alert', 18) : kind === 'ok' ? icon('check', 18) : icon('activity', 18)) + `<span>${msg}</span>`;
    w.appendChild(t); setTimeout(() => t.remove(), ms);
  }
  function lightbox(src) {
    const o = document.createElement('div'); o.className = 'overlay lightbox';
    o.innerHTML = `<img src="${src}" alt="Foto">`; o.onclick = () => o.remove(); document.body.appendChild(o);
  }

  window.TMG = {
    KEY, QKEY, uid, dayKey, fmtTime, fmtDate, fmtDateTime, fmtNum, fmtUSD, fmtVES, fmtMoney, clone, esc, haversine, jitter,
    icon, HSE_ITEMS, TYPE, METHOD, impossibleHours, maintStatus, unitsInUse, load, save, reset, applyRecord, rejectRecord, computeAlerts,
    getQueue, isOnline, isForcedOffline, setForcedOffline, effectiveDb, submit, sync,
    currentTheme, applyTheme, toggleTheme, useRealGPS, setRealGPS, getGPS,
    settle, demoPhoto, photoSrc, stampFile, describe, statusBadge, toast, lightbox
  };
})();
