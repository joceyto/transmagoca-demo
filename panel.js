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
      (!filt.project || r.projectId === filt.project) && (!filt.type || (filt.type === 'alert' ? (r.alerts && r.alerts.length) : r.type === filt.type))).sort((a, b) => b.ts - a.ts);
  }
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
      <p class="hint" style="margin-top:14px">Demo: usuario <b>admin</b> · contraseña <b>admin</b>. <a href="#" id="fill" style="color:inherit">Completar</a></p>
    </div></div>`;
    $('#fill').onclick = e => { e.preventDefault(); $('#lu').value = 'admin'; $('#lp').value = 'admin'; };
    const go = () => {
      const u = T.load().users.find(x => x.user === $('#lu').value.trim().toLowerCase());
      const err = m => { $('#lerr').classList.remove('hidden'); $('#lerr').innerHTML = ic('alert', 18) + `<span>${m}</span>`; };
      if (!u || u.pass !== $('#lp').value) return err('Usuario o contraseña incorrectos.');
      if (u.role !== 'supervisor') return err('Los choferes y operadores ingresan por la app móvil.');
      sessionStorage.setItem(SESS, u.id); me = u; render();
    };
    $('#lgo').onclick = go; $('#lp').onkeydown = e => { if (e.key === 'Enter') go(); };
  }

  /* ---------- Layout ---------- */
  const TITLES = { monitor: ['Monitoreo en vivo', 'Recargas, gastos y checklists de todos los choferes'], saldos: ['Saldos y viáticos', 'Billeteras bimoneda por chofer'], flota: ['Flota', 'Unidades, capacidad de tanque y rendimiento esperado'], reportes: ['Reportes', 'Consolidado por centro de costo, unidad y chofer'] };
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
        <button class="nav-btn ${tab === 'saldos' ? 'on' : ''}" data-tab="saldos">${ic('wallet', 19)} Saldos y viáticos</button>
        <button class="nav-btn ${tab === 'flota' ? 'on' : ''}" data-tab="flota">${ic('truck', 19)} Flota</button>
        <button class="nav-btn ${tab === 'reportes' ? 'on' : ''}" data-tab="reportes">${ic('file', 19)} Reportes</button>
        <div class="foot">Datos de demostración.<br><a href="#" id="reset" style="color:#FFB81C;font-weight:600">Restablecer demo</a></div>
      </nav>
      <section class="p-main">
        <header class="p-head">
          <div><h1>${title}</h1><div class="sub">${sub} · ${now.toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>
          <div class="right">
            <span class="live"><span class="dot"></span>En vivo</span>
            <button class="icon-btn" id="themeBtn" data-theme-icon title="Modo día / noche"></button>
            <div style="text-align:right;line-height:1.2"><b style="font-size:13.5px;color:var(--head)">${esc(me.name)}</b><div class="hint">Supervisora</div></div>
            <button class="icon-btn" id="outBtn" title="Salir">${ic('logout', 18)}</button>
          </div>
        </header>
        <div class="p-content" id="content"></div>
      </section></div>`;
    T.applyTheme();
    $('#themeBtn').onclick = () => T.toggleTheme();
    $('#outBtn').onclick = () => { sessionStorage.removeItem(SESS); me = null; closeDrawer(); render(); };
    $('#reset').onclick = e => { e.preventDefault(); if (confirm('¿Restablecer todos los datos de la demo?')) { T.reset(); seen = new Set(T.load().records.map(r => r.id)); fresh.clear(); closeDrawer(); render(); T.toast('Demo restablecida', 'ok'); } };
    document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
    ({ monitor: renderMonitor, saldos: renderSaldos, flota: renderFlota, reportes: renderReportes })[tab](db, $('#content'));
  }

  /* ---------- Monitoreo ---------- */
  function renderMonitor(db, el) {
    const today = db.records.filter(r => isToday(r.ts)), m = money(today);
    const nAlerts = db.records.filter(activeAlert).length;
    const list = filtered(db);
    const sel = (id, label, opts, val) => `<div class="field"><label>${label}</label><select class="select" data-f="${id}">${opts.map(([v, t]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
    el.innerHTML = `
      <div class="metrics">
        <div class="card metric"><div class="lbl">${ic('droplet', 16)} Litros consumidos hoy</div><div class="val">${T.fmtNum(m.liters, 0)} L</div><div class="foot">${today.filter(r => r.type === 'fuel').length} recargas registradas</div></div>
        <div class="card metric"><div class="lbl">${ic('dollar', 16)} Gasto total hoy en $</div><div class="val">${T.fmtUSD(m.usd)}</div><div class="foot">Combustible externo + viáticos</div></div>
        <div class="card metric"><div class="lbl">${ic('wallet', 16)} Gasto total hoy en Bs.</div><div class="val">${T.fmtVES(m.ves)}</div><div class="foot">Combustible externo + viáticos</div></div>
        <div class="card metric ${nAlerts ? 'alert' : ''}"><div class="lbl">${ic('alert', 16)} Alertas activas</div><div class="val">${nAlerts}</div><div class="foot">Registros sospechosos por revisar</div></div>
      </div>
      ${maintNotice(db)}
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
    if (r.type === 'recarga') kv.push(['Destino', 'Combustible y viáticos'], ['Monto', T.fmtMoney(r.currency, r.amount)], ['Aplicado por', r.by || '—']);
    if (r.type === 'cierre') { const a1 = T.settle('usd', r.retUsd), a2 = T.settle('ves', r.retVes); kv.push([a1.neg ? 'Reembolso al chofer en $' : 'Entregó a caja en $', a1.amt], [a2.neg ? 'Reembolso al chofer en Bs.' : 'Entregó a caja en Bs.', a2.amt]); }
    if (r.lat != null) kv.push(['Coordenadas GPS', `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}${r.gpsSim ? ' (sim.)' : ''}`]);
    if (r.offline) kv.push(['Conectividad', `Registrado sin señal · sincronizado ${T.fmtDateTime(r.syncedAt)}`]);
    if (r.reviewedAt) kv.push([r.status === 'rechazado' ? 'Rechazado por' : 'Revisado por', `${r.reviewedBy} · ${T.fmtDateTime(r.reviewedAt)}`]);
    if (r.rejectReason) kv.push(['Motivo del rechazo', r.rejectReason]);

    const canReview = (r.type === 'fuel' || r.type === 'expense') && r.status === 'pendiente';
    const canMark = (r.type === 'intento' || r.type === 'entrega') && r.status === 'pendiente';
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
      ${canMark ? `<div class="d-foot"><button class="btn btn-outline" id="dmark">${ic('check', 18)} Marcar como revisado</button></div>` : ''}`;
    $('#drawer').classList.add('open'); $('#dbg').classList.add('open');
    $('#dclose').onclick = closeDrawer;
    $('#drawer').querySelectorAll('[data-img]').forEach(f => f.onclick = () => T.lightbox(f.querySelector('img').src));
    const sigImg = $('#drawer .sig-img'); if (sigImg) sigImg.onclick = () => T.lightbox(sigImg.src);
    if (canReview) {
      $('#dok').onclick = () => review(id, 'aprobado');
      $('#drej').onclick = () => askReject(id, deducts ? `Al rechazar, ${d.amount} vuelve al saldo del chofer y no se le descuenta.` : '');
    }
    if (canMark) $('#dmark').onclick = () => review(id, 'revisado');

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
    if (status === 'rechazado') { T.rejectRecord(db, r, me.name); if (reason) r.rejectReason = reason; }
    else { r.status = status; r.reviewedAt = Date.now(); r.reviewedBy = me.name; }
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

  /* ---------- Saldos ---------- */
  function renderSaldos(db, el) {
    const drivers = db.users.filter(u => u.role === 'chofer');
    const recent = db.records.filter(r => r.type === 'recarga' || r.type === 'cierre').sort((a, b) => b.ts - a.ts).slice(0, 8);
    el.innerHTML = `
      <div class="drv-cards">${drivers.map(u => {
        const b = db.balances[u.id] || { usd: 0, ves: 0 }, sh = db.shifts[u.id];
        const line = (c, l) => { const st = T.settle(c, b[c]); return `<div class="r"><span class="muted">${l} · ${st.neg ? 'reembolsar al chofer' : 'saldo'}</span><b class="num" style="color:${st.neg ? 'var(--brand-red)' : 'var(--head)'}">${st.amt}</b></div>`; };
        const on = sh && sh.day === T.dayKey(Date.now()), un = sh && db.units.find(x => x.id === sh.unitId);
        return `<div class="card drv"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><h4>${esc(u.name)}</h4>${on ? `<span class="badge b-green">En turno</span>` : `<span class="badge b-gray">Sin turno hoy</span>`}</div>
          <div class="hint" style="margin-bottom:8px">${on ? `Desde ${T.fmtTime(sh.ts)} · ${un ? esc(un.name) : 'Sin unidad (solo gastos)'}` : 'Debe firmar el checklist HSE para operar'}</div>
          <div style="margin-top:4px;font-weight:600;font-size:13px">Saldo para combustible y viáticos</div>
          ${line('usd', 'Dólares')}
          ${line('ves', 'Bolívares')}
          <div class="hint" style="margin-top:6px">Al cerrar la guardia, el saldo se entrega a caja y lo que esté en rojo se le reembolsa al chofer.</div></div>`;
      }).join('')}</div>
      <div class="grid2">
        <div class="card panel-card"><h2>Recargar saldo</h2><p class="desc">El chofer lo ve en su app al instante.</p>
          <div class="field"><label>Chofer</label><select class="select" id="rd">${drivers.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
          <div class="form-row"><div class="field"><label>Moneda</label><select class="select" id="rc"><option value="ves">Bolívares (Bs.)</option><option value="usd">Dólares ($)</option></select></div>
          <div class="field"><label>Monto</label><input class="input" id="ra" inputmode="decimal" placeholder="0.00"></div></div>
          <button class="btn btn-primary btn-block" id="rgo">${ic('plus', 18)} Recargar saldo</button>
          <div style="border-top:1px dashed var(--border);margin:18px 0 14px"></div>
          <h2 style="font-size:15px">Alerta de viáticos por día</h2><p class="desc">Avisa cuando un chofer pase este monto en viáticos en un día. No lo bloquea. Deja en 0 para desactivar.</p>
          <div class="form-row"><div class="field"><label>Límite en $</label><input class="input" id="vlu" inputmode="decimal" value="${(db.viatLimit || {}).usd || 0}"></div>
          <div class="field"><label>Límite en Bs.</label><input class="input" id="vlv" inputmode="decimal" value="${(db.viatLimit || {}).ves || 0}"></div></div>
          <button class="btn btn-outline btn-block" id="vlgo">Guardar límite</button></div>
        <div class="card panel-card"><h2>Movimientos de caja recientes</h2><p class="desc">Recargas y cierres de guardia.</p>
          ${recent.length ? recent.map(r => { const d = T.describe(db, r); return `<div style="display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px dashed var(--border)"><div><b style="font-size:14px">${T.TYPE[r.type]} · ${esc(d.driver)}</b><div class="hint">${esc(d.detail)} · ${isToday(r.ts) ? 'Hoy' : T.fmtDate(r.ts)} ${T.fmtTime(r.ts)}</div></div><b class="num" style="color:${r.type === 'recarga' ? 'var(--green)' : 'var(--head)'}">${esc(d.amount)}</b></div>`; }).join('') : '<div class="hint">Aún no hay recargas ni cierres en esta demo.</div>'}
        </div>
      </div>`;
    $('#rgo').onclick = () => {
      const a = Number(String($('#ra').value).replace(',', '.'));
      if (!(a > 0)) return T.toast('Indica un monto válido', 'err');
      const db2 = T.load();
      T.applyRecord(db2, { id: T.uid(), type: 'recarga', status: 'aplicado', driverId: $('#rd').value, currency: $('#rc').value, amount: a, ts: Date.now(), by: me.name });
      T.save(db2); seen.add(db2.records[db2.records.length - 1].id);
      T.toast(`Saldo recargado: ${T.fmtMoney($('#rc').value, a)}`, 'ok'); render();
    };
    $('#vlgo').onclick = () => {
      const n = v => { const x = Number(String(v).replace(',', '.')); return x > 0 ? x : 0; };
      const db2 = T.load(); db2.viatLimit = { usd: n($('#vlu').value), ves: n($('#vlv').value) }; T.save(db2);
      T.toast('Límite de viáticos guardado', 'ok'); render();
    };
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
    return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="badge ${cls}">${t.txt}</span><span class="cell-sub">cada ${T.fmtNum(u.svc, 0)} ${u.kind === 'h' ? 'h' : 'km'}</span>${t.m.state !== 'ok' ? `<button class="btn btn-outline btn-sm" data-svc="${u.id}">Servicio hecho</button>` : ''}</div>`;
  }
  function maintNotice(db) {
    const list = db.units.map(u => ({ u, t: maintText(u) })).filter(x => x.t && x.t.m.state !== 'ok');
    if (!list.length) return '';
    return `<div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-color:rgba(245,158,11,.5)">
      <span style="display:flex;gap:8px;align-items:center;font-weight:700;color:var(--head)">${ic('clock', 18)} Mantenimiento preventivo</span>
      ${list.map(({ u, t }) => `<span class="badge ${t.m.state === 'over' ? 'b-red' : 'b-amber'}">${esc(u.name)} · ${t.txt}</span>`).join('')}
      <button class="btn btn-outline btn-sm" data-tab-go="flota" style="margin-left:auto">Ver flota</button></div>`;
  }
  function renderFlota(db, el) {
    const since = Date.now() - 30 * 864e5;
    el.innerHTML = `
      <div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Unidad</th><th>Placa</th><th>Medición</th><th>Tanque</th><th>Última lectura</th><th>Rendimiento esperado</th><th>Cargas 30 días</th><th>Mantenimiento</th></tr></thead><tbody>
      ${db.units.map(u => {
        const f = db.records.filter(r => r.type === 'fuel' && r.unitId === u.id && r.ts >= since && r.status !== 'rechazado');
        return `<tr style="cursor:default"><td class="cell-main">${esc(u.name)}</td><td class="num">${esc(u.plate)}</td><td>${u.kind === 'km' ? 'Odómetro (km)' : 'Horómetro (h)'}</td><td class="num">${u.tank} L</td>
          <td class="num">${u.kind === 'km' ? T.fmtNum(u.last, 0) + ' km' : T.fmtNum(u.last, 1) + ' h'}</td><td class="num">${T.fmtNum(u.min, 1)} – ${T.fmtNum(u.max, 1)} ${u.kind === 'km' ? 'km/L' : 'L/h'}</td>
          <td class="num">${f.length} · ${T.fmtNum(f.reduce((s, r) => s + r.liters, 0), 0)} L</td><td>${maintCell(u)}</td></tr>`;
      }).join('')}</tbody></table></div>
      <div class="card panel-card" style="max-width:760px"><h2>Registrar nueva unidad</h2><p class="desc">La capacidad del tanque y el rango de rendimiento activan los candados antifraude.</p>
        <div class="form-row"><div class="field"><label>Nombre</label><input class="input" id="un" placeholder="Ej. Camión Cisterna Iveco"></div><div class="field"><label>Placa / código</label><input class="input" id="upl" placeholder="A00XX0X"></div></div>
        <div class="form-row"><div class="field"><label>Tipo de medición</label><select class="select" id="uk"><option value="km">Vehículo de transporte · odómetro (km)</option><option value="h">Maquinaria / vacuum · horómetro (h)</option></select></div><div class="field"><label>Capacidad del tanque (L)</label><input class="input" id="ut" inputmode="decimal"></div></div>
        <div class="form-row"><div class="field"><label>Lectura actual</label><input class="input" id="ul" inputmode="decimal"></div>
          <div class="form-row" style="gap:8px"><div class="field"><label>Rend. mínimo</label><input class="input" id="umin" inputmode="decimal" placeholder="km/L o L/h"></div><div class="field"><label>Rend. máximo</label><input class="input" id="umax" inputmode="decimal"></div></div></div>
        <div class="form-row"><div class="field"><label>Mantenimiento cada (km u horas) · opcional</label><input class="input" id="usvc" inputmode="decimal" placeholder="Ej. 250 h o 5000 km"></div><div class="field"><label>Lectura del último servicio · opcional</label><input class="input" id="ulsvc" inputmode="decimal"></div></div>
        <button class="btn btn-primary" id="ugo">${ic('plus', 18)} Agregar unidad</button></div>`;
    el.querySelectorAll('[data-svc]').forEach(b => b.onclick = () => {
      const db2 = T.load(), u = db2.units.find(x => x.id === b.dataset.svc); if (!u) return;
      u.lastSvc = u.last; u.svcAt = Date.now(); T.save(db2);
      T.toast(`Servicio registrado para ${u.name}. Próximo a las ${T.fmtNum(u.last + u.svc, 0)} ${u.kind === 'h' ? 'h' : 'km'}.`, 'ok'); render();
    });
    $('#ugo').onclick = () => {
      const n = s => Number(String($(s).value).replace(',', '.'));
      const name = $('#un').value.trim(), plate = $('#upl').value.trim().toUpperCase(), tank = n('#ut'), last = n('#ul'), min = n('#umin'), max = n('#umax');
      if (!name || !plate || !(tank > 0) || !(last >= 0) || !(min > 0) || !(max > min)) return T.toast('Completa todos los campos (el máximo debe ser mayor al mínimo)', 'err');
      const svc = n('#usvc'), lsvc = n('#ulsvc');
      const db2 = T.load(); db2.units.push(Object.assign({ id: 'U' + T.uid(), name, plate, kind: $('#uk').value, tank, last, min, max, lastTs: Date.now() }, svc > 0 ? { svc, lastSvc: lsvc >= 0 ? lsvc : last } : {})); T.save(db2);
      T.toast('Unidad registrada. Ya aparece en la app de los choferes.', 'ok'); render();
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
  me = id ? T.load().users.find(u => u.id === id && u.role === 'supervisor') || null : null;
  seen = new Set(T.load().records.map(r => r.id));
  render();
})();
