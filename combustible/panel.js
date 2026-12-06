/* TRANSMAGOCA · Control de combustible · Panel web de la oficina */
(function () {
  'use strict';
  const T = TMG, $ = s => document.querySelector(s), ic = T.icon, esc = T.esc;
  const SESS = 'tmg_comb_sess_panel';
  let me = null, tab = 'monitor', openId = null, map = null;
  const filt = { date: 'hoy', driver: '', unit: '', type: '' };
  const rep = { period: 'mes' };
  const tq = { period: '30' };
  let seen = new Set(), fresh = new Set();

  const TYPE_BADGE = { fuel: 'b-blue', toma: 'b-green', entrega: 'b-blue', asignacion: 'b-gray', devolucion: 'b-amber', solicitud: 'b-gray', llenado: 'b-green', medicion: 'b-gray', intento: 'b-red' };
  const today = () => T.dayKey(Date.now());
  const isToday = ts => T.dayKey(ts) === today();
  const activeAlert = r => r.alerts && r.alerts.length && !r.ack && r.status !== 'rechazado';
  const startOf = k => { const d = new Date(); d.setHours(0, 0, 0, 0); if (k === 'semana') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); if (k === 'mes' || k === 'mesant') d.setDate(1); if (k === 'mesant') d.setMonth(d.getMonth() - 1); return d.getTime(); };
  function inPeriod(ts, sel) {
    if (sel === 'hoy') return isToday(ts);
    if (sel === 'ayer') { const y = new Date(); y.setDate(y.getDate() - 1); return T.dayKey(ts) === T.dayKey(y); }
    if (sel === 'semana' || sel === 'mes') return ts >= startOf(sel);
    if (sel === 'mesant') return ts >= startOf('mesant') && ts < startOf('mes');
    if (sel === '7') return ts >= Date.now() - 7 * 864e5;
    if (sel === '30') return ts >= Date.now() - 30 * 864e5;
    return true;
  }
  const PERIOD = { hoy: 'Hoy', ayer: 'Ayer', semana: 'Esta semana', mes: 'Este mes', mesant: 'Mes anterior', '7': 'Últimos 7 días', '30': 'Últimos 30 días', todo: 'Todo el historial' };
  const drivers = db => db.users.filter(u => u.role === 'chofer');
  const uName = (db, id) => (db.users.find(u => u.id === id) || {}).name || '—';
  const unName = (db, id) => (db.units.find(u => u.id === id) || {}).name || '—';
  const tbl = (head, rows, foot) => `<table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="muted">Sin datos en este período</td></tr>`}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table>`;
  const pcard = (title, desc, body, extra) => `<div class="card"><div class="panel-card" style="padding-bottom:0;display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><h2>${title}</h2>${desc ? `<p class="desc" style="margin-bottom:6px">${desc}</p>` : ''}</div>${extra || ''}</div><div class="tbl-wrap no-max">${body}</div></div>`;

  /* ---------- Login ---------- */
  function renderLogin() {
    $('#root').innerHTML = `<div class="p-login"><img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA"><div class="card">
      <h2 style="font-size:18px;color:var(--head);margin-bottom:4px">Control de combustible</h2><p class="hint" style="margin-bottom:20px">Panel de la oficina. Acceso solo para personal autorizado.</p>
      <div class="field"><label>Usuario</label><input class="input" id="lu" autocomplete="username" autocapitalize="none"></div>
      <div class="field"><label>Contraseña</label><input class="input" id="lp" type="password" autocomplete="current-password"></div>
      <div id="lerr" class="alert-box hidden" style="margin-bottom:12px"></div>
      <button class="btn btn-primary btn-block" id="lgo">${ic('lock', 18)} Entrar</button>
      <p class="hint" style="margin-top:14px">Usuarios de prueba: <a href="#" id="fill" style="color:inherit"><b>admin / admin</b></a> (Administrador) · <a href="#" id="fill2" style="color:inherit"><b>analista / analista</b></a> (Analista)</p>
    </div></div>`;
    $('#fill').onclick = e => { e.preventDefault(); $('#lu').value = 'admin'; $('#lp').value = 'admin'; };
    $('#fill2').onclick = e => { e.preventDefault(); $('#lu').value = 'analista'; $('#lp').value = 'analista'; };
    const go = async () => {
      await T.ready;
      const u = T.load().users.find(x => x.user === $('#lu').value.trim().toLowerCase());
      const err = m => { $('#lerr').classList.remove('hidden'); $('#lerr').innerHTML = ic('alert', 18) + `<span>${m}</span>`; };
      if (!u || u.pass !== $('#lp').value) return err('Usuario o contraseña incorrectos.');
      if (u.active === false) return err('Usuario desactivado. Consulta con administración.');
      if (u.role === 'chofer' || u.role === 'supervisor') return err('Los choferes y el supervisor de campo ingresan por la aplicación del teléfono.');
      const enter = () => { sessionStorage.setItem(SESS, u.id); me = T.load().users.find(x => x.id === u.id); render(); };
      if (u.tempPass) return T.askNewPass(u.id, enter);
      enter();
    };
    $('#lgo').onclick = go; $('#lp').onkeydown = e => { if (e.key === 'Enter') go(); };
  }

  /* ---------- Layout ---------- */
  const TITLES = { monitor: ['Monitoreo en vivo', 'Cargas, tomas y entregas de unidades, tanque y dinero del día'], dinero: ['Dinero del día', 'Asignaciones diarias en bolívares, devoluciones y deudas'], tanque: ['Tanque de gasoil', 'Llenados, despachos con contador, mediciones y solicitudes'], flota: ['Flota', 'Unidades, estado, daños y mantenimiento preventivo'], reportes: ['Reportes', 'Gasto en combustible, kilómetros, horas y daños por unidad'], usuarios: ['Usuarios', 'Accesos y datos del personal'], config: ['Configuración', 'Tasa BCV, controles, tanque y bitácora'] };
  const isAdmin = () => me && me.role === 'admin';
  const adminOnly = txt => `<div class="hint lock-note">${ic('lock', 14)} ${txt || 'Solo el administrador puede hacer cambios aquí.'}</div>`;
  function render() {
    if (!me) return renderLogin();
    const db = T.load();
    const nAlerts = db.records.filter(activeAlert).length, nRet = db.records.filter(r => r.type === 'devolucion' && r.status === 'por_confirmar').length, nReq = db.records.filter(r => r.type === 'solicitud' && r.status === 'pendiente').length;
    const [title, sub] = TITLES[tab];
    const nb = (k, icn, txt, cnt) => `<button class="nav-btn ${tab === k ? 'on' : ''}" data-tab="${k}">${ic(icn, 19)} ${txt}${cnt ? `<span class="cnt">${cnt}</span>` : ''}</button>`;
    $('#root').innerHTML = `<div class="p-layout">
      <nav class="p-side">
        <div class="logo-wrap"><img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA"><div class="side-sub">Control de combustible</div></div>
        ${nb('monitor', 'activity', 'Monitoreo', nAlerts)}${nb('dinero', 'wallet', 'Dinero del día', nRet)}${nb('tanque', 'droplet', 'Tanque de gasoil', nReq)}${nb('flota', 'truck', 'Flota')}${nb('reportes', 'file', 'Reportes')}
        ${isAdmin() ? nb('usuarios', 'users', 'Usuarios') + nb('config', 'shield', 'Configuración') : ''}
        <div class="foot">Datos de demostración.${isAdmin() ? `<br><a href="#" id="reset" style="color:#FFB81C;font-weight:600">Restablecer datos de prueba</a>` : ''}</div>
      </nav>
      <section class="p-main">
        <header class="p-head">
          <div><h1>${title}</h1><div class="sub">${sub} · ${new Date().toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>
          <div class="right">
            <span class="live" id="cloudChip"></span>
            <button class="icon-btn" id="themeBtn" data-theme-icon title="Modo día / noche"></button>
            <div style="text-align:right;line-height:1.2"><b style="font-size:13.5px;color:var(--head)">${esc(me.name)}</b><div class="hint">${T.ROLE[me.role] || ''}</div></div>
            <button class="icon-btn" id="outBtn" title="Salir">${ic('logout', 18)}</button>
          </div>
        </header>
        <div class="p-content" id="content"></div>
      </section></div>`;
    T.applyTheme(); paintCloud();
    $('#themeBtn').onclick = () => T.toggleTheme();
    $('#outBtn').onclick = () => { sessionStorage.removeItem(SESS); me = null; closeDrawer(); render(); };
    if ($('#reset')) $('#reset').onclick = e => { e.preventDefault(); if (confirm('¿Restablecer todos los datos de prueba?')) { T.reset(); seen = new Set(T.load().records.map(r => r.id)); fresh.clear(); closeDrawer(); render(); T.toast('Datos de prueba restablecidos', 'ok'); } };
    document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
    if ((tab === 'usuarios' || tab === 'config') && !isAdmin()) tab = 'monitor';
    ({ monitor: renderMonitor, dinero: renderDinero, tanque: renderTanque, flota: renderFlota, reportes: renderReportes, usuarios: renderUsuarios, config: renderConfig })[tab](db, $('#content'));
    $('#content').querySelectorAll('[data-tab-go]').forEach(b => b.onclick = () => { tab = b.dataset.tabGo; render(); });
    $('#content').querySelectorAll('[data-open]').forEach(b => b.onclick = () => openDrawer(b.dataset.open));
  }

  /* ---------- Monitoreo ---------- */
  const NB_MAX = 4;
  function noticeCard(icon, title, rows, tabK, btn) {
    if (!rows.length) return '';
    const more = rows.length - NB_MAX;
    return `<div class="card nb-card">
      <div class="nb-head">${ic(icon, 17)}<span>${title}</span><span class="nb-count">${rows.length}</span></div>
      <ul class="nb-list">${rows.slice(0, NB_MAX).map(r => `<li class="nb-row t-${r.tone}"><i class="nb-dot"></i><div class="nb-txt"><b>${esc(r.main)}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ''}</div><span class="nb-st">${esc(r.status)}</span></li>`).join('')}</ul>
      <button class="nb-more" data-tab-go="${tabK}">${more > 0 ? `Ver ${more} más` : btn} ${ic('chevron', 14)}</button></div>`;
  }
  function maintText(u) {
    const m = T.maintStatus(u); if (!m) return null;
    const unit = u.kind === 'h' ? 'h' : 'km', dec = u.kind === 'h' ? 1 : 0;
    return { m, txt: m.state === 'over' ? `Vencido hace ${T.fmtNum(-m.left, dec)} ${unit}` : `Faltan ${T.fmtNum(m.left, dec)} ${unit}` };
  }
  function maintNotice(db) {
    const rows = db.units.map(u => ({ u, t: maintText(u) })).filter(x => x.t && x.t.m.state !== 'ok')
      .sort((a, b) => a.t.m.left / a.u.svc - b.t.m.left / b.u.svc)
      .map(({ u, t }) => ({ tone: t.m.state === 'over' ? 'red' : 'amber', main: u.name, sub: `Servicio cada ${T.fmtNum(u.svc, 0)} ${u.kind === 'h' ? 'h' : 'km'}`, status: t.txt }));
    return noticeCard('clock', 'Mantenimiento preventivo', rows, 'flota', 'Ver flota');
  }
  function tankNotice(db) {
    const t = T.tankStatus(db), rows = [];
    const reqs = db.records.filter(r => r.type === 'solicitud' && r.status === 'pendiente');
    if (reqs.length) rows.push({ tone: 'amber', main: `${reqs.length} solicitud${reqs.length === 1 ? '' : 'es'} de gasoil`, sub: 'Esperando al supervisor de campo', status: T.fmtNum(reqs.reduce((a, r) => a + r.liters, 0), 0) + ' L' });
    if (t.short) rows.push({ tone: 'red', main: 'Faltante en el tanque', sub: `Medición del ${T.fmtDate(t.lastMed.ts)}`, status: `${T.fmtNum(-t.lastMed.diff, 0)} L` });
    if (t.state !== 'ok') rows.push({ tone: t.state === 'red' ? 'red' : 'amber', main: 'Nivel del tanque', sub: `${T.fmtNum(t.level, 0)} L disponibles`, status: `${T.fmtNum(t.pct * 100, 0)}%` });
    if (t.medDue) rows.push({ tone: 'amber', main: 'Medición con varilla', sub: 'Pasaron más de 7 días', status: 'Pendiente' });
    return noticeCard('droplet', 'Tanque de gasoil', rows, 'tanque', 'Ver tanque');
  }
  function moneyNotice(db) {
    const rows = [];
    db.records.filter(r => r.type === 'devolucion' && r.status === 'por_confirmar').sort((a, b) => a.ts - b.ts).forEach(r => rows.push({ tone: 'amber', main: uName(db, r.driverId), sub: `Devolución del ${T.fmtDate(r.ts)} por confirmar`, status: T.fmtVES(r.amount) }));
    drivers(db).forEach(u => { const sh = db.shifts[u.id]; if (sh && sh.day === today() && !db.records.some(r => r.type === 'asignacion' && r.driverId === u.id && isToday(r.ts))) rows.push({ tone: 'red', main: u.name, sub: 'Tomó unidad y no tiene asignación hoy', status: 'Sin dinero' }); });
    return noticeCard('wallet', 'Dinero del día', rows, 'dinero', 'Ver dinero');
  }
  function renderMonitor(db, el) {
    const td = db.records.filter(r => isToday(r.ts) && r.status !== 'rechazado'), fuelT = td.filter(r => r.type === 'fuel');
    const L = f => fuelT.filter(f).reduce((a, r) => a + r.liters, 0);
    const asig = td.filter(r => r.type === 'asignacion').reduce((a, r) => a + r.amount, 0), spent = fuelT.filter(r => r.dispatch === 'externa'), spentBs = spent.reduce((a, r) => a + r.amount, 0), spentUsd = spent.reduce((a, r) => a + T.usdOf(r), 0);
    const inHand = drivers(db).reduce((a, u) => a + Math.max(0, (db.balances[u.id] || {}).bs || 0), 0);
    const nAlerts = db.records.filter(activeAlert).length, t = T.tankStatus(db);
    const onUnit = Object.values(db.shifts).filter(sh => sh && sh.day === today() && sh.unitId).length;
    const list = filtered(db);
    const sel = (id, label, opts, val) => `<div class="field"><label>${label}</label><select class="select" data-f="${id}">${opts.map(([v, tx]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(tx)}</option>`).join('')}</select></div>`;
    el.innerHTML = `
      <div class="metrics">
        <div class="card metric"><div class="lbl">${ic('droplet', 16)} Litros de hoy</div><div class="val">${T.fmtNum(L(() => true), 0)} L</div>
          <div class="split"><span>Gasoil <b>${T.fmtNum(L(r => r.fuel === 'gasoil'), 0)} L</b></span><span>Gasolina <b>${T.fmtNum(L(r => r.fuel === 'gasolina'), 0)} L</b></span></div>
          <div class="split"><span>Estación <b>${T.fmtNum(L(r => r.dispatch === 'externa'), 0)} L</b></span><span>Tanque <b>${T.fmtNum(L(r => r.dispatch === 'interna'), 0)} L</b></span></div></div>
        <div class="card metric"><div class="lbl">${ic('wallet', 16)} Dinero de hoy</div><div class="val">${T.fmtVES(spentBs)}</div><div class="foot">Gastado en estación · equivale a <b>${T.fmtUSD(spentUsd)}</b></div>
          <div class="split"><span>Asignado <b>${T.fmtVES(asig)}</b></span><span>En manos <b>${T.fmtVES(inHand)}</b></span></div></div>
        <div class="card metric ${nAlerts ? 'alert' : ''}"><div class="lbl">${ic('alert', 16)} Alertas pendientes</div><div class="val">${nAlerts}</div><div class="foot">Requieren revisión</div></div>
        <div class="card metric ${t.state !== 'ok' || t.short ? 'warn' : ''}"><div class="lbl">${ic('truck', 16)} Tanque y flota</div><div class="val">${T.fmtNum(t.pct * 100, 0)}% <small>del tope</small></div><div class="foot">${T.fmtNum(t.level, 0)} L en el tanque · ${onUnit} unidad${onUnit === 1 ? '' : 'es'} en uso</div></div>
      </div>
      ${(() => { const n = moneyNotice(db) + tankNotice(db) + maintNotice(db); return n ? `<div class="nb-grid">${n}</div>` : ''; })()}
      <div class="card filters">
        ${sel('date', 'Fecha', Object.entries(PERIOD).map(([k, tx]) => k === 'hoy' ? [k, 'Hoy y pendientes'] : [k, tx]), filt.date)}
        ${sel('driver', 'Persona', [['', 'Todos'], ...db.users.filter(u => u.role === 'chofer' || u.role === 'supervisor').map(u => [u.id, u.name])], filt.driver)}
        ${sel('unit', 'Unidad', [['', 'Todas'], ...db.units.map(u => [u.id, u.name])], filt.unit)}
        ${sel('type', 'Tipo', [['', 'Todos'], ...Object.entries(T.TYPE), ['alert', 'Solo con alertas']], filt.type)}
        <div class="btns"><button class="btn btn-outline btn-sm" id="xls">${ic('download', 16)} Excel</button></div>
      </div>
      <div class="card tbl-wrap">
        ${list.length ? `<table class="tbl"><thead><tr><th>Hora</th><th>Tipo</th><th>Persona</th><th>Unidad</th><th>Detalle</th><th>Monto</th><th>Estado</th><th></th></tr></thead><tbody>
        ${list.map(r => { const d = T.describe(db, r), al = activeAlert(r);
          return `<tr data-id="${r.id}" class="${al ? 'flag' : ''} ${fresh.has(r.id) ? 'new' : ''}" ${r.alerts && r.alerts.length ? `title="${esc(r.alerts.map(a => a.msg).join(' · '))}"` : ''}>
            <td><div class="cell-main num">${T.fmtTime(r.ts)}</div><div class="cell-sub">${isToday(r.ts) ? 'Hoy' : T.fmtDate(r.ts)}</div></td>
            <td><span class="badge ${TYPE_BADGE[r.type]}">${T.TYPE[r.type]}</span></td>
            <td class="cell-main">${esc(d.driver)}</td><td>${r.unitId ? esc(d.unit) : '—'}</td>
            <td style="max-width:360px">${esc(d.detail)}${r.offline ? `<div class="cell-sub">${ic('cloud', 12)} Registrado sin señal · sincronizado ${T.fmtTime(r.syncedAt)}</div>` : ''}</td>
            <td class="num cell-main">${esc(d.amount || '')}</td><td>${T.statusBadge(r)}</td>
            <td>${r.alerts && r.alerts.length ? `<span class="badge ${al ? 'b-red' : 'b-gray'}">${ic('alert', 13)} ${r.alerts.length}</span>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">No hay registros con estos filtros.</div>'}
      </div>`;
    el.querySelectorAll('[data-f]').forEach(s => s.onchange = () => { filt[s.dataset.f] = s.value; render(); });
    el.querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => openDrawer(tr.dataset.id));
    $('#xls').onclick = () => exportMonitor(db, list);
    setTimeout(() => fresh.clear(), 3200);
  }
  const pendingish = r => activeAlert(r) || r.status === 'pendiente' || r.status === 'por_confirmar';
  function filtered(db) {
    const carry = r => filt.date === 'hoy' && pendingish(r);
    return db.records.filter(r => (inPeriod(r.ts, filt.date) || carry(r)) && (!filt.driver || r.driverId === filt.driver) && (!filt.unit || r.unitId === filt.unit) && (!filt.type || (filt.type === 'alert' ? r.alerts && r.alerts.length : r.type === filt.type)))
      .sort((a, b) => (activeAlert(b) - activeAlert(a)) || (pendingish(b) - pendingish(a)) || b.ts - a.ts).slice(0, 400);
  }

  /* ---------- Detalle de un registro ---------- */
  function closeDrawer() { openId = null; $('#drawer').classList.remove('open'); $('#dbg').classList.remove('open'); if (map) { map.remove(); map = null; } }
  $('#dbg').onclick = closeDrawer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
  const fig = (src, cap, contain) => src ? `<figure data-img="1"><img src="${T.photoSrc(src)}" alt="" ${contain ? 'style="object-fit:contain;background:#fff"' : ''}><figcaption>${cap}</figcaption></figure>` : '';
  function openDrawer(id) {
    const db = T.load(), r = db.records.find(x => x.id === id);
    if (!r) return closeDrawer();
    openId = id;
    const d = T.describe(db, r), u = db.units.find(x => x.id === r.unitId), k = r.kind || (u && u.kind);
    const kv = [['Fecha y hora', T.fmtDateTime(r.ts)], ['Registrado por', d.driver]];
    if (u) kv.push(['Unidad', `${u.name} · ${u.plate}`]);
    let photos = '', extra = '';
    const readKV = () => kv.push([k === 'h' ? 'Horómetro' : 'Kilometraje', r.prevReading != null ? `${T.fmtRead(k, r.prevReading)} → ${T.fmtRead(k, r.reading)}` : T.fmtRead(k, r.reading)]);
    if (r.type === 'fuel') {
      kv.push(['Origen', r.dispatch === 'externa' ? 'Estación de servicio' : 'Tanque de gasoil del proyecto'], ['Litros', `${T.fmtNum(r.liters, 1)} L ${T.FUEL[r.fuel] || ''}${u ? ` (tanque de ${u.tank} L)` : ''}`]);
      readKV();
      kv.push(['Rendimiento', r.perf != null ? `${T.fmtNum(r.perf)} ${k === 'km' ? 'km/L' : 'L/h'} (esperado ${T.fmtNum(u.min, 1)}–${T.fmtNum(u.max, 1)})` : r.full === false ? 'Carga parcial: no calcula rendimiento' : '—']);
      if (r.dispatch === 'externa') kv.push(['Monto', T.fmtVES(r.amount)], ['Tasa BCV del día', T.fmtNum(r.rate, 2) + ' Bs./$'], ['Equivale a', T.fmtUSD(T.usdOf(r))], ['Precio por litro', `${T.fmtVES(r.amount / r.liters)} · ${T.fmtUSD(T.usdOf(r) / r.liters)}`], ['Factura', r.noInvoice ? 'Sin factura' : (r.invoice || '—')]);
      else { kv.push(['Contador', `${T.fmtNum(r.meterStart, 0)} → ${T.fmtNum(r.meterEnd, 0)}`]); if (r.approved != null) kv.push(['Aprobado por el supervisor', `${T.fmtNum(r.approved, 0)} L`]); if (r.operator) kv.push(['Operador', r.operator]); if (r.bySupervisor) kv.push(['Despacho', 'Hecho por el supervisor de campo']); kv.push(['Costo (precio promedio del tanque)', `${T.fmtVES(r.costBs)} · ${T.fmtUSD(r.costUsd)}`]); }
      photos = `<div><div class="h3">Fotos</div><div class="photos">${fig(r.photos.tablero, k === 'h' ? 'Horómetro' : 'Tablero')}${fig(r.photos.factura || r.photos.contador, r.dispatch === 'externa' ? 'Surtidor / factura' : 'Contador del tanque')}</div></div>`;
    }
    if (r.type === 'toma' || r.type === 'entrega') {
      readKV(); kv.push(['Combustible', T.levelText(r.level)]);
      if (r.type === 'toma' && r.prev) kv.push(['Entrega anterior', `${uName(db, r.prev.driverId)} · ${T.fmtDateTime(r.prev.ts)} · ${T.fmtRead(k, r.prev.reading)} · ${T.levelText(r.prev.level)}`], ['¿Coincide?', r.agree === false ? 'No: ' + (r.disagreeNote || '') : 'Sí']);
      if (r.type === 'entrega') { if (r.expLevel != null) kv.push(['Nivel esperado por cargas y recorrido', Math.round(r.expLevel * 100) + '%']); kv.push(['Estado', r.estado === 'novedad' ? 'Con novedad: ' + r.obs : 'Sin novedad']); }
      if (r.type === 'toma') extra = `<div class="card" style="padding:16px"><div class="h3">Inspección HSE</div>${T.HSE_ITEMS.map(it => { const ok = (r.checks || {})[it.id] === 'ok'; return `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--border)"><div><b style="font-size:14px">${it.t}</b>${!ok && r.obs && r.obs[it.id] ? `<div class="hint">${esc(r.obs[it.id])}</div>` : ''}</div><span class="badge ${ok ? 'b-green' : 'b-red'}">${ok ? 'Conforme' : 'Falla'}</span></div>`; }).join('')}</div>`;
      const fp = Object.entries(r.failPhotos || {}).map(([fid, src]) => fig(src, 'Falla · ' + ((T.HSE_ITEMS.find(x => x.id === fid) || {}).t || ''))).join('');
      photos = `<div><div class="h3">Fotos y firma</div><div class="photos">${fig(r.photo, 'Tablero')}${fig(r.damagePhoto, 'Daño reportado')}${fp}${fig(r.signature, 'Firma', true)}</div></div>`;
    }
    if (r.type === 'asignacion') { kv.push(['Monto del día', T.fmtVES(r.planned)]); if (Math.abs(r.pendApplied || 0) > 0.004) kv.push([r.pendApplied > 0 ? 'Deuda descontada' : 'Saldo a favor sumado', T.fmtVES(Math.abs(r.pendApplied))]); kv.push(['Transferido', T.fmtVES(r.amount)], ['Referencia', r.ref || '—'], ['Tasa BCV del día', T.fmtNum(r.rate, 2) + ' Bs./$ · equivale a ' + T.fmtUSD(r.amount / r.rate)], ['Asignado por', r.by || '—']); }
    if (r.type === 'devolucion') {
      kv.push(['Monto declarado', T.fmtVES(r.amount)], ['Referencia', r.ref || '—'], ['Le quedaba al chofer', T.fmtVES(r.expected)]);
      if (r.conf) kv.push(['Recibido en la oficina', T.fmtVES(r.conf.received)], ['Diferencia', r.conf.diff > 0.004 ? `Faltan ${T.fmtVES(r.conf.diff)} (deuda)` : r.conf.diff < -0.004 ? `La empresa le debe ${T.fmtVES(-r.conf.diff)}` : 'Ninguna'], ['Confirmado por', `${r.conf.by} · ${T.fmtDateTime(r.conf.ts)}`]);
    }
    if (r.type === 'solicitud') { kv.push(['Litros pedidos', T.fmtNum(r.liters, 0) + ' L']); if (r.approved != null) kv.push(['Litros aprobados', T.fmtNum(r.approved, 0) + ' L']); if (r.note) kv.push(['Nota', r.note]); if (r.decidedBy) kv.push(['Decidió', `${r.decidedBy} · ${T.fmtDateTime(r.decidedAt)}`]); }
    if (r.type === 'llenado') {
      kv.push(['Proveedor', r.provider || '—'], ['Guía / factura', r.guia || '—'], ['Litros según guía', T.fmtNum(r.liters, 0) + ' L'], ['Costo total', `${T.fmtVES(r.costBs)} · ${T.fmtUSD(r.costUsd)} (tasa ${T.fmtNum(r.rate, 2)})`], ['Costo por litro', `${T.fmtVES(r.costBs / r.liters)} · ${T.fmtUSD(r.costUsd / r.liters)}`]);
      if (r.varBefore != null) kv.push(['Varilla', `${T.fmtNum(r.varBefore, 0)} → ${T.fmtNum(r.varAfter, 0)} L (recibidos ${T.fmtNum(r.varAfter - r.varBefore, 0)} L)`]);
      photos = `<div><div class="h3">Soporte</div><div class="photos">${fig(r.photo, 'Guía de despacho')}</div></div>`;
    }
    if (r.type === 'medicion') kv.push(['Litros medidos', T.fmtNum(r.liters, 0) + ' L'], ['El sistema esperaba', T.fmtNum(r.expected, 0) + ' L'], ['Diferencia', T.fmtNum(r.diff, 0) + ' L']);
    if (r.type === 'intento') { if (r.liters != null) kv.push(['Litros intentados', T.fmtNum(r.liters, 1) + ' L']); if (r.reading != null) kv.push(['Lectura ingresada', T.fmtRead(k, r.reading)]); }
    if (r.lat != null) kv.push(['Coordenadas GPS', `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}${r.gpsSim ? ' (sim.)' : ''}`]);
    if (r.offline) kv.push(['Conectividad', `Registrado sin señal · sincronizado ${T.fmtDateTime(r.syncedAt)}`]);
    if (r.reviewedAt) kv.push([r.status === 'rechazado' ? 'Rechazado por' : 'Revisado por', `${r.reviewedBy} · ${T.fmtDateTime(r.reviewedAt)}`]);
    if (r.rejectReason) kv.push(['Motivo del rechazo', r.rejectReason]);
    const canReview = r.type === 'fuel' && r.status === 'pendiente';
    const canConfirm = r.type === 'devolucion' && r.status === 'por_confirmar';
    const canAck = !canReview && activeAlert(r);
    $('#drawer').innerHTML = `
      <div class="d-head"><div><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><span class="badge ${TYPE_BADGE[r.type]}">${T.TYPE[r.type]}</span>${T.statusBadge(r)}</div>
        <h2>${esc(d.driver)} · ${T.fmtTime(r.ts)}</h2><div class="hint">${esc(d.detail)}</div></div>
        <button class="icon-btn" id="dclose" title="Cerrar">${ic('x', 18)}</button></div>
      <div class="d-body">
        ${r.alerts && r.alerts.length ? `<div class="alert-list">${r.alerts.map(a => `<div class="alert-box">${ic('alert', 18)}<span>${esc(a.msg)}</span></div>`).join('')}${r.ack ? `<div class="hint">Revisado por ${esc(r.ack.by)} · ${T.fmtDateTime(r.ack.ts)}</div>` : ''}</div>` : ''}
        <div class="card kv">${kv.map(([a, b]) => `<div><span>${a}</span><b>${esc(b)}</b></div>`).join('')}</div>
        ${extra}${photos}
        ${r.lat != null ? `<div><div class="h3">Ubicación del registro</div><div id="map"></div></div>` : ''}
      </div>
      ${canReview ? `<div class="d-foot"><button class="btn btn-red" id="drej">${ic('x', 18)} Rechazar</button><button class="btn btn-green" id="dok">${ic('check', 18)} Aprobar</button></div>` : ''}
      ${canConfirm ? `<div class="d-foot">${isAdmin() ? `<button class="btn btn-primary" id="dconf">${ic('wallet', 18)} Confirmar devolución</button>` : adminOnly('La confirma el administrador al ver el dinero en la cuenta.')}</div>` : ''}
      ${canAck ? `<div class="d-foot"><button class="btn btn-outline" id="dack">${ic('check', 18)} Marcar como revisado</button></div>` : ''}`;
    $('#drawer').classList.add('open'); $('#dbg').classList.add('open');
    $('#dclose').onclick = closeDrawer;
    $('#drawer').querySelectorAll('[data-img]').forEach(f => f.onclick = () => T.lightbox(f.querySelector('img').src));
    if (canReview) { $('#dok').onclick = () => review(id, 'aprobado'); $('#drej').onclick = () => askReject(id); }
    if (canConfirm && isAdmin()) $('#dconf').onclick = () => confirmModal(r.driverId, id);
    if (canAck) $('#dack').onclick = () => { const db2 = T.load(), x = db2.records.find(y => y.id === id); x.ack = { by: me.name, ts: Date.now() }; T.log(db2, me.name, `Revisó la alerta de ${T.TYPE[x.type]} de ${uName(db2, x.driverId)}`); T.save(db2); render(); openDrawer(id); };
    if (map) { map.remove(); map = null; }
    if (r.lat != null && window.L) setTimeout(() => {
      if (openId !== id || !$('#map')) return;
      map = L.map('map', { scrollWheelZoom: false }).setView([r.lat, r.lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      L.circleMarker([r.lat, r.lng], { radius: 9, color: '#fff', weight: 3, fillColor: activeAlert(r) ? '#EF4444' : '#180161', fillOpacity: 1 }).addTo(map).bindPopup(`<b>${esc(d.driver)}</b><br>${T.fmtDateTime(r.ts)}`).openPopup();
      setTimeout(() => map && map.invalidateSize(), 300);
    }, 60);
  }
  function review(id, status, reason) {
    const db = T.load(), r = db.records.find(x => x.id === id);
    if (!r || r.status !== 'pendiente') return;
    const d = T.describe(db, r);
    if (status === 'rechazado') { T.rejectRecord(db, r, me.name); if (reason) r.rejectReason = reason; T.notify(db, r.driverId, 'rechazo', `Te rechazaron la carga de ${T.fmtNum(r.liters, 0)} L${reason ? ': ' + reason : ''}.${r.dispatch === 'externa' ? ' El monto vuelve a tu dinero por devolver.' : ''}`); }
    else { r.status = status; r.reviewedAt = Date.now(); r.reviewedBy = me.name; }
    r.ack = { by: me.name, ts: Date.now() };
    T.log(db, me.name, `${status === 'aprobado' ? 'Aprobó' : 'Rechazó'} la carga de ${d.driver} (${T.fmtNum(r.liters, 0)} L${r.dispatch === 'externa' ? ', ' + T.fmtVES(r.amount) : ''})`);
    T.save(db); T.toast(status === 'aprobado' ? 'Carga aprobada' : 'Carga rechazada', status === 'aprobado' ? 'ok' : '');
    render(); openDrawer(id);
  }
  function askReject(id) {
    const o = modal(`<h3>Rechazar carga</h3><p class="muted" style="margin-bottom:14px">Si fue en estación, el monto vuelve al dinero que el chofer debe devolver.</p>
      <div class="field"><label>Motivo (opcional)</label><textarea class="input" id="rr" placeholder="Ej. la factura no coincide con los litros"></textarea></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-red" style="flex:1" id="rok">Rechazar</button></div>`);
    o.querySelector('#rok').onclick = () => { const v = o.querySelector('#rr').value.trim(); o.remove(); review(id, 'rechazado', v); };
  }
  function modal(html, wide) {
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal ${wide ? 'modal-wide' : ''}">${html}</div>`;
    document.body.appendChild(o);
    o.querySelectorAll('[data-x]').forEach(b => b.onclick = () => o.remove());
    return o;
  }
  function showInfo(title, html) { const o = modal(`<h3>${title}</h3><p class="muted" style="margin-bottom:16px">${html}</p><button class="btn btn-primary btn-block" data-x>Entendido</button>`); return o; }
  const numIn = (o, s) => { const v = String(o.querySelector(s).value).trim(); if (v === '') return NaN; return Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v) ? v.replace(/\./g, '').replace(',', '.') : v.replace(',', '.')); };

  /* ---------- Dinero del día ---------- */
  function driverDay(db, u) {
    const b = T.bal(db, u.id), td = db.records.filter(r => r.driverId === u.id && isToday(r.ts) && r.status !== 'rechazado'), sh = db.shifts[u.id];
    const asig = td.filter(r => r.type === 'asignacion'), spent = td.filter(r => r.type === 'fuel' && r.dispatch === 'externa').reduce((a, r) => a + r.amount, 0);
    const ret = db.records.filter(r => r.type === 'devolucion' && r.driverId === u.id).sort((a, c) => c.ts - a.ts)[0];
    return { b, asig, asigBs: asig.reduce((a, r) => a + r.amount, 0), spent, sh, onUnit: sh && sh.day === today() && sh.unitId, done: sh && sh.day === today() && !sh.unitId, ret, retPend: ret && ret.status === 'por_confirmar' ? ret : null };
  }
  function rateCard(db) {
    const day = today(), info = T.rateInfo(db, day), rate = T.rateOn(db, day);
    return `<div class="card panel-card rate-card"><div><h2>Tasa BCV de hoy</h2><p class="desc" style="margin:0">Cada asignación, carga y llenado guarda la tasa del día en que ocurrió. Así el gasto del mes en dólares es exacto aunque la tasa cambie.</p></div>
      <div class="rate-val"><b>${T.fmtNum(rate, 2)}</b><span>Bs. por dólar</span></div>
      <div class="rate-src">${info ? (info.src === 'bcv' ? `<span class="badge b-green">${ic('check', 12)} Automática · BCV</span>${info.eff && info.eff !== day ? ` <span class="hint">fecha valor ${T.fmtIso(info.eff)}</span>` : ''}` : `<span class="badge b-amber">Corregida a mano · ${esc(info.by || '')}</span>`) : `<span class="badge b-gray">Sin tasa de hoy · se usa la última conocida</span>`}
        <div class="btns">${isAdmin() ? `<button class="btn btn-outline btn-sm" id="rfetch">${ic('refresh', 15)} Traer del BCV</button><button class="btn btn-outline btn-sm" id="redit">Corregir</button>` : ''}</div></div></div>`;
  }
  function bindRate(el) {
    if (!isAdmin() || !el.querySelector('#rfetch')) return;
    el.querySelector('#rfetch').onclick = async () => {
      try { const t = await T.fetchRate(today()); const db = T.load(); (db.rates = db.rates || {})[today()] = { usd: t.usd, eff: t.eff, src: 'bcv', ts: Date.now() }; db.rate = t.usd; T.log(db, me.name, `Actualizó la tasa BCV de hoy: ${T.fmtNum(t.usd, 2)} Bs./$`); T.save(db); T.toast(`Tasa BCV: ${T.fmtNum(t.usd, 2)} Bs./$`, 'ok'); render(); }
      catch (e) { T.toast('No se pudo traer la tasa del BCV. Puedes corregirla a mano.', 'err', 4500); }
    };
    el.querySelector('#redit').onclick = () => rateModal(today());
  }
  function rateModal(day) {
    const db = T.load();
    const o = modal(`<h3>Tasa BCV del ${T.fmtIso(day)}</h3><p class="muted" style="margin-bottom:12px">Úsalo solo si la tasa automática no llegó o vino mal. Los registros ya hechos conservan la tasa con la que se guardaron.</p>
      <div class="field"><label>Bs. por dólar</label><input class="input" id="rv" inputmode="decimal" value="${T.rateOn(db, day)}"></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="rok">Guardar</button></div>`);
    o.querySelector('#rok').onclick = () => {
      const v = numIn(o, '#rv'); if (!(v > 0)) return T.toast('Indica una tasa válida', 'err');
      const db2 = T.load(); (db2.rates = db2.rates || {})[day] = { usd: v, src: 'manual', by: me.name, ts: Date.now() }; if (day === today()) db2.rate = v;
      T.log(db2, me.name, `Corrigió a mano la tasa BCV del ${T.fmtIso(day)}: ${T.fmtNum(v, 2)} Bs./$`); T.save(db2); o.remove(); T.toast('Tasa guardada', 'ok'); render();
    };
  }
  function renderDinero(db, el) {
    const ds = drivers(db).filter(u => u.active !== false || Math.abs(T.bal(db, u.id).bs) + Math.abs(T.bal(db, u.id).pend) > 0.01);
    const recent = db.records.filter(r => r.type === 'asignacion' || r.type === 'devolucion').sort((a, b) => b.ts - a.ts).slice(0, 12);
    const pendCell = b => b.pend > 0.004 ? `<span class="neg-txt">${T.fmtVES(b.pend)}<small>deuda</small></span>` : b.pend < -0.004 ? `<span class="ok-txt">${T.fmtVES(-b.pend)}<small>la empresa le debe</small></span>` : '<span class="muted">—</span>';
    el.innerHTML = `
      ${rateCard(db)}
      ${pcard('Choferes hoy', 'Asignación de la mañana, lo que pagó en estación, lo que tiene en mano y la devolución de la tarde. Si falta dinero en la devolución, pasa como deuda y se descuenta de la próxima asignación.',
        tbl(['Chofer', 'Deuda o saldo anterior', 'Asignado hoy', 'Gastado hoy', 'En manos', 'Devolución', ''], ds.map(u => {
          const x = driverDay(db, u), un = x.onUnit && db.units.find(y => y.id === x.sh.unitId);
          const st = x.onUnit ? `<span class="badge b-green">En turno · ${esc(un ? un.name : '')}</span>` : x.done ? '<span class="badge b-blue">Jornada terminada</span>' : '<span class="badge b-gray">Sin turno hoy</span>';
          const retCell = x.retPend ? `<span class="badge b-amber">Por confirmar · ${T.fmtVES(x.retPend.amount)}</span>` : x.ret && isToday(x.ret.ts) ? `<span class="badge b-green">Confirmada</span>` : '<span class="muted">—</span>';
          const acts = !isAdmin() ? '' : `<div class="row-btns">${x.asig.length ? '' : `<button class="btn btn-primary btn-sm" data-asig="${u.id}">Asignar</button>`}${x.retPend ? `<button class="btn btn-primary btn-sm" data-conf="${u.id}" data-rid="${x.retPend.id}">Confirmar</button>` : x.b.bs > 0.004 && !x.onUnit ? `<button class="btn btn-outline btn-sm" data-conf="${u.id}">Registrar devolución</button>` : ''}${x.asig.length ? `<button class="btn btn-outline btn-sm" data-asig="${u.id}">Asignar más</button>` : ''}</div>`;
          return `<tr style="cursor:default"><td><div class="cell-main">${esc(u.name)}</div>${st}</td><td class="num">${pendCell(x.b)}</td><td class="num">${x.asig.length ? T.fmtVES(x.asigBs) : '<span class="muted">Sin asignar</span>'}</td><td class="num">${T.fmtVES(x.spent)}</td>
            <td class="num cell-main">${x.b.bs < -0.004 ? `<span class="ok-txt">${T.fmtVES(-x.b.bs)}<small>la empresa le debe</small></span>` : T.fmtVES(x.b.bs)}</td><td>${retCell}</td><td>${acts}</td></tr>`;
        })), isAdmin() ? '' : adminOnly('Solo el administrador asigna dinero y confirma devoluciones.'))}
      <div class="card panel-card"><h2>Movimientos recientes</h2><p class="desc">Asignaciones y devoluciones. Toca uno para ver el detalle.</p>
        ${recent.map(r => { const d = T.describe(db, r); return `<div class="mov" data-open="${r.id}"><div><b style="font-size:14px">${T.TYPE[r.type]} · ${esc(d.driver)}</b><div class="hint">${esc(d.detail)} · ${isToday(r.ts) ? 'Hoy' : T.fmtDate(r.ts)} ${T.fmtTime(r.ts)}</div></div><div style="text-align:right"><b class="num" style="color:${r.type === 'asignacion' ? 'var(--green)' : 'var(--head)'}">${esc(d.amount)}</b><div>${T.statusBadge(r)}</div></div></div>`; }).join('') || '<div class="hint">Aún no hay movimientos.</div>'}</div>`;
    bindRate(el);
    el.querySelectorAll('[data-asig]').forEach(b => b.onclick = () => assignModal(b.dataset.asig));
    el.querySelectorAll('[data-conf]').forEach(b => b.onclick = () => confirmModal(b.dataset.conf, b.dataset.rid));
  }
  function assignModal(did) {
    const db = T.load(), u = db.users.find(x => x.id === did), b = T.bal(db, did), rate = T.rateOn(db, today());
    const last = db.records.filter(r => r.type === 'asignacion' && r.driverId === did).sort((a, c) => c.ts - a.ts)[0];
    const o = modal(`<h3>Asignación del día · ${esc(u.name)}</h3><p class="muted" style="margin-bottom:12px">Monto en bolívares para el combustible de hoy. La tasa BCV de hoy (${T.fmtNum(rate, 2)}) queda guardada con la asignación.</p>
      <div class="field"><label>Monto del día (Bs.)</label><input class="input" id="ap" inputmode="decimal" value="${last ? last.planned : ''}"></div>
      <div class="hint" id="acalc" style="margin:-6px 0 12px"></div>
      <div class="field"><label>Referencia de la transferencia</label><input class="input" id="ar" placeholder="Ej. Banesco · Ref. 58210934"></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="aok">Asignar</button></div>`);
    const calc = () => {
      const p = numIn(o, '#ap'), h = o.querySelector('#acalc'); if (!(p > 0)) { h.innerHTML = b.pend > 0.004 ? `<span class="neg-txt">Tiene una deuda de ${T.fmtVES(b.pend)} que se descuenta.</span>` : ''; return null; }
      const tr = Math.max(0, +(p - b.pend).toFixed(2));
      h.innerHTML = (b.pend > 0.004 ? `<span class="neg-txt">Se descuenta su deuda de ${T.fmtVES(b.pend)}.</span> ` : b.pend < -0.004 ? `<span class="ok-txt">Se suman ${T.fmtVES(-b.pend)} que la empresa le debía.</span> ` : '') + `Transferir: <b>${T.fmtVES(tr)}</b> · equivale a ${T.fmtUSD(tr / rate)}`;
      return { p, tr };
    };
    o.querySelector('#ap').oninput = calc; calc();
    o.querySelector('#aok').onclick = () => {
      const c = calc(), ref = o.querySelector('#ar').value.trim();
      if (!c) return T.toast('Indica el monto del día', 'err');
      if (c.tr > 0 && !ref) return T.toast('Indica la referencia de la transferencia', 'err');
      const db2 = T.load(), bb = T.bal(db2, did);
      const r = T.applyRecord(db2, { id: T.uid(), type: 'asignacion', status: 'aplicado', driverId: did, ts: Date.now(), planned: c.p, pendApplied: bb.pend, amount: Math.max(0, +(c.p - bb.pend).toFixed(2)), ref: ref || 'Sin transferencia (cubierto por deuda)', by: me.name });
      T.notify(db2, did, 'recarga', `Te asignaron ${T.fmtVES(r.amount)} para el combustible de hoy${r.pendApplied > 0.004 ? ` (se descontó tu deuda de ${T.fmtVES(r.pendApplied)})` : ''}.`);
      T.log(db2, me.name, `Asignó ${T.fmtVES(r.amount)} a ${u.name} (${r.ref})`);
      T.save(db2); seen.add(r.id); o.remove(); T.toast(`Asignado: ${T.fmtVES(r.amount)}`, 'ok'); render();
    };
  }
  function confirmModal(did, rid) {
    const db = T.load(), u = db.users.find(x => x.id === did), b = T.bal(db, did), r = rid && db.records.find(x => x.id === rid);
    const exp = +(r && r.expected != null ? r.expected : b.bs).toFixed(2);
    const o = modal(`<h3>${r ? 'Confirmar devolución' : 'Registrar devolución'} · ${esc(u.name)}</h3>
      <div class="card kv" style="margin-bottom:12px"><div><span>Le quedaba por devolver</span><b>${exp < 0 ? 'La empresa le debe ' + T.fmtVES(-exp) : T.fmtVES(exp)}</b></div>${r ? `<div><span>Declaró</span><b>${T.fmtVES(r.amount)}</b></div><div><span>Referencia</span><b>${esc(r.ref || '—')}</b></div>` : ''}</div>
      <div class="field"><label>Monto recibido en la cuenta (Bs.)</label><input class="input" id="cr" inputmode="decimal" value="${r ? r.amount : Math.max(exp, 0)}"></div>
      ${r ? '' : `<div class="field"><label>Referencia</label><input class="input" id="cref" placeholder="Ej. Pago Móvil · Ref. 00012345"></div>`}
      <div class="hint" id="cdf" style="margin:-6px 0 12px"></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="cok">Confirmar</button></div>`);
    const upd = () => { const g = numIn(o, '#cr'), h = o.querySelector('#cdf'); if (!(g >= 0)) { h.innerHTML = '<span class="neg-txt">Monto inválido</span>'; return; } const d = +(exp - g).toFixed(2); h.innerHTML = d > 0.004 ? `<span class="neg-txt">Faltan ${T.fmtVES(d)}: pasan como deuda y se descuentan de su próxima asignación.</span>` : d < -0.004 ? `<span class="ok-txt">La empresa le queda debiendo ${T.fmtVES(-d)}: se suman a su próxima asignación.</span>` : `<span class="ok-txt">${ic('check', 13)} Cuadra exacto</span>`; };
    o.querySelector('#cr').oninput = upd; upd();
    o.querySelector('#cok').onclick = () => {
      const g = numIn(o, '#cr'); if (!(g >= 0)) return T.toast('Revisa el monto', 'err');
      const db2 = T.load(); let id = rid;
      if (!r) { const ref = o.querySelector('#cref').value.trim(); if (g > 0 && !ref) return T.toast('Indica la referencia', 'err'); const nr = T.applyRecord(db2, { id: T.uid(), type: 'devolucion', status: 'por_confirmar', driverId: did, ts: Date.now(), amount: g, ref: ref || '', byOffice: true }); id = nr.id; seen.add(id); }
      const x = T.confirmReturn(db2, id, g, me.name);
      T.log(db2, me.name, `Confirmó la devolución de ${u.name}: recibió ${T.fmtVES(g)}${x.conf.diff > 0.004 ? `, faltan ${T.fmtVES(x.conf.diff)} (deuda)` : ''}`);
      T.save(db2); o.remove(); T.toast(x.conf.diff > 0.004 ? `Confirmada con faltante de ${T.fmtVES(x.conf.diff)}` : 'Devolución confirmada', x.conf.diff > 0.004 ? '' : 'ok'); render();
      if (openId === id) openDrawer(id);
    };
  }

  /* ---------- Tanque de gasoil ---------- */
  function renderTanque(db, el) {
    const t = T.tankStatus(db), adm = isAdmin();
    const reqs = db.records.filter(r => r.type === 'solicitud' && (r.status === 'pendiente' || isToday(r.ts))).sort((a, b) => b.ts - a.ts);
    const moves = db.records.filter(r => (r.type === 'llenado' || r.type === 'medicion' || (r.type === 'fuel' && r.dispatch === 'interna')) && inPeriod(r.ts, tq.period)).sort((a, b) => b.ts - a.ts);
    el.innerHTML = `
      <div class="card panel-card tank-card"><div class="tank-top"><div><h2>${esc(db.tank.name)}</h2><p class="desc" style="margin:0">Solo gasoil. Capacidad ${T.fmtNum(db.tank.cap, 0)} L · tope de llenado ${T.fmtNum(t.top, 0)} L. Los despachos se registran con el contador de la bomba.</p></div>
        ${adm ? `<div class="btns"><button class="btn btn-outline btn-sm" id="tfill">${ic('plus', 16)} Registrar llenado</button><button class="btn btn-outline btn-sm" id="tmed">${ic('droplet', 16)} Registrar medición</button></div>` : ''}</div>
        <div class="tank-bar ${t.state}"><div style="width:${Math.max(0, Math.min(100, t.pct * 100))}%"></div></div>
        <div class="tank-stats">
          <div><span>Nivel según sistema</span><b>${T.fmtNum(t.level, 0)} L · ${T.fmtNum(t.pct * 100, 0)}% del tope</b></div>
          <div><span>Caben hasta el tope</span><b>${T.fmtNum(t.room, 0)} L</b></div>
          <div><span>Contador actual de la bomba</span><b>${T.fmtNum(db.tank.meter, 0)}</b></div>
          <div><span>Costo promedio del litro</span><b>${T.fmtVES(db.tank.priceBs)} · ${T.fmtUSD(db.tank.priceUsd)}</b></div>
          <div><span>Último llenado</span><b>${t.lastFill ? `${T.fmtNum(t.lastFill.liters, 0)} L · ${T.fmtDate(t.lastFill.ts)}` : '—'}</b></div>
          <div><span>Última medición con varilla</span><b class="${t.short ? 'neg-txt' : ''}">${t.lastMed ? T.fmtDate(t.lastMed.ts) + (t.short ? ` · faltan ${T.fmtNum(-t.lastMed.diff, 0)} L` : ' · cuadra') : '—'}${t.medDue ? ' <span class="badge b-amber">Pendiente</span>' : ''}</b></div></div></div>
      ${pcard('Solicitudes de gasoil', 'El chofer pide desde su teléfono y el supervisor de campo aprueba o rechaza. Aquí ves las pendientes y las de hoy.',
        tbl(['Hora', 'Chofer', 'Unidad', 'Pedidos', 'Aprobados', 'Estado', 'Decidió'], reqs.map(r => `<tr data-open="${r.id}"><td class="num">${isToday(r.ts) ? '' : T.fmtDate(r.ts) + ' '}${T.fmtTime(r.ts)}</td><td class="cell-main">${esc(uName(db, r.driverId))}</td><td>${esc(unName(db, r.unitId))}</td><td class="num">${T.fmtNum(r.liters, 0)} L</td><td class="num">${r.approved != null && r.status !== 'pendiente' && r.status !== 'rechazada' ? T.fmtNum(r.approved, 0) + ' L' : '—'}</td><td>${T.statusBadge(r)}</td><td>${esc(r.decidedBy || '—')}</td></tr>`)))}
      ${pcard('Movimientos del tanque', 'Llenados (entradas), despachos con contador (salidas) y mediciones con varilla.',
        tbl(['Fecha', 'Movimiento', 'Unidad / proveedor', 'Litros', 'Contador', 'Costo', ''], moves.map(r => {
          const al = r.alerts && r.alerts.length;
          const what = r.type === 'llenado' ? `<span class="badge b-green">Entrada</span>` : r.type === 'medicion' ? `<span class="badge b-gray">Medición</span>` : `<span class="badge b-blue">Despacho</span>`;
          return `<tr data-open="${r.id}" class="${activeAlert(r) ? 'flag' : ''}"><td class="num">${T.fmtDate(r.ts)} ${T.fmtTime(r.ts)}</td><td>${what}</td><td>${r.type === 'llenado' ? esc(r.provider || '—') + `<div class="cell-sub">Guía ${esc(r.guia || '—')}</div>` : r.type === 'medicion' ? `<span class="cell-sub">Sistema esperaba ${T.fmtNum(r.expected, 0)} L</span>` : esc(unName(db, r.unitId)) + `<div class="cell-sub">${esc(uName(db, r.driverId))}</div>`}</td>
            <td class="num cell-main">${r.type === 'fuel' ? '− ' : r.type === 'llenado' ? '+ ' : ''}${T.fmtNum(r.liters, 0)} L</td><td class="num">${r.type === 'fuel' ? `${T.fmtNum(r.meterStart, 0)} → ${T.fmtNum(r.meterEnd, 0)}` : '—'}</td>
            <td class="num">${r.type === 'llenado' ? T.fmtVES(r.costBs) + `<div class="cell-sub">${T.fmtUSD(r.costUsd)}</div>` : r.type === 'fuel' ? T.fmtVES(r.costBs) : '—'}</td><td>${al ? `<span class="badge ${activeAlert(r) ? 'b-red' : 'b-gray'}">${ic('alert', 13)} ${r.alerts.length}</span>` : ''}</td></tr>`;
        })), `<div class="field" style="min-width:200px;margin:0"><select class="select" id="tqp">${Object.entries(PERIOD).map(([v, tx]) => `<option value="${v}" ${v === tq.period ? 'selected' : ''}>${tx}</option>`).join('')}</select></div>`)}
      ${adm ? '' : adminOnly('Los llenados y mediciones los registran el supervisor de campo y el administrador.')}`;
    el.querySelector('#tqp').onchange = e => { tq.period = e.target.value; render(); };
    if (!adm) return;
    $('#tfill').onclick = fillModal;
    $('#tmed').onclick = medModal;
  }
  function fillModal() {
    const db = T.load(), t = T.tankStatus(db), rate = T.rateOn(db, today());
    const o = modal(`<h3>Llenado del tanque</h3><p class="muted" style="margin-bottom:12px">Caben hasta el tope: <b>${T.fmtNum(t.room, 0)} L</b>.</p>
      <div class="field"><label>Proveedor</label><input class="input" id="fp" list="fprov" placeholder="Empresa que suministró"><datalist id="fprov">${db.providers.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
      <div class="form-row"><div class="field"><label>Litros según la guía</label><input class="input" id="fl" inputmode="decimal"></div><div class="field"><label>N° de guía o factura</label><input class="input" id="fg"></div></div>
      <div class="field"><label>Costo total (Bs.)</label><input class="input" id="fc" inputmode="decimal"><span class="hint" id="fch">Tasa BCV de hoy: ${T.fmtNum(rate, 2)}</span></div>
      <div class="form-row"><div class="field"><label>Varilla antes (L)</label><input class="input" id="fvb" inputmode="decimal"></div><div class="field"><label>Varilla después (L)</label><input class="input" id="fva" inputmode="decimal"></div></div>
      <button class="btn btn-outline btn-block" id="fph" style="margin-bottom:12px">${ic('camera', 18)} Adjuntar foto de la guía</button>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="fok">Guardar</button></div>`);
    let photo = null;
    const hint = () => { const l = numIn(o, '#fl'), c = numIn(o, '#fc'); o.querySelector('#fch').textContent = l > 0 && c > 0 ? `${T.fmtVES(c / l)} por litro · ${T.fmtUSD(c / rate)} en total (${T.fmtUSD(c / rate / l)}/L) a la tasa de hoy` : `Tasa BCV de hoy: ${T.fmtNum(rate, 2)}`; };
    o.querySelector('#fl').oninput = hint; o.querySelector('#fc').oninput = hint;
    o.querySelector('#fph').onclick = () => { photo = { demo: 'recibo', head: 'GUÍA DE DESPACHO', title: 'Gasoil ' + (numIn(o, '#fl') > 0 ? T.fmtNum(numIn(o, '#fl'), 0) + ' L' : ''), amount: o.querySelector('#fg').value.trim(), label: 'Guía de despacho · Cisterna', ts: Date.now(), lat: db.tank.lat, lng: db.tank.lng }; o.querySelector('#fph').innerHTML = `${ic('check', 18)} Foto de la guía lista`; o.querySelector('#fph').classList.add('btn-green'); };
    o.querySelector('#fok').onclick = () => {
      const prov = o.querySelector('#fp').value.trim(), l = numIn(o, '#fl'), c = numIn(o, '#fc'), g = o.querySelector('#fg').value.trim(), vb = numIn(o, '#fvb'), va = numIn(o, '#fva');
      const db2 = T.load(), t2 = T.tankStatus(db2);
      if (!prov) return T.toast('Indica el proveedor', 'err'); if (!(l > 0)) return T.toast('Indica los litros', 'err');
      if (l > t2.room + 1) return T.toast(`No caben: quedan ${T.fmtNum(t2.room, 0)} L hasta el tope`, 'err');
      if (!(c > 0)) return T.toast('Indica el costo total', 'err'); if (!g) return T.toast('Indica la guía o factura', 'err');
      if (isNaN(vb) !== isNaN(va)) return T.toast('Anota la varilla antes y después, o ninguna', 'err');
      if (!photo) return T.toast('Falta la foto de la guía', 'err');
      const r = T.applyRecord(db2, { id: T.uid(), type: 'llenado', status: 'registrado', driverId: me.id, ts: Date.now(), liters: l, costBs: c, provider: prov, guia: g, varBefore: isNaN(vb) ? null : vb, varAfter: isNaN(va) ? null : va, photo, lat: db2.tank.lat, lng: db2.tank.lng, gpsSim: true });
      T.log(db2, me.name, `Registró un llenado de ${T.fmtNum(l, 0)} L de ${prov} por ${T.fmtVES(c)} (guía ${g})`);
      T.save(db2); seen.add(r.id); o.remove(); T.toast('Llenado registrado', 'ok'); render();
    };
  }
  function medModal() {
    const db = T.load(), lv = T.tankLevel(db);
    const o = modal(`<h3>Medición con varilla</h3><p class="muted" style="margin-bottom:12px">Según el sistema hay <b>${T.fmtNum(lv, 0)} L</b>.</p>
      <div class="field"><label>Litros medidos</label><input class="input" id="ml" inputmode="decimal"></div><div class="hint" id="mdf" style="margin-bottom:12px"></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="mok">Guardar</button></div>`);
    o.querySelector('#ml').oninput = () => { const v = numIn(o, '#ml'), h = o.querySelector('#mdf'); if (!(v >= 0)) { h.innerHTML = ''; return; } const d = v - lv; h.innerHTML = d < -Math.max(50, db.tank.cap * 0.005) ? `<span class="neg-txt">Faltan ${T.fmtNum(-d, 0)} L: se generará una alerta</span>` : `<span class="ok-txt">Diferencia de ${T.fmtNum(d, 0)} L: normal</span>`; };
    o.querySelector('#mok').onclick = () => {
      const v = numIn(o, '#ml'); if (!(v >= 0)) return T.toast('Indica los litros', 'err');
      const db2 = T.load(), r = T.applyRecord(db2, { id: T.uid(), type: 'medicion', status: 'registrado', driverId: me.id, ts: Date.now(), liters: v, lat: db2.tank.lat, lng: db2.tank.lng, gpsSim: true });
      T.log(db2, me.name, `Midió el tanque: ${T.fmtNum(v, 0)} L (el sistema esperaba ${T.fmtNum(r.expected, 0)} L)`); T.save(db2); seen.add(r.id); o.remove(); T.toast('Medición registrada', 'ok'); render();
    };
  }

  /* ---------- Flota ---------- */
  const damagesOf = (db, list) => {
    const out = [];
    list.forEach(r => {
      if (r.type === 'toma' && r.fails && r.fails.length) T.HSE_ITEMS.filter(it => (r.checks || {})[it.id] === 'falla').forEach(it => out.push({ r, unitId: r.unitId, ts: r.ts, who: r.driverId, what: it.t, desc: (r.obs || {})[it.id] || '', photo: (r.failPhotos || {})[it.id], src: 'Inspección al tomar' }));
      if (r.type === 'entrega' && r.estado === 'novedad') out.push({ r, unitId: r.unitId, ts: r.ts, who: r.driverId, what: 'Novedad al entregar', desc: r.obs, photo: r.damagePhoto, src: 'Entrega' });
    });
    return out.sort((a, b) => b.ts - a.ts);
  };
  function renderFlota(db, el) {
    const adm = isAdmin(), since = Date.now() - 30 * 864e5, inUse = T.unitsInUse(db, null);
    const dm = damagesOf(db, db.records.filter(r => r.ts >= since));
    el.innerHTML = `
      ${pcard('Unidades', 'Estado actual, último nivel de combustible reportado y mantenimiento preventivo.',
        tbl(['Unidad', 'Lectura', 'Estado', 'Mantenimiento', 'Daños 30 días', adm ? '' : ''], db.units.map(u => {
          const mt = maintText(u), cls = !mt ? '' : mt.m.state === 'over' ? 'b-red' : mt.m.state === 'soon' ? 'b-amber' : 'b-green', nd = dm.filter(x => x.unitId === u.id).length;
          const st = u.out ? '<span class="badge b-red">Fuera de servicio</span>' : inUse[u.id] ? `<span class="badge b-green">En uso · ${esc(inUse[u.id])}</span>` : u.park ? `<span class="badge b-gray">Estacionada</span><div class="cell-sub">Entregada ${T.fmtDate(u.park.ts)} con ${T.levelText(u.park.level)}</div>` : '<span class="badge b-gray">Disponible</span>';
          return `<tr style="cursor:default"><td><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">${esc(u.plate)} · ${T.FUEL[u.fuel]} · tanque ${u.tank} L</div></td><td class="num cell-main">${T.fmtRead(u.kind, u.last)}</td><td>${st}</td>
            <td>${mt ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="badge ${cls}">${mt.txt}</span><span class="cell-sub">cada ${T.fmtNum(u.svc, 0)} ${u.kind === 'h' ? 'h' : 'km'}</span>${mt.m.state !== 'ok' && adm ? `<button class="btn btn-outline btn-sm" data-svc="${u.id}">Servicio hecho</button>` : ''}</div>` : '<span class="muted">—</span>'}</td>
            <td>${nd ? `<span class="badge b-red">${nd}</span>` : '0'}</td><td>${adm ? `<button class="btn btn-outline btn-sm" data-edit-unit="${u.id}">Editar</button>` : ''}</td></tr>`;
        })), adm ? `<button class="btn btn-primary btn-sm" id="unew">${ic('plus', 16)} Nueva unidad</button>` : '')}
      ${pcard('Daños y novedades recientes', 'Fallas de la inspección al tomar la unidad y novedades al entregarla. Toca una para ver fotos y detalle.',
        tbl(['Fecha', 'Unidad', 'Reportó', 'Qué', 'Descripción', 'Foto'], dm.slice(0, 30).map(x => `<tr data-open="${x.r.id}"><td class="num">${T.fmtDate(x.ts)}</td><td class="cell-main">${esc(unName(db, x.unitId))}</td><td>${esc(uName(db, x.who))}</td><td>${esc(x.what)}<div class="cell-sub">${x.src}</div></td><td style="max-width:320px">${esc(x.desc)}</td><td>${x.photo ? ic('camera', 16) : '—'}</td></tr>`)))}
      ${adm ? '' : adminOnly('Solo el administrador puede registrar o editar unidades y servicios.')}`;
    if (!adm) return;
    el.querySelectorAll('[data-svc]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.units.find(x => x.id === b.dataset.svc); if (!u) return;
      u.lastSvc = u.last; (db2.maint = db2.maint || []).push({ id: T.uid(), unitId: u.id, ts: Date.now(), reading: u.last, by: me.name, note: 'Servicio preventivo' });
      T.log(db2, me.name, `Registró servicio de ${u.name} a los ${T.fmtRead(u.kind, u.last)}`); T.save(db2);
      T.toast(`Servicio registrado. Próximo a los ${T.fmtRead(u.kind, u.last + u.svc)}.`, 'ok'); render();
    });
    el.querySelectorAll('[data-edit-unit]').forEach(b => b.onclick = () => unitModal(b.dataset.editUnit));
    $('#unew').onclick = () => unitModal(null);
  }
  function unitModal(id) {
    const db = T.load(), u = id ? db.units.find(x => x.id === id) : { name: '', plate: '', kind: 'km', fuel: 'gasoil', tank: '', last: '', min: '', max: '', svc: '', lastSvc: '' };
    const o = modal(`<h3>${id ? 'Editar unidad' : 'Nueva unidad'}</h3>
      <div class="form-row"><div class="field"><label>Nombre</label><input class="input" id="un" value="${esc(u.name)}" placeholder="Ej. Camión Cisterna Iveco"></div><div class="field"><label>Placa / código</label><input class="input" id="upl" value="${esc(u.plate)}"></div></div>
      <div class="form-row"><div class="field"><label>Medición</label><select class="select" id="uk" ${id ? 'disabled' : ''}><option value="km" ${u.kind === 'km' ? 'selected' : ''}>Vehículo · kilómetros</option><option value="h" ${u.kind === 'h' ? 'selected' : ''}>Maquinaria · horas de motor</option></select></div>
        <div class="field"><label>Combustible</label><select class="select" id="uf"><option value="gasoil" ${u.fuel === 'gasoil' ? 'selected' : ''}>Gasoil</option><option value="gasolina" ${u.fuel === 'gasolina' ? 'selected' : ''}>Gasolina</option></select></div></div>
      <div class="form-row"><div class="field"><label>Capacidad del tanque (L)</label><input class="input" id="ut" inputmode="decimal" value="${u.tank}"></div><div class="field"><label>Lectura actual</label><input class="input" id="ul" inputmode="decimal" value="${u.last}" ${id ? 'disabled' : ''}></div></div>
      <div class="form-row"><div class="field"><label>Rendimiento mínimo</label><input class="input" id="umin" inputmode="decimal" value="${u.min}" placeholder="km/L o L/h"></div><div class="field"><label>Rendimiento máximo</label><input class="input" id="umax" inputmode="decimal" value="${u.max}"></div></div>
      <div class="form-row"><div class="field"><label>Servicio preventivo cada (km u h)</label><input class="input" id="usvc" inputmode="decimal" value="${u.svc || ''}"></div><div class="field"><label>Lectura del último servicio</label><input class="input" id="ulsvc" inputmode="decimal" value="${u.lastSvc ?? ''}"></div></div>
      <label class="chk-line" style="margin:2px 0 8px"><input type="checkbox" id="uout" ${u.out ? 'checked' : ''}> Fuera de servicio: nadie puede tomarla</label>
      ${id ? `<div class="h3">Historial de mantenimiento</div><div style="margin-bottom:14px">${(db.maint || []).filter(m => m.unitId === id).sort((a, b) => b.ts - a.ts).map(m => `<div class="hint" style="padding:3px 0">${T.fmtDate(m.ts)} · ${T.fmtRead(u.kind, m.reading)} · ${esc(m.note || 'Servicio')} · ${esc(m.by || '')}</div>`).join('') || '<div class="hint">Sin servicios registrados.</div>'}</div>` : ''}
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="uok">Guardar</button></div>`, true);
    o.querySelector('#uok').onclick = () => {
      const n = s => numIn(o, s);
      const name = o.querySelector('#un').value.trim(), plate = o.querySelector('#upl').value.trim().toUpperCase(), tank = n('#ut'), last = id ? u.last : n('#ul'), min = n('#umin'), max = n('#umax'), svc = n('#usvc'), lsvc = n('#ulsvc');
      if (!name || !plate || !(tank > 0) || !(last >= 0) || !(min > 0) || !(max > min)) return T.toast('Completa nombre, placa, tanque, lectura y rendimiento (el máximo debe ser mayor al mínimo)', 'err');
      const db2 = T.load(), data = { name, plate, fuel: o.querySelector('#uf').value, tank, min, max, out: o.querySelector('#uout').checked };
      if (svc > 0) { data.svc = svc; data.lastSvc = lsvc >= 0 ? lsvc : last; }
      if (id) { const x = db2.units.find(y => y.id === id); Object.assign(x, data); if (!(svc > 0)) { delete x.svc; delete x.lastSvc; } }
      else db2.units.push(Object.assign({ id: 'U' + T.uid(), kind: o.querySelector('#uk').value, last, lastTs: Date.now(), lastFull: last, acc: 0 }, data));
      T.log(db2, me.name, `${id ? 'Editó' : 'Registró'} la unidad ${name}`); T.save(db2); o.remove(); T.toast(id ? 'Unidad actualizada' : 'Unidad registrada', 'ok'); render();
    };
  }

  /* ---------- Reportes ---------- */
  function report(db, sel) {
    const list = db.records.filter(r => inPeriod(r.ts, sel) && r.status !== 'rechazado');
    const fuel = list.filter(r => r.type === 'fuel'), ext = fuel.filter(r => r.dispatch === 'externa'), int = fuel.filter(r => r.dispatch === 'interna');
    const S = a => a.reduce((t, x) => t + x, 0);
    const sum = { lit: S(fuel.map(r => r.liters)), gasoil: S(fuel.filter(r => r.fuel === 'gasoil').map(r => r.liters)), gasolina: S(fuel.filter(r => r.fuel === 'gasolina').map(r => r.liters)),
      extBs: S(ext.map(r => r.amount)), extUsd: S(ext.map(T.usdOf)), intBs: S(int.map(r => r.costBs || 0)), intUsd: S(int.map(r => r.costUsd || 0)),
      km: S(list.filter(r => r.kind === 'km').map(T.distOf)), h: S(list.filter(r => r.kind === 'h').map(T.distOf)) };
    // Por día: tasa del día, dinero y combustible
    const days = {};
    list.forEach(r => { const k = T.dayKey(r.ts), o = days[k] || (days[k] = { day: k, rate: T.rateOn(db, k), asig: 0, ext: 0, extUsd: 0, back: 0, short: 0, lit: 0, intUsd: 0, km: 0 });
      if (r.type === 'asignacion') o.asig += r.amount;
      if (r.type === 'fuel') { o.lit += r.liters; if (r.dispatch === 'externa') { o.ext += r.amount; o.extUsd += T.usdOf(r); } else o.intUsd += r.costUsd || 0; }
      if (r.type === 'devolucion' && r.conf) { o.back += r.conf.received; if (r.conf.diff > 0) o.short += r.conf.diff; }
      if (r.kind === 'km') o.km += T.distOf(r); });
    // Por unidad
    const units = db.units.map(u => { const ul = list.filter(r => r.unitId === u.id), uf = ul.filter(r => r.type === 'fuel'), ue = uf.filter(r => r.dispatch === 'externa'), ui = uf.filter(r => r.dispatch === 'interna');
      const dist = S(ul.map(T.distOf)), perf = uf.filter(r => r.perf != null).map(r => r.perf);
      const o = { u, dist, lit: S(uf.map(r => r.liters)), litE: S(ue.map(r => r.liters)), litI: S(ui.map(r => r.liters)), extBs: S(ue.map(r => r.amount)), extUsd: S(ue.map(T.usdOf)), intUsd: S(ui.map(r => r.costUsd || 0)), perf: perf.length ? S(perf) / perf.length : null, dmg: damagesOf(db, ul).length };
      o.totUsd = o.extUsd + o.intUsd; o.perUnit = dist > 0 ? o.totUsd / dist : null; return o; }).filter(o => o.dist > 0 || o.lit > 0 || o.dmg > 0);
    // Por chofer
    const drv = drivers(db).map(d => { const dl = list.filter(r => r.driverId === d.id);
      return { d, asig: S(dl.filter(r => r.type === 'asignacion').map(r => r.amount)), ext: S(dl.filter(r => r.type === 'fuel' && r.dispatch === 'externa').map(r => r.amount)), back: S(dl.filter(r => r.type === 'devolucion' && r.conf).map(r => r.conf.received)), short: S(dl.filter(r => r.type === 'devolucion' && r.conf && r.conf.diff > 0).map(r => r.conf.diff)), lit: S(dl.filter(r => r.type === 'fuel').map(r => r.liters)), km: S(dl.filter(r => r.kind === 'km').map(T.distOf)), h: S(dl.filter(r => r.kind === 'h').map(T.distOf)), alerts: dl.filter(r => r.alerts && r.alerts.length).length, pend: T.bal(db, d.id).pend }; })
      .filter(o => o.asig || o.ext || o.lit || o.km || o.h);
    const fills = list.filter(r => r.type === 'llenado').sort((a, b) => a.ts - b.ts);
    return { list, sum, days: Object.values(days).sort((a, b) => a.day < b.day ? -1 : 1), units, drv, fills, dmg: damagesOf(db, list), int };
  }
  // Km u horas por unidad: hoy, esta semana, este mes
  function distTable(db) {
    const since = { hoy: startOf('hoy'), semana: startOf('semana'), mes: startOf('mes') };
    return db.units.map(u => { const rs = db.records.filter(r => r.unitId === u.id && r.ts >= since.mes); const d = k => rs.filter(r => r.ts >= since[k]).reduce((t, r) => t + T.distOf(r), 0); return { u, hoy: d('hoy'), semana: d('semana'), mes: d('mes') }; });
  }
  function renderReportes(db, el) {
    const R = report(db, rep.period), s = R.sum, rd = (k, v) => T.fmtRead(k, v);
    const totUsd = s.extUsd + s.intUsd;
    el.innerHTML = `
      <div class="card filters"><div class="field" style="max-width:240px"><label>Período</label><select class="select" id="rpp">${Object.entries(PERIOD).map(([v, tx]) => `<option value="${v}" ${v === rep.period ? 'selected' : ''}>${tx}</option>`).join('')}</select></div>
        <div class="btns"><button class="btn btn-primary btn-sm" id="rx">${ic('download', 16)} Descargar Excel</button></div></div>
      <div class="metrics">
        <div class="card metric"><div class="lbl">${ic('droplet', 16)} Litros</div><div class="val">${T.fmtNum(s.lit, 0)} L</div><div class="split"><span>Gasoil <b>${T.fmtNum(s.gasoil, 0)} L</b></span><span>Gasolina <b>${T.fmtNum(s.gasolina, 0)} L</b></span></div></div>
        <div class="card metric"><div class="lbl">${ic('fuel', 16)} Gasto en estación</div><div class="val">${T.fmtVES(s.extBs)}</div><div class="foot">Equivale a <b>${T.fmtUSD(s.extUsd)}</b> a la tasa BCV de cada día</div></div>
        <div class="card metric"><div class="lbl">${ic('wallet', 16)} Costo total del combustible</div><div class="val">${T.fmtUSD(totUsd)}</div><div class="foot">Estación ${T.fmtUSD(s.extUsd)} + tanque ${T.fmtUSD(s.intUsd)} (${T.fmtVES(s.intBs)})</div></div>
        <div class="card metric"><div class="lbl">${ic('truck', 16)} Recorrido</div><div class="val">${T.fmtNum(s.km, 0)} km</div><div class="foot">Equipos: <b>${T.fmtNum(s.h, 1)} h</b> de motor</div></div>
      </div>
      ${pcard('Kilómetros y horas por unidad', 'Lo que recorrió cada unidad hoy, en la semana (desde el lunes) y en el mes.',
        tbl(['Unidad', 'Hoy', 'Esta semana', 'Este mes'], distTable(db).map(o => `<tr style="cursor:default"><td class="cell-main">${esc(o.u.name)}</td><td class="num">${rd(o.u.kind, o.hoy)}</td><td class="num">${rd(o.u.kind, o.semana)}</td><td class="num cell-main">${rd(o.u.kind, o.mes)}</td></tr>`)))}
      ${pcard(`Gasto en combustible por unidad · ${PERIOD[rep.period]}`, 'Estación convertida a dólares con la tasa BCV del día de cada carga; tanque al costo promedio del litro comprado.',
        tbl(['Unidad', 'Recorrido', 'Litros', 'Rendimiento', 'Estación Bs.', 'Estación $', 'Tanque $', 'Total $', 'Costo por km / h', 'Daños'], R.units.map(o => `<tr style="cursor:default"><td class="cell-main">${esc(o.u.name)}<div class="cell-sub">${T.FUEL[o.u.fuel]}</div></td><td class="num">${rd(o.u.kind, o.dist)}</td><td class="num">${T.fmtNum(o.lit, 0)} L<div class="cell-sub">${T.fmtNum(o.litE, 0)} est. · ${T.fmtNum(o.litI, 0)} tanque</div></td>
          <td class="num">${o.perf != null ? T.fmtNum(o.perf) + (o.u.kind === 'h' ? ' L/h' : ' km/L') : '—'}</td><td class="num">${T.fmtVES(o.extBs)}</td><td class="num">${T.fmtUSD(o.extUsd)}</td><td class="num">${T.fmtUSD(o.intUsd)}</td><td class="num cell-main">${T.fmtUSD(o.totUsd)}</td><td class="num">${o.perUnit != null ? T.fmtUSD(o.perUnit) + (o.u.kind === 'h' ? '/h' : '/km') : '—'}</td><td>${o.dmg ? `<span class="badge b-red">${o.dmg}</span>` : '0'}</td></tr>`)))}
      ${pcard('Día por día', 'Cada día con su tasa BCV. Sumar el equivalente en dólares de cada día da el gasto real del mes, aunque la tasa cambie.',
        tbl(['Fecha', 'Tasa BCV', 'Asignado', 'Gastado en estación', 'Equivale a', 'Devuelto', 'Faltantes', 'Litros', 'Km'], R.days.slice().reverse().map(o => `<tr style="cursor:default"><td class="num cell-main">${T.fmtIso(o.day)}</td><td class="num">${T.fmtNum(o.rate, 2)}</td><td class="num">${T.fmtVES(o.asig)}</td><td class="num">${T.fmtVES(o.ext)}</td><td class="num cell-main">${T.fmtUSD(o.extUsd)}</td><td class="num">${T.fmtVES(o.back)}</td><td class="num ${o.short ? 'neg-txt' : ''}">${o.short ? T.fmtVES(o.short) : '—'}</td><td class="num">${T.fmtNum(o.lit, 0)} L</td><td class="num">${T.fmtNum(o.km, 0)}</td></tr>`),
          R.days.length ? `<tr><td class="cell-main">Total</td><td></td><td class="num cell-main">${T.fmtVES(R.days.reduce((a, o) => a + o.asig, 0))}</td><td class="num cell-main">${T.fmtVES(s.extBs)}</td><td class="num cell-main">${T.fmtUSD(s.extUsd)}</td><td class="num cell-main">${T.fmtVES(R.days.reduce((a, o) => a + o.back, 0))}</td><td class="num cell-main">${T.fmtVES(R.days.reduce((a, o) => a + o.short, 0))}</td><td class="num cell-main">${T.fmtNum(s.lit, 0)} L</td><td class="num cell-main">${T.fmtNum(s.km, 0)}</td></tr>` : ''))}
      ${pcard('Por chofer', 'Dinero asignado, gastado y devuelto, faltantes y deuda actual.',
        tbl(['Chofer', 'Asignado', 'Gastado', 'Devuelto', 'Faltantes', 'Deuda actual', 'Litros', 'Recorrido', 'Con alerta'], R.drv.map(o => `<tr style="cursor:default"><td class="cell-main">${esc(o.d.name)}</td><td class="num">${T.fmtVES(o.asig)}</td><td class="num">${T.fmtVES(o.ext)}</td><td class="num">${T.fmtVES(o.back)}</td><td class="num ${o.short ? 'neg-txt' : ''}">${o.short ? T.fmtVES(o.short) : '—'}</td><td class="num ${o.pend > 0 ? 'neg-txt' : ''}">${o.pend > 0.004 ? T.fmtVES(o.pend) : '—'}</td><td class="num">${T.fmtNum(o.lit, 0)} L</td><td class="num">${o.km ? T.fmtNum(o.km, 0) + ' km' : ''}${o.km && o.h ? ' · ' : ''}${o.h ? T.fmtNum(o.h, 1) + ' h' : ''}</td><td>${o.alerts ? `<span class="badge b-red">${o.alerts}</span>` : '0'}</td></tr>`)))}
      ${pcard('Daños del carro', 'Fallas reportadas en la inspección al tomar la unidad y novedades al entregarla.',
        tbl(['Fecha', 'Unidad', 'Reportó', 'Qué', 'Descripción'], R.dmg.map(x => `<tr data-open="${x.r.id}"><td class="num">${T.fmtDate(x.ts)}</td><td class="cell-main">${esc(unName(db, x.unitId))}</td><td>${esc(uName(db, x.who))}</td><td>${esc(x.what)}</td><td style="max-width:360px">${esc(x.desc)}</td></tr>`)))}
      ${pcard('Tanque de gasoil', `Llenados del período: ${T.fmtNum(R.fills.reduce((a, r) => a + r.liters, 0), 0)} L comprados por ${T.fmtVES(R.fills.reduce((a, r) => a + r.costBs, 0))} (${T.fmtUSD(R.fills.reduce((a, r) => a + r.costUsd, 0))}). Despachos: ${T.fmtNum(R.int.reduce((a, r) => a + r.liters, 0), 0)} L.`,
        tbl(['Fecha', 'Proveedor', 'Guía', 'Litros', 'Costo Bs.', 'Tasa', 'Costo $', '$/L', 'Varilla'], R.fills.map(r => `<tr data-open="${r.id}"><td class="num">${T.fmtDate(r.ts)}</td><td class="cell-main">${esc(r.provider)}</td><td>${esc(r.guia)}</td><td class="num">${T.fmtNum(r.liters, 0)} L</td><td class="num">${T.fmtVES(r.costBs)}</td><td class="num">${T.fmtNum(r.rate, 2)}</td><td class="num">${T.fmtUSD(r.costUsd)}</td><td class="num">${T.fmtUSD(r.costUsd / r.liters)}</td><td>${r.varBefore != null ? T.fmtNum(r.varAfter - r.varBefore, 0) + ' L recibidos' : '—'}</td></tr>`)))}`;
    $('#rpp').onchange = e => { rep.period = e.target.value; render(); };
    $('#rx').onclick = () => exportReport(db, R);
  }
  function xlsxOk() { if (!window.XLSX) { T.toast('No se pudo cargar el generador de Excel (revisa la conexión)', 'err'); return false; } return true; }
  function sheet(wb, name, rows) { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'Sin datos' }]); ws['!cols'] = Object.keys(rows[0] || { '': 1 }).map(k => ({ wch: Math.max(12, k.length + 2) })); XLSX.utils.book_append_sheet(wb, ws, name); }
  const r2 = v => Math.round(v * 100) / 100;
  function recRows(db, list) {
    return list.map(r => { const d = T.describe(db, r); return { Fecha: T.fmtDate(r.ts), Hora: T.fmtTime(r.ts), Tipo: T.TYPE[r.type], Persona: d.driver, Unidad: r.unitId ? d.unit : '', Detalle: d.detail, 'Litros': r.type === 'fuel' ? r.liters : '', 'Monto Bs.': r.type === 'fuel' && r.dispatch === 'externa' ? r.amount : r.type === 'asignacion' || r.type === 'devolucion' ? r.amount : '', 'Tasa BCV': r.rate ? r2(r.rate) : '', 'Equiv. $': r.type === 'fuel' ? r2(r.dispatch === 'externa' ? T.usdOf(r) : r.costUsd || 0) : '', Estado: r.status, Alertas: (r.alerts || []).map(a => a.msg).join(' | ') }; });
  }
  function exportMonitor(db, list) { if (!xlsxOk()) return; const wb = XLSX.utils.book_new(); sheet(wb, 'Registros', recRows(db, list)); XLSX.writeFile(wb, `TRANSMAGOCA_combustible_registros_${today()}.xlsx`); }
  function exportReport(db, R) {
    if (!xlsxOk()) return;
    const wb = XLSX.utils.book_new(), s = R.sum;
    sheet(wb, 'Resumen', [{ Período: PERIOD[rep.period], 'Litros': r2(s.lit), 'Gasoil L': r2(s.gasoil), 'Gasolina L': r2(s.gasolina), 'Estación Bs.': r2(s.extBs), 'Estación $ (tasa del día)': r2(s.extUsd), 'Tanque Bs.': r2(s.intBs), 'Tanque $': r2(s.intUsd), 'Total $': r2(s.extUsd + s.intUsd), 'Km': r2(s.km), 'Horas de equipo': r2(s.h) }]);
    sheet(wb, 'Por día', R.days.map(o => ({ Fecha: T.fmtIso(o.day), 'Tasa BCV': r2(o.rate), 'Asignado Bs.': r2(o.asig), 'Gastado estación Bs.': r2(o.ext), 'Equiv. $': r2(o.extUsd), 'Tanque $': r2(o.intUsd), 'Devuelto Bs.': r2(o.back), 'Faltantes Bs.': r2(o.short), Litros: r2(o.lit), Km: r2(o.km) })));
    sheet(wb, 'Por unidad', R.units.map(o => ({ Unidad: o.u.name, Placa: o.u.plate, Combustible: T.FUEL[o.u.fuel], Recorrido: r2(o.dist), Medida: o.u.kind === 'h' ? 'horas' : 'km', Litros: r2(o.lit), 'Litros estación': r2(o.litE), 'Litros tanque': r2(o.litI), Rendimiento: o.perf != null ? r2(o.perf) : '', 'Estación Bs.': r2(o.extBs), 'Estación $': r2(o.extUsd), 'Tanque $': r2(o.intUsd), 'Total $': r2(o.totUsd), 'Costo por km/h $': o.perUnit != null ? r2(o.perUnit) : '', Daños: o.dmg })));
    sheet(wb, 'Km y horas', distTable(db).map(o => ({ Unidad: o.u.name, Medida: o.u.kind === 'h' ? 'horas' : 'km', Hoy: r2(o.hoy), 'Esta semana': r2(o.semana), 'Este mes': r2(o.mes) })));
    sheet(wb, 'Por chofer', R.drv.map(o => ({ Chofer: o.d.name, 'Asignado Bs.': r2(o.asig), 'Gastado Bs.': r2(o.ext), 'Devuelto Bs.': r2(o.back), 'Faltantes Bs.': r2(o.short), 'Deuda actual Bs.': r2(Math.max(o.pend, 0)), Litros: r2(o.lit), Km: r2(o.km), Horas: r2(o.h), 'Con alerta': o.alerts })));
    sheet(wb, 'Daños', R.dmg.map(x => ({ Fecha: T.fmtDate(x.ts), Unidad: unName(db, x.unitId), Reportó: uName(db, x.who), Qué: x.what, Descripción: x.desc, Origen: x.src, Foto: x.photo ? 'Sí' : 'No' })));
    sheet(wb, 'Tanque llenados', R.fills.map(r => ({ Fecha: T.fmtDate(r.ts), Proveedor: r.provider, Guía: r.guia, Litros: r.liters, 'Costo Bs.': r2(r.costBs), 'Tasa BCV': r2(r.rate), 'Costo $': r2(r.costUsd), 'Varilla recibida L': r.varBefore != null ? r.varAfter - r.varBefore : '' })));
    sheet(wb, 'Tanque despachos', R.int.map(r => ({ Fecha: T.fmtDate(r.ts), Hora: T.fmtTime(r.ts), Unidad: unName(db, r.unitId), Persona: uName(db, r.driverId), Litros: r.liters, 'Contador inicio': r.meterStart, 'Contador fin': r.meterEnd, 'Aprobado L': r.approved ?? '', 'Costo Bs.': r2(r.costBs || 0), 'Costo $': r2(r.costUsd || 0) })));
    sheet(wb, 'Registros', recRows(db, R.list.slice().sort((a, b) => a.ts - b.ts)));
    XLSX.writeFile(wb, `TRANSMAGOCA_combustible_${rep.period}_${today()}.xlsx`);
  }

  /* ---------- Usuarios ---------- */
  function renderUsuarios(db, el) {
    const order = { admin: 0, analista: 1, supervisor: 2, chofer: 3 }, cls = { admin: 'b-blue', analista: 'b-gray', supervisor: 'b-green', chofer: 'b-amber' };
    const users = db.users.slice().sort((a, b) => (a.active === false) - (b.active === false) || order[a.role] - order[b.role] || a.name.localeCompare(b.name));
    el.innerHTML = `
      <div><button class="btn btn-primary" id="unewu">${ic('plus', 18)} Nuevo usuario</button></div>
      <div class="card tbl-wrap no-max"><table class="tbl"><thead><tr><th>Nombre</th><th>Nivel</th><th>Contacto</th><th>Dónde entra</th><th>Estado</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr style="cursor:default" class="${u.active === false ? 'row-off' : ''}"><td><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">Usuario: ${esc(u.user)}${u.tempPass ? ' · clave temporal' : ''}</div></td><td><span class="badge ${cls[u.role]}">${T.ROLE[u.role]}</span></td>
        <td><div class="num">${esc(u.cedula || '—')}</div><div class="cell-sub">${esc(u.phone || '—')}</div></td><td class="cell-sub">${u.role === 'chofer' || u.role === 'supervisor' ? 'Aplicación del teléfono' : 'Panel de la oficina'}</td>
        <td>${u.active === false ? '<span class="badge b-gray">Inactivo</span>' : '<span class="badge b-green">Activo</span>'}</td>
        <td><div class="row-btns"><button class="btn btn-outline btn-sm" data-ue="${u.id}">Editar</button>${u.id !== me.id ? `<button class="btn btn-outline btn-sm" data-up="${u.id}">Nueva clave</button><button class="btn btn-outline btn-sm" data-ua="${u.id}">${u.active === false ? 'Activar' : 'Desactivar'}</button>` : ''}</div></td></tr>`).join('')}
      </tbody></table></div>`;
    $('#unewu').onclick = () => userModal(null);
    el.querySelectorAll('[data-ue]').forEach(b => b.onclick = () => userModal(b.dataset.ue));
    el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.users.find(x => x.id === b.dataset.up), p = String(Math.floor(1000 + Math.random() * 9000));
      u.pass = p; u.tempPass = true; T.log(db2, me.name, `Restableció la clave de ${u.name}`); T.save(db2); render();
      showInfo('Clave restablecida', `La nueva clave temporal de <b>${esc(u.name)}</b> es <b class="big-code">${p}</b>Entrégasela en persona o por WhatsApp. Al entrar se le pedirá crear una propia.`);
    });
    el.querySelectorAll('[data-ua]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.users.find(x => x.id === b.dataset.ua); u.active = u.active === false;
      T.log(db2, me.name, `${u.active ? 'Activó' : 'Desactivó'} al usuario ${u.name}`); T.save(db2); T.toast(u.active ? `${u.name} activado` : `${u.name} desactivado. Su historial se conserva.`, 'ok'); render();
    });
  }
  function userModal(id) {
    const db = T.load(), u = id ? db.users.find(x => x.id === id) : { name: '', user: '', role: 'chofer', cedula: '', phone: '' };
    const o = modal(`<h3>${id ? 'Editar usuario' : 'Nuevo usuario'}</h3>
      <div class="form-row"><div class="field"><label>Nombre y apellido</label><input class="input" id="fn" value="${esc(u.name)}"></div><div class="field"><label>Cédula</label><input class="input" id="fc" value="${esc(u.cedula || '')}" placeholder="V-00.000.000"></div></div>
      <div class="form-row"><div class="field"><label>Teléfono</label><input class="input" id="ft" value="${esc(u.phone || '')}" placeholder="0414-000 0000"></div><div class="field"><label>Usuario</label><input class="input" id="fu" value="${esc(u.user)}" autocapitalize="none" ${id ? 'disabled' : ''}></div></div>
      <div class="field"><label>Nivel de acceso</label><select class="select" id="fr" ${id === me.id ? 'disabled' : ''}>${Object.entries(T.ROLE).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <span class="hint">Chofer y supervisor de campo entran por la aplicación del teléfono. Analista y administrador, por este panel.</span></div>
      ${id ? '' : '<p class="hint" style="margin:6px 0 10px">Al guardar se genera una clave temporal de 4 dígitos.</p>'}
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" data-x>Cancelar</button><button class="btn btn-primary" style="flex:1" id="fok">Guardar</button></div>`, true);
    o.querySelector('#fok').onclick = () => {
      const v = s => o.querySelector(s).value.trim();
      const name = v('#fn'), user = v('#fu').toLowerCase(), role = o.querySelector('#fr').value;
      if (!name || !user || !v('#fc') || !v('#ft')) return T.toast('Completa nombre, cédula, teléfono y usuario', 'err');
      if (!/^[a-z0-9._-]{3,}$/.test(user)) return T.toast('El usuario debe tener al menos 3 caracteres, sin espacios', 'err');
      const db2 = T.load();
      if (!id && db2.users.some(x => x.user === user)) return T.toast('Ese usuario ya existe', 'err');
      const data = { name, cedula: v('#fc'), phone: v('#ft'), role }; let pass = null;
      if (id) Object.assign(db2.users.find(x => x.id === id), data);
      else { pass = String(Math.floor(1000 + Math.random() * 9000)); const nid = (role === 'chofer' ? 'd' : role === 'supervisor' ? 'f' : 's') + T.uid(); db2.users.push(Object.assign({ id: nid, user, pass, tempPass: true, active: true }, data)); if (role === 'chofer') db2.balances[nid] = { bs: 0, pend: 0 }; }
      T.log(db2, me.name, `${id ? 'Editó' : 'Creó'} al usuario ${name} (${T.ROLE[role]})`);
      T.save(db2); o.remove(); render();
      if (pass) showInfo('Usuario creado', `<b>${esc(name)}</b> ya puede entrar ${role === 'chofer' || role === 'supervisor' ? 'a la aplicación del teléfono' : 'al panel de la oficina'} con el usuario <b>${esc(user)}</b> y la clave temporal <b class="big-code">${pass}</b>Al entrar se le pedirá crear una clave propia.`);
      else T.toast('Usuario actualizado', 'ok');
    };
  }

  /* ---------- Configuración ---------- */
  function renderConfig(db, el) {
    const audit = (db.audit || []).slice().sort((a, b) => b.ts - a.ts).slice(0, 40);
    const rates = Object.entries(db.rates || {}).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 14);
    el.innerHTML = `
      ${rateCard(db)}
      <div class="grid2">
        <div class="card panel-card"><h2>Controles y alertas</h2><p class="desc">Valores con los que el sistema calcula las alertas automáticas.</p>
          <div class="form-row"><div class="field"><label>Precio mínimo por litro ($)</label><input class="input" id="kpmin" inputmode="decimal" value="${db.priceRange.min}"></div>
            <div class="field"><label>Precio máximo por litro ($)</label><input class="input" id="kpmax" inputmode="decimal" value="${db.priceRange.max}"></div></div>
          <div class="field"><label>Velocidad máxima para detectar km imposibles (km/h)</label><input class="input" id="kkmh" inputmode="decimal" value="${db.maxKmh}"></div>
          <div class="form-row"><div class="field"><label>Capacidad del tanque (L)</label><input class="input" id="kcap" inputmode="decimal" value="${db.tank.cap}"></div>
            <div class="field"><label>Tope de llenado (L)</label><input class="input" id="ktop" inputmode="decimal" value="${db.tank.top}"></div></div>
          <p class="hint" style="margin-bottom:12px">El precio por litro en bolívares se convierte con la tasa BCV del día de cada carga. El tope de llenado es el máximo permitido al recibir una cisterna.</p>
          <button class="btn btn-primary btn-block" id="kgo">Guardar controles</button></div>
        <div class="card panel-card"><h2>Tasas BCV recientes</h2><p class="desc">Se traen solas cada día. Si alguna falla, se puede corregir.</p>
          ${rates.map(([k, v]) => `<div class="mov" style="cursor:default"><div><b class="num">${T.fmtIso(k)}</b><div class="hint">${v.src === 'bcv' ? 'Automática · BCV' : 'Corregida a mano por ' + esc(v.by || '')}</div></div><div style="display:flex;gap:10px;align-items:center"><b class="num">${T.fmtNum(v.usd, 2)}</b><button class="btn btn-outline btn-sm" data-rate="${k}">Corregir</button></div></div>`).join('') || '<div class="hint">Sin tasas registradas.</div>'}</div>
      </div>
      <div class="card panel-card"><h2>Bitácora de cambios</h2><p class="desc">Quién cambió qué y cuándo.</p>
        ${audit.map(a => `<div class="mov" style="cursor:default"><div><b style="font-size:13.5px">${esc(a.text)}</b><div class="hint">${esc(a.by)} · ${T.fmtDateTime(a.ts)}</div></div></div>`).join('') || '<div class="hint">Aún no hay cambios registrados.</div>'}</div>`;
    bindRate(el);
    el.querySelectorAll('[data-rate]').forEach(b => b.onclick = () => rateModal(b.dataset.rate));
    $('#kgo').onclick = () => {
      const n = s => Number(String($(s).value).replace(',', '.'));
      const pmin = n('#kpmin'), pmax = n('#kpmax'), kmh = n('#kkmh'), cap = n('#kcap'), top = n('#ktop');
      if (!(pmin > 0) || !(pmax > pmin) || !(kmh > 0) || !(cap > 0) || !(top > 0) || top > cap) return T.toast('Revisa los valores (el precio máximo debe ser mayor al mínimo y el tope no puede pasar la capacidad)', 'err');
      const db2 = T.load();
      if (top < T.tankLevel(db2)) return T.toast('El tope no puede ser menor al nivel actual del tanque', 'err');
      db2.priceRange = { min: pmin, max: pmax }; db2.maxKmh = kmh; db2.tank.cap = cap; db2.tank.top = top;
      T.log(db2, me.name, `Cambió controles: precio $${pmin}–$${pmax}/L, ${kmh} km/h, tanque ${cap} L con tope ${top} L`);
      T.save(db2); T.toast('Controles guardados', 'ok'); render();
    };
  }

  /* ---------- Tiempo real ---------- */
  window.addEventListener('storage', e => {
    if (e.key !== T.KEY || !me) return;
    const db = T.load();
    if (!cloudReady) { db.records.forEach(r => seen.add(r.id)); render(); return; }
    const nuevos = db.records.filter(r => !seen.has(r.id));
    nuevos.forEach(r => { seen.add(r.id); fresh.add(r.id); });
    nuevos.sort((a, b) => a.ts - b.ts).slice(-3).forEach(r => { const d = T.describe(db, r), al = r.alerts && r.alerts.length; T.toast(`${al ? '⚠ ' : ''}${T.TYPE[r.type]} · ${d.driver}${r.offline ? ' (llegó tras recuperar señal)' : ''}`, al ? 'err' : 'ok', 4500); });
    const keep = openId; render(); if (keep) openDrawer(keep);
  });
  const CLOUD_TXT = { local: ['En vivo', ''], conectando: ['Conectando…', 'wait'], ok: ['En la nube', ''], guardando: ['Guardando…', 'wait'], sinred: ['Sin conexión', 'off'], error: ['Sin sincronizar', 'bad'] };
  function paintCloud() {
    const el = $('#cloudChip'); if (!el) return;
    const [tx, c] = CLOUD_TXT[T.cloudStatus()] || CLOUD_TXT.local;
    el.className = 'live ' + c; el.innerHTML = `<span class="dot"></span>${tx}`;
    el.title = T.CLOUD ? 'Los datos se guardan en la nube y se comparten con la aplicación del teléfono' : '';
  }
  window.addEventListener('tmg:cloud', paintCloud);
  let cloudReady = !T.CLOUD; T.ready.then(() => { cloudReady = true; T.ensureRate().then(ch => { if (ch && me) render(); }); });
  const id = sessionStorage.getItem(SESS);
  me = id ? T.load().users.find(u => u.id === id && (u.role === 'admin' || u.role === 'analista') && u.active !== false) || null : null;
  seen = new Set(T.load().records.map(r => r.id));
  render();
})();
