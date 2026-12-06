/* TRANSMAGOCA · Demo · Capa de datos compartida
   En la demo, la "base de datos en la nube" se simula con el almacenamiento del navegador.
   La app del chofer y el panel del supervisor leen y escriben el mismo almacén, y se avisan
   en tiempo real mediante el evento "storage" (funciona entre pestañas y entre marcos). */
(function () {
  'use strict';
  const KEY = 'tmg_demo_v7', QKEY = 'tmg_queue_v2', THEME_KEY = 'tmg_theme', NET_KEY = 'tmg_net_off', GPS_KEY = 'tmg_gps_real';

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

  /* ---------- Fechas de vencimiento ---------- */
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dIn = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return isoDay(d); };
  const fmtIso = iso => iso ? iso.split('-').reverse().join('/') : '—';
  // Estado de un vencimiento: vencido, ≤15 días, ≤30 días u ok
  function expStatus(iso) {
    if (!iso) return { state: 'none', days: null };
    const t = new Date(iso + 'T12:00:00'), now = new Date(); now.setHours(12, 0, 0, 0);
    const days = Math.round((t - now) / 864e5);
    return { days, state: days < 0 ? 'vencido' : days <= 15 ? 'd15' : days <= 30 ? 'd30' : 'ok' };
  }
  function expText(iso) {
    const e = expStatus(iso);
    if (e.state === 'none') return 'Sin fecha';
    if (e.state === 'vencido') return `Vencido hace ${-e.days} día${e.days === -1 ? '' : 's'}`;
    if (e.days === 0) return 'Vence hoy';
    return `Vence en ${e.days} día${e.days === 1 ? '' : 's'}`;
  }
  const ROLE = { chofer: 'Chofer / operador', analista: 'Analista / Operaciones', admin: 'Administrador' };
  const FUEL = { gasoil: 'Gasoil', gasolina: 'Gasolina' };
  const certName = (db, id) => (db.certCatalog.find(c => c.id === id) || {}).name || id;
  // Por qué un chofer no puede tomar una unidad (certificaciones o documentos)
  // Vencimiento con el que el chofer cumple una certificación: la propia o una superior que la cubre
  function certExp(db, driver, c) {
    const certs = (driver && driver.certs) || {};
    const cands = [certs[c], ...db.certCatalog.filter(x => (x.covers || []).includes(c)).map(x => certs[x.id])].filter(Boolean).sort();
    return cands.length ? cands[cands.length - 1] : null;
  }
  function unitBlocks(db, u, driver) {
    const out = [];
    if (u.out) out.push('Fuera de servicio' + (u.outNote ? ': ' + u.outNote : ''));
    (u.req || []).forEach(c => {
      const exp = certExp(db, driver, c);
      if (!exp) out.push(`Requiere: ${certName(db, c)}`);
      else if (expStatus(exp).state === 'vencido') out.push(`${certName(db, c)} vencida el ${fmtIso(exp)}`);
    });
    (u.docs || []).forEach(d => { if (expStatus(d.exp).state === 'vencido') out.push(`${d.name} de la unidad vencido el ${fmtIso(d.exp)}`); });
    return out;
  }
  // Todos los vencimientos próximos o vencidos (personas y vehículos)
  function expirations(db) {
    const out = [];
    db.users.filter(u => u.active !== false).forEach(u => Object.entries(u.certs || {}).forEach(([c, exp]) => {
      const e = expStatus(exp); if (e.state !== 'ok' && e.state !== 'none') out.push({ who: u.name, what: certName(db, c), exp, ...e, kind: 'persona' });
    }));
    db.units.forEach(u => (u.docs || []).forEach(d => {
      const e = expStatus(d.exp); if (e.state !== 'ok' && e.state !== 'none') out.push({ who: u.name, what: d.name, exp: d.exp, ...e, kind: 'unidad' });
    }));
    return out.sort((a, b) => a.days - b.days);
  }

  /* ---------- Tanque del patio ---------- */
  function tankLevel(db, until) {
    const t = db.tank, lim = until || Infinity;
    let lv = t.baseLiters;
    db.tankLog.filter(e => e.type === 'cisterna' && e.ts > t.baseTs && e.ts <= lim).forEach(e => lv += e.liters);
    db.records.filter(r => r.type === 'fuel' && r.dispatch === 'interna' && r.ts > t.baseTs && r.ts <= lim).forEach(r => lv -= r.liters);
    return Math.round(lv * 10) / 10;
  }
  function tankEvent(db, e) {
    e.id = e.id || uid();
    if (e.type === 'medicion') {
      e.expected = tankLevel(db, e.ts); e.diff = +(e.liters - e.expected).toFixed(1);
      e.short = e.diff < -Math.max(50, db.tank.cap * 0.005);
      db.tank.baseTs = e.ts; db.tank.baseLiters = e.liters;
    }
    if (e.type === 'cisterna' && e.costUsd > 0 && e.liters > 0) db.tank.price = +(e.costUsd / e.liters).toFixed(4);
    db.tankLog.push(e);
    return e;
  }
  function tankStatus(db) {
    const lv = tankLevel(db), pct = lv / db.tank.cap;
    const meds = db.tankLog.filter(e => e.type === 'medicion').sort((a, b) => b.ts - a.ts), lastMed = meds[0] || null;
    const cis = db.tankLog.filter(e => e.type === 'cisterna').sort((a, b) => b.ts - a.ts)[0] || null;
    const medDays = lastMed ? (Date.now() - lastMed.ts) / 864e5 : Infinity;
    return { level: lv, pct, state: pct < 0.10 ? 'red' : pct < 0.25 ? 'amber' : 'ok', lastMed, lastCis: cis, medDue: medDays > 7, short: !!(lastMed && lastMed.short) };
  }

  /* ---------- Equivalente en dólares, bitácora ---------- */
  const eqUsd = (db, r) => r.currency === 'usd' ? r.amount : r.amount / (r.rate || db.rate || 1);
  function log(db, by, text) { (db.audit = db.audit || []).push({ id: uid(), ts: Date.now(), by: by || '—', text }); if (db.audit.length > 200) db.audit.shift(); }
  // Rendimiento de tanque lleno a tanque lleno
  function fuelPerf(u, r) {
    if (r.full === false) return null;
    const dist = r.reading - (u.lastFull != null ? u.lastFull : u.last), lit = (u.acc || 0) + r.liters;
    return (dist > 0 && lit > 0) ? (u.kind === 'km' ? dist / lit : lit / dist) : null;
  }

  /* ---------- Avisos para el chofer ---------- */
  function notify(db, driverId, kind, msg, ts) {
    (db.notices[driverId] = db.notices[driverId] || []).push({ id: uid(), ts: ts || Date.now(), kind, msg, seen: false });
  }
  const unseen = (db, driverId) => (db.notices[driverId] || []).filter(n => !n.seen);

  /* ---------- Datos base ---------- */
  function baseData() {
    return {
      version: 7,
      users: [
        { id: 'd1', user: 'jperez', pass: '1234', name: 'José Pérez', role: 'chofer', cedula: 'V-18.456.902', phone: '0414-812 3345', projectId: 'P1', active: true, certs: { C2: dIn(410), C3: dIn(22), C6: dIn(190) } },
        { id: 'd2', user: 'lrodriguez', pass: '1234', name: 'Luis Rodríguez', role: 'chofer', cedula: 'V-15.902.117', phone: '0424-305 7781', projectId: 'P2', active: true, certs: { C1: dIn(300), C2: dIn(300), C3: dIn(160), C5: dIn(95), C6: dIn(240) } },
        { id: 'd3', user: 'cmarcano', pass: '1234', name: 'Carlos Marcano', role: 'chofer', cedula: 'V-20.334.561', phone: '0416-598 2210', projectId: 'P1', active: true, certs: { C2: dIn(520), C3: dIn(130), C4: dIn(11), C6: dIn(-9) } },
        { id: 's1', user: 'admin', pass: 'admin', name: 'María González', role: 'admin', cedula: 'V-12.776.430', phone: '0414-700 1122', projectId: '', active: true, certs: {} },
        { id: 's2', user: 'analista', pass: 'analista', name: 'Pedro Salazar', role: 'analista', cedula: 'V-17.220.845', phone: '0424-118 9034', projectId: '', active: true, certs: {} }
      ],
      certCatalog: [
        { id: 'C1', name: 'Licencia de 5to grado', covers: ['C2'] },
        { id: 'C2', name: 'Licencia de 3er grado' },
        { id: 'C3', name: 'Certificado médico ocupacional' },
        { id: 'C4', name: 'Operador de retroexcavadora' },
        { id: 'C5', name: 'Operador de camión vacuum' },
        { id: 'C6', name: 'Manejo defensivo' }
      ],
      units: [
        { id: 'U1', name: 'Camioneta Toyota Hilux', plate: 'A12BC3D', kind: 'km', fuel: 'gasolina', tank: 80, last: 151480, min: 6, max: 10, svc: 5000, lastSvc: 147600, req: ['C2', 'C3'], docs: [{ name: 'Seguro RC', exp: dIn(140) }, { name: 'Permiso de circulación', exp: dIn(260) }] },
        { id: 'U2', name: 'Chuto Mack Granite', plate: 'A45KM8P', kind: 'km', fuel: 'gasoil', tank: 400, last: 283200, min: 1.8, max: 3, svc: 10000, lastSvc: 273900, req: ['C1', 'C3', 'C6'], docs: [{ name: 'Seguro RC', exp: dIn(26) }, { name: 'Permiso de circulación', exp: dIn(180) }] },
        { id: 'U3', name: 'Camión Vacuum International', plate: 'A77VC2T', kind: 'h', fuel: 'gasoil', tank: 300, last: 8412, min: 12, max: 20, svc: 250, lastSvc: 8190, req: ['C1', 'C3', 'C5'], docs: [{ name: 'Seguro RC', exp: dIn(200) }, { name: 'RACDA', exp: dIn(12) }] },
        { id: 'U4', name: 'Retroexcavadora CAT 416F', plate: 'MAQ-0416', kind: 'h', fuel: 'gasoil', tank: 160, last: 5194, min: 6, max: 10, svc: 250, lastSvc: 4950, req: ['C3', 'C4'], docs: [{ name: 'Seguro RC', exp: dIn(310) }] },
        { id: 'U5', name: 'Toyota Land Cruiser', plate: 'A98LC5R', kind: 'km', fuel: 'gasolina', tank: 90, last: 98760, min: 5, max: 8, svc: 5000, lastSvc: 95000, req: ['C2', 'C3'], docs: [{ name: 'Seguro RC', exp: dIn(-5) }, { name: 'Permiso de circulación', exp: dIn(90) }] }
      ],
      projects: [
        { id: 'P1', name: 'Taladro PDV-118', area: 'Anaco', lat: 9.4012, lng: -64.3851 },
        { id: 'P2', name: 'Pozo JM-245', area: 'El Tigre', lat: 8.9213, lng: -64.2987 },
        { id: 'P3', name: 'Base El Tigre', area: 'El Tigre', lat: 8.9050, lng: -64.2600 },
        { id: 'P4', name: 'Mantenimiento San Tomé', area: 'San Tomé', lat: 8.9621, lng: -64.1402 }
      ],
      stations: [
        { id: 'E1', name: 'EDS Anaco Centro', lat: 9.4386, lng: -64.4728 },
        { id: 'E2', name: 'EDS El Tigre Av. Intercomunal', lat: 8.8869, lng: -64.2450 },
        { id: 'E3', name: 'EDS San Tomé', lat: 8.9496, lng: -64.1503 }
      ],
      patio: { name: 'Tanque de patio · Base El Tigre', lat: 8.9050, lng: -64.2600 },
      tank: { cap: 20000, fuel: 'gasoil', price: 0.5, baseTs: 0, baseLiters: 0 },
      tankLog: [],
      notices: {},
      gpsRadiusKm: 0.5,
      balances: {
        d1: { usd: 0, ves: 0, debtUsd: 0, debtVes: 0, since: 0 },
        d2: { usd: 0, ves: 0, debtUsd: 0, debtVes: 0, since: 0 },
        d3: { usd: 0, ves: 0, debtUsd: 5, debtVes: 0, since: 0 }
      },
      rate: 60,
      viatLimitEq: 40,
      priceRange: { min: 0.3, max: 0.8 },
      maxKmh: 90,
      audit: [],
      maint: [],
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
  // Unidades asignadas a otros choferes: siguen ocupadas hasta que las entreguen, aunque cambie el día
  function unitsInUse(db, exceptDriver) {
    const m = {};
    Object.entries(db.shifts).forEach(([d, sh]) => { if (d !== exceptDriver && sh && sh.unitId) { const us = db.users.find(x => x.id === d); m[sh.unitId] = us ? us.name : d; } });
    return m;
  }
  // Mantenimiento preventivo por horas (o km)
  function maintStatus(u) {
    if (!u.svc) return null;
    const next = (u.lastSvc || 0) + u.svc, left = next - u.last, soonAt = u.kind === 'h' ? 25 : 500;
    return { next, left, state: left <= 0 ? 'over' : left <= soonAt ? 'soon' : 'ok' };
  }
  function computeAlerts(db, r) {
    const a = [];
    const sh = db.shifts[r.driverId];
    if ((r.type === 'fuel' || r.type === 'expense') && !(sh && sh.day === dayKey(r.ts)))
      a.push({ code: 'hse', msg: 'Operación registrada sin inspección HSE firmada en el turno' });
    if (r.type === 'fuel') {
      const u = db.units.find(x => x.id === r.unitId);
      const perf = fuelPerf(u, r);
      if (perf != null && (perf < u.min || perf > u.max))
        a.push({ code: 'perf', msg: `Rendimiento anómalo: ${fmtNum(perf)} ${u.kind === 'km' ? 'km/L' : 'L/h'} (histórico de la unidad: ${fmtNum(u.min, 1)}–${fmtNum(u.max, 1)})` });
      if (r.liters > u.tank) a.push({ code: 'tank', msg: `Carga de ${fmtNum(r.liters, 0)} L supera la capacidad del tanque (${u.tank} L)` });
      const imp = impossibleHours(u, r.reading, r.ts, db.maxKmh);
      if (imp) a.push({ code: 'hours', msg: imp });
      if (r.dispatch === 'externa' && r.liters > 0 && db.priceRange) {
        const ppl = eqUsd(db, r) / r.liters;
        if (ppl < db.priceRange.min || ppl > db.priceRange.max) a.push({ code: 'price', msg: `Precio por litro fuera de rango: equivale a ${fmtUSD(ppl)}/L (esperado ${fmtUSD(db.priceRange.min)}–${fmtUSD(db.priceRange.max)})` });
      }
    }
    if (r.type === 'hse' && r.unitId) {
      const other = unitsInUse(db, r.driverId)[r.unitId];
      if (other) a.push({ code: 'conflict', msg: `Tomó una unidad que ya tenía asignada ${other} (registro hecho sin señal)` });
    }
    if (r.noInvoice) a.push({ code: 'nofact', msg: 'Gasto sin factura: revisar la foto del soporte' });
    if (r.gpsDenied) a.push({ code: 'gps', msg: 'Registro sin GPS real: el teléfono no dio la ubicación' });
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
    if (r.type === 'expense' && db.viatLimitEq > 0) {
      const day = dayKey(r.ts), tot = db.records.filter(x => x.id !== r.id && x.type === 'expense' && x.driverId === r.driverId && x.status !== 'rechazado' && dayKey(x.ts) === day).reduce((t, x) => t + eqUsd(db, x), 0) + eqUsd(db, r);
      if (tot > db.viatLimitEq) a.push({ code: 'viatday', msg: `Viáticos del día: equivalen a ${fmtUSD(tot)} entre $ y Bs., pasa el límite de ${fmtUSD(db.viatLimitEq)}` });
    }
    if (r.type === 'intento') a.push({ code: 'block', msg: r.reason });
    if (r.type === 'hse' && r.fails && r.fails.length) a.push({ code: 'hsefail', msg: 'Inspección con fallas: ' + r.fails.join(', ') });
    return a;
  }

  function applyRecord(db, r) {
    if (r.rate == null) r.rate = db.rate;
    if (!r.alerts) r.alerts = computeAlerts(db, r);
    const b = db.balances[r.driverId];
    if (r.type === 'fuel') {
      const u = db.units.find(x => x.id === r.unitId);
      r.prevReading = u.last;
      r.kind = u.kind; r.fuel = u.fuel;
      const pf = fuelPerf(u, r);
      r.perf = pf != null ? +pf.toFixed(2) : null;
      if (r.full === false) u.acc = +((u.acc || 0) + r.liters).toFixed(1);
      else { r.perfFrom = u.lastFull != null ? u.lastFull : u.last; r.perfLiters = +((u.acc || 0) + r.liters).toFixed(1); u.lastFull = r.reading; u.acc = 0; }
      if (r.dispatch === 'interna') r.cost = +(r.liters * (db.tank.price || 0)).toFixed(2);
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
      if (!db.balances[r.driverId]) db.balances[r.driverId] = { usd: 0, ves: 0, debtUsd: 0, debtVes: 0, since: 0 };
      const bb = db.balances[r.driverId];
      bb[r.currency] = +(bb[r.currency] + r.amount).toFixed(2);
    }
    if (r.type === 'cierre') {
      // El chofer solicita el cierre; la oficina liquida al recibir el dinero
      if (b) { r.expUsd = +(b.usd + (b.debtUsd || 0)).toFixed(2); r.expVes = +(b.ves + (b.debtVes || 0)).toFixed(2); }
      delete db.shifts[r.driverId];
    }
    db.records.push(r);
    return r;
  }

  // Liquidación en oficina: lo que falte entregar pasa como deuda a la próxima guardia
  function liquidate(db, driverId, recUsd, recVes, by) {
    const b = db.balances[driverId] || (db.balances[driverId] = { usd: 0, ves: 0, debtUsd: 0, debtVes: 0, since: 0 });
    const res = {};
    [['usd', 'Usd'], ['ves', 'Ves']].forEach(([c, C]) => {
      const E = +(b[c] + (b['debt' + C] || 0)).toFixed(2), got = c === 'usd' ? recUsd : recVes;
      const nw = +(E >= 0 ? E - got : E + got).toFixed(2);
      res['exp' + C] = E; res['rec' + C] = got; res['debt' + C] = Math.max(nw, 0); res['bal' + C] = Math.min(nw, 0);
      b['debt' + C] = Math.max(nw, 0); b[c] = Math.min(nw, 0);
    });
    const now = Date.now();
    let r = db.records.filter(x => x.type === 'cierre' && x.driverId === driverId && x.status === 'por_liquidar').sort((a, c) => c.ts - a.ts)[0];
    if (!r) { r = { id: uid(), type: 'cierre', driverId, ts: now, alerts: [], byOffice: true }; db.records.push(r); }
    db.records.filter(x => x.type === 'cierre' && x.driverId === driverId && x.status === 'por_liquidar' && x !== r).forEach(x => { x.status = 'liquidado'; x.liq = { ts: now, by, merged: true }; });
    r.status = 'liquidado'; r.liq = Object.assign({ ts: now, by, since: b.since || 0 }, res);
    b.since = now;
    const owes = res.debtUsd > 0 || res.debtVes > 0;
    notify(db, driverId, 'liquidado', owes ? `Guardia liquidada. Queda una deuda de ${[res.debtUsd > 0 ? fmtUSD(res.debtUsd) : '', res.debtVes > 0 ? fmtVES(res.debtVes) : ''].filter(Boolean).join(' y ')} para tu próxima guardia.` : 'Guardia liquidada. Quedas a paz y salvo.', now);
    return r;
  }
  // Cuentas del chofer desde su última liquidación
  function account(db, driverId) {
    const b = db.balances[driverId] || { usd: 0, ves: 0, debtUsd: 0, debtVes: 0, since: 0 }, since = b.since || 0;
    const a = { usd: { asig: 0, apr: 0, pend: 0, saldo: b.usd, deuda: b.debtUsd || 0 }, ves: { asig: 0, apr: 0, pend: 0, saldo: b.ves, deuda: b.debtVes || 0 } };
    db.records.filter(r => r.driverId === driverId && r.ts > since).forEach(r => {
      if (r.type === 'recarga') a[r.currency].asig += r.amount;
      const spends = r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa');
      if (spends && r.status === 'aprobado') a[r.currency].apr += r.amount;
      if (spends && r.status === 'pendiente') a[r.currency].pend += r.amount;
    });
    return a;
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
    db.units.forEach(u => { u.lastTs = Y - 6 * H; u.lastFull = u.last; u.acc = 0; });
    let inv = 48210;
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
      recs.push(Object.assign({ id: uid(), type: 'fuel', status: 'pendiente', gpsSim: true, full: true }, o.dispatch === 'externa' ? { invoice: 'F-' + (inv += 37) } : {}, o, loc, {
        photos: {
          tablero: { demo: 'tablero', value: rd, kind: u.kind, label: (u.kind === 'km' ? 'Odómetro · ' : 'Horómetro · ') + u.name, ts: o.ts, ...loc },
          surtidor: { demo: 'surtidor', fuel: u.fuel, liters: o.liters, amount: o.dispatch === 'externa' ? fmtMoney(o.currency, o.amount) : 'Despacho interno', label: o.dispatch === 'externa' ? 'Surtidor / Factura' : 'Surtidor · Tanque patio', ts: o.ts, ...loc }
        }
      }));
    };
    const exp = o => {
      const loc = jitter(P(o.projectId), 2);
      recs.push(Object.assign({ id: uid(), type: 'expense', status: 'pendiente', gpsSim: true }, o.noInvoice ? {} : { invoice: 'N-' + (inv += 53) }, o, loc, {
        photo: { demo: 'recibo', title: o.category, amount: fmtMoney(o.currency, o.amount), label: 'Recibo · ' + o.category, ts: o.ts, ...loc }
      }));
    };

    // Fondos asignados al inicio de la guardia
    const rec = (driverId, currency, amount, method, ref, ts) => recs.push({ id: uid(), type: 'recarga', status: 'aplicado', driverId, currency, amount, method, ref, ts, by: 'María González' });
    rec('d1', 'usd', 370, 'efectivo', 'Recibo 00231', Y + 5.5 * H); rec('d1', 'ves', 9500, 'pago_movil', '0412 · Ref. 58210934', Y + 5.5 * H);
    rec('d2', 'usd', 230, 'efectivo', 'Recibo 00232', Y + 5.6 * H); rec('d2', 'ves', 20000, 'transferencia', 'Banesco · Ref. 7781203', Y + 5.6 * H);
    rec('d3', 'usd', 285, 'efectivo', 'Recibo 00233', Y + 5.7 * H); rec('d3', 'ves', 1500, 'pago_movil', '0414 · Ref. 33019822', Y + 5.7 * H);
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
    const entrega = (driverId, unitId, ts, reading, pid) => { const u = db.units.find(x => x.id === unitId), loc = jitter(db.patio, 0.05);
      recs.push({ id: uid(), type: 'entrega', status: 'entregada', driverId, unitId, projectId: pid, ts, ...loc, gpsSim: true, reading, estado: 'ok', obs: '',
        photo: { demo: 'tablero', kind: u.kind, value: u.kind === 'km' ? fmtNum(reading, 0) + ' km' : fmtNum(reading, 1) + ' h', label: 'Entrega · ' + u.name, ts, ...loc }, signature: { demo: 'firma', name: names[driverId] } }); };
    hse('d3', 'U4', now - 4.6 * H, 'P1');
    entrega('d2', 'U2', now - 2.0 * H, 284110, 'P2');
    hse('d2', 'U3', now - 1.95 * H, 'P2');
    entrega('d3', 'U4', now - 0.7 * H, 5211.5, 'P1');
    recs.push({ id: uid(), type: 'cierre', status: 'por_liquidar', driverId: 'd3', unitId: null, ts: now - 0.6 * H, ...jitter(db.patio, 0.05), gpsSim: true });
    fuel({ driverId: 'd1', unitId: 'U1', projectId: 'P1', ts: now - 4.5 * H, dispatch: 'externa', stationId: 'E1', reading: 152340, liters: 52, currency: 'usd', amount: 26, method: 'efectivo', final: 'aprobado' });
    recs.push({ id: uid(), type: 'intento', status: 'pendiente', driverId: 'd2', unitId: 'U2', projectId: 'P2', ts: now - 4.15 * H, ...jitter(db.patio, 0.08), gpsSim: true, liters: 450, reading: 284110, reason: 'Intento bloqueado: 450 L supera la capacidad del tanque de Chuto Mack Granite (400 L)' });
    fuel({ driverId: 'd2', unitId: 'U2', projectId: 'P2', ts: now - 4 * H, dispatch: 'interna', reading: 284110, liters: 395, currency: 'usd', amount: 0, method: '' });
    exp({ driverId: 'd1', projectId: 'P1', ts: now - 3.5 * H, category: 'Comida', currency: 'usd', method: 'efectivo', amount: 12, reason: 'Almuerzo en ruta', final: 'aprobado' });
    exp({ driverId: 'd2', projectId: 'P2', ts: now - 3.2 * H, category: 'Peaje', currency: 'ves', method: 'pago_movil', amount: 450, noInvoice: true, reason: 'Peaje vía Anaco – El Tigre' });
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
    // Tanque del patio: medición, llegada de cisterna y medición con faltante
    db.tank.baseTs = Y - 8 * 24 * H; db.tank.baseLiters = 5200;
    db.tankLog.push({ id: uid(), type: 'medicion', ts: Y - 8 * 24 * H, liters: 5200, expected: 5200, diff: 0, short: false, by: 'María González' });
    tankEvent(db, { type: 'cisterna', ts: Y - 5 * 24 * H, liters: 12000, costUsd: 6000, guia: 'GD-004512', by: 'María González', photo: { demo: 'recibo', head: 'GUÍA DE DESPACHO', title: 'Gasoil 12.000 L', amount: 'GD-004512', label: 'Guía de despacho · Cisterna', ts: Y - 5 * 24 * H, lat: db.patio.lat, lng: db.patio.lng } });
    tankEvent(db, { type: 'medicion', ts: Y + 8 * H, liters: 16880, by: 'María González' });
    db.maint.push({ id: uid(), unitId: 'U5', ts: Y - 40 * 24 * H, reading: 95000, by: 'María González', note: 'Cambio de aceite y filtros' });
    log(db, 'María González', 'Registró la llegada de una cisterna de 12.000 L (guía GD-004512)'); db.audit[0].ts = Y - 5 * 24 * H;
    // Avisos para los choferes
    notify(db, 'd3', 'rechazo', 'Te rechazaron un gasto de $\u00a035.00 (Reparación menor): Sin orden de trabajo de mantenimiento', Y + 16 * H);
    notify(db, 'd1', 'aprobado', 'Te aprobaron la carga de combustible de $\u00a026.00', now - 3 * H);
    return db;
  }

  /* ---------- Almacenamiento ---------- */
  // Copia local en el equipo (funciona sin señal) + copia central en Supabase cuando está configurada
  function load() {
    try { const s = localStorage.getItem(KEY); if (s) { const d = JSON.parse(s); if (d && d.version === 7) return d; } } catch (e) { }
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
  const BASE_KEY = 'tmg_base_v1', REV_KEY = 'tmg_rev_v1', DIRTY_KEY = 'tmg_dirty_v1', ROW = 'main', BUCKET = 'fotos';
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
  const TYPE = { fuel: 'Combustible', expense: 'Viático', hse: 'Inspección HSE', intento: 'Intento bloqueado', recarga: 'Recarga de saldo', cierre: 'Cierre de guardia', entrega: 'Entrega de unidad' };
  const METHOD = { efectivo: 'Efectivo', pago_movil: 'Pago Móvil', transferencia: 'Transferencia', otro: 'Otro' };
  function describe(db, r) {
    const u = db.units.find(x => x.id === r.unitId), p = db.projects.find(x => x.id === r.projectId), d = db.users.find(x => x.id === r.driverId);
    let detail = '', amount = '';
    if (r.type === 'fuel') {
      const k = r.kind || (u && u.kind);
      detail = `${fmtNum(r.liters, 1)} L ${FUEL[r.fuel || (u && u.fuel)] || ''}${r.full === false ? ' (carga parcial)' : ''} · ${r.dispatch === 'externa' ? 'Estación externa' : 'Tanque interno patio'} · ${k === 'km' ? fmtNum(r.reading, 0) + ' km' : fmtNum(r.reading, 1) + ' h'}`;
      amount = r.dispatch === 'externa' ? fmtMoney(r.currency, r.amount) : '—';
    } else if (r.type === 'expense') { detail = `${r.category} · ${r.reason || ''}`; amount = fmtMoney(r.currency, r.amount); }
    else if (r.type === 'hse') detail = r.noUnit ? 'Inicio de turno sin unidad de la empresa · solo gastos' : (r.fails && r.fails.length) ? `${r.fails.length} punto(s) con falla · firmado` : 'Todo conforme · firmado';
    else if (r.type === 'intento') detail = r.reason;
    else if (r.type === 'recarga') { detail = `${METHOD[r.method] || 'Recarga'}${r.ref ? ' · ' + r.ref : ''}`; amount = '+ ' + fmtMoney(r.currency, r.amount); }
    else if (r.type === 'cierre') {
      if (r.status === 'liquidado' && r.liq && !r.liq.merged) {
        const dd = [r.liq.debtUsd > 0 ? fmtUSD(r.liq.debtUsd) : '', r.liq.debtVes > 0 ? fmtVES(r.liq.debtVes) : ''].filter(Boolean);
        detail = `Liquidado por ${r.liq.by}${r.byOffice ? ' en oficina' : ''} · ${dd.length ? 'queda deuda de ' + dd.join(' y ') : 'a paz y salvo'}`;
      } else if (r.status === 'liquidado') detail = 'Liquidado junto con un cierre posterior';
      else detail = 'Solicita cierre · pendiente de liquidar en oficina';
    }
    else if (r.type === 'entrega') { const k = r.kind || (u && u.kind); detail = `Lectura final ${k === 'h' ? fmtNum(r.reading, 1) + ' h' : fmtNum(r.reading, 0) + ' km'} · ${r.estado === 'novedad' ? 'Con novedad: ' + (r.obs || '') : 'Sin novedad'}`; }
    return { driver: d ? d.name : '—', unit: u ? u.name : '—', project: p ? p.name : '—', detail, amount };
  }
  function statusBadge(r) {
    const m = { pendiente: ['b-amber', 'Pendiente'], aprobado: ['b-green', 'Aprobado'], rechazado: ['b-red', 'Rechazado'], firmado: ['b-blue', 'Firmado'], revisado: ['b-gray', 'Revisado'], aplicado: ['b-blue', 'Aplicado'], cerrado: ['b-gray', 'Cerrado'], entregada: ['b-blue', 'Entregada'], por_liquidar: ['b-amber', 'Por liquidar'], liquidado: ['b-green', 'Liquidado'] };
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
    KEY, QKEY, CLOUD, ready, cloudStatus, pull, uid, dayKey, fmtTime, fmtDate, fmtDateTime, fmtNum, fmtUSD, fmtVES, fmtMoney, clone, esc, haversine, jitter,
    icon, HSE_ITEMS, TYPE, METHOD, ROLE, FUEL, dIn, fmtIso, expStatus, expText, certName, certExp, unitBlocks, eqUsd, log, fuelPerf, askNewPass, expirations, tankLevel, tankEvent, tankStatus, notify, unseen, liquidate, account, impossibleHours, maintStatus, unitsInUse, load, save, reset, applyRecord, rejectRecord, computeAlerts,
    getQueue, isOnline, isForcedOffline, setForcedOffline, effectiveDb, submit, sync,
    currentTheme, applyTheme, toggleTheme, useRealGPS, setRealGPS, getGPS,
    settle, demoPhoto, photoSrc, stampFile, describe, statusBadge, toast, lightbox
  };
})();
