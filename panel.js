/* TRANSMAGOCA · Panel web de supervisión */
(function () {
  'use strict';
  const T = TMG, $ = s => document.querySelector(s), ic = T.icon, esc = T.esc;
  const SESS = 'tmg_sess_panel';
  let me = null, tab = 'monitor', openId = null, map = null;
  const filt = { date: 'hoy', driver: '', unit: '', project: '', type: '' };
  const rep = { period: '7' };
  let seen = new Set(), fresh = new Set();

  const TYPE_BADGE = { fuel: 'b-blue', expense: 'b-amber', hse: 'b-green', intento: 'b-red', recarga: 'b-gray', cierre: 'b-gray', entrega: 'b-blue' };
  const isToday = ts => T.dayKey(ts) === T.dayKey(Date.now());
  const activeAlert = r => r.alerts && r.alerts.length && r.status === 'pendiente';
  function inPeriod(ts, sel) {
    if (sel === 'hoy') return isToday(ts);
    if (sel === 'ayer') { const y = new Date(); y.setDate(y.getDate() - 1); return T.dayKey(ts) === T.dayKey(y); }
    if (sel === '7') return ts >= Date.now() - 7 * 864e5;
    if (sel === '30') return ts >= Date.now() - 30 * 864e5;
    return true;
  }
  const PERIOD = { hoy: 'Hoy', ayer: 'Ayer', '7': 'Últimos 7 días', '30': 'Últimos 30 días', todo: 'Todo el historial' };
  function filtered(db) {
    return db.records.filter(r => inPeriod(r.ts, filt.date) && (!filt.driver || r.driverId === filt.driver) && (!filt.unit || r.unitId === filt.unit) &&
      (!filt.project || r.projectId === filt.project) && (!filt.type || (filt.type === 'alert' ? (r.alerts && r.alerts.length) : r.type === filt.type))).sort((a, b) => prio(a) - prio(b) || b.ts - a.ts);
  }
  // Orden de la bandeja: pendientes con alerta, luego pendientes, luego lo ya revisado
  const isPend = r => r.status === 'pendiente' || r.status === 'por_liquidar';
  const prio = r => isPend(r) && r.alerts && r.alerts.length ? 0 : isPend(r) ? 1 : 2;
  function money(list) {
    let usd = 0, ves = 0, liters = 0;
    list.forEach(r => {
      if (r.status === 'rechazado') return;
      if (r.type === 'fuel') { liters += r.liters; if (r.dispatch === 'externa') { if (r.currency === 'usd') usd += r.amount; else ves += r.amount; } }
      if (r.type === 'expense') { if (r.currency === 'usd') usd += r.amount; else ves += r.amount; }
    });
    return { usd, ves, liters };
  }

  /* ---------- Login ---------- */
  function renderLogin() {
    $('#root').innerHTML = `<div class="p-login"><img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA"><div class="card">
      <h2 style="font-size:18px;color:var(--head);margin-bottom:4px">Panel de supervisión</h2><p class="hint" style="margin-bottom:20px">Acceso solo para personal autorizado.</p>
      <div class="field"><label>Usuario</label><input class="input" id="lu" autocomplete="username" autocapitalize="none"></div>
      <div class="field"><label>Contraseña</label><input class="input" id="lp" type="password" autocomplete="current-password"></div>
      <div id="lerr" class="alert-box hidden" style="margin-bottom:12px"></div>
      <button class="btn btn-primary btn-block" id="lgo">${ic('lock', 18)} Entrar</button>
      <p class="hint" style="margin-top:14px">Demo: <a href="#" id="fill" style="color:inherit"><b>admin / admin</b></a> (Administrador) · <a href="#" id="fill2" style="color:inherit"><b>analista / analista</b></a> (Analista)</p>
    </div></div>`;
    $('#fill').onclick = e => { e.preventDefault(); $('#lu').value = 'admin'; $('#lp').value = 'admin'; };
    $('#fill2').onclick = e => { e.preventDefault(); $('#lu').value = 'analista'; $('#lp').value = 'analista'; };
    const go = () => {
      const u = T.load().users.find(x => x.user === $('#lu').value.trim().toLowerCase());
      const err = m => { $('#lerr').classList.remove('hidden'); $('#lerr').innerHTML = ic('alert', 18) + `<span>${m}</span>`; };
      if (!u || u.pass !== $('#lp').value) return err('Usuario o contraseña incorrectos.');
      if (u.active === false) return err('Usuario desactivado. Consulta con administración.');
      if (u.role === 'chofer') return err('Los choferes y operadores ingresan por la app móvil.');
      sessionStorage.setItem(SESS, u.id); me = u; render();
    };
    $('#lgo').onclick = go; $('#lp').onkeydown = e => { if (e.key === 'Enter') go(); };
  }

  /* ---------- Layout ---------- */
  const TITLES = { monitor: ['Monitoreo en vivo', 'Recargas, gastos y checklists de todos los choferes'], saldos: ['Saldos y liquidación', 'Cuentas por chofer, recargas y cierre de guardias'], flota: ['Flota y tanque', 'Unidades, documentos, mantenimiento y tanque del patio'], reportes: ['Reportes', 'Consolidado por centro de costo, unidad y chofer'], usuarios: ['Usuarios', 'Accesos, datos del personal y certificaciones'] };
  const isAdmin = () => me && me.role === 'admin';
  const adminOnly = txt => `<div class="hint lock-note">${ic('lock', 14)} ${txt || 'Solo el administrador puede hacer cambios aquí.'}</div>`;
  function render() {
    if (!me) return renderLogin();
    const db = T.load();
    const nAlerts = db.records.filter(activeAlert).length;
    const [title, sub] = TITLES[tab];
    const now = new Date();
    $('#root').innerHTML = `<div class="p-layout">
      <nav class="p-side">
        <div class="logo-wrap"><img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA"><div class="side-sub">Panel de supervisión</div></div>
        <button class="nav-btn ${tab === 'monitor' ? 'on' : ''}" data-tab="monitor">${ic('activity', 19)} Monitoreo${nAlerts ? `<span class="cnt">${nAlerts}</span>` : ''}</button>
        <button class="nav-btn ${tab === 'saldos' ? 'on' : ''}" data-tab="saldos">${ic('wallet', 19)} Saldos y liquidación</button>
        <button class="nav-btn ${tab === 'flota' ? 'on' : ''}" data-tab="flota">${ic('truck', 19)} Flota</button>
        <button class="nav-btn ${tab === 'reportes' ? 'on' : ''}" data-tab="reportes">${ic('file', 19)} Reportes</button>
        ${isAdmin() ? `<button class="nav-btn ${tab === 'usuarios' ? 'on' : ''}" data-tab="usuarios">${ic('users', 19)} Usuarios</button>` : ''}
        <div class="foot">Datos de demostración.${isAdmin() ? `<br><a href="#" id="reset" style="color:#FFB81C;font-weight:600">Restablecer demo</a>` : ''}</div>
      </nav>
      <section class="p-main">
        <header class="p-head">
          <div><h1>${title}</h1><div class="sub">${sub} · ${now.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>
          <div class="right">
            <span class="live"><span class="dot"></span>En vivo</span>
            <button class="icon-btn" id="themeBtn" data-theme-icon title="Modo día / noche"></button>
            <div style="text-align:right;line-height:1.2"><b style="font-size:13.5px;color:var(--head)">${esc(me.name)}</b><div class="hint">${T.ROLE[me.role] || ''}</div></div>
            <button class="icon-btn" id="outBtn" title="Salir">${ic('logout', 18)}</button>
          </div>
        </header>
        <div class="p-content" id="content"></div>
      </section></div>`;
    T.applyTheme();
    $('#themeBtn').onclick = () => T.toggleTheme();
    $('#outBtn').onclick = () => { sessionStorage.removeItem(SESS); me = null; closeDrawer(); render(); };
    if ($('#reset')) $('#reset').onclick = e => { e.preventDefault(); if (confirm('¿Restablecer todos los datos de la demo?')) { T.reset(); seen = new Set(T.load().records.map(r => r.id)); fresh.clear(); closeDrawer(); render(); T.toast('Demo restablecida', 'ok'); } };
    document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
    if (tab === 'usuarios' && !isAdmin()) tab = 'monitor';
    ({ monitor: renderMonitor, saldos: renderSaldos, flota: renderFlota, reportes: renderReportes, usuarios: renderUsuarios })[tab](db, $('#content'));
  }

  /* ---------- Monitoreo ---------- */
  function renderMonitor(db, el) {
    const today = db.records.filter(r => isToday(r.ts)), m = money(today);
    const nAlerts = db.records.filter(activeAlert).length;
    const list = filtered(db);
    const fuelT = today.filter(r => r.type === 'fuel' && r.status !== 'rechazado'), L = (f) => fuelT.filter(f).reduce((a, r) => a + r.liters, 0);
    const fu = r => r.fuel || (db.units.find(u => u.id === r.unitId) || {}).fuel;
    const drivers = db.users.filter(u => u.role === 'chofer' && u.active !== false);
    const street = { usd: 0, ves: 0 }, back = { usd: 0, ves: 0 };
    drivers.forEach(u => { const b = db.balances[u.id]; if (!b) return; const sh = db.shifts[u.id], onT = sh && sh.day === T.dayKey(Date.now()), pend = db.records.some(r => r.type === 'cierre' && r.driverId === u.id && r.status === 'por_liquidar');
      [['usd', 'debtUsd'], ['ves', 'debtVes']].forEach(([c, d]) => { const v = Math.max(b[c], 0) + (b[d] || 0); street[c] += v; if (onT || pend) back[c] += v; }); });
    const onRoute = Object.keys(T.unitsInUse(db, null)).length;
    const noHse = drivers.filter(u => { const sh = db.shifts[u.id]; return !(sh && sh.day === T.dayKey(Date.now())); }).length;
    const sel = (id, label, opts, val) => `<div class="field"><label>${label}</label><select class="select" data-f="${id}">${opts.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
    el.innerHTML = `
      <div class="metrics">
        <div class="card metric"><div class="lbl">${ic('droplet', 16)} Litros del día</div><div class="val">${T.fmtNum(m.liters, 0)} L</div>
          <div class="split"><span>Gasoil <b>${T.fmtNum(L(r => fu(r) === 'gasoil'), 0)} L</b></span><span>Gasolina <b>${T.fmtNum(L(r => fu(r) === 'gasolina'), 0)} L</b></span></div>
          <div class="split"><span>En ruta <b>${T.fmtNum(L(r => r.dispatch === 'externa'), 0)} L</b></span><span>Patio <b>${T.fmtNum(L(r => r.dispatch === 'interna'), 0)} L</b></span></div></div>
        <div class="card metric"><div class="lbl">${ic('wallet', 16)} Dinero en la calle</div><div class="val val-2"><span>${T.fmtUSD(street.usd)}</span><span>${T.fmtVES(street.ves)}</span></div>
          <div class="foot">Debe volver a caja hoy: <b>${T.fmtUSD(back.usd)}</b> · <b>${T.fmtVES(back.ves)}</b></div></div>
        <div class="card metric ${nAlerts ? 'alert' : ''}"><div class="lbl">${ic('alert', 16)} Alertas pendientes</div><div class="val">${nAlerts}</div><div class="foot">Requieren revisión humana</div></div>
        <div class="card metric ${noHse ? 'warn' : ''}"><div class="lbl">${ic('truck', 16)} Flota operativa</div><div class="val">${onRoute} <small>en ruta</small></div><div class="foot">${noHse ? `<b class="warn-txt">${noHse} chofer${noHse === 1 ? '' : 'es'} sin checklist HSE hoy</b>` : 'Todos con checklist HSE firmado'}</div></div>
      </div>
      ${maintNotice(db)}${expNotice(db)}${tankNotice(db)}
      <div class="card filters">
        ${sel('date', 'Fecha', Object.entries(PERIOD), filt.date)}
        ${sel('driver', 'Chofer', [['', 'Todos'], ...db.users.filter(u => u.role === 'chofer').map(u => [u.id, u.name])], filt.driver)}
        ${sel('unit', 'Vehículo', [['', 'Todos'], ...db.units.map(u => [u.id, u.name])], filt.unit)}
        ${sel('project', 'Proyecto / Taladro', [['', 'Todos'], ...db.projects.map(p => [p.id, p.name])], filt.project)}
        ${sel('type', 'Tipo', [['', 'Todos'], ['fuel', 'Combustible'], ['expense', 'Viáticos'], ['hse', 'Checklist HSE'], ['intento', 'Intentos bloqueados'], ['recarga', 'Recargas de saldo'], ['entrega', 'Entregas de unidad'], ['cierre', 'Cierres de guardia'], ['alert', 'Solo con alertas']], filt.type)}
        <div class="btns"><button class="btn btn-outline btn-sm" id="xls">${ic('download', 16)} Excel</button><button class="btn btn-outline btn-sm" id="pdf">${ic('download', 16)} PDF</button></div>
      </div>
      <div class="card tbl-wrap">
        ${list.length ? `<table class="tbl"><thead><tr><th>Hora</th><th>Tipo</th><th>Chofer</th><th>Unidad / Proyecto</th><th>Detalle</th><th>Monto</th><th>Estado</th><th></th></tr></thead><tbody>
        ${list.map(r => {
          const d = T.describe(db, r), al = r.alerts && r.alerts.length;
          return `<tr data-id="${r.id}" class="${al ? 'flag' : ''} ${fresh.has(r.id) ? 'new' : ''}" ${al ? `title="${esc(r.alerts.map(a => a.msg).join(' · '))}"` : ''}>
            <td><div class="cell-main num">${T.fmtTime(r.ts)}</div><div class="cell-sub">${isToday(r.ts) ? 'Hoy' : T.fmtDate(r.ts)}</div></td>
            <td><span class="badge ${TYPE_BADGE[r.type]}">${T.TYPE[r.type]}</span></td>
            <td class="cell-main">${esc(d.driver)}</td>
            <td><div class="cell-main">${r.unitId ? esc(d.unit) : '—'}</div><div class="cell-sub">${r.projectId ? esc(d.project) : ''}</div></td>
            <td style="max-width:340px">${esc(d.detail)}${r.offline ? `<div class="cell-sub">${ic('cloud', 12)} Registrado sin señal · sincronizado ${T.fmtTime(r.syncedAt)}</div>` : ''}</td>
            <td class="num cell-main">${esc(d.amount || '')}</td>
            <td>${T.statusBadge(r)}</td>
            <td>${al ? `<span class="badge b-red">${ic('alert', 13)} ${r.alerts.length}</span>` : ''}</td></tr>`;
        }).join('')}</tbody></table>` : '<div class="empty">No hay registros con estos filtros.</div>'}
      </div>`;
    el.querySelectorAll('[data-f]').forEach(s => s.onchange = () => { filt[s.dataset.f] = s.value; render(); });
    el.querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => openDrawer(tr.dataset.id));
    el.querySelectorAll('[data-tab-go]').forEach(b => b.onclick = () => { tab = b.dataset.tabGo; render(); });
    $('#xls').onclick = () => exportXLSX(db, list, PERIOD[filt.date]);
    $('#pdf').onclick = () => exportPDF(db, list, PERIOD[filt.date]);
    setTimeout(() => fresh.clear(), 3200);
  }

  /* ---------- Drawer de auditoría ---------- */
  function closeDrawer() {
    openId = null; $('#drawer').classList.remove('open'); $('#dbg').classList.remove('open');
    if (map) { map.remove(); map = null; }
  }
  $('#dbg').onclick = closeDrawer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

  function openDrawer(id) {
    const db = T.load(), r = db.records.find(x => x.id === id);
    if (!r) return closeDrawer();
    openId = id;
    const d = T.describe(db, r), u = db.units.find(x => x.id === r.unitId);
    const kv = [['Fecha y hora', T.fmtDateTime(r.ts)], ['Chofer', d.driver]];
    if (u) kv.push(['Unidad', `${u.name} · ${u.plate}`]);
    if (r.projectId) kv.push(['Centro de costo', d.project]);
    let photos = '', extra = '';
    if (r.type === 'fuel') {
      const k = r.kind || u.kind;
      kv.push(['Despacho', r.dispatch === 'externa' ? 'Estación externa' : 'Tanque interno de patio']);
      kv.push(['Litros', T.fmtNum(r.liters, 1) + ' L' + (u ? ` (tanque ${u.tank} L)` : '')]);
      kv.push([k === 'km' ? 'Odómetro' : 'Horómetro', `${k === 'km' ? T.fmtNum(r.prevReading, 0) + ' → ' + T.fmtNum(r.reading, 0) + ' km' : T.fmtNum(r.prevReading, 1) + ' → ' + T.fmtNum(r.reading, 1) + ' h'}`]);
      kv.push(['Rendimiento', r.perf != null ? `${T.fmtNum(r.perf)} ${k === 'km' ? 'km/L' : 'L/h'} (esperado ${T.fmtNum(u.min, 1)}–${T.fmtNum(u.max, 1)})` : '—']);
      if (r.dispatch === 'externa') kv.push(['Monto', `${T.fmtMoney(r.currency, r.amount)} · ${T.METHOD[r.method] || ''}`]);
      photos = `<div><div class="h3">Evidencia fotográfica</div><div class="photos">
        <figure data-img="tablero"><img src="${T.photoSrc(r.photos.tablero)}" alt=""><figcaption>${k === 'km' ? 'Odómetro' : 'Horómetro'} (tablero)</figcaption></figure>
        <figure data-img="surtidor"><img src="${T.photoSrc(r.photos.surtidor)}" alt=""><figcaption>Surtidor / factura</figcaption></figure></div></div>`;
    }
    if (r.type === 'expense') {
      kv.push(['Categoría', r.category], ['Monto', T.fmtMoney(r.currency, r.amount)], ['Método', T.METHOD[r.method] || r.method], ['Motivo', r.reason]);
      photos = `<div><div class="h3">Recibo</div><div class="photos"><figure data-img="photo"><img src="${T.photoSrc(r.photo)}" alt=""><figcaption>Factura / nota de entrega</figcaption></figure></div></div>`;
    }
    if (r.type === 'hse' && r.noUnit) {
      extra = `<div class="queue-note">${ic('wallet', 18)} Inició turno sin unidad de la empresa (vehículo propio o diligencia). No aplica checklist del vehículo; solo puede registrar gastos.</div>`;
      photos = `<div><div class="h3">Firma digital</div><img class="sig-img" src="${T.photoSrc(r.signature)}" alt="Firma"></div>`;
    } else if (r.type === 'hse') {
      extra = `<div class="card" style="padding:16px"><div class="h3">Checklist pre-operacional</div>${T.HSE_ITEMS.map(it => {
        const okk = (r.checks || {})[it.id] === 'ok';
        return `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--border)"><div><b style="font-size:14px">${it.t}</b>${!okk && r.obs && r.obs[it.id] ? `<div class="hint">${esc(r.obs[it.id])}</div>` : ''}</div><span class="badge ${okk ? 'b-green' : 'b-red'}">${okk ? 'Conforme' : 'Falla'}</span></div>`;
      }).join('')}</div>`;
      photos = `<div><div class="h3">Firma digital</div><img class="sig-img" src="${T.photoSrc(r.signature)}" alt="Firma"></div>`;
    }
    if (r.type === 'intento') { if (r.liters != null) kv.push(['Litros intentados', T.fmtNum(r.liters, 1) + ' L']); if (r.reading != null) kv.push(['Lectura ingresada', T.fmtNum(r.reading, u && u.kind === 'h' ? 1 : 0)]); }
    if (r.type === 'entrega') {
      const k = r.kind || (u && u.kind);
      kv.push([k === 'h' ? 'Horómetro' : 'Odómetro', k === 'h' ? `${T.fmtNum(r.prevReading, 1)} → ${T.fmtNum(r.reading, 1)} h` : `${T.fmtNum(r.prevReading, 0)} → ${T.fmtNum(r.reading, 0)} km`], ['Estado', r.estado === 'novedad' ? 'Con novedad' : 'Sin novedad']);
      if (r.obs) kv.push(['Novedad', r.obs]);
      photos = `<div><div class="h3">Evidencia de entrega</div><div class="photos"><figure data-img="tab"><img src="${T.photoSrc(r.photo)}" alt=""><figcaption>Tablero al entregar</figcaption></figure><figure data-img="sig"><img src="${T.photoSrc(r.signature)}" alt="" style="object-fit:contain;background:#fff"><figcaption>Firma de entrega</figcaption></figure></div></div>`;
    }
    if (r.type === 'recarga') kv.push(['Monto', T.fmtMoney(r.currency, r.amount)], ['Método', T.METHOD[r.method] || '—'], [r.method === 'efectivo' ? 'Recibo' : 'Referencia', r.ref || '—'], ['Aplicado por', r.by || '—']);
    if (r.type === 'cierre') {
      if (r.status === 'por_liquidar') { const b = db.balances[r.driverId] || {}; kv.push(['Saldo a liquidar en $', T.settle('usd', (b.usd || 0) + (b.debtUsd || 0)).amt], ['Saldo a liquidar en Bs.', T.settle('ves', (b.ves || 0) + (b.debtVes || 0)).amt]); }
      if (r.liq && !r.liq.merged) kv.push(['Liquidado por', `${r.liq.by} · ${T.fmtDateTime(r.liq.ts)}`], ['Recibido / pagado en $', T.fmtUSD(r.liq.recUsd)], ['Recibido / pagado en Bs.', T.fmtVES(r.liq.recVes)], ['Deuda que pasa a la próxima guardia', [r.liq.debtUsd > 0 ? T.fmtUSD(r.liq.debtUsd) : '', r.liq.debtVes > 0 ? T.fmtVES(r.liq.debtVes) : ''].filter(Boolean).join(' y ') || 'Ninguna (paz y salvo)']);
    }
    if (r.lat != null) kv.push(['Coordenadas GPS', `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}${r.gpsSim ? ' (sim.)' : ''}`]);
    if (r.offline) kv.push(['Conectividad', `Registrado sin señal · sincronizado ${T.fmtDateTime(r.syncedAt)}`]);
    if (r.reviewedAt) kv.push([r.status === 'rechazado' ? 'Rechazado por' : 'Revisado por', `${r.reviewedBy} · ${T.fmtDateTime(r.reviewedAt)}`]);
    if (r.rejectReason) kv.push(['Motivo del rechazo', r.rejectReason]);

    const canReview = (r.type === 'fuel' || r.type === 'expense') && r.status === 'pendiente';
    const canMark = (r.type === 'intento' || r.type === 'entrega') && r.status === 'pendiente';
    const canLiq = r.type === 'cierre' && r.status === 'por_liquidar' && isAdmin(), canPaz = r.type === 'cierre' && r.status === 'liquidado' && r.liq && !r.liq.merged;
    const deducts = r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa');
    $('#drawer').innerHTML = `
      <div class="d-head"><div><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><span class="badge ${TYPE_BADGE[r.type]}">${T.TYPE[r.type]}</span>${T.statusBadge(r)}</div>
        <h2>${esc(d.driver)} · ${T.fmtTime(r.ts)}</h2><div class="hint">${esc(d.detail)}</div></div>
        <button class="icon-btn" id="dclose" title="Cerrar">${ic('x', 18)}</button></div>
      <div class="d-body">
        ${r.alerts && r.alerts.length ? `<div class="alert-list">${r.alerts.map(a => `<div class="alert-box">${ic('alert', 18)}<span>${esc(a.msg)}</span></div>`).join('')}</div>` : ''}
        <div class="card kv">${kv.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
        ${extra}${photos}
        ${r.lat != null ? `<div><div class="h3">Ubicación del registro</div><div id="map"></div></div>` : ''}
      </div>
      ${canReview ? `<div class="d-foot"><button class="btn btn-red" id="drej">${ic('x', 18)} Rechazar</button><button class="btn btn-green" id="dok">${ic('check', 18)} Aprobar</button></div>` : ''}
      ${canMark ? `<div class="d-foot"><button class="btn btn-outline" id="dmark">${ic('check', 18)} Marcar como revisado</button></div>` : ''}
      ${canLiq ? `<div class="d-foot"><button class="btn btn-primary" id="dliq">${ic('wallet', 18)} Liquidar guardia</button></div>` : ''}
      ${r.type === 'cierre' && r.status === 'por_liquidar' && !isAdmin() ? `<div class="d-foot">${adminOnly('La liquidación la hace el administrador al recibir el dinero.')}</div>` : ''}
      ${canPaz ? `<div class="d-foot"><button class="btn btn-outline" id="dpaz">${ic('download', 18)} Descargar paz y salvo (PDF)</button></div>` : ''}`;
    $('#drawer').classList.add('open'); $('#dbg').classList.add('open');
    $('#dclose').onclick = closeDrawer;
    $('#drawer').querySelectorAll('[data-img]').forEach(f => f.onclick = () => T.lightbox(f.querySelector('img').src));
    const sigImg = $('#drawer .sig-img'); if (sigImg) sigImg.onclick = () => T.lightbox(sigImg.src);
    if (canReview) {
      $('#dok').onclick = () => review(id, 'aprobado');
      $('#drej').onclick = () => askReject(id, deducts ? `Al rechazar, ${d.amount} vuelve al saldo del chofer y no se le descuenta.` : '');
    }
    if (canMark) $('#dmark').onclick = () => review(id, 'revisado');
    if (canLiq) $('#dliq').onclick = () => askLiquidate(r.driverId);
    if (canPaz) $('#dpaz').onclick = () => pazPDF(T.load(), id);

    if (map) { map.remove(); map = null; }
    if (r.lat != null && window.L) setTimeout(() => {
      if (openId !== id || !$('#map')) return;
      map = L.map('map', { scrollWheelZoom: false, attributionControl: true }).setView([r.lat, r.lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      const pt = L.circleMarker([r.lat, r.lng], { radius: 9, color: '#fff', weight: 3, fillColor: (r.alerts && r.alerts.length) ? '#EF4444' : '#180161', fillOpacity: 1 }).addTo(map).bindPopup(`<b>${esc(d.driver)}</b><br>${T.fmtDateTime(r.ts)}`);
      pt.openPopup();
      setTimeout(() => map && map.invalidateSize(), 300);
    }, 60);
  }

  function review(id, status, reason) {
    const db = T.load(), r = db.records.find(x => x.id === id);
    if (!r || r.status !== 'pendiente') return;
    const d = T.describe(db, r), what = r.type === 'fuel' ? 'la carga de combustible' : r.type === 'expense' ? `el gasto de ${r.category}` : '';
    if (status === 'rechazado') { T.rejectRecord(db, r, me.name); if (reason) r.rejectReason = reason; if (what) T.notify(db, r.driverId, 'rechazo', `Te rechazaron ${what}${d.amount && d.amount !== '—' ? ' de ' + d.amount : ''}${reason ? ': ' + reason : ''}. El monto vuelve a tu saldo.`); }
    else { r.status = status; r.reviewedAt = Date.now(); r.reviewedBy = me.name; if (status === 'aprobado' && what) T.notify(db, r.driverId, 'aprobado', `Te aprobaron ${what}${d.amount && d.amount !== '—' ? ' de ' + d.amount : ''}.`); }
    T.save(db);
    T.toast(status === 'aprobado' ? 'Registro aprobado' : status === 'rechazado' ? 'Registro rechazado. El monto volvió al saldo del chofer.' : 'Marcado como revisado', status === 'rechazado' ? '' : 'ok');
    render(); openDrawer(id);
  }
  function askReject(id, note) {
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal"><h3>Rechazar registro</h3>${note ? `<p class="muted" style="margin-bottom:14px">${esc(note)}</p>` : ''}
      <div class="field"><label>Motivo (opcional)</label><textarea class="input" id="rr" placeholder="Ej. la factura no coincide con los litros"></textarea></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" id="rx">Cancelar</button><button class="btn btn-red" style="flex:1" id="rok">Rechazar</button></div></div>`;
    document.body.appendChild(o);
    o.querySelector('#rx').onclick = () => o.remove();
    o.querySelector('#rok').onclick = () => { const v = o.querySelector('#rr').value.trim(); o.remove(); review(id, 'rechazado', v); };
  }

  /* ---------- Saldos y liquidación ---------- */
  const moneyCell = (u, v, neg) => `<div class="mc"><span>${T.fmtUSD(u)}</span><span>${T.fmtVES(v)}</span></div>`;
  function driverState(db, u) {
    const sh = db.shifts[u.id], onT = sh && sh.day === T.dayKey(Date.now());
    const pend = db.records.find(r => r.type === 'cierre' && r.driverId === u.id && r.status === 'por_liquidar');
    return { onT, pend, sh };
  }
  function renderSaldos(db, el) {
    const drivers = db.users.filter(u => u.role === 'chofer' && u.active !== false);
    const recent = db.records.filter(r => r.type === 'recarga' || r.type === 'cierre').sort((a, b) => b.ts - a.ts).slice(0, 10);
    const sCell = (cur, v) => v < -0.004 ? `<span class="neg-txt">${T.fmtMoney(cur, -v)}<small>la empresa le debe</small></span>` : `<span>${T.fmtMoney(cur, v)}</span>`;
    const pendN = drivers.filter(u => driverState(db, u).pend).length;
    el.innerHTML = `
      ${pendN ? `<div class="card notice-bar" style="border-color:rgba(245,158,11,.55)"><span class="nb-title">${ic('clock', 18)} ${pendN} cierre${pendN === 1 ? '' : 's'} de guardia por liquidar</span><span class="hint">El chofer ya solicitó el cierre. ${isAdmin() ? 'Al recibir el dinero, presiona Liquidar.' : 'Lo liquida el administrador.'}</span></div>` : ''}
      <div class="card"><div class="panel-card" style="padding-bottom:0"><h2>Cuentas por chofer</h2><p class="desc" style="margin-bottom:6px">Desde la última liquidación. Arriba dólares, abajo bolívares. El saldo es lo que el chofer debe entregar a caja; en rojo, lo que la empresa le debe.</p></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Chofer</th><th>Asignado</th><th>Gastos aprobados</th><th>Pendiente de revisión</th><th>Deuda anterior</th><th>Saldo</th><th></th></tr></thead><tbody>
      ${drivers.map(u => {
        const a = T.account(db, u.id), st = driverState(db, u), un = st.sh && db.units.find(x => x.id === st.sh.unitId);
        const badge = st.pend ? '<span class="badge b-amber">Cierre por liquidar</span>' : st.onT ? '<span class="badge b-green">En turno</span>' : '<span class="badge b-gray">Sin turno</span>';
        const zero = Math.abs(a.usd.saldo) + a.usd.deuda + Math.abs(a.ves.saldo) + a.ves.deuda < 0.01;
        const act = !isAdmin() ? '' : st.onT && !st.pend ? '<span class="hint">En turno</span>' : zero ? '<span class="hint">Al día</span>' : `<button class="btn ${st.pend ? 'btn-primary' : 'btn-outline'} btn-sm" data-liq="${u.id}">Liquidar</button>`;
        return `<tr style="cursor:default"><td><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">${st.onT && !st.pend ? (un ? esc(un.name) : 'Sin unidad (solo gastos)') : ''}</div>${badge}</td>
          <td class="num">${moneyCell(a.usd.asig, a.ves.asig)}</td><td class="num">${moneyCell(a.usd.apr, a.ves.apr)}</td><td class="num">${moneyCell(a.usd.pend, a.ves.pend)}</td>
          <td class="num"><div class="mc"><span class="${a.usd.deuda > 0 ? 'neg-txt' : ''}">${T.fmtUSD(a.usd.deuda)}</span><span class="${a.ves.deuda > 0 ? 'neg-txt' : ''}">${T.fmtVES(a.ves.deuda)}</span></div></td>
          <td class="num cell-main"><div class="mc">${sCell('usd', a.usd.saldo)}${sCell('ves', a.ves.saldo)}</div></td><td>${act}</td></tr>`;
      }).join('')}</tbody></table></div></div>
      <div class="grid2">
        <div class="card panel-card"><h2>Asignar fondos</h2><p class="desc">El chofer lo ve en su app al instante.</p>
          ${isAdmin() ? `
          <div class="field"><label>Chofer</label><select class="select" id="rd">${drivers.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
          <div class="form-row"><div class="field"><label>Moneda</label><select class="select" id="rc"><option value="ves">Bolívares (Bs.)</option><option value="usd">Dólares ($)</option></select></div>
          <div class="field"><label>Monto</label><input class="input" id="ra" inputmode="decimal" placeholder="0.00"></div></div>
          <div class="form-row"><div class="field"><label>Método</label><select class="select" id="rm"><option value="pago_movil">Pago Móvil</option><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option></select></div>
          <div class="field"><label id="rrl">Número de referencia</label><input class="input" id="rr" placeholder="Ej. 58210934"></div></div>
          <button class="btn btn-primary btn-block" id="rgo">${ic('plus', 18)} Asignar fondos</button>
          <div style="border-top:1px dashed var(--border);margin:18px 0 14px"></div>
          <h2 style="font-size:15px">Alerta de viáticos por día</h2><p class="desc">Avisa cuando un chofer pase este monto en viáticos en un día. No lo bloquea. Deja en 0 para desactivar.</p>
          <div class="form-row"><div class="field"><label>Límite en $</label><input class="input" id="vlu" inputmode="decimal" value="${(db.viatLimit || {}).usd || 0}"></div>
          <div class="field"><label>Límite en Bs.</label><input class="input" id="vlv" inputmode="decimal" value="${(db.viatLimit || {}).ves || 0}"></div></div>
          <button class="btn btn-outline btn-block" id="vlgo">Guardar límite</button>` : adminOnly('Solo el administrador puede asignar dinero, liquidar guardias y cambiar el límite de viáticos.')}</div>
        <div class="card panel-card"><h2>Movimientos de caja recientes</h2><p class="desc">Asignaciones de fondos y cierres de guardia. Toca uno para ver el detalle.</p>
          ${recent.length ? recent.map(r => { const d = T.describe(db, r); return `<div class="mov" data-open="${r.id}"><div><b style="font-size:14px">${T.TYPE[r.type]} · ${esc(d.driver)}</b><div class="hint">${esc(d.detail)} · ${isToday(r.ts) ? 'Hoy' : T.fmtDate(r.ts)} ${T.fmtTime(r.ts)}</div></div><div style="text-align:right">${r.type === 'recarga' ? `<b class="num" style="color:var(--green)">${esc(d.amount)}</b>` : T.statusBadge(r)}</div></div>`; }).join('') : '<div class="hint">Aún no hay movimientos.</div>'}
        </div>
      </div>`;
    el.querySelectorAll('[data-liq]').forEach(b => b.onclick = () => askLiquidate(b.dataset.liq));
    el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openDrawer(b.dataset.open));
    if (!isAdmin()) return;
    const syncRef = () => { const ef = $('#rm').value === 'efectivo'; $('#rrl').textContent = ef ? 'Número de recibo de entrega' : 'Número de referencia'; $('#rr').placeholder = ef ? 'Ej. Recibo 00234' : 'Ej. 58210934'; };
    $('#rm').onchange = syncRef; syncRef();
    $('#rgo').onclick = () => {
      const a = Number(String($('#ra').value).replace(',', '.')), ref = $('#rr').value.trim();
      if (!(a > 0)) return T.toast('Indica un monto válido', 'err');
      if (!ref) return T.toast($('#rm').value === 'efectivo' ? 'Indica el número de recibo' : 'Indica el número de referencia', 'err');
      const db2 = T.load(), cur = $('#rc').value, did = $('#rd').value;
      T.applyRecord(db2, { id: T.uid(), type: 'recarga', status: 'aplicado', driverId: did, currency: cur, amount: a, method: $('#rm').value, ref, ts: Date.now(), by: me.name });
      T.notify(db2, did, 'recarga', `Te asignaron ${T.fmtMoney(cur, a)} (${T.METHOD[$('#rm').value]} · ${ref}).`);
      T.save(db2); seen.add(db2.records[db2.records.length - 1].id);
      T.toast(`Fondos asignados: ${T.fmtMoney(cur, a)}`, 'ok'); render();
    };
    $('#vlgo').onclick = () => {
      const n = v => { const x = Number(String(v).replace(',', '.')); return x > 0 ? x : 0; };
      const db2 = T.load(); db2.viatLimit = { usd: n($('#vlu').value), ves: n($('#vlv').value) }; T.save(db2);
      T.toast('Límite de viáticos guardado', 'ok'); render();
    };
  }
  function askLiquidate(driverId) {
    if (!isAdmin()) return;
    const db = T.load(), u = db.users.find(x => x.id === driverId), b = db.balances[driverId] || { usd: 0, ves: 0 };
    const st = driverState(db, u);
    if (st.onT && !st.pend) return T.toast('El chofer está en turno. Debe solicitar el cierre desde su app.', 'err');
    const E = { usd: +(b.usd + (b.debtUsd || 0)).toFixed(2), ves: +(b.ves + (b.debtVes || 0)).toFixed(2) };
    const row = (c, lbl) => `<div class="liq-row"><div class="liq-h"><b>${lbl}</b><span>${E[c] >= 0 ? 'Debe entregar' : 'La empresa le paga'} <b>${T.fmtMoney(c, Math.abs(E[c]))}</b></span></div>
      <div class="field" style="margin:8px 0 0"><label>${E[c] >= 0 ? 'Monto recibido en caja' : 'Monto pagado al chofer'}</label><input class="input" data-rc="${c}" inputmode="decimal" value="${Math.abs(E[c])}"></div><div class="hint" data-df="${c}"></div></div>`;
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal" style="max-width:480px"><h3>Liquidar guardia · ${esc(u.name)}</h3>
      <p class="muted" style="margin-bottom:12px">Registra lo que se recibió o pagó de verdad. Si falta dinero, la diferencia pasa como deuda a su próxima guardia.</p>
      ${row('usd', 'Dólares')}${row('ves', 'Bolívares')}
      <div style="display:flex;gap:10px;margin-top:14px"><button class="btn btn-outline" style="flex:1" id="lx">Cancelar</button><button class="btn btn-primary" style="flex:1" id="lok">Liquidar y generar paz y salvo</button></div></div>`;
    document.body.appendChild(o);
    const val = c => { const x = Number(String(o.querySelector(`[data-rc="${c}"]`).value).replace(',', '.')); return x >= 0 ? x : NaN; };
    const upd = () => ['usd', 'ves'].forEach(c => {
      const g = val(c), h = o.querySelector(`[data-df="${c}"]`); if (isNaN(g)) { h.innerHTML = '<span class="neg-txt">Monto inválido</span>'; return; }
      const nw = E[c] >= 0 ? E[c] - g : E[c] + g;
      h.innerHTML = nw > 0.004 ? `<span class="neg-txt">Faltan ${T.fmtMoney(c, nw)}: pasa como deuda a su próxima guardia</span>` : nw < -0.004 ? `<span>Queda a favor del chofer: ${T.fmtMoney(c, -nw)}</span>` : `<span class="ok-txt">${ic('check', 13)} Cuadra exacto</span>`;
    });
    o.querySelectorAll('[data-rc]').forEach(i => i.oninput = upd); upd();
    o.querySelector('#lx').onclick = () => o.remove();
    o.querySelector('#lok').onclick = () => {
      const gu = val('usd'), gv = val('ves'); if (isNaN(gu) || isNaN(gv)) return T.toast('Revisa los montos', 'err');
      o.remove();
      const db2 = T.load(), r = T.liquidate(db2, driverId, gu, gv, me.name); T.save(db2); seen.add(r.id);
      T.toast('Guardia liquidada. Se descargó el comprobante.', 'ok'); render();
      pazPDF(db2, r.id);
    };
  }
  function accountRange(db, d, from, to) {
    const a = { usd: { asig: 0, apr: 0, pend: 0, rej: 0 }, ves: { asig: 0, apr: 0, pend: 0, rej: 0 } };
    db.records.filter(r => r.driverId === d && r.ts > from && r.ts <= to).forEach(r => {
      if (r.type === 'recarga') a[r.currency].asig += r.amount;
      const sp = r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa');
      if (sp && r.status === 'aprobado') a[r.currency].apr += r.amount;
      if (sp && r.status === 'pendiente') a[r.currency].pend += r.amount;
    });
    return a;
  }
  async function pazPDF(db, recId) {
    if (!window.jspdf) return T.toast('No se pudo cargar el generador de PDF (revisa la conexión)', 'err');
    const r = db.records.find(x => x.id === recId); if (!r || !r.liq) return;
    const u = db.users.find(x => x.id === r.driverId) || {}, L = r.liq, a = accountRange(db, r.driverId, L.since || 0, L.ts);
    const doc = new jspdf.jsPDF({ unit: 'pt', format: 'letter' }), W = doc.internal.pageSize.getWidth();
    doc.setFillColor(24, 1, 97); doc.rect(0, 0, W, 74, 'F'); doc.setFillColor(228, 0, 43); doc.rect(0, 74, W, 3, 'F');
    const lg = await loadLogo(); doc.setTextColor(255, 255, 255);
    if (lg) doc.addImage(lg, 'PNG', 40, 18, 200, 25.1); else { doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text('TRANSMAGOCA', 40, 40); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text('Comprobante de liquidación de guardia', 40, 60);
    doc.text('N° ' + r.id.toUpperCase().slice(0, 10), W - 40, 60, { align: 'right' });
    const owes = L.debtUsd > 0 || L.debtVes > 0;
    doc.setTextColor(24, 1, 97); doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
    doc.text(owes ? 'Liquidación con deuda pendiente' : 'Paz y salvo', 40, 118);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(40, 40, 60);
    const info = [['Trabajador', u.name || '—'], ['Cédula', u.cedula || '—'], ['Cierre de guardia', r.byOffice ? 'Liquidado directamente en oficina' : T.fmtDateTime(r.ts)], ['Liquidación', T.fmtDateTime(L.ts)], ['Liquidado por', L.by]];
    info.forEach(([k, v], i) => { doc.setFont('helvetica', 'bold'); doc.text(k + ':', 40, 146 + i * 17); doc.setFont('helvetica', 'normal'); doc.text(String(v), 150, 146 + i * 17); });
    const sg = (c, v) => v < 0 ? `${T.fmtMoney(c, -v)} a favor del trabajador` : T.fmtMoney(c, v);
    doc.autoTable({
      startY: 240, head: [['Concepto', 'Dólares', 'Bolívares']],
      body: [
        ['Fondos asignados en el período', T.fmtUSD(a.usd.asig), T.fmtVES(a.ves.asig)],
        ['Gastos aprobados', T.fmtUSD(a.usd.apr), T.fmtVES(a.ves.apr)],
        ['Gastos pendientes de revisión', T.fmtUSD(a.usd.pend), T.fmtVES(a.ves.pend)],
        ['Saldo a liquidar (incluye deudas anteriores)', sg('usd', L.expUsd), sg('ves', L.expVes)],
        ['Recibido en caja / pagado al trabajador', T.fmtUSD(L.recUsd), T.fmtVES(L.recVes)],
        ['Deuda que pasa a la próxima guardia', T.fmtUSD(L.debtUsd), T.fmtVES(L.debtVes)]
      ],
      styles: { fontSize: 10, cellPadding: 7 }, headStyles: { fillColor: [24, 1, 97], textColor: 255 },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } }, margin: { left: 40, right: 40 },
      didParseCell: h => { if (h.section === 'body' && h.row.index === 5 && owes) { h.cell.styles.textColor = [185, 28, 28]; h.cell.styles.fontStyle = 'bold'; } if (h.section === 'body' && h.row.index === 3) h.cell.styles.fontStyle = 'bold'; }
    });
    let y = doc.lastAutoTable.finalY + 28;
    doc.setFontSize(10.5); doc.setTextColor(40, 40, 60);
    const txt = owes
      ? `Se deja constancia de que ${u.name || 'el trabajador'} entregó los montos indicados. La diferencia de ${[L.debtUsd > 0 ? T.fmtUSD(L.debtUsd) : '', L.debtVes > 0 ? T.fmtVES(L.debtVes) : ''].filter(Boolean).join(' y ')} queda registrada como deuda y se cargará a su próxima guardia.`
      : `Se deja constancia de que ${u.name || 'el trabajador'} rindió cuentas de los fondos asignados y queda a paz y salvo con la empresa por esta guardia.`;
    doc.text(doc.splitTextToSize(txt, W - 80), 40, y);
    y += 110; doc.setDrawColor(120); doc.line(60, y, 260, y); doc.line(W - 260, y, W - 60, y);
    doc.setFontSize(9.5); doc.text('Firma del trabajador', 160, y + 14, { align: 'center' }); doc.text(u.name || '', 160, y + 27, { align: 'center' });
    doc.text('Recibido por (administración)', W - 160, y + 14, { align: 'center' }); doc.text(L.by || '', W - 160, y + 27, { align: 'center' });
    doc.setFontSize(8); doc.setTextColor(130); doc.text(`Generado ${T.fmtDateTime(Date.now())} · TRANSMAGOCA · Documento de demostración`, 40, doc.internal.pageSize.getHeight() - 30);
    doc.save(`TRANSMAGOCA_paz_y_salvo_${(u.name || 'chofer').replace(/\s+/g, '_')}_${T.dayKey(L.ts)}.pdf`);
  }

  /* ---------- Flota ---------- */
  function maintText(u) {
    const m = T.maintStatus(u); if (!m) return null;
    const unit = u.kind === 'h' ? 'h' : 'km', dec = u.kind === 'h' ? 1 : 0;
    return { m, txt: m.state === 'over' ? `Vencido hace ${T.fmtNum(-m.left, dec)} ${unit}` : `Faltan ${T.fmtNum(m.left, dec)} ${unit}` };
  }
  function maintCell(u) {
    const t = maintText(u); if (!t) return '<span class="muted">—</span>';
    const cls = t.m.state === 'over' ? 'b-red' : t.m.state === 'soon' ? 'b-amber' : 'b-green';
    return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="badge ${cls}">${t.txt}</span><span class="cell-sub">cada ${T.fmtNum(u.svc, 0)} ${u.kind === 'h' ? 'h' : 'km'}</span>${t.m.state !== 'ok' && isAdmin() ? `<button class="btn btn-outline btn-sm" data-svc="${u.id}">Servicio hecho</button>` : ''}</div>`;
  }
  function maintNotice(db) {
    const list = db.units.map(u => ({ u, t: maintText(u) })).filter(x => x.t && x.t.m.state !== 'ok');
    if (!list.length) return '';
    return `<div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-color:rgba(245,158,11,.5)">
      <span style="display:flex;gap:8px;align-items:center;font-weight:700;color:var(--head)">${ic('clock', 18)} Mantenimiento preventivo</span>
      ${list.map(({ u, t }) => `<span class="badge ${t.m.state === 'over' ? 'b-red' : 'b-amber'}">${esc(u.name)} · ${t.txt}</span>`).join('')}
      <button class="btn btn-outline btn-sm" data-tab-go="flota" style="margin-left:auto">Ver flota</button></div>`;
  }
  const EXP_CLS = { vencido: 'b-red', d15: 'b-orange', d30: 'b-amber', ok: 'b-green', none: 'b-gray' };
  function expNotice(db) {
    const l = T.expirations(db); if (!l.length) return '';
    return `<div class="card notice-bar" style="border-color:rgba(228,0,43,.45)">
      <span class="nb-title">${ic('shield', 18)} Vencimientos</span>
      ${l.map(e => `<span class="badge ${EXP_CLS[e.state]}">${esc(e.who)} · ${esc(e.what)} · ${e.state === 'vencido' ? 'vencido' : e.days + ' días'}</span>`).join('')}
      <button class="btn btn-outline btn-sm" data-tab-go="${isAdmin() ? 'usuarios' : 'flota'}" style="margin-left:auto">Ver detalle</button></div>`;
  }
  function tankNotice(db) {
    const t = T.tankStatus(db), msgs = [];
    if (t.short) msgs.push(`<span class="badge b-red">Faltante en patio: ${T.fmtNum(-t.lastMed.diff, 0)} L en la medición del ${T.fmtDate(t.lastMed.ts)}</span>`);
    if (t.state !== 'ok') msgs.push(`<span class="badge ${t.state === 'red' ? 'b-red' : 'b-amber'}">Tanque al ${T.fmtNum(t.pct * 100, 0)}% · ${T.fmtNum(t.level, 0)} L</span>`);
    if (t.medDue) msgs.push(`<span class="badge b-amber">Medición semanal pendiente</span>`);
    if (!msgs.length) return '';
    return `<div class="card notice-bar" style="border-color:rgba(228,0,43,.45)"><span class="nb-title">${ic('droplet', 18)} Tanque del patio</span>${msgs.join('')}<button class="btn btn-outline btn-sm" data-tab-go="flota" style="margin-left:auto">Ver tanque</button></div>`;
  }
  function renderFlota(db, el) {
    const since = Date.now() - 30 * 864e5, t = T.tankStatus(db), adm = isAdmin();
    const docBadges = u => (u.docs || []).length ? (u.docs || []).map(d => { const e = T.expStatus(d.exp); return `<span class="badge ${EXP_CLS[e.state]}" title="Vence ${T.fmtIso(d.exp)}">${esc(d.name)}${e.state === 'ok' ? '' : ' · ' + (e.state === 'vencido' ? 'vencido' : e.days + ' d')}</span>`; }).join(' ') : '<span class="muted">—</span>';
    const reqs = u => (u.req || []).length ? (u.req || []).map(c => `<span class="badge b-gray">${esc(T.certName(db, c))}</span>`).join(' ') : '<span class="muted">Ninguna</span>';
    const log = db.tankLog.slice().sort((a, b) => b.ts - a.ts).slice(0, 5);
    el.innerHTML = `
      <div class="card panel-card tank-card"><div class="tank-top"><div><h2>${esc(db.patio.name)}</h2><p class="desc" style="margin:0">Cada despacho interno registrado en la app se descuenta solo. Capacidad ${T.fmtNum(db.tank.cap, 0)} L.</p></div>
        ${adm ? `<div class="btns"><button class="btn btn-outline btn-sm" id="tcis">${ic('plus', 16)} Llegó una cisterna</button><button class="btn btn-outline btn-sm" id="tmed">${ic('droplet', 16)} Registrar medición</button></div>` : ''}</div>
        <div class="tank-bar ${t.state}"><div style="width:${Math.max(0, Math.min(100, t.pct * 100))}%"></div></div>
        <div class="tank-stats"><div><span>Nivel según sistema</span><b>${T.fmtNum(t.level, 0)} L · ${T.fmtNum(t.pct * 100, 0)}%</b></div>
          <div><span>Última cisterna</span><b>${t.lastCis ? `${T.fmtNum(t.lastCis.liters, 0)} L · ${T.fmtDate(t.lastCis.ts)}` : '—'}</b></div>
          <div><span>Última medición con varilla</span><b>${t.lastMed ? T.fmtDate(t.lastMed.ts) : '—'}${t.medDue ? ' <span class="badge b-amber">Pendiente</span>' : ''}</b></div>
          <div><span>Resultado de la medición</span><b class="${t.short ? 'neg-txt' : ''}">${!t.lastMed ? '—' : t.short ? `Faltan ${T.fmtNum(-t.lastMed.diff, 0)} L` : 'Cuadra con el sistema'}</b></div></div>
        ${log.length ? `<div class="tank-log">${log.map(e => `<div class="mov" ${e.photo ? `data-guia="${e.id}"` : ''}><div><b style="font-size:13.5px">${e.type === 'cisterna' ? `Cisterna recibida · ${T.fmtNum(e.liters, 0)} L` : `Medición · ${T.fmtNum(e.liters, 0)} L medidos`}</b><div class="hint">${T.fmtDateTime(e.ts)} · ${esc(e.by || '')}${e.guia ? ' · Guía ' + esc(e.guia) : ''}${e.type === 'medicion' && e.expected != null ? ` · sistema decía ${T.fmtNum(e.expected, 0)} L` : ''}${e.photo ? ' · ver foto' : ''}</div></div>
          ${e.type === 'medicion' ? (e.short ? `<span class="badge b-red">Faltante ${T.fmtNum(-e.diff, 0)} L</span>` : `<span class="badge b-green">Cuadra</span>`) : '<span class="badge b-blue">Entrada</span>'}</div>`).join('')}</div>` : ''}
        ${adm ? '' : adminOnly('Las cisternas y mediciones las registra el administrador.')}</div>
      <div class="card tbl-wrap no-max"><table class="tbl"><thead><tr><th>Unidad</th><th>Lectura y rendimiento</th><th>Mantenimiento</th><th>Documentos</th><th>Certificaciones requeridas</th>${adm ? '<th></th>' : ''}</tr></thead><tbody>
      ${db.units.map(u => {
        const f = db.records.filter(r => r.type === 'fuel' && r.unitId === u.id && r.ts >= since && r.status !== 'rechazado');
        return `<tr style="cursor:default"><td><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">${esc(u.plate)} · ${T.FUEL[u.fuel] || '—'} · tanque ${u.tank} L</div></td>
          <td class="num"><div class="cell-main">${u.kind === 'km' ? T.fmtNum(u.last, 0) + ' km' : T.fmtNum(u.last, 1) + ' h'}</div><div class="cell-sub">Esperado ${T.fmtNum(u.min, 1)}–${T.fmtNum(u.max, 1)} ${u.kind === 'km' ? 'km/L' : 'L/h'} · ${f.length} carga${f.length === 1 ? '' : 's'} en 30 días</div></td>
          <td>${maintCell(u)}</td><td><div class="badges">${docBadges(u)}</div></td><td><div class="badges">${reqs(u)}</div></td>
          ${adm ? `<td><button class="btn btn-outline btn-sm" data-edit-unit="${u.id}">Editar</button></td>` : ''}</tr>`;
      }).join('')}</tbody></table></div>
      ${adm ? `<button class="btn btn-primary" id="unew">${ic('plus', 18)} Registrar nueva unidad</button>` : adminOnly('Solo el administrador puede registrar unidades, cambiar capacidades de tanque, documentos y requisitos.')}`;
    el.querySelectorAll('[data-guia]').forEach(b => b.onclick = () => { const e = T.load().tankLog.find(x => x.id === b.dataset.guia); if (e) T.lightbox(T.photoSrc(e.photo)); });
    if (!adm) return;
    el.querySelectorAll('[data-svc]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.units.find(x => x.id === b.dataset.svc); if (!u) return;
      u.lastSvc = u.last; u.svcAt = Date.now(); T.save(db2);
      T.toast(`Servicio registrado para ${u.name}. Próximo a las ${T.fmtNum(u.last + u.svc, 0)} ${u.kind === 'h' ? 'h' : 'km'}.`, 'ok'); render();
    });
    el.querySelectorAll('[data-edit-unit]').forEach(b => b.onclick = () => unitModal(b.dataset.editUnit));
    $('#unew').onclick = () => unitModal(null);
    $('#tcis').onclick = () => tankModal('cisterna');
    $('#tmed').onclick = () => tankModal('medicion');
  }
  function tankModal(type) {
    const db = T.load(), lv = T.tankLevel(db), cis = type === 'cisterna';
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal" style="max-width:460px"><h3>${cis ? 'Llegada de cisterna' : 'Medición del tanque con varilla'}</h3>
      <p class="muted" style="margin-bottom:12px">${cis ? 'Los litros se suman al nivel del tanque.' : `Según el sistema, el tanque debería tener <b>${T.fmtNum(lv, 0)} L</b>. Anota lo que marca la varilla.`}</p>
      <div class="field"><label>${cis ? 'Litros recibidos' : 'Litros medidos'}</label><input class="input" id="tl" inputmode="decimal"></div>
      ${cis ? `<div class="field"><label>Número de guía de despacho</label><input class="input" id="tg" placeholder="Ej. GD-004513"></div>
      <button class="btn btn-outline btn-block" id="tph" style="margin-bottom:12px">${ic('camera', 18)} Tomar foto de la guía</button>` : '<div class="hint" id="tdf" style="margin-bottom:12px"></div>'}
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" id="tx">Cancelar</button><button class="btn btn-primary" style="flex:1" id="tok">Guardar</button></div></div>`;
    document.body.appendChild(o);
    let photo = null;
    const n = () => Number(String(o.querySelector('#tl').value).replace(',', '.'));
    if (cis) o.querySelector('#tph').onclick = () => {
      photo = { demo: 'recibo', head: 'GUÍA DE DESPACHO', title: 'Gasoil ' + (n() > 0 ? T.fmtNum(n(), 0) + ' L' : ''), amount: o.querySelector('#tg').value.trim(), label: 'Guía de despacho · Cisterna', ts: Date.now(), lat: db.patio.lat, lng: db.patio.lng };
      o.querySelector('#tph').innerHTML = `${ic('check', 18)} Foto de la guía lista`; o.querySelector('#tph').classList.add('btn-green');
    };
    else o.querySelector('#tl').oninput = () => { const v = n(), h = o.querySelector('#tdf'); if (!(v >= 0)) { h.innerHTML = ''; return; } const d = v - lv; h.innerHTML = d < -Math.max(50, db.tank.cap * 0.005) ? `<span class="neg-txt">Faltan ${T.fmtNum(-d, 0)} L: se generará una alerta de faltante en patio</span>` : `<span class="ok-txt">Diferencia de ${T.fmtNum(d, 0)} L: dentro de lo normal</span>`; };
    o.querySelector('#tx').onclick = () => o.remove();
    o.querySelector('#tok').onclick = () => {
      const v = n(); if (!(v > 0)) return T.toast('Indica los litros', 'err');
      const db2 = T.load();
      if (cis) {
        const g = o.querySelector('#tg').value.trim(); if (!g) return T.toast('Indica el número de guía', 'err'); if (!photo) return T.toast('Falta la foto de la guía', 'err');
        if (T.tankLevel(db2) + v > db2.tank.cap) return T.toast(`No cabe: el tanque quedaría por encima de su capacidad (${T.fmtNum(db2.tank.cap, 0)} L)`, 'err');
        T.tankEvent(db2, { type: 'cisterna', ts: Date.now(), liters: v, guia: g, photo, by: me.name });
      } else T.tankEvent(db2, { type: 'medicion', ts: Date.now(), liters: v, by: me.name });
      T.save(db2); o.remove(); T.toast(cis ? 'Cisterna registrada' : 'Medición registrada', 'ok'); render();
    };
  }
  function unitModal(id) {
    const db = T.load(), u = id ? db.units.find(x => x.id === id) : { name: '', plate: '', kind: 'km', fuel: 'gasoil', tank: '', last: '', min: '', max: '', svc: '', lastSvc: '', req: [], docs: [{ name: 'Seguro RC', exp: '' }] };
    const docs = (u.docs || []).map(d => ({ ...d }));
    const o = document.createElement('div'); o.className = 'overlay';
    const docRows = () => docs.map((d, i) => `<div class="form-row doc-row"><div class="field"><input class="input" data-dn="${i}" value="${esc(d.name)}" placeholder="Ej. RACDA"></div><div class="field"><input class="input" type="date" data-de="${i}" value="${d.exp || ''}"></div><button class="icon-btn" data-dx="${i}" title="Quitar">${ic('x', 16)}</button></div>`).join('');
    o.innerHTML = `<div class="card modal modal-wide"><h3>${id ? 'Editar unidad' : 'Registrar nueva unidad'}</h3>
      <div class="form-row"><div class="field"><label>Nombre</label><input class="input" id="un" value="${esc(u.name)}" placeholder="Ej. Camión Cisterna Iveco"></div><div class="field"><label>Placa / código</label><input class="input" id="upl" value="${esc(u.plate)}"></div></div>
      <div class="form-row"><div class="field"><label>Tipo de medición</label><select class="select" id="uk" ${id ? 'disabled' : ''}><option value="km" ${u.kind === 'km' ? 'selected' : ''}>Vehículo · odómetro (km)</option><option value="h" ${u.kind === 'h' ? 'selected' : ''}>Maquinaria / vacuum · horómetro (h)</option></select></div>
        <div class="field"><label>Combustible</label><select class="select" id="uf"><option value="gasoil" ${u.fuel === 'gasoil' ? 'selected' : ''}>Gasoil</option><option value="gasolina" ${u.fuel === 'gasolina' ? 'selected' : ''}>Gasolina</option></select></div></div>
      <div class="form-row"><div class="field"><label>Capacidad del tanque (L)</label><input class="input" id="ut" inputmode="decimal" value="${u.tank}"></div><div class="field"><label>Lectura actual</label><input class="input" id="ul" inputmode="decimal" value="${u.last}" ${id ? 'disabled' : ''}></div></div>
      <div class="form-row"><div class="field"><label>Rendimiento mínimo</label><input class="input" id="umin" inputmode="decimal" value="${u.min}" placeholder="km/L o L/h"></div><div class="field"><label>Rendimiento máximo</label><input class="input" id="umax" inputmode="decimal" value="${u.max}"></div></div>
      <div class="form-row"><div class="field"><label>Mantenimiento cada (km u horas)</label><input class="input" id="usvc" inputmode="decimal" value="${u.svc || ''}"></div><div class="field"><label>Lectura del último servicio</label><input class="input" id="ulsvc" inputmode="decimal" value="${u.lastSvc ?? ''}"></div></div>
      <div class="h3" style="margin-top:6px">Certificaciones que se necesitan para operarla</div>
      <div class="chk-grid">${db.certCatalog.map(c => `<label class="chk-line"><input type="checkbox" data-req="${c.id}" ${(u.req || []).includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
      <div class="h3" style="margin-top:10px">Documentos de la unidad y vencimiento</div><div id="docs">${docRows()}</div>
      <button class="btn btn-outline btn-sm" id="dadd" style="margin-bottom:14px">${ic('plus', 16)} Agregar documento</button>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" id="ux">Cancelar</button><button class="btn btn-primary" style="flex:1" id="uok">Guardar</button></div></div>`;
    document.body.appendChild(o);
    const bindDocs = () => {
      o.querySelectorAll('[data-dn]').forEach(i => i.oninput = () => docs[i.dataset.dn].name = i.value);
      o.querySelectorAll('[data-de]').forEach(i => i.onchange = () => docs[i.dataset.de].exp = i.value);
      o.querySelectorAll('[data-dx]').forEach(b => b.onclick = () => { docs.splice(+b.dataset.dx, 1); o.querySelector('#docs').innerHTML = docRows(); bindDocs(); });
    };
    bindDocs();
    o.querySelector('#dadd').onclick = () => { docs.push({ name: '', exp: '' }); o.querySelector('#docs').innerHTML = docRows(); bindDocs(); };
    o.querySelector('#ux').onclick = () => o.remove();
    o.querySelector('#uok').onclick = () => {
      const n = s => Number(String(o.querySelector(s).value).replace(',', '.'));
      const name = o.querySelector('#un').value.trim(), plate = o.querySelector('#upl').value.trim().toUpperCase(), tank = n('#ut'), last = n('#ul'), min = n('#umin'), max = n('#umax');
      if (!name || !plate || !(tank > 0) || !(last >= 0) || !(min > 0) || !(max > min)) return T.toast('Completa nombre, placa, tanque, lectura y rendimiento (el máximo debe ser mayor al mínimo)', 'err');
      const dd = docs.filter(d => d.name.trim()); if (dd.some(d => !d.exp)) return T.toast('Indica la fecha de vencimiento de cada documento', 'err');
      const svc = n('#usvc'), lsvc = n('#ulsvc');
      const db2 = T.load();
      const data = { name, plate, fuel: o.querySelector('#uf').value, tank, min, max, req: [...o.querySelectorAll('[data-req]:checked')].map(c => c.dataset.req), docs: dd.map(d => ({ name: d.name.trim(), exp: d.exp })) };
      if (svc > 0) { data.svc = svc; data.lastSvc = lsvc >= 0 ? lsvc : last; } 
      if (id) { const x = db2.units.find(y => y.id === id); Object.assign(x, data); if (!(svc > 0)) { delete x.svc; delete x.lastSvc; } }
      else db2.units.push(Object.assign({ id: 'U' + T.uid(), kind: o.querySelector('#uk').value, last, lastTs: Date.now() }, data));
      T.save(db2); o.remove(); T.toast(id ? 'Unidad actualizada' : 'Unidad registrada. Ya aparece en la app de los choferes.', 'ok'); render();
    };
  }

  /* ---------- Usuarios ---------- */
  function renderUsuarios(db, el) {
    const certCell = u => { const e = Object.entries(u.certs || {}); return e.length ? e.map(([c, exp]) => { const s = T.expStatus(exp); return `<span class="badge ${EXP_CLS[s.state]}" title="Vence ${T.fmtIso(exp)}">${esc(T.certName(db, c))}${s.state === 'ok' ? '' : ' · ' + (s.state === 'vencido' ? 'vencida' : s.days + ' d')}</span>`; }).join(' ') : '<span class="muted">—</span>'; };
    const order = { admin: 0, analista: 1, chofer: 2 };
    const users = db.users.slice().sort((a, b) => (a.active === false) - (b.active === false) || order[a.role] - order[b.role] || a.name.localeCompare(b.name));
    el.innerHTML = `
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-primary" id="unewu">${ic('plus', 18)} Nuevo usuario</button></div>
      <div class="card tbl-wrap no-max"><table class="tbl"><thead><tr><th>Nombre</th><th>Nivel</th><th>Contacto</th><th>Certificaciones</th><th>Estado</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr style="cursor:default" class="${u.active === false ? 'row-off' : ''}"><td><div class="cell-main">${esc(u.name)}</div><div class="cell-sub">Usuario: ${esc(u.user)}${u.tempPass ? ' · clave temporal' : ''}</div></td><td><span class="badge ${u.role === 'admin' ? 'b-blue' : u.role === 'analista' ? 'b-gray' : 'b-amber'}">${T.ROLE[u.role]}</span></td>
        <td><div class="num">${esc(u.cedula || '—')}</div><div class="cell-sub">${esc(u.phone || '—')}${u.projectId ? ' · ' + esc((db.projects.find(p => p.id === u.projectId) || {}).name || '') : ''}</div></td>
        <td><div class="badges">${u.role === 'chofer' ? certCell(u) : '<span class="muted">No aplica</span>'}</div></td>
        <td>${u.active === false ? '<span class="badge b-gray">Inactivo</span>' : '<span class="badge b-green">Activo</span>'}</td>
        <td><div class="row-btns"><button class="btn btn-outline btn-sm" data-ue="${u.id}">Editar</button>${u.id !== me.id ? `<button class="btn btn-outline btn-sm" data-up="${u.id}">Nueva clave</button><button class="btn btn-outline btn-sm" data-ua="${u.id}">${u.active === false ? 'Activar' : 'Desactivar'}</button>` : ''}</div></td></tr>`).join('')}
      </tbody></table></div>
      <div class="card panel-card" style="max-width:760px"><h2>Catálogo de certificaciones</h2><p class="desc">Se asignan a cada chofer con su vencimiento, y a cada unidad como requisito para operarla.</p>
        <div class="badges" style="margin-bottom:14px">${db.certCatalog.map(c => { const nU = db.units.filter(u => (u.req || []).includes(c.id)).length, nP = db.users.filter(u => u.certs && u.certs[c.id]).length; return `<span class="badge b-gray">${esc(c.name)} · ${nP} persona${nP === 1 ? '' : 's'} · ${nU} unidad${nU === 1 ? '' : 'es'}</span>`; }).join(' ')}</div>
        <div class="form-row"><div class="field"><input class="input" id="cnew" placeholder="Ej. Transporte de materiales peligrosos"></div><button class="btn btn-outline" id="cadd" style="align-self:flex-start">${ic('plus', 16)} Agregar</button></div></div>`;
    $('#unewu').onclick = () => userModal(null);
    el.querySelectorAll('[data-ue]').forEach(b => b.onclick = () => userModal(b.dataset.ue));
    el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.users.find(x => x.id === b.dataset.up), p = String(Math.floor(1000 + Math.random() * 9000));
      u.pass = p; u.tempPass = true; T.save(db2); render();
      showInfo('Clave restablecida', `La nueva clave temporal de <b>${esc(u.name)}</b> es <b class="big-code">${p}</b>Entrégasela en persona o por WhatsApp. En la versión real se le pedirá cambiarla al entrar.`);
    });
    el.querySelectorAll('[data-ua]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.users.find(x => x.id === b.dataset.ua); u.active = u.active === false;
      if (!u.active && db2.shifts[u.id]) T.toast(`${u.name} tenía un turno abierto: queda bloqueado para nuevos registros.`, '');
      T.save(db2); T.toast(u.active ? `${u.name} activado` : `${u.name} desactivado. Su historial se conserva.`, 'ok'); render();
    });
    $('#cadd').onclick = () => {
      const nm = $('#cnew').value.trim(); if (!nm) return T.toast('Escribe el nombre de la certificación', 'err');
      const db2 = T.load(); if (db2.certCatalog.some(c => c.name.toLowerCase() === nm.toLowerCase())) return T.toast('Esa certificación ya existe', 'err');
      db2.certCatalog.push({ id: 'C' + T.uid(), name: nm }); T.save(db2); T.toast('Certificación agregada', 'ok'); render();
    };
  }
  function showInfo(title, html) {
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal"><h3>${title}</h3><p class="muted" style="margin-bottom:16px">${html}</p><button class="btn btn-primary btn-block" id="ix">Entendido</button></div>`;
    document.body.appendChild(o); o.querySelector('#ix').onclick = () => o.remove();
  }
  function userModal(id) {
    const db = T.load(), u = id ? db.users.find(x => x.id === id) : { name: '', user: '', role: 'chofer', cedula: '', phone: '', projectId: '', certs: {} };
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal modal-wide"><h3>${id ? 'Editar usuario' : 'Nuevo usuario'}</h3>
      <div class="form-row"><div class="field"><label>Nombre y apellido</label><input class="input" id="fn" value="${esc(u.name)}"></div><div class="field"><label>Cédula</label><input class="input" id="fc" value="${esc(u.cedula || '')}" placeholder="V-00.000.000"></div></div>
      <div class="form-row"><div class="field"><label>Teléfono</label><input class="input" id="ft" value="${esc(u.phone || '')}" placeholder="0414-000 0000"></div><div class="field"><label>Usuario</label><input class="input" id="fu" value="${esc(u.user)}" autocapitalize="none" ${id ? 'disabled' : ''}></div></div>
      <div class="form-row"><div class="field"><label>Nivel de acceso</label><select class="select" id="fr" ${id === me.id ? 'disabled' : ''}>${Object.entries(T.ROLE).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label>Proyecto principal</label><select class="select" id="fp"><option value="">Ninguno</option>${db.projects.map(p => `<option value="${p.id}" ${u.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div></div>
      <div id="fcerts"><div class="h3" style="margin-top:6px">Certificaciones y vencimiento</div><p class="hint" style="margin-bottom:8px">Marca las que tiene y su fecha de vencimiento. La app solo le deja tomar las unidades cuyos requisitos cumple.</p>
        ${db.certCatalog.map(c => `<div class="cert-line"><label class="chk-line"><input type="checkbox" data-cc="${c.id}" ${u.certs && u.certs[c.id] ? 'checked' : ''}> ${esc(c.name)}</label><input class="input" type="date" data-cd="${c.id}" value="${(u.certs && u.certs[c.id]) || ''}"></div>`).join('')}</div>
      ${id ? '' : '<p class="hint" style="margin:10px 0">Al guardar se genera una clave temporal de 4 dígitos.</p>'}
      <div style="display:flex;gap:10px;margin-top:10px"><button class="btn btn-outline" style="flex:1" id="fx">Cancelar</button><button class="btn btn-primary" style="flex:1" id="fok">Guardar</button></div></div>`;
    document.body.appendChild(o);
    const syncRole = () => o.querySelector('#fcerts').classList.toggle('hidden', o.querySelector('#fr').value !== 'chofer');
    o.querySelector('#fr').onchange = syncRole; syncRole();
    o.querySelectorAll('[data-cd]').forEach(i => i.onchange = () => { if (i.value) o.querySelector(`[data-cc="${i.dataset.cd}"]`).checked = true; });
    o.querySelector('#fx').onclick = () => o.remove();
    o.querySelector('#fok').onclick = () => {
      const v = s => o.querySelector(s).value.trim();
      const name = v('#fn'), user = v('#fu').toLowerCase(), role = o.querySelector('#fr').value;
      if (!name || !user || !v('#fc') || !v('#ft')) return T.toast('Completa nombre, cédula, teléfono y usuario', 'err');
      if (!/^[a-z0-9._-]{3,}$/.test(user)) return T.toast('El usuario debe tener al menos 3 caracteres, sin espacios', 'err');
      const certs = {};
      for (const c of o.querySelectorAll('[data-cc]:checked')) { const d = o.querySelector(`[data-cd="${c.dataset.cc}"]`).value; if (!d) return T.toast('Indica el vencimiento de cada certificación marcada', 'err'); certs[c.dataset.cc] = d; }
      const db2 = T.load();
      if (!id && db2.users.some(x => x.user === user)) return T.toast('Ese usuario ya existe', 'err');
      const data = { name, cedula: v('#fc'), phone: v('#ft'), role, projectId: o.querySelector('#fp').value, certs: role === 'chofer' ? certs : {} };
      let pass = null;
      if (id) Object.assign(db2.users.find(x => x.id === id), data);
      else { pass = String(Math.floor(1000 + Math.random() * 9000)); const nid = (role === 'chofer' ? 'd' : 's') + T.uid(); db2.users.push(Object.assign({ id: nid, user, pass, tempPass: true, active: true }, data)); if (role === 'chofer') db2.balances[nid] = { usd: 0, ves: 0, debtUsd: 0, debtVes: 0, since: 0 }; }
      T.save(db2); o.remove(); render();
      if (pass) showInfo('Usuario creado', `<b>${esc(name)}</b> ya puede entrar ${role === 'chofer' ? 'a la app del teléfono' : 'al panel web'} con el usuario <b>${esc(user)}</b> y la clave temporal <b class="big-code">${pass}</b>`);
      else T.toast('Usuario actualizado', 'ok');
    };
  }

  /* ---------- Reportes ---------- */
  function groupBy(db, list, key, nameOf) {
    const g = {};
    list.forEach(r => {
      const k = r[key]; if (!k) return;
      const o = g[k] || (g[k] = { name: nameOf(k), n: 0, liters: 0, usd: 0, ves: 0, alerts: 0, perf: [] });
      o.n++; if (r.alerts && r.alerts.length) o.alerts++;
      if (r.status === 'rechazado') return;
      if (r.type === 'fuel') { o.liters += r.liters; if (r.perf != null) o.perf.push(r.perf); if (r.dispatch === 'externa') o[r.currency] += r.amount; }
      if (r.type === 'expense') o[r.currency] += r.amount;
    });
    return Object.values(g).sort((a, b) => b.usd - a.usd || b.liters - a.liters);
  }
  function hoursBy(db, list) {
    const g = {};
    list.filter(r => (r.type === 'fuel' || r.type === 'entrega') && r.status !== 'rechazado' && (r.kind || (db.units.find(u => u.id === r.unitId) || {}).kind) === 'h' && r.prevReading != null && r.reading > r.prevReading).forEach(r => {
      const k = r.projectId + '|' + r.unitId;
      const o = g[k] || (g[k] = { project: (db.projects.find(p => p.id === r.projectId) || {}).name || '—', unit: (db.units.find(u => u.id === r.unitId) || {}).name || '—', hours: 0, liters: 0 });
      o.hours += r.reading - r.prevReading; o.liters += r.liters || 0;
    });
    return Object.values(g).sort((a, b) => a.project.localeCompare(b.project) || b.hours - a.hours);
  }
  function costBy(db, list) {
    const g = {};
    db.units.forEach(u => { g[u.id] = { unit: u.name, kind: u.kind, dist: 0, liters: 0, usd: 0, ves: 0 }; });
    list.filter(r => (r.type === 'fuel' || r.type === 'entrega') && r.status !== 'rechazado' && g[r.unitId]).forEach(r => {
      const o = g[r.unitId];
      if (r.prevReading != null && r.reading > r.prevReading) o.dist += r.reading - r.prevReading;
      if (r.type === 'fuel') { o.liters += r.liters || 0; if (r.dispatch === 'externa') o[r.currency] += r.amount || 0; }
    });
    return Object.values(g).filter(o => o.dist > 0 || o.liters > 0).sort((a, b) => a.kind.localeCompare(b.kind) || b.dist - a.dist);
  }
  const reportList = db => db.records.filter(r => inPeriod(r.ts, rep.period)).sort((a, b) => b.ts - a.ts);
  function renderReportes(db, el) {
    const list = reportList(db), m = money(list);
    const byP = groupBy(db, list, 'projectId', k => (db.projects.find(p => p.id === k) || {}).name || k);
    const byU = groupBy(db, list.filter(r => r.type === 'fuel'), 'unitId', k => (db.units.find(u => u.id === k) || {}).name || k);
    const byD = groupBy(db, list, 'driverId', k => (db.users.find(u => u.id === k) || {}).name || k);
    const tbl = (head, rows) => `<table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="muted">Sin datos</td></tr>`}</tbody></table>`;
    el.innerHTML = `
      <div class="card filters"><div class="field" style="max-width:240px"><label>Período</label><select class="select" id="rpp">${Object.entries(PERIOD).map(([v, t]) => `<option value="${v}" ${v === rep.period ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="btns"><button class="btn btn-primary btn-sm" id="rx">${ic('download', 16)} Descargar Excel</button><button class="btn btn-outline btn-sm" id="rpdf">${ic('download', 16)} Descargar PDF</button></div></div>
      <div class="metrics">
        <div class="card metric"><div class="lbl">Litros</div><div class="val">${T.fmtNum(m.liters, 0)} L</div></div>
        <div class="card metric"><div class="lbl">Gasto en $</div><div class="val">${T.fmtUSD(m.usd)}</div></div>
        <div class="card metric"><div class="lbl">Gasto en Bs.</div><div class="val">${T.fmtVES(m.ves)}</div></div>
        <div class="card metric ${list.filter(r => r.alerts && r.alerts.length).length ? 'alert' : ''}"><div class="lbl">Registros con alerta</div><div class="val">${list.filter(r => r.alerts && r.alerts.length).length}</div></div>
      </div>
      <div class="card"><div class="panel-card" style="padding-bottom:0"><h2>Por centro de costo / proyecto</h2></div><div class="tbl-wrap">${tbl(['Proyecto', 'Registros', 'Litros', 'Gasto $', 'Gasto Bs.', 'Con alerta'], byP.map(o => `<tr style="cursor:default"><td class="cell-main">${esc(o.name)}</td><td class="num">${o.n}</td><td class="num">${T.fmtNum(o.liters, 0)} L</td><td class="num">${T.fmtUSD(o.usd)}</td><td class="num">${T.fmtVES(o.ves)}</td><td>${o.alerts ? `<span class="badge b-red">${o.alerts}</span>` : '0'}</td></tr>`))}</div></div>
      <div class="card"><div class="panel-card" style="padding-bottom:0"><h2>Horas de equipo por taladro</h2><p class="desc" style="margin-bottom:6px">Horas de motor de maquinaria y vacuum en cada centro de costo. Base para facturar al cliente por hora.</p></div><div class="tbl-wrap">${tbl(['Proyecto / Taladro', 'Equipo', 'Horas trabajadas', 'Litros', 'Consumo'], hoursBy(db, list).map(o => `<tr style="cursor:default"><td class="cell-main">${esc(o.project)}</td><td>${esc(o.unit)}</td><td class="num cell-main">${T.fmtNum(o.hours, 1)} h</td><td class="num">${T.fmtNum(o.liters, 0)} L</td><td class="num">${T.fmtNum(o.liters / o.hours)} L/h</td></tr>`))}</div></div>
      <div class="card"><div class="panel-card" style="padding-bottom:0"><h2>Costo por km / hora de cada unidad</h2><p class="desc" style="margin-bottom:6px">Combustible pagado en estación entre lo recorrido. El despacho del tanque de patio no tiene costo aquí.</p></div><div class="tbl-wrap">${tbl(['Unidad', 'Recorrido', 'Litros', 'Gasto $', 'Gasto Bs.', 'Costo $ por km/h', 'Costo Bs. por km/h'], costBy(db, list).map(o => { const un = o.kind === 'h' ? 'h' : 'km', dd = o.kind === 'h' ? 1 : 0; return `<tr style="cursor:default"><td class="cell-main">${esc(o.unit)}</td><td class="num">${T.fmtNum(o.dist, dd)} ${un}</td><td class="num">${T.fmtNum(o.liters, 0)} L</td><td class="num">${T.fmtUSD(o.usd)}</td><td class="num">${T.fmtVES(o.ves)}</td><td class="num cell-main">${o.dist > 0 && o.usd ? T.fmtUSD(o.usd / o.dist) + ' / ' + un : '—'}</td><td class="num cell-main">${o.dist > 0 && o.ves ? T.fmtVES(o.ves / o.dist) + ' / ' + un : '—'}</td></tr>`; }))}</div></div>
      <div class="grid2">
        <div class="card"><div class="panel-card" style="padding-bottom:0"><h2>Por unidad</h2></div><div class="tbl-wrap">${tbl(['Unidad', 'Cargas', 'Litros', 'Rend. promedio'], byU.map(o => { const u = db.units.find(x => x.name === o.name); const avg = o.perf.length ? o.perf.reduce((a, b) => a + b, 0) / o.perf.length : null; return `<tr style="cursor:default"><td class="cell-main">${esc(o.name)}</td><td class="num">${o.n}</td><td class="num">${T.fmtNum(o.liters, 0)} L</td><td class="num">${avg != null ? T.fmtNum(avg) + (u && u.kind === 'h' ? ' L/h' : ' km/L') : '—'}</td></tr>`; }))}</div></div>
        <div class="card"><div class="panel-card" style="padding-bottom:0"><h2>Por chofer</h2></div><div class="tbl-wrap">${tbl(['Chofer', 'Registros', 'Gasto $', 'Gasto Bs.', 'Alertas'], byD.map(o => `<tr style="cursor:default"><td class="cell-main">${esc(o.name)}</td><td class="num">${o.n}</td><td class="num">${T.fmtUSD(o.usd)}</td><td class="num">${T.fmtVES(o.ves)}</td><td>${o.alerts ? `<span class="badge b-red">${o.alerts}</span>` : '0'}</td></tr>`))}</div></div>
      </div>`;
    $('#rpp').onchange = e => { rep.period = e.target.value; render(); };
    $('#rx').onclick = () => exportXLSX(db, list, PERIOD[rep.period]);
    $('#rpdf').onclick = () => exportPDF(db, list, PERIOD[rep.period]);
  }

  /* ---------- Exportación ---------- */
  function rows(db, list) {
    return list.map(r => {
      const d = T.describe(db, r), k = r.kind || ((db.units.find(u => u.id === r.unitId) || {}).kind);
      return {
        Fecha: T.fmtDate(r.ts), Hora: T.fmtTime(r.ts), Tipo: T.TYPE[r.type], Chofer: d.driver, Unidad: r.unitId ? d.unit : '', Proyecto: r.projectId ? d.project : '',
        Detalle: d.detail, Litros: r.type === 'fuel' ? r.liters : '', Lectura: r.type === 'fuel' ? r.reading : '',
        Rendimiento: r.perf != null ? `${r.perf} ${k === 'km' ? 'km/L' : 'L/h'}` : '',
        Moneda: (r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa') || r.type === 'recarga') ? (r.currency === 'usd' ? 'USD' : 'VES') : '',
        Monto: (r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa') || r.type === 'recarga') ? r.amount : '',
        Método: T.METHOD[r.method] || '', Estado: r.status, Alertas: (r.alerts || []).map(a => a.msg).join(' | '),
        Latitud: r.lat ?? '', Longitud: r.lng ?? ''
      };
    });
  }
  const stampName = ext => `TRANSMAGOCA_reporte_${T.dayKey(Date.now())}.${ext}`;
  function exportXLSX(db, list, period) {
    if (!window.XLSX) return T.toast('No se pudo cargar el generador de Excel (revisa la conexión)', 'err');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows(db, list));
    ws['!cols'] = [10, 7, 16, 18, 26, 22, 48, 8, 10, 14, 8, 11, 18, 11, 60, 11, 11].map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, 'Registros');
    const byP = groupBy(db, list, 'projectId', k => (db.projects.find(p => p.id === k) || {}).name || k)
      .map(o => ({ Proyecto: o.name, Registros: o.n, Litros: +o.liters.toFixed(1), 'Gasto USD': +o.usd.toFixed(2), 'Gasto VES': +o.ves.toFixed(2), 'Con alerta': o.alerts }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(byP), 'Por proyecto');
    const byU = groupBy(db, list.filter(r => r.type === 'fuel'), 'unitId', k => (db.units.find(u => u.id === k) || {}).name || k)
      .map(o => ({ Unidad: o.name, Cargas: o.n, Litros: +o.liters.toFixed(1), 'Rendimiento promedio': o.perf.length ? +(o.perf.reduce((a, b) => a + b, 0) / o.perf.length).toFixed(2) : '' }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(byU), 'Por unidad');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hoursBy(db, list).map(o => ({ 'Proyecto / Taladro': o.project, Equipo: o.unit, 'Horas trabajadas': +o.hours.toFixed(1), Litros: +o.liters.toFixed(1), 'L/h': +(o.liters / o.hours).toFixed(2) })).concat([])), 'Horas por taladro');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(costBy(db, list).map(o => ({ Unidad: o.unit, Medición: o.kind === 'h' ? 'Horas' : 'Km', Recorrido: +o.dist.toFixed(1), Litros: +o.liters.toFixed(1), 'Gasto USD': +o.usd.toFixed(2), 'Gasto VES': +o.ves.toFixed(2), 'USD por km/h': o.dist > 0 ? +(o.usd / o.dist).toFixed(3) : '', 'VES por km/h': o.dist > 0 ? +(o.ves / o.dist).toFixed(2) : '' }))), 'Costo por unidad');
    XLSX.writeFile(wb, stampName('xlsx'));
    T.toast(`Excel generado · ${list.length} registros (${period})`, 'ok');
  }
  let logoPng = null;
  function loadLogo() {
    if (logoPng) return logoPng;
    logoPng = new Promise(res => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = 1496; c.height = 188; c.getContext('2d').drawImage(img, 0, 0, 1496, 188); res(c.toDataURL('image/png')); };
      img.onerror = () => res(null);
      img.src = 'logo-blanco.svg';
    });
    return logoPng;
  }
  async function exportPDF(db, list, period) {
    if (!window.jspdf) return T.toast('No se pudo cargar el generador de PDF (revisa la conexión)', 'err');
    const doc = new jspdf.jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
    const W = doc.internal.pageSize.getWidth(), m = money(list);
    doc.setFillColor(24, 1, 97); doc.rect(0, 0, W, 64, 'F');
        const lg = await loadLogo();
    doc.setTextColor(255, 255, 255);
    if (lg) doc.addImage(lg, 'PNG', 36, 12, 170, 21.4); else { doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('TRANSMAGOCA', 36, 32); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(`Reporte de combustible, viáticos y HSE · ${period} · generado ${T.fmtDateTime(Date.now())}`, 36, 52);
    doc.setTextColor(24, 1, 97); doc.setFontSize(11);
    const al = list.filter(r => r.alerts && r.alerts.length).length;
    doc.text(`Litros: ${T.fmtNum(m.liters, 0)} L     Gasto: ${T.fmtUSD(m.usd)}  ·  ${T.fmtVES(m.ves)}     Registros: ${list.length}     Con alerta: ${al}`, 36, 92);
    const body = list.map(r => { const d = T.describe(db, r); return [`${T.fmtDate(r.ts)} ${T.fmtTime(r.ts)}`, T.TYPE[r.type], d.driver, r.unitId ? d.unit : '', r.projectId ? d.project : '', d.detail, d.amount || '', r.status, (r.alerts || []).map(a => a.msg).join(' · ')]; });
    doc.autoTable({
      startY: 106, head: [['Fecha', 'Tipo', 'Chofer', 'Unidad', 'Proyecto', 'Detalle', 'Monto', 'Estado', 'Alertas']], body,
      styles: { fontSize: 7.5, cellPadding: 4, overflow: 'linebreak' }, headStyles: { fillColor: [24, 1, 97], textColor: 255 },
      columnStyles: { 0: { cellWidth: 70 }, 5: { cellWidth: 150 }, 8: { cellWidth: 150 } },
      didParseCell: h => { if (h.section === 'body' && list[h.row.index] && list[h.row.index].alerts && list[h.row.index].alerts.length) { h.cell.styles.fillColor = [254, 226, 226]; if (h.column.index === 8) h.cell.styles.textColor = [185, 28, 28]; } },
      margin: { left: 36, right: 36 }
    });
    const byP = groupBy(db, list, 'projectId', k => (db.projects.find(p => p.id === k) || {}).name || k);
    doc.autoTable({ startY: doc.lastAutoTable.finalY + 20, head: [['Centro de costo / Proyecto', 'Registros', 'Litros', 'Gasto $', 'Gasto Bs.', 'Con alerta']], body: byP.map(o => [o.name, o.n, T.fmtNum(o.liters, 0) + ' L', T.fmtUSD(o.usd), T.fmtVES(o.ves), o.alerts]), styles: { fontSize: 8.5 }, headStyles: { fillColor: [24, 1, 97] }, margin: { left: 36, right: 36 } });
    const hb = hoursBy(db, list);
    if (hb.length) doc.autoTable({ startY: doc.lastAutoTable.finalY + 20, head: [['Taladro / Proyecto', 'Equipo', 'Horas trabajadas', 'Litros', 'Consumo']], body: hb.map(o => [o.project, o.unit, T.fmtNum(o.hours, 1) + ' h', T.fmtNum(o.liters, 0) + ' L', T.fmtNum(o.liters / o.hours) + ' L/h']), styles: { fontSize: 8.5 }, headStyles: { fillColor: [24, 1, 97] }, margin: { left: 36, right: 36 } });
    const cb = costBy(db, list);
    if (cb.length) doc.autoTable({ startY: doc.lastAutoTable.finalY + 20, head: [['Unidad', 'Recorrido', 'Litros', 'Gasto $', 'Gasto Bs.', 'Costo $ por km/h', 'Costo Bs. por km/h']], body: cb.map(o => { const un = o.kind === 'h' ? 'h' : 'km'; return [o.unit, T.fmtNum(o.dist, o.kind === 'h' ? 1 : 0) + ' ' + un, T.fmtNum(o.liters, 0) + ' L', T.fmtUSD(o.usd), T.fmtVES(o.ves), o.dist > 0 && o.usd ? T.fmtUSD(o.usd / o.dist) + ' / ' + un : '—', o.dist > 0 && o.ves ? T.fmtVES(o.ves / o.dist) + ' / ' + un : '—']; }), styles: { fontSize: 8.5 }, headStyles: { fillColor: [24, 1, 97] }, margin: { left: 36, right: 36 } });
    doc.save(stampName('pdf'));
    T.toast(`PDF generado · ${list.length} registros (${period})`, 'ok');
  }

  /* ---------- Tiempo real ---------- */
  window.addEventListener('storage', e => {
    if (e.key !== T.KEY || !me) return;
    const db = T.load();
    const nuevos = db.records.filter(r => !seen.has(r.id));
    nuevos.forEach(r => { seen.add(r.id); fresh.add(r.id); });
    nuevos.sort((a, b) => a.ts - b.ts).slice(-3).forEach(r => {
      const d = T.describe(db, r);
      T.toast(`${r.alerts && r.alerts.length ? '⚠ ' : ''}${T.TYPE[r.type]} · ${d.driver}${r.offline ? ' (llegó tras recuperar señal)' : ''}`, r.alerts && r.alerts.length ? 'err' : 'ok', 4500);
    });
    const keep = openId;
    render();
    if (keep && nuevos.length === 0) openDrawer(keep);
  });

  const id = sessionStorage.getItem(SESS);
  me = id ? T.load().users.find(u => u.id === id && (u.role === 'admin' || u.role === 'analista') && u.active !== false) || null : null;
  seen = new Set(T.load().records.map(r => r.id));
  render();
})();
