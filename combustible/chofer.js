/* TRANSMAGOCA · Control de combustible · App de campo (choferes y supervisor de campo) */
(function () {
  'use strict';
  const T = TMG, $ = s => document.querySelector(s), ic = T.icon, esc = T.esc;
  const SESS = 'tmg_comb_sess_campo';
  let me = null, screen = 'home', shown = null, busy = false, sig = null, lastBs = null;
  // Formularios en curso: F carga en estación, P pedido al tanque, X despacho del tanque, Hs toma, D entrega, V devolución, Lf llenado, M medición
  let F = null, P = null, X = null, Hs = null, D = null, V = null, Lf = null, M = null;
  const isMobile = () => matchMedia('(pointer:coarse)').matches;
  const isSup = () => me && me.role === 'supervisor';
  const today = () => T.dayKey(Date.now());
  const when = ts => (T.dayKey(ts) === today() ? 'Hoy' : T.fmtDate(ts)) + ' · ' + T.fmtTime(ts);

  function num(s) {
    s = String(s ?? '').trim().replace(/\s/g, '');
    if (s === '') return NaN;
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return Number(s);
  }
  function loadMe() {
    const id = sessionStorage.getItem(SESS); if (!id) return null;
    return T.load().users.find(u => u.id === id && (u.role === 'chofer' || u.role === 'supervisor') && u.active !== false) || null;
  }
  const myUnit = db => { const sh = db.shifts[me.id]; return sh && sh.day === today() && sh.unitId ? db.units.find(u => u.id === sh.unitId) : null; };
  const lastReturn = db => db.records.filter(r => r.type === 'devolucion' && r.driverId === me.id).sort((a, b) => b.ts - a.ts)[0] || null;
  const openRequest = (db, unitId) => db.records.filter(r => r.type === 'solicitud' && r.driverId === me.id && r.unitId === unitId && T.dayKey(r.ts) === today() && (r.status === 'pendiente' || r.status === 'aprobada' || r.status === 'rechazada')).sort((a, b) => b.ts - a.ts)[0] || null;
  const fail = m => T.toast(m, 'err');
  const memFail = () => fail('Memoria llena. Restablece los datos de prueba desde el panel.');

  function markSeen() {
    const db = T.load(), l = db.notices[me.id] || [];
    if (!l.some(n => !n.seen)) return;
    l.forEach(n => n.seen = true); T.save(db);
  }
  // La hora del teléfono se compara con la del servidor: si no coincide, no se puede registrar
  let clockBad = null;
  async function checkClock() {
    try {
      const r = await fetch(location.pathname + '?t=' + Date.now(), { method: 'HEAD', cache: 'no-store' }), d = r.headers.get('date'); if (!d) return;
      const skew = (Date.now() - new Date(d).getTime()) / 60000, bad = Math.abs(skew) > 5 ? Math.round(skew) : null;
      if (bad !== clockBad) { clockBad = bad; if (me) render(); }
    } catch (e) { }
  }
  function renderClock(v) {
    v.innerHTML = `<div><div class="m-title">Corrige la hora del teléfono</div><div class="m-sub">La hora de tu teléfono está ${Math.abs(clockBad)} minutos ${clockBad > 0 ? 'adelantada' : 'atrasada'} respecto a la hora real.</div></div>
      <div class="alert-box">${ic('alert', 18)}<div>Para evitar registros con hora falsa, la aplicación se bloquea hasta que actives la fecha y hora automáticas en los ajustes del teléfono.</div></div>
      <button class="btn btn-primary btn-block" id="ckgo">${ic('refresh', 18)} Ya la corregí, volver a comprobar</button>`;
    $('#ckgo').onclick = checkClock;
  }

  /* ---------- Encabezado ---------- */
  function top() {
    const q = T.getQueue().length, on = T.isOnline();
    $('#top').classList.toggle('hidden', !me);
    if (!me) { $('#top').innerHTML = ''; return; }
    $('#top').innerHTML = `
      <button class="logo-btn" id="logoBtn" aria-label="Ir al inicio"><img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA"></button>
      <div class="right">
        <button class="icon-btn ${screen === 'home' ? 'is-here' : ''}" id="homeBtn" title="Inicio" aria-label="Ir al inicio">${ic('home', 20)}</button>
        <button class="net ${on ? '' : 'off'}" id="netBtn" title="${on ? 'En línea · tocar para simular sin señal' : 'Sin señal · tocar para reconectar'}"><span class="dot"></span><span class="${on ? 'lbl' : ''}">${on ? 'En línea' : 'Sin señal' + (q ? ` (${q})` : '')}</span></button>
        <button class="icon-btn" id="themeBtn" data-theme-icon title="Modo día / noche"></button>
      </div>`;
    T.applyTheme();
    $('#themeBtn').onclick = () => T.toggleTheme();
    $('#netBtn').onclick = toggleNet;
    $('#homeBtn').onclick = $('#logoBtn').onclick = goHome;
  }
  function goHome() { document.querySelectorAll('.overlay').forEach(o => o.remove()); screen = 'home'; window.scrollTo(0, 0); render(); }
  function logout() { sessionStorage.removeItem(SESS); me = null; screen = 'home'; F = P = X = Hs = D = V = Lf = M = null; render(); }
  function toggleNet() {
    if (T.isOnline()) { T.setForcedOffline(true); T.toast('Sin señal (simulado). Los registros se guardan en el teléfono.', ''); }
    else { T.setForcedOffline(false); if (!navigator.onLine) fail('El teléfono sigue sin internet real.'); }
    doSync(); if (screen === 'home' || screen === 'hist') render(); else top();
  }
  function doSync() { const n = T.sync(); if (n) T.toast(`${n} registro(s) sincronizado(s) con la nube`, 'ok'); return n; }

  /* ---------- Render principal ---------- */
  function render() {
    sigKeep = sig && $('#sig') && !sig.isEmpty() ? { screen, data: sig.raw() } : null; sig = null;
    top();
    const v = $('#view');
    if (!me) return renderLogin(v);
    if (clockBad != null) return renderClock(v);
    const db = T.effectiveDb();
    lastBs = (db.balances[me.id] || {}).bs ?? null;
    if (isSup()) {
      ({ home: renderSupHome, despacho: renderDespacho, llenado: renderLlenado, medicion: renderMedicion, maint: renderMaint, hist: renderHist })[screen in SUP ? screen : (screen = 'home')](v, db);
    } else {
      const sh = db.shifts[me.id], u = myUnit(db), doneToday = sh && sh.day === today() && !sh.unitId;
      const lr = lastReturn(db), needsReturn = doneToday && !(lr && lr.ts > sh.doneTs);
      if (screen === 'hist') renderHist(v, db);
      else if (screen === 'entrega' && D) renderEntrega(v, db);
      else if (screen === 'devol' || (needsReturn && screen !== 'toma')) { screen = 'devol'; renderDevol(v, db); }
      else if (!u && (screen === 'toma' || !doneToday)) { screen = 'toma'; renderToma(v, db); }
      else if (!u) { screen = 'home'; renderDone(v, db); }
      else ({ home: renderHome, fuel: renderFuel, pedir: renderPedir, despacho: renderDespacho })[screen in DRV ? screen : (screen = 'home')](v, db);
    }
    if (screen !== shown) window.scrollTo(0, 0);
    shown = screen;
  }
  const SUP = { home: 1, despacho: 1, llenado: 1, medicion: 1, maint: 1, hist: 1 };
  const DRV = { home: 1, fuel: 1, pedir: 1, despacho: 1 };

  /* ---------- Login ---------- */
  function renderLogin(v) {
    const users = T.load().users.filter(u => (u.role === 'chofer' || u.role === 'supervisor') && u.active !== false);
    v.innerHTML = `
      <div class="login-hero">
        <button class="icon-btn hero-theme" id="themeBtn2" data-theme-icon title="Modo día / noche"></button>
        <img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA">
        <div class="hero-sub">Control de combustible</div>
      </div>
      <div class="login-wrap">
        <div><div class="m-title">Inicio de turno</div><div class="m-sub">Ingresa con el usuario asignado por administración.</div></div>
        <div class="card" style="padding:18px">
          <div class="field"><label>Usuario</label><input class="input" id="lu" autocomplete="username" autocapitalize="none" spellcheck="false"></div>
          <div class="field"><label>Contraseña</label><input class="input" id="lp" type="password" autocomplete="current-password"></div>
          <div id="lerr" class="alert-box hidden" style="margin-bottom:12px"></div>
          <button class="btn btn-primary btn-block" id="lgo">${ic('lock', 18)} Entrar</button>
        </div>
        <div>
          <div class="section-label" style="margin-bottom:10px">Usuarios de prueba</div>
          <div class="demo-users">${users.map(u => `<button class="chip" data-fill="${u.user}">${esc(u.name)}${u.role === 'supervisor' ? ' · supervisor' : ''}</button>`).join('')}</div>
          <p class="hint" style="margin-top:8px">Contraseña: 1234. No hay registro público: los usuarios los crea la oficina.</p>
        </div>
      </div>`;
    T.applyTheme(); $('#themeBtn2').onclick = () => T.toggleTheme();
    v.querySelectorAll('[data-fill]').forEach(b => b.onclick = () => { $('#lu').value = b.dataset.fill; $('#lp').value = '1234'; });
    const go = async () => {
      await T.ready;
      const u = T.load().users.find(x => x.user === $('#lu').value.trim().toLowerCase());
      const err = m => { $('#lerr').classList.remove('hidden'); $('#lerr').innerHTML = ic('alert', 18) + `<span>${m}</span>`; };
      if (!u || u.pass !== $('#lp').value) return err('Usuario o contraseña incorrectos.');
      if (u.active === false) return err('Usuario desactivado. Consulta con administración.');
      if (u.role !== 'chofer' && u.role !== 'supervisor') return err('Este usuario es de oficina. Ingresa por el panel de la oficina.');
      const enter = () => { sessionStorage.setItem(SESS, u.id); me = T.load().users.find(x => x.id === u.id); screen = 'home'; doSync(); render(); };
      if (u.tempPass) return T.askNewPass(u.id, enter);
      enter();
    };
    $('#lgo').onclick = go;
    $('#lp').onkeydown = e => { if (e.key === 'Enter') go(); };
  }

  /* ---------- Piezas comunes ---------- */
  function photoBtn(slot, title, sub, p) {
    return `<button class="photo-btn ${p ? 'done' : ''}" data-photo="${slot}">
      ${p ? `<img src="${T.photoSrc(p.src)}" alt="">` : `<span class="ph-ic">${ic('camera', 26)}</span>`}
      <span>${title}<small>${p ? `Tomada ${T.fmtTime(p.ts)} · GPS ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}${p.sim ? ' (simulado)' : ''} · tocar para repetir` : sub}</small></span></button>`;
  }
  const levelSeg = (S, k = 'level') => `<div class="lv-seg">${T.LEVELS.map(l => `<button data-lv="${l.v}" data-lk="${k}" class="${S[k] === l.v ? 'on' : ''}"><i style="--f:${l.v}"></i><span>${l.t}</span></button>`).join('')}</div>`;
  const sigBox = title => `<div class="card" style="padding:14px">
      <h4 style="color:var(--head);margin-bottom:8px">${title}</h4>
      <div class="sig-wrap"><canvas id="sig"></canvas><div class="ph" id="sigph">Firme aquí con el dedo</div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span class="hint">${esc(me.name)} · ${T.fmtDate(Date.now())}</span><button class="btn btn-outline btn-sm" id="sigclr">Borrar firma</button></div></div>`;
  // La firma se conserva si la pantalla se vuelve a dibujar (por ejemplo, al tomar una foto después de firmar)
  let sigKeep = null;
  function bindSig() {
    sig = setupSig($('#sig'), () => $('#sigph').classList.add('hidden'));
    if (sigKeep && sigKeep.screen === screen) { sig.restore(sigKeep.data); $('#sigph').classList.add('hidden'); }
    sigKeep = null;
    $('#sigclr').onclick = () => { sig.clear(); $('#sigph').classList.remove('hidden'); };
  }
  function setupSig(c, onDraw) {
    const dpr = window.devicePixelRatio || 1, r = c.getBoundingClientRect();
    c.width = r.width * dpr; c.height = r.height * dpr;
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    x.strokeStyle = '#180161'; x.lineWidth = 2.6; x.lineCap = 'round'; x.lineJoin = 'round';
    let down = false, last = null, len = 0;
    const pos = e => { const b = c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    c.onpointerdown = e => { down = true; last = pos(e); c.setPointerCapture(e.pointerId); onDraw(); };
    c.onpointermove = e => { if (!down) return; const p = pos(e); x.beginPath(); x.moveTo(last.x, last.y); x.lineTo(p.x, p.y); x.stroke(); len += Math.hypot(p.x - last.x, p.y - last.y); last = p; };
    c.onpointerup = c.onpointercancel = () => { down = false; };
    return {
      raw: () => c.toDataURL('image/png'),
      restore: d => { const im = new Image(); im.onload = () => x.drawImage(im, 0, 0, r.width, r.height); im.src = d; len = 100; },
      isEmpty: () => len < 40,
      clear: () => { x.clearRect(0, 0, c.width, c.height); len = 0; },
      data: () => { const o = document.createElement('canvas'); o.width = 520; o.height = 180; const ox = o.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, 520, 180); ox.drawImage(c, 0, 0, 520, 180); return o.toDataURL('image/png'); }
    };
  }
  const readCheck = (db, u, r, allowEqual) => {
    const out = [];
    if (isNaN(r)) return out;
    if (allowEqual ? r < u.last : r <= u.last) out.push(`${u.kind === 'km' ? 'El kilometraje' : 'El horómetro'} (${T.fmtRead(u.kind, r)}) ${allowEqual ? 'no puede ser menor a' : 'debe ser mayor a'} la última lectura (${T.fmtRead(u.kind, u.last)}).`);
    const imp = T.impossibleHours(u, r, Date.now(), db.maxKmh);
    if (imp) out.push(imp.replace('Horas imposibles: el', 'Las horas de motor no cuadran: el').replace('Km imposibles: el', 'El kilometraje no cuadra: el') + '.');
    return out;
  };
  // Un intento con datos imposibles se registra una sola vez para la oficina
  async function logAttempt(S, db, u, key, reason, extra) {
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    if (S.lastAttempt === key) return;
    S.lastAttempt = key;
    const g = await T.getGPS(db.base);
    try { T.submit(Object.assign({ type: 'intento', status: 'pendiente', driverId: me.id, unitId: u.id, ts: Date.now(), lat: g.lat, lng: g.lng, gpsSim: g.sim, reason }, extra || {})); } catch (e) { }
    top();
  }
  const alertBox = list => list.length ? `<div class="alert-box">${ic('alert', 18)}<div>${list.map(esc).join('<br>')}</div></div>` : '';
  function maintNote(u) {
    const m = T.maintStatus(u); if (!m || m.state === 'ok') return '';
    const unit = u.kind === 'h' ? 'h' : 'km', dec = u.kind === 'h' ? 1 : 0;
    return `<div class="queue-note ${m.state === 'over' ? 'is-bad' : ''}">${ic('clock', 18)} <div><b>Mantenimiento ${m.state === 'over' ? 'vencido' : 'próximo'}:</b> ${esc(u.name)} ${m.state === 'over' ? `pasó el servicio por ${T.fmtNum(-m.left, dec)} ${unit}` : `necesita servicio en ${T.fmtNum(m.left, dec)} ${unit}`} (a los ${T.fmtNum(m.next, dec)} ${unit}). Avisa a la oficina.</div></div>`;
  }
  const noticesCard = db => {
    const nts = T.unseen(db, me.id).sort((a, c) => c.ts - a.ts);
    return nts.length ? `<div class="card notices"><div class="n-head">${ic('alert', 16)} Avisos</div>${nts.slice(0, 3).map(n => `<div class="notice n-${n.kind}"><span class="dot"></span><div><p>${esc(n.msg)}</p><small>${when(n.ts)}</small></div></div>`).join('')}${nts.length > 3 ? `<div class="hint">y ${nts.length - 3} más en Mis registros</div>` : ''}<button class="btn btn-outline btn-sm" data-seen="1">Entendido</button></div>` : '';
  };
  const queueNote = () => { const q = T.getQueue().filter(r => r.driverId === me.id).length; return q ? `<div class="queue-note">${ic('cloud', 18)} ${q} registro(s) guardado(s) en el teléfono. Se enviarán solos al volver la señal.</div>` : ''; };
  const back = (to = 'home', txt = 'Inicio') => `<button class="back" data-go="${to}">${ic('back', 18)} ${txt}</button>`;
  const logoutBtn = () => `<button class="logout" data-logout="1">${ic('logout', 16)} Cerrar sesión · ${esc(me.name)}</button>`;

  /* ---------- Toma de unidad (inicio de turno) ---------- */
  function renderToma(v, db) {
    if (!Hs) Hs = { step: 'unit' };
    const sh = db.shifts[me.id];
    if (Hs.step === 'unit') {
      const busyU = T.unitsInUse(db, me.id), lastId = sh && (sh.unitId || (db.records.find(r => r.id === sh.tomaId) || {}).unitId);
      const open = sh && sh.unitId && sh.day !== today() ? db.units.find(u => u.id === sh.unitId) : null;
      v.innerHTML = `
        ${noticesCard(db)}
        <div><div class="m-title">¿Qué unidad tomas hoy?</div><div class="m-sub">Antes de usarla, registra cómo la recibes: kilometraje, combustible e inspección.</div></div>
        ${open ? `<div class="queue-note is-bad">${ic('alert', 18)} No entregaste ${esc(open.name)} el ${T.fmtDate(sh.ts)}. La oficina verá esa jornada sin cierre.</div>` : ''}
        <div class="actions">
          ${db.units.filter(u => !u.out).map(u => {
            const m = T.maintStatus(u), mb = m && m.state !== 'ok' ? `<span class="badge ${m.state === 'over' ? 'b-red' : 'b-amber'}">Servicio ${m.state === 'over' ? 'vencido' : 'próximo'}</span>` : '';
            return busyU[u.id] ? `<div class="action is-busy"><span class="ic">${ic('lock', 22)}</span><span style="flex:1">${esc(u.name)}<small>${esc(u.plate)} · en uso por ${esc(busyU[u.id])}</small></span><span class="badge b-gray">En uso</span></div>`
              : `<button class="action" data-unit="${u.id}"><span class="ic">${ic('truck', 22)}</span><span style="flex:1">${esc(u.name)}<small>${esc(u.plate)} · ${T.FUEL[u.fuel]} · ${T.fmtRead(u.kind, u.last)}</small></span>${u.id === lastId ? '<span class="badge b-blue">Última usada</span>' : mb}</button>`;
          }).join('')}
        </div>
        <button class="action" data-go="hist"><span class="ic">${ic('list', 22)}</span><span>Mis registros</span></button>
        ${logoutBtn()}`;
      return;
    }
    const u = db.units.find(x => x.id === Hs.unitId), p = u.park, who = p && ((db.users.find(x => x.id === p.driverId) || {}).name || 'otro chofer');
    const pr = p && db.records.find(r => r.id === p.recId);
    const chk = readCheck(db, u, num(Hs.reading), true);
    v.innerHTML = `
      <button class="back" data-tomaback="1">${ic('back', 18)} Cambiar unidad</button>
      <div><div class="m-title">Toma de unidad</div><div class="m-sub">${esc(u.name)} · ${esc(u.plate)}</div></div>
      ${maintNote(u)}
      ${p ? `<div class="card prev-card"><div class="h3">Así la entregó ${esc(who)}</div>
        <div class="prev-row">${pr && pr.photo ? `<img src="${T.photoSrc(pr.photo)}" alt="" data-lb="1">` : ''}
          <div><div><span>Fecha</span><b>${when(p.ts)}</b></div><div><span>${u.kind === 'h' ? 'Horómetro' : 'Kilometraje'}</span><b>${T.fmtRead(u.kind, p.reading)}</b></div><div><span>Combustible</span><b>${T.levelText(p.level)}</b></div></div></div>
        <div class="field" style="margin:12px 0 0"><label>¿Coincide con lo que ves en el tablero?</label><div class="seg">
          <button data-agree="1" class="${Hs.agree === true ? 'on' : ''}">Sí, coincide</button><button data-agree="0" class="${Hs.agree === false ? 'on' : ''}">No coincide</button></div>
          ${Hs.agree === false ? `<textarea class="input" id="tdis" style="margin-top:8px" placeholder="Explica qué no coincide. Ej. tiene menos combustible">${esc(Hs.disagreeNote || '')}</textarea>` : ''}</div></div>` : ''}
      <div class="section-label">Tablero al recibirla</div>
      <div class="field"><label>${u.kind === 'h' ? 'Horas de motor (horómetro)' : 'Kilometraje (odómetro)'}</label>
        <input class="input ${chk.length ? 'bad' : ''}" id="trd" inputmode="decimal" placeholder="${u.kind === 'h' ? T.fmtNum(u.last, 1) : String(u.last)}" value="${esc(Hs.reading || '')}">
        <span class="hint">Última lectura registrada: ${T.fmtRead(u.kind, u.last)}</span></div>
      <div id="tAlert">${alertBox(chk)}</div>
      <div class="field"><label>Nivel de combustible</label>${levelSeg(Hs)}<span class="hint">Marca lo más cercano a lo que indica la aguja.</span></div>
      ${photoBtn('tablero', 'Foto del tablero', 'Que se vean el kilometraje y la aguja del combustible', Hs.photo)}
      <div class="section-label">Inspección HSE</div>
      ${T.HSE_ITEMS.map(it => { const a = Hs.ans[it.id]; return `
        <div class="card check-item ${a === 'ok' ? 'is-ok' : a === 'falla' ? 'is-bad' : ''}">
          <h4>${it.t}</h4><p>${it.d}</p>
          <div class="chk"><button class="ok ${a === 'ok' ? 'on' : ''}" data-a="${it.id}" data-v="ok"><span class="i">${ic('check', 15)}</span>Conforme</button><button class="bad ${a === 'falla' ? 'on' : ''}" data-a="${it.id}" data-v="falla"><span class="i">${ic('x', 15)}</span>Falla</button></div>
          ${a === 'falla' ? `<textarea class="input" style="margin-top:10px" data-o="${it.id}" placeholder="Describe la falla">${esc(Hs.obs[it.id] || '')}</textarea>
            <div style="margin-top:8px">${photoBtn('falla_' + it.id, 'Foto de la falla (opcional)', 'Si se puede ver, tómale una foto', Hs.fphotos[it.id])}</div>` : ''}
        </div>`; }).join('')}
      ${sigBox('Firma del trabajador')}
      <button class="btn btn-primary btn-block" id="tgo">${ic('shield', 18)} Firmar y tomar la unidad</button>`;
    bindSig();
    $('#tgo').onclick = submitToma;
    const lb = v.querySelector('[data-lb]'); if (lb) lb.onclick = () => T.lightbox(lb.src);
  }
  async function submitToma() {
    if (busy) return;
    const db = T.effectiveDb(), u = db.units.find(x => x.id === Hs.unitId), r = num(Hs.reading);
    if (isNaN(r)) return fail(`Indica ${u.kind === 'h' ? 'el horómetro' : 'el kilometraje'}`);
    const chk = readCheck(db, u, r, true);
    if (chk.length) { await logAttempt(Hs, db, u, 'T|' + r, 'Intento bloqueado al tomar la unidad: ' + chk.join(' '), { reading: r }); return fail('Toma bloqueada. El intento quedó registrado para la oficina.'); }
    if (Hs.level == null) return fail('Marca el nivel de combustible');
    if (!Hs.photo) return fail('Falta la foto del tablero');
    if (u.park && Hs.agree == null) return fail('Indica si coincide con la entrega anterior');
    if (Hs.agree === false && !(Hs.disagreeNote || '').trim()) return fail('Explica qué no coincide');
    if (T.HSE_ITEMS.some(it => !Hs.ans[it.id])) return fail('Responde todos los puntos de la inspección');
    const fails = T.HSE_ITEMS.filter(it => Hs.ans[it.id] === 'falla');
    if (fails.some(it => !(Hs.obs[it.id] || '').trim())) return fail('Describe cada falla marcada');
    if (sig.isEmpty()) return fail('Falta la firma');
    busy = true;
    const fp = {}; fails.forEach(it => { if (Hs.fphotos[it.id]) fp[it.id] = Hs.fphotos[it.id].src; });
    const rec = { type: 'toma', status: 'firmado', driverId: me.id, unitId: u.id, ts: Date.now(), lat: Hs.photo.lat, lng: Hs.photo.lng, gpsSim: Hs.photo.sim, reading: r, level: Hs.level, agree: u.park ? Hs.agree : null, disagreeNote: Hs.agree === false ? Hs.disagreeNote.trim() : '',
      checks: { ...Hs.ans }, obs: { ...Hs.obs }, fails: fails.map(f => f.t), failPhotos: fp, photo: Hs.photo.src, signature: sig.data() };
    try { T.submit(rec); } catch (e) { busy = false; return memFail(); }
    busy = false; Hs = null; screen = 'home';
    T.toast(fails.length || rec.agree === false ? 'Unidad tomada. La oficina fue notificada de las novedades.' : 'Unidad tomada. Buen turno.', fails.length ? '' : 'ok');
    render();
  }

  /* ---------- Inicio del chofer ---------- */
  function moneyCard(db) {
    const b = T.bal(db, me.id), t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const mine = db.records.filter(r => r.driverId === me.id && r.ts >= t0.getTime() && r.status !== 'rechazado');
    const asig = mine.filter(r => r.type === 'asignacion').reduce((t, r) => t + r.amount, 0);
    const spent = mine.filter(r => r.type === 'fuel' && r.dispatch === 'externa').reduce((t, r) => t + r.amount, 0);
    return `<div class="card money">
      <div class="m-head"><span>${b.bs < -0.004 ? 'La empresa te debe' : 'Disponible para combustible'}</span><b class="${b.bs < -0.004 ? 'neg-txt' : ''}">${T.fmtVES(Math.abs(b.bs))}</b></div>
      <div class="m-rows"><div><span>Asignado hoy</span><b>${T.fmtVES(asig)}</b></div><div><span>Gastado hoy</span><b>${T.fmtVES(spent)}</b></div>
      ${b.pend > 0.004 ? `<div class="debt"><span>Deuda pendiente</span><b>${T.fmtVES(b.pend)}</b></div>` : b.pend < -0.004 ? `<div><span>La empresa te debe</span><b class="ok-txt">${T.fmtVES(-b.pend)}</b></div>` : ''}</div>
      ${asig === 0 ? `<div class="hint" style="margin-top:6px">La oficina aún no te asigna el dinero de hoy.</div>` : ''}</div>`;
  }
  function requestCard(db, u) {
    if (u.fuel !== 'gasoil') return '';
    const q = openRequest(db, u.id);
    if (!q) return `<button class="action" data-go="pedir"><span class="ic">${ic('droplet', 22)}</span><span>Pedir gasoil del tanque<small>El supervisor de campo lo aprueba</small></span></button>`;
    if (q.status === 'pendiente') return `<div class="card req-card wait">${ic('clock', 20)}<div><b>Solicitud enviada · ${T.fmtNum(q.liters, 0)} L</b><span>Esperando que el supervisor la apruebe. ${T.fmtTime(q.ts)}</span></div></div>`;
    if (q.status === 'aprobada') return `<button class="action primary" data-go="despacho"><span class="ic">${ic('droplet', 22)}</span><span>Registrar despacho del tanque<small>Aprobado: ${T.fmtNum(q.approved, 0)} L por ${esc(q.decidedBy || 'el supervisor')}</small></span></button>`;
    return `<div class="card req-card bad">${ic('x', 20)}<div><b>Solicitud rechazada</b><span>${esc(q.note || 'Consulta con el supervisor de campo')}</span></div><button class="btn btn-outline btn-sm" data-go="pedir">Pedir de nuevo</button></div>`;
  }
  function renderHome(v, db) {
    const u = myUnit(db), sh = db.shifts[me.id];
    v.innerHTML = `
      <div><div class="m-title">Hola, ${esc(me.name.split(' ')[0])}</div>
        <div class="m-sub" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${ic('truck', 14)} ${esc(u.name)} · desde las ${T.fmtTime(sh.ts)}</div></div>
      ${queueNote()}${noticesCard(db)}${maintNote(u)}
      ${moneyCard(db)}
      <div class="section-label">Combustible</div>
      <div class="actions">
        <button class="action ${u.fuel === 'gasolina' ? 'primary' : ''}" data-go="fuel"><span class="ic">${ic('fuel', 22)}</span><span>Cargar en estación<small>Se paga con el dinero asignado</small></span></button>
        ${requestCard(db, u)}
      </div>
      <div class="section-label">Turno</div>
      <div class="actions">
        <button class="action" data-go="hist"><span class="ic">${ic('list', 22)}</span><span style="flex:1">Mis registros</span>${T.unseen(db, me.id).length ? `<span class="cnt-badge">${T.unseen(db, me.id).length}</span>` : ''}</button>
        <button class="action" data-endday="1"><span class="ic">${ic('lock', 22)}</span><span>Terminar jornada<small>Entregar la unidad y devolver el sobrante</small></span></button>
      </div>
      ${gpsRow()}${logoutBtn()}`;
  }
  const gpsRow = () => isMobile() ? '' : `<div class="gps-row"><span style="display:flex;gap:5px;align-items:center">${ic('pin', 14)} Ubicación (solo en computadora)</span>
        <div class="seg"><button data-gps="0" class="${!T.useRealGPS() ? 'on' : ''}">Simulada</button><button data-gps="1" class="${T.useRealGPS() ? 'on' : ''}">GPS real</button></div></div>`;
  function renderDone(v, db) {
    const lr = lastReturn(db), b = T.bal(db, me.id);
    v.innerHTML = `
      <div><div class="m-title">Jornada terminada</div><div class="m-sub">Entregaste la unidad${lr ? ' y registraste la devolución' : ''}.</div></div>
      ${queueNote()}${noticesCard(db)}
      ${lr ? `<div class="card req-card ${lr.status === 'confirmada' ? 'ok' : 'wait'}">${ic(lr.status === 'confirmada' ? 'check' : 'clock', 20)}<div><b>Devolución de ${T.fmtVES(lr.status === 'confirmada' ? lr.conf.received : lr.amount)}</b><span>${lr.status === 'confirmada' ? (lr.conf.diff > 0.004 ? `Confirmada. Faltaron ${T.fmtVES(lr.conf.diff)}: se descuentan de tu próxima asignación.` : 'Confirmada por la oficina.') : 'La oficina debe confirmarla.'}</span></div></div>` : ''}
      ${b.pend > 0.004 ? `<div class="queue-note is-bad">${ic('wallet', 18)} Deuda pendiente: ${T.fmtVES(b.pend)}. Se descuenta de tu próxima asignación.</div>` : ''}
      <div class="actions">
        <button class="action" data-go="toma"><span class="ic">${ic('truck', 22)}</span><span>Tomar otra unidad<small>Si te toca otro turno hoy</small></span></button>
        <button class="action" data-go="hist"><span class="ic">${ic('list', 22)}</span><span>Mis registros</span></button>
      </div>
      ${logoutBtn()}`;
  }

  /* ---------- Carga en estación ---------- */
  function newFuel(db) { const u = myUnit(db); return { unitId: u.id, amount: '', reading: '', liters: '', full: 'si', noinv: '0', invoice: '', photos: {}, lastAttempt: null }; }
  function fuelCheck(db) {
    const u = db.units.find(x => x.id === F.unitId), r = num(F.reading), l = num(F.liters), a = num(F.amount), fraud = [];
    if (!isNaN(l) && l > u.tank) fraud.push(`${T.fmtNum(l, 1)} L supera la capacidad del tanque de ${u.name} (${u.tank} L).`);
    fraud.push(...readCheck(db, u, r, false));
    let warn = null;
    const b = T.bal(db, me.id);
    if (!isNaN(a) && a > b.bs + 0.004) warn = `El monto supera tu dinero disponible (${T.fmtVES(Math.max(b.bs, 0))}). Se registra igual y la empresa te debe la diferencia.`;
    if (!isNaN(a) && !isNaN(l) && l > 0) { const rate = T.rateOn(db, today()), ppl = a / rate / l; if (ppl < db.priceRange.min || ppl > db.priceRange.max) warn = (warn ? warn + ' ' : '') + `El precio (${T.fmtVES(a / l)} por litro) se sale de lo normal: revisa monto y litros.`; }
    return { u, r, l, a, fraud, warn };
  }
  function showFuelAlert(db) {
    const c = fuelCheck(db), box = $('#fAlert'); if (!box) return c;
    box.innerHTML = alertBox(c.fraud) + (c.warn ? `<div class="queue-note">${ic('wallet', 18)} ${esc(c.warn)}</div>` : '');
    $('#fl') && $('#fl').classList.toggle('bad', c.fraud.some(m => m.includes(' L supera')));
    $('#fr') && $('#fr').classList.toggle('bad', c.fraud.some(m => !m.includes(' L supera')));
    return c;
  }
  function renderFuel(v, db) {
    if (!F) F = newFuel(db);
    const u = db.units.find(x => x.id === F.unitId), isKm = u.kind === 'km', b = T.bal(db, me.id);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Cargar en estación</div><div class="m-sub">${esc(u.name)} · ${T.FUEL[u.fuel]}</div></div>
      <div>
      <div class="field"><label>Monto pagado (Bs.)</label><input class="input" id="fa" inputmode="decimal" placeholder="0,00" value="${esc(F.amount)}">
        <span class="hint">Disponible: ${T.fmtVES(Math.max(b.bs, 0))}</span></div>
      <div class="field"><label>Litros despachados</label><input class="input" id="fl" inputmode="decimal" placeholder="0" value="${esc(F.liters)}"><span class="hint">Capacidad del tanque: ${u.tank} L</span></div>
      <div class="field"><label>${isKm ? 'Kilometraje actual' : 'Horas de motor'}</label><input class="input" id="fr" inputmode="decimal" placeholder="Mayor a ${T.fmtRead(u.kind, u.last)}" value="${esc(F.reading)}"><span class="hint">Última lectura: ${T.fmtRead(u.kind, u.last)}</span></div>
      <div class="field"><label>¿Llenaste el tanque?</label><div class="seg">
        <button data-k="full" data-v="si" class="${F.full !== 'no' ? 'on' : ''}">Sí, tanque lleno</button><button data-k="full" data-v="no" class="${F.full === 'no' ? 'on' : ''}">No, carga parcial</button></div>
        <span class="hint">El rendimiento se calcula de tanque lleno a tanque lleno.</span></div>
      <div class="field"><label>Factura</label><div class="seg">
        <button data-k="noinv" data-v="0" class="${F.noinv !== '1' ? 'on' : ''}">Con factura</button><button data-k="noinv" data-v="1" class="${F.noinv === '1' ? 'on' : ''}">Sin factura</button></div>
        ${F.noinv === '1' ? '<span class="hint">La oficina revisará la carga con la foto del surtidor.</span>' : `<input class="input" id="fi" style="margin-top:8px" placeholder="N° de factura" value="${esc(F.invoice)}">`}</div>
      </div>
      <div id="fAlert"></div>
      <div class="section-label">Fotos en vivo · no se permite galería</div>
      ${photoBtn('tablero', '1. Foto del tablero', isKm ? 'Kilometraje visible' : 'Horómetro visible', F.photos.tablero)}
      ${photoBtn('factura', '2. Foto del surtidor o la factura', 'Litros y monto visibles', F.photos.factura)}
      <button class="btn btn-primary btn-block" id="fgo">${ic('cloud', 18)} Enviar carga</button>
      <p class="hint" style="text-align:center">${T.isOnline() ? 'Llega a la oficina al instante.' : 'Sin señal: se guarda en el teléfono y se envía solo.'}</p>`;
    $('#fgo').onclick = submitFuel;
    showFuelAlert(db);
  }
  async function submitFuel() {
    if (busy) return;
    const db = T.effectiveDb(), c = showFuelAlert(db);
    if (c.fraud.length) { await logAttempt(F, db, c.u, `F|${c.r}|${c.l}`, 'Intento bloqueado: ' + c.fraud.join(' '), { liters: isNaN(c.l) ? null : c.l, reading: isNaN(c.r) ? null : c.r }); $('#fAlert').scrollIntoView({ behavior: 'smooth', block: 'center' }); return fail('Envío bloqueado. El intento quedó registrado para la oficina.'); }
    const miss = [];
    if (isNaN(c.a) || c.a <= 0) miss.push('monto');
    if (isNaN(c.l) || c.l <= 0) miss.push('litros');
    if (isNaN(c.r)) miss.push(c.u.kind === 'km' ? 'kilometraje' : 'horómetro');
    if (F.noinv !== '1' && !F.invoice.trim()) miss.push('número de factura');
    if (miss.length) return fail('Falta: ' + miss.join(', '));
    if (!F.photos.tablero || !F.photos.factura) return fail('Faltan las fotos');
    const at = F.photos.factura;
    const rec = { type: 'fuel', status: 'pendiente', dispatch: 'externa', driverId: me.id, unitId: F.unitId, ts: Date.now(), lat: at.lat, lng: at.lng, gpsSim: at.sim, amount: c.a, liters: c.l, reading: c.r, full: F.full !== 'no',
      ...(F.noinv === '1' ? { noInvoice: true } : { invoice: F.invoice.trim() }), photos: { tablero: F.photos.tablero.src, factura: F.photos.factura.src } };
    let res; try { res = T.submit(rec); } catch (e) { return memFail(); }
    const left = T.bal(T.effectiveDb(), me.id).bs;
    F = null; showSuccess(res, 'Carga registrada', left < -0.004 ? `La empresa te debe ${T.fmtVES(-left)}.` : `Te quedan ${T.fmtVES(left)}.`);
  }

  /* ---------- Pedido de gasoil al tanque ---------- */
  function renderPedir(v, db) {
    const u = myUnit(db);
    if (!P) P = { liters: '', note: '' };
    const t = T.tankStatus(db);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Pedir gasoil del tanque</div><div class="m-sub">${esc(u.name)} · tanque de ${u.tank} L</div></div>
      <div class="queue-note">${ic('shield', 18)} El supervisor de campo recibe tu solicitud en su teléfono. Cuando la apruebe, registras el despacho con el contador.</div>
      <div class="field"><label>Litros que necesitas</label><input class="input" id="pl" inputmode="decimal" placeholder="Ej. ${Math.round(u.tank * 0.5)}" value="${esc(P.liters)}"><span class="hint">Máximo ${u.tank} L. En el tanque hay unos ${T.fmtNum(t.level, 0)} L.</span></div>
      <div class="field"><label>Nota para el supervisor (opcional)</label><input class="input" id="pn" placeholder="Ej. salgo a la locación 4" value="${esc(P.note)}"></div>
      <button class="btn btn-primary btn-block" id="pgo">${ic('cloud', 18)} Enviar solicitud</button>`;
    $('#pgo').onclick = () => {
      const l = num(P.liters);
      if (!(l > 0)) return fail('Indica los litros');
      if (l > u.tank) return fail(`No puedes pedir más de ${u.tank} L: es la capacidad del tanque de la unidad`);
      let res; try { res = T.submit({ type: 'solicitud', status: 'pendiente', driverId: me.id, unitId: u.id, ts: Date.now(), liters: l, note: P.note.trim() }); } catch (e) { return memFail(); }
      P = null; showSuccess(res, 'Solicitud enviada', 'Te avisamos aquí cuando el supervisor la apruebe.');
    };
  }

  /* ---------- Despacho desde el tanque (chofer con aprobación o supervisor a un equipo) ---------- */
  function newDespacho(db) {
    if (isSup()) return { unitId: '', operator: '', meterStart: '', meterEnd: '', reading: '', full: 'si', photos: {}, lastAttempt: null };
    const u = myUnit(db), q = openRequest(db, u.id);
    return { unitId: u.id, requestId: q && q.status === 'aprobada' ? q.id : null, approved: q ? q.approved : null, meterStart: '', meterEnd: '', reading: '', full: 'si', photos: {}, lastAttempt: null };
  }
  function despCheck(db) {
    const u = db.units.find(x => x.id === X.unitId), ms = num(X.meterStart), me2 = num(X.meterEnd), r = num(X.reading), fraud = [], warn = [];
    const l = !isNaN(ms) && !isNaN(me2) ? +(me2 - ms).toFixed(1) : NaN;
    if (!u) return { u, ms, me2, r, l, fraud, warn };
    if (!isNaN(l) && l <= 0) fraud.push('La lectura final del contador debe ser mayor a la inicial.');
    if (!isNaN(l) && l > u.tank) fraud.push(`${T.fmtNum(l, 1)} L supera la capacidad del tanque de ${u.name} (${u.tank} L).`);
    if (!isNaN(l) && l > T.tankLevel(db)) fraud.push(`El tanque del proyecto solo tiene ${T.fmtNum(T.tankLevel(db), 0)} L registrados.`);
    fraud.push(...readCheck(db, u, r, false));
    if (!isNaN(ms) && db.tank.meter && Math.abs(ms - db.tank.meter) > 1) warn.push(`El último despacho dejó el contador en ${T.fmtNum(db.tank.meter, 0)}. Si arranca en otro número, la oficina recibe una alerta.`);
    if (X.approved != null && !isNaN(l) && l > X.approved * 1.02 + 2) warn.push(`Son más litros de los ${T.fmtNum(X.approved, 0)} L aprobados: la oficina recibe una alerta.`);
    return { u, ms, me2, r, l, fraud, warn };
  }
  function showDespAlert(db) {
    const c = despCheck(db), box = $('#xAlert'); if (!box) return c;
    box.innerHTML = alertBox(c.fraud) + (c.warn.length ? `<div class="queue-note">${ic('alert', 18)} <div>${c.warn.map(esc).join('<br>')}</div></div>` : '');
    const lt = $('#xLit'); if (lt) lt.textContent = isNaN(c.l) ? '—' : T.fmtNum(c.l, 1) + ' L';
    return c;
  }
  function renderDespacho(v, db) {
    if (!X) X = newDespacho(db);
    const u = db.units.find(x => x.id === X.unitId), gas = db.units.filter(x => x.fuel === 'gasoil' && !x.out);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">${isSup() ? 'Despachar gasoil a un equipo' : 'Despacho del tanque'}</div><div class="m-sub">${isSup() ? 'Para equipos y unidades cuyo operador no registra en la app.' : `${esc(u.name)} · aprobado ${T.fmtNum(X.approved, 0)} L`}</div></div>
      ${isSup() ? `<div class="field"><label>Unidad o equipo</label><select class="select" id="xu"><option value="">Elige…</option>${gas.map(x => `<option value="${x.id}" ${x.id === X.unitId ? 'selected' : ''}>${esc(x.name)} · ${esc(x.plate)}</option>`).join('')}</select></div>
        <div class="field"><label>Operador (opcional)</label><input class="input" id="xo" placeholder="Nombre de quien opera el equipo" value="${esc(X.operator)}"></div>` : ''}
      ${u ? `
      <div class="form-row"><div class="field"><label>Contador al empezar</label><input class="input" id="xs" inputmode="decimal" placeholder="${T.fmtNum(db.tank.meter, 0)}" value="${esc(X.meterStart)}"></div>
        <div class="field"><label>Contador al terminar</label><input class="input" id="xe" inputmode="decimal" placeholder="0" value="${esc(X.meterEnd)}"></div></div>
      <div class="lit-calc">Litros despachados: <b id="xLit">—</b><span class="hint">Último contador registrado: ${T.fmtNum(db.tank.meter, 0)}</span></div>
      <div class="field"><label>${u.kind === 'h' ? 'Horas de motor del equipo' : 'Kilometraje de la unidad'}</label><input class="input" id="xr" inputmode="decimal" placeholder="Mayor a ${T.fmtRead(u.kind, u.last)}" value="${esc(X.reading)}"><span class="hint">Última lectura: ${T.fmtRead(u.kind, u.last)} · tanque de ${u.tank} L</span></div>
      <div class="field"><label>¿Quedó el tanque lleno?</label><div class="seg"><button data-k="full" data-v="si" class="${X.full !== 'no' ? 'on' : ''}">Sí</button><button data-k="full" data-v="no" class="${X.full === 'no' ? 'on' : ''}">No, parcial</button></div></div>
      <div id="xAlert"></div>
      <div class="section-label">Fotos en vivo</div>
      ${photoBtn('contador', '1. Foto del contador al terminar', 'Que se lea el número del contador', X.photos.contador)}
      ${photoBtn('tablero', '2. Foto del tablero', u.kind === 'h' ? 'Horómetro visible' : 'Kilometraje visible', X.photos.tablero)}
      <button class="btn btn-primary btn-block" id="xgo">${ic('cloud', 18)} Registrar despacho</button>` : ''}`;
    if ($('#xu')) $('#xu').onchange = e => { X.unitId = e.target.value; X.photos = {}; render(); };
    if ($('#xgo')) { $('#xgo').onclick = submitDespacho; showDespAlert(db); }
  }
  async function submitDespacho() {
    if (busy) return;
    const db = T.effectiveDb(), c = showDespAlert(db);
    if (c.fraud.length) { await logAttempt(X, db, c.u, `X|${c.ms}|${c.me2}|${c.r}`, 'Intento bloqueado en despacho del tanque: ' + c.fraud.join(' '), { liters: isNaN(c.l) ? null : c.l, reading: isNaN(c.r) ? null : c.r }); return fail('Despacho bloqueado. El intento quedó registrado para la oficina.'); }
    if (isNaN(c.ms) || isNaN(c.me2)) return fail('Indica las dos lecturas del contador');
    if (isNaN(c.r)) return fail(`Indica ${c.u.kind === 'h' ? 'el horómetro' : 'el kilometraje'}`);
    if (!X.photos.contador || !X.photos.tablero) return fail('Faltan las fotos');
    if (!isSup() && !X.requestId) return fail('Tu solicitud ya no está aprobada');
    const at = X.photos.contador;
    const rec = { type: 'fuel', status: 'pendiente', dispatch: 'interna', driverId: me.id, unitId: X.unitId, ts: Date.now(), lat: at.lat, lng: at.lng, gpsSim: at.sim, liters: c.l, reading: c.r, full: X.full !== 'no', meterStart: c.ms, meterEnd: c.me2,
      ...(isSup() ? { approved: null, operator: X.operator.trim(), bySupervisor: true } : { requestId: X.requestId, approved: X.approved }), photos: { contador: X.photos.contador.src, tablero: X.photos.tablero.src } };
    let res; try { res = T.submit(rec); } catch (e) { return memFail(); }
    X = null; showSuccess(res, 'Despacho registrado', `${T.fmtNum(c.l, 1)} L descontados del tanque del proyecto.`);
  }

  /* ---------- Fin de jornada: entrega de unidad ---------- */
  function startEntrega() { const db = T.effectiveDb(), u = myUnit(db); D = { unitId: u.id, reading: '', level: null, estado: null, obs: '', photo: null, dphoto: null, lastAttempt: null }; screen = 'entrega'; render(); }
  function renderEntrega(v, db) {
    const u = db.units.find(x => x.id === D.unitId), chk = readCheck(db, u, num(D.reading), true);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Terminar jornada</div><div class="m-sub">Paso 1 de 2 · Entrega de ${esc(u.name)}</div></div>
      <div class="field"><label>${u.kind === 'h' ? 'Horas de motor finales' : 'Kilometraje final'}</label>
        <input class="input ${chk.length ? 'bad' : ''}" id="dr" inputmode="decimal" placeholder="${T.fmtRead(u.kind, u.last)}" value="${esc(D.reading)}"><span class="hint">Última lectura: ${T.fmtRead(u.kind, u.last)}</span></div>
      <div id="dAlert">${alertBox(chk)}</div>
      <div class="field"><label>Nivel de combustible al entregar</label>${levelSeg(D)}</div>
      ${photoBtn('tablero', 'Foto del tablero', 'Que se vean el kilometraje y la aguja del combustible', D.photo)}
      <div class="field" style="margin-top:14px"><label>Estado de la unidad</label>
        <div class="chk"><button class="ok ${D.estado === 'ok' ? 'on' : ''}" data-est="ok"><span class="i">${ic('check', 15)}</span>Sin novedad</button><button class="bad ${D.estado === 'novedad' ? 'on' : ''}" data-est="novedad"><span class="i">${ic('alert', 14)}</span>Con novedad</button></div>
        ${D.estado === 'novedad' ? `<textarea class="input" id="dobs" style="margin-top:10px" placeholder="Describe el daño o la novedad (golpe, caucho, luz…)">${esc(D.obs)}</textarea>
          <div style="margin-top:8px">${photoBtn('dano', 'Foto del daño (opcional)', 'Si se puede ver, tómale una foto', D.dphoto)}</div>` : ''}</div>
      ${sigBox('Firma de entrega')}
      <button class="btn btn-primary btn-block" id="dgo">${ic('check', 18)} Entregar y seguir a la devolución</button>`;
    bindSig();
    $('#dgo').onclick = submitEntrega;
  }
  async function submitEntrega() {
    if (busy) return;
    const db = T.effectiveDb(), u = db.units.find(x => x.id === D.unitId), r = num(D.reading);
    if (isNaN(r)) return fail('Indica la lectura final');
    const chk = readCheck(db, u, r, true);
    if (chk.length) { await logAttempt(D, db, u, 'E|' + r, 'Intento bloqueado en entrega de unidad: ' + chk.join(' '), { reading: r }); return fail('Entrega bloqueada. El intento quedó registrado para la oficina.'); }
    if (D.level == null) return fail('Marca el nivel de combustible');
    if (!D.photo) return fail('Falta la foto del tablero');
    if (!D.estado) return fail('Indica el estado de la unidad');
    if (D.estado === 'novedad' && !D.obs.trim()) return fail('Describe la novedad');
    if (sig.isEmpty()) return fail('Falta la firma');
    busy = true;
    const rec = { type: 'entrega', status: D.estado === 'novedad' ? 'pendiente' : 'entregada', driverId: me.id, unitId: u.id, ts: Date.now(), lat: D.photo.lat, lng: D.photo.lng, gpsSim: D.photo.sim, reading: r, level: D.level, estado: D.estado, obs: D.obs.trim(), photo: D.photo.src, ...(D.dphoto ? { damagePhoto: D.dphoto.src } : {}), signature: sig.data() };
    try { T.submit(rec); } catch (e) { busy = false; return memFail(); }
    busy = false; D = null; V = null; screen = 'devol';
    T.toast('Unidad entregada.', 'ok'); render();
  }

  /* ---------- Fin de jornada: devolución del sobrante ---------- */
  function renderDevol(v, db) {
    const b = T.bal(db, me.id), owe = Math.max(b.bs, 0);
    if (!V) V = { amount: owe ? String(owe).replace('.', ',') : '0', ref: '', method: 'pago_movil' };
    v.innerHTML = `
      <div><div class="m-title">Devolver el sobrante</div><div class="m-sub">Paso 2 de 2 · Cierre del dinero del día</div></div>
      <div class="card money">${b.bs < -0.004 ? `<div class="m-head"><span>La empresa te debe</span><b class="ok-txt">${T.fmtVES(-b.bs)}</b></div><div class="hint">Pagaste más de lo asignado. Se suma a tu próxima asignación cuando la oficina confirme.</div>`
        : `<div class="m-head"><span>Te queda por devolver</span><b>${T.fmtVES(owe)}</b></div><div class="hint">Lo asignado menos lo que pagaste en combustible.</div>`}</div>
      ${owe > 0.004 ? `
      <div class="field"><label>Monto que devuelves (Bs.)</label><input class="input" id="va" inputmode="decimal" value="${esc(V.amount)}"></div>
      <div class="field"><label>Cómo lo devuelves</label><div class="seg"><button data-k="method" data-v="pago_movil" class="${V.method === 'pago_movil' ? 'on' : ''}">Pago Móvil</button><button data-k="method" data-v="transferencia" class="${V.method === 'transferencia' ? 'on' : ''}">Transferencia</button></div></div>
      <div class="field"><label>Número de referencia</label><input class="input" id="vr" inputmode="numeric" placeholder="Ej. 00012345" value="${esc(V.ref)}"></div>
      <div id="vAlert"></div>` : ''}
      <button class="btn btn-primary btn-block" id="vgo">${ic('check', 18)} ${owe > 0.004 ? 'Registrar devolución' : 'Cerrar el día'}</button>
      <p class="hint" style="text-align:center">La oficina confirma cuando recibe el dinero. Si falta, queda como deuda para tu próxima asignación.</p>`;
    const upd = () => { const box = $('#vAlert'); if (!box) return; const a = num(V.amount); box.innerHTML = !isNaN(a) && a < owe - 0.004 ? `<div class="queue-note is-bad">${ic('alert', 18)} Faltan ${T.fmtVES(owe - a)}: quedarán como deuda para tu próxima asignación.</div>` : ''; };
    upd(); if ($('#va')) $('#va').oninput = e => { V.amount = e.target.value; upd(); };
    $('#vgo').onclick = async () => {
      const a = owe > 0.004 ? num(V.amount) : 0;
      if (isNaN(a) || a < 0) return fail('Indica el monto que devuelves');
      if (a > 0 && !V.ref.trim()) return fail('Indica el número de referencia');
      const g = await T.getGPS(db.base);
      let res; try { res = T.submit({ type: 'devolucion', status: 'por_confirmar', driverId: me.id, ts: Date.now(), amount: a, method: a > 0 ? V.method : '', ref: a > 0 ? `${V.method === 'pago_movil' ? 'Pago Móvil' : 'Transferencia'} · Ref. ${V.ref.trim()}` : '', lat: g.lat, lng: g.lng, gpsSim: g.sim }); } catch (e) { return memFail(); }
      V = null; screen = 'home'; showSuccess(res, 'Jornada cerrada', a > 0 ? `Registraste la devolución de ${T.fmtVES(a)}.` : 'No tenías dinero por devolver.');
    };
  }

  /* ---------- Supervisor de campo ---------- */
  function tankCard(db) {
    const t = T.tankStatus(db);
    return `<div class="card tank-mini"><div class="tm-head"><b>${ic('droplet', 16)} ${esc(db.tank.name)}</b><span>${T.fmtNum(t.pct * 100, 0)}% del tope</span></div>
      <div class="tank-bar ${t.state}"><div style="width:${Math.max(0, Math.min(100, t.pct * 100))}%"></div></div>
      <div class="m-rows"><div><span>Nivel según sistema</span><b>${T.fmtNum(t.level, 0)} L</b></div><div><span>Tope de llenado</span><b>${T.fmtNum(t.top, 0)} L</b></div><div><span>Contador actual</span><b>${T.fmtNum(db.tank.meter, 0)}</b></div>
      <div><span>Última medición</span><b class="${t.short ? 'neg-txt' : ''}">${t.lastMed ? T.fmtDate(t.lastMed.ts) + (t.short ? ' · faltante' : '') : '—'}</b></div></div>
      ${t.medDue ? `<div class="hint warn-txt" style="margin-top:6px">Toca medir con la varilla (pasaron más de 7 días).</div>` : ''}</div>`;
  }
  function renderSupHome(v, db) {
    const reqs = db.records.filter(r => r.type === 'solicitud' && r.status === 'pendiente').sort((a, b) => a.ts - b.ts);
    const due = db.units.filter(u => { const m = T.maintStatus(u); return m && m.state !== 'ok'; }).length;
    v.innerHTML = `
      <div><div class="m-title">Hola, ${esc(me.name.split(' ')[0])}</div><div class="m-sub">Supervisor de campo · tanque de gasoil del proyecto</div></div>
      ${queueNote()}${noticesCard(db)}
      <div class="section-label">Solicitudes de gasoil ${reqs.length ? `<span class="cnt-badge">${reqs.length}</span>` : ''}</div>
      ${reqs.length ? reqs.map(q => { const u = db.units.find(x => x.id === q.unitId) || {}, d = db.users.find(x => x.id === q.driverId) || {}; return `
        <div class="card req-item"><div class="ri-head"><div><b>${esc(d.name || '—')}</b><span>${esc(u.name || '')} · tanque ${u.tank || '—'} L · ${when(q.ts)}</span></div><span class="big-l">${T.fmtNum(q.liters, 0)} L</span></div>
          ${q.note ? `<div class="hint">“${esc(q.note)}”</div>` : ''}
          <div class="ri-act"><div class="field"><label>Litros a aprobar</label><input class="input" data-apl="${q.id}" inputmode="decimal" value="${q.liters}"></div>
            <button class="btn btn-red btn-sm" data-rej="${q.id}">${ic('x', 16)} Rechazar</button><button class="btn btn-green btn-sm" data-apr="${q.id}">${ic('check', 16)} Aprobar</button></div></div>`; }).join('')
        : '<div class="card empty" style="padding:16px">No hay solicitudes pendientes.</div>'}
      ${tankCard(db)}
      <div class="section-label">Registrar</div>
      <div class="actions">
        <button class="action" data-go="despacho"><span class="ic">${ic('droplet', 22)}</span><span>Despachar a un equipo<small>Sin solicitud del chofer</small></span></button>
        <button class="action" data-go="llenado"><span class="ic">${ic('plus', 22)}</span><span>Llenado del tanque<small>Llegó una cisterna</small></span></button>
        <button class="action" data-go="medicion"><span class="ic">${ic('activity', 22)}</span><span>Medición con varilla</span></button>
        <button class="action" data-go="maint"><span class="ic">${ic('clock', 22)}</span><span style="flex:1">Mantenimiento de la flota</span>${due ? `<span class="cnt-badge">${due}</span>` : ''}</button>
        <button class="action" data-go="hist"><span class="ic">${ic('list', 22)}</span><span>Mis registros</span></button>
      </div>
      ${gpsRow()}${logoutBtn()}`;
  }
  // Las decisiones del supervisor necesitan señal: modifican la solicitud que ve el chofer
  function decide(id, ok) {
    if (!T.isOnline()) return fail('Necesitas señal para aprobar o rechazar.');
    const db = T.load(), q = db.records.find(r => r.id === id);
    if (!q || q.status !== 'pendiente') { render(); return fail('Esa solicitud ya fue atendida'); }
    const u = db.units.find(x => x.id === q.unitId) || {};
    if (ok) {
      const l = num(document.querySelector(`[data-apl="${id}"]`).value);
      if (!(l > 0)) return fail('Indica los litros a aprobar');
      if (l > (u.tank || Infinity)) return fail(`No caben: el tanque de la unidad es de ${u.tank} L`);
      if (l > T.tankLevel(db)) return fail(`En el tanque solo hay unos ${T.fmtNum(T.tankLevel(db), 0)} L`);
      q.status = 'aprobada'; q.approved = l;
      T.notify(db, q.driverId, 'aprobado', `${me.name} aprobó ${T.fmtNum(l, 0)} L de gasoil para ${u.name}. Registra el despacho con el contador.`);
    } else {
      const why = prompt('Motivo del rechazo (opcional):') || '';
      q.status = 'rechazada'; q.note = why.trim() || q.note;
      T.notify(db, q.driverId, 'rechazo', `${me.name} rechazó tu solicitud de gasoil${why.trim() ? ': ' + why.trim() : ''}.`);
    }
    q.decidedBy = me.name; q.decidedAt = Date.now();
    T.save(db); T.toast(ok ? 'Solicitud aprobada' : 'Solicitud rechazada', ok ? 'ok' : ''); render();
  }
  function renderLlenado(v, db) {
    const t = T.tankStatus(db);
    if (!Lf) Lf = { provider: '', liters: '', cost: '', guia: '', vb: '', va: '', photo: null };
    const rate = T.rateOn(db, today()), l = num(Lf.liters), c = num(Lf.cost);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Llenado del tanque</div><div class="m-sub">Caben hasta el tope: <b>${T.fmtNum(t.room, 0)} L</b> (nivel ${T.fmtNum(t.level, 0)} de ${T.fmtNum(t.top, 0)} L)</div></div>
      <div class="field"><label>Proveedor (empresa que suministró)</label><input class="input" id="lp2" list="provs" placeholder="Ej. Transporte Guaraguao C.A." value="${esc(Lf.provider)}"><datalist id="provs">${db.providers.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
      <div class="form-row"><div class="field"><label>Litros según la guía</label><input class="input ${!isNaN(l) && l > t.room ? 'bad' : ''}" id="ll" inputmode="decimal" value="${esc(Lf.liters)}"></div>
        <div class="field"><label>N° de guía o factura</label><input class="input" id="lg" value="${esc(Lf.guia)}" placeholder="GD-000000"></div></div>
      <div class="field"><label>Costo total (Bs.)</label><input class="input" id="lc" inputmode="decimal" value="${esc(Lf.cost)}">
        <span class="hint" id="lcHint">${!isNaN(l) && !isNaN(c) && l > 0 ? `${T.fmtVES(c / l)} por litro · equivale a ${T.fmtUSD(c / rate)} (${T.fmtUSD(c / rate / l)}/L) a la tasa BCV de hoy (${T.fmtNum(rate, 2)})` : `Tasa BCV de hoy: ${T.fmtNum(rate, 2)} Bs. por dólar`}</span></div>
      <div class="form-row"><div class="field"><label>Varilla antes (L)</label><input class="input" id="lvb" inputmode="decimal" value="${esc(Lf.vb)}" placeholder="${T.fmtNum(t.level, 0)}"></div>
        <div class="field"><label>Varilla después (L)</label><input class="input" id="lva" inputmode="decimal" value="${esc(Lf.va)}"></div></div>
      <p class="hint" style="margin:-6px 0 12px">Medir antes y después confirma que la cisterna entregó lo que dice la guía.</p>
      <div id="lAlert">${!isNaN(l) && l > t.room ? alertBox([`No caben ${T.fmtNum(l, 0)} L: el tanque pasaría el tope de ${T.fmtNum(t.top, 0)} L.`]) : ''}</div>
      ${photoBtn('guia', 'Foto de la guía o factura', 'Obligatoria como soporte', Lf.photo)}
      <button class="btn btn-primary btn-block" id="lgo">${ic('check', 18)} Registrar llenado</button>`;
    $('#lgo').onclick = () => {
      const db2 = T.effectiveDb(), tt = T.tankStatus(db2), L2 = num(Lf.liters), C2 = num(Lf.cost), vb = num(Lf.vb), va = num(Lf.va);
      if (!Lf.provider.trim()) return fail('Indica el proveedor');
      if (!(L2 > 0)) return fail('Indica los litros');
      if (L2 > tt.room + 1) return fail(`No caben: quedan ${T.fmtNum(tt.room, 0)} L hasta el tope`);
      if (!(C2 > 0)) return fail('Indica el costo total');
      if (!Lf.guia.trim()) return fail('Indica el número de guía o factura');
      if (!isNaN(vb) !== !isNaN(va)) return fail('Anota la varilla antes y después, o deja las dos vacías');
      if (!isNaN(va) && va <= vb) return fail('La varilla después debe ser mayor que antes');
      if (!Lf.photo) return fail('Falta la foto de la guía');
      let res; try { res = T.submit({ type: 'llenado', status: 'registrado', driverId: me.id, ts: Date.now(), liters: L2, costBs: C2, provider: Lf.provider.trim(), guia: Lf.guia.trim(), varBefore: isNaN(vb) ? null : vb, varAfter: isNaN(va) ? null : va, photo: Lf.photo.src, lat: Lf.photo.lat, lng: Lf.photo.lng, gpsSim: Lf.photo.sim }); } catch (e) { return memFail(); }
      Lf = null; showSuccess(res, 'Llenado registrado', `${T.fmtNum(L2, 0)} L sumados al tanque.`);
    };
  }
  function renderMedicion(v, db) {
    if (!M) M = { liters: '' };
    const lv = T.tankLevel(db);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Medición con varilla</div><div class="m-sub">Anota lo que marca la varilla. El sistema compara con lo registrado.</div></div>
      <div class="field"><label>Litros medidos</label><input class="input" id="ml" inputmode="decimal" value="${esc(M.liters)}"></div>
      <div id="mAlert"></div>
      <button class="btn btn-primary btn-block" id="mgo">${ic('check', 18)} Registrar medición</button>`;
    const upd = () => { const a = num(M.liters), box = $('#mAlert'); if (isNaN(a)) { box.innerHTML = ''; return; } const d = a - lv; box.innerHTML = d < -Math.max(50, db.tank.cap * 0.005) ? `<div class="queue-note is-bad">${ic('alert', 18)} Faltarían ${T.fmtNum(-d, 0)} L respecto a lo registrado. La oficina recibirá una alerta.</div>` : `<div class="queue-note">${ic('check', 18)} Cuadra con lo registrado (diferencia de ${T.fmtNum(d, 0)} L).</div>`; };
    $('#ml').oninput = e => { M.liters = e.target.value; upd(); }; upd();
    $('#mgo').onclick = async () => {
      const a = num(M.liters); if (!(a >= 0)) return fail('Indica los litros medidos');
      const g = await T.getGPS(db.tank);
      let res; try { res = T.submit({ type: 'medicion', status: 'registrado', driverId: me.id, ts: Date.now(), liters: a, lat: g.lat, lng: g.lng, gpsSim: g.sim }); } catch (e) { return memFail(); }
      M = null; showSuccess(res, 'Medición registrada', '');
    };
  }
  function renderMaint(v, db) {
    const rows = db.units.map(u => ({ u, m: T.maintStatus(u) })).filter(x => x.m).sort((a, b) => a.m.left / a.u.svc - b.m.left / b.u.svc);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Mantenimiento de la flota</div><div class="m-sub">Servicio preventivo por kilómetros u horas.</div></div>
      ${rows.map(({ u, m }) => { const unit = u.kind === 'h' ? 'h' : 'km', dec = u.kind === 'h' ? 1 : 0; return `<div class="card hist-item"><div><h5>${esc(u.name)}</h5><p>${esc(u.plate)} · ${T.fmtRead(u.kind, u.last)} · servicio cada ${T.fmtNum(u.svc, 0)} ${unit}</p></div>
        <div class="r"><span class="badge ${m.state === 'over' ? 'b-red' : m.state === 'soon' ? 'b-amber' : 'b-green'}">${m.state === 'over' ? `Vencido hace ${T.fmtNum(-m.left, dec)} ${unit}` : `Faltan ${T.fmtNum(m.left, dec)} ${unit}`}</span></div></div>`; }).join('')}`;
  }

  /* ---------- Historial ---------- */
  function renderHist(v, db) {
    markSeen();
    const qids = new Set(T.getQueue().map(r => r.id));
    const list = db.records.filter(r => r.driverId === me.id || (isSup() && r.type === 'solicitud' && r.decidedBy === me.name)).sort((a, b) => (b.decidedAt || b.ts) - (a.decidedAt || a.ts)).slice(0, 50);
    v.innerHTML = `
      ${back()}
      <div><div class="m-title">Mis registros</div><div class="m-sub">Últimos movimientos y su estado.</div></div>
      ${(db.notices[me.id] || []).length ? `<div class="card notices"><div class="n-head">${ic('alert', 16)} Avisos</div>${(db.notices[me.id] || []).slice().sort((a, c) => c.ts - a.ts).slice(0, 6).map(n => `<div class="notice n-${n.kind}"><span class="dot"></span><div><p>${esc(n.msg)}</p><small>${when(n.ts)}</small></div></div>`).join('')}</div>` : ''}
      ${list.length ? list.map(r => { const d = T.describe(db, r); return `<div class="card hist-item"><div><h5>${T.TYPE[r.type]}${r.unitId && r.type !== 'devolucion' ? ' · ' + esc(d.unit) : ''}</h5><p>${esc(d.detail)}</p><p>${when(r.ts)}</p></div>
          <div class="r"><b class="num" style="color:var(--head)">${d.amount && d.amount !== '—' ? d.amount : ''}</b>${qids.has(r.id) ? `<span class="badge b-amber">${ic('cloud', 12)} En el teléfono</span>` : T.statusBadge(r)}</div></div>`; }).join('') : '<div class="card empty">Sin registros todavía.</div>'}`;
  }

  /* ---------- Fotos (cámara en vivo) ---------- */
  let camCb = null, simTold = false;
  $('#cam').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f && camCb) camCb(f); camCb = null; });
  function photoSpec(db, slot) {
    if (screen === 'toma') {
      const u = db.units.find(x => x.id === Hs.unitId);
      if (slot.startsWith('falla_')) { const id = slot.slice(6), it = T.HSE_ITEMS.find(x => x.id === id); return { fb: db.base, label: 'Falla · ' + it.t, spec: { demo: 'recibo', head: 'FALLA REPORTADA', title: it.t, amount: '' }, set: p => { Hs.fphotos[id] = p; } }; }
      return { fb: db.base, label: 'Toma · ' + u.name, spec: { demo: 'tablero', kind: u.kind, value: T.fmtRead(u.kind, num(Hs.reading)) }, set: p => { Hs.photo = p; } };
    }
    if (screen === 'entrega') {
      const u = db.units.find(x => x.id === D.unitId);
      if (slot === 'dano') return { fb: db.base, label: 'Daño · ' + u.name, spec: { demo: 'recibo', head: 'NOVEDAD DE ENTREGA', title: 'Daño', amount: '' }, set: p => { D.dphoto = p; } };
      return { fb: db.base, label: 'Entrega · ' + u.name, spec: { demo: 'tablero', kind: u.kind, value: T.fmtRead(u.kind, num(D.reading)) }, set: p => { D.photo = p; } };
    }
    if (screen === 'fuel') {
      const u = db.units.find(x => x.id === F.unitId), fb = db.stations[0];
      if (slot === 'tablero') return { fb, label: (u.kind === 'km' ? 'Odómetro · ' : 'Horómetro · ') + u.name, spec: { demo: 'tablero', kind: u.kind, value: T.fmtRead(u.kind, num(F.reading)) }, set: p => { F.photos.tablero = p; } };
      return { fb, label: 'Surtidor / Factura', spec: { demo: 'surtidor', fuel: u.fuel, liters: num(F.liters) || 0, amount: isNaN(num(F.amount)) ? '' : T.fmtVES(num(F.amount)) }, set: p => { F.photos.factura = p; } };
    }
    if (screen === 'despacho') {
      const u = db.units.find(x => x.id === X.unitId), c = despCheck(db);
      if (slot === 'tablero') return { fb: db.tank, label: (u.kind === 'km' ? 'Odómetro · ' : 'Horómetro · ') + u.name, spec: { demo: 'tablero', kind: u.kind, value: T.fmtRead(u.kind, c.r) }, set: p => { X.photos.tablero = p; } };
      return { fb: db.tank, label: 'Contador del tanque', spec: { demo: 'surtidor', fuel: 'gasoil', liters: isNaN(c.l) ? 0 : c.l, amount: 'Contador ' + (isNaN(c.me2) ? '' : T.fmtNum(c.me2, 0)) }, set: p => { X.photos.contador = p; } };
    }
    if (screen === 'llenado') return { fb: db.tank, label: 'Guía de despacho · Cisterna', spec: { demo: 'recibo', head: 'GUÍA DE DESPACHO', title: 'Gasoil ' + (num(Lf.liters) > 0 ? T.fmtNum(num(Lf.liters), 0) + ' L' : ''), amount: Lf.guia }, set: p => { Lf.photo = p; } };
    return null;
  }
  async function takePhoto(slot) {
    const db = T.effectiveDb(), s = photoSpec(db, slot); if (!s) return;
    const done = p => { s.set(p); render(); };
    if (isMobile()) {
      camCb = async f => {
        if (Date.now() - f.lastModified > 10 * 60e3) return T.toast('Foto rechazada: debe tomarse en este momento con la cámara.', 'err', 4500);
        T.toast('Procesando foto y ubicación…', '', 1800);
        const g = await T.getGPS(s.fb), ts = Date.now();
        try { const src = await T.stampFile(f, { label: s.label, ts, lat: g.lat, lng: g.lng }); done({ src, lat: g.lat, lng: g.lng, sim: g.sim, ts }); }
        catch (e) { fail('No se pudo procesar la foto'); }
      };
      $('#cam').click();
    } else {
      const g = await T.getGPS(s.fb), ts = Date.now();
      done({ src: Object.assign(s.spec, { label: s.label, ts, lat: g.lat, lng: g.lng }), lat: g.lat, lng: g.lng, sim: g.sim, ts });
      if (!simTold) { simTold = true; T.toast('En computadora se usa una foto simulada. En el teléfono se abre la cámara.', '', 3800); }
    }
  }

  function showSuccess(res, title, note) {
    top();
    const q = res === 'queued';
    screen = 'success';
    $('#view').innerHTML = `<div class="card success">
      <div class="big ${q ? 'warn' : ''}">${ic(q ? 'cloud' : 'check', 38)}</div>
      <div class="m-title">${title}</div>
      <p class="muted">${q ? 'Sin señal: quedó guardado en el teléfono con fecha, hora y GPS. Se enviará solo al recuperar la conexión.' : 'Enviado. La oficina ya lo ve en el panel.'}</p>
      ${note ? `<p>${esc(note)}</p>` : ''}
      <button class="btn btn-primary btn-block" id="okgo">Volver al inicio</button></div>`;
    $('#okgo').onclick = () => { screen = 'home'; render(); };
    window.scrollTo(0, 0);
  }

  /* ---------- Eventos delegados ---------- */
  const FORM = () => ({ fuel: F, despacho: X, devol: V, toma: Hs, entrega: D })[screen];
  $('#view').addEventListener('click', async e => {
    const t = e.target.closest('[data-seen],[data-go],[data-k],[data-lv],[data-photo],[data-gps],[data-a],[data-logout],[data-unit],[data-tomaback],[data-agree],[data-est],[data-endday],[data-apr],[data-rej]');
    if (!t) return;
    if (t.dataset.go) { const g = t.dataset.go; if (g === 'fuel') F = null; if (g === 'pedir') P = null; if (g === 'despacho') X = null; if (g === 'llenado') Lf = null; if (g === 'medicion') M = null; if (g === 'toma') Hs = null; screen = g; return render(); }
    if (t.dataset.seen) { markSeen(); return render(); }
    if (t.dataset.logout) return logout();
    if (t.dataset.endday) return startEntrega();
    if (t.dataset.apr) return decide(t.dataset.apr, true);
    if (t.dataset.rej) return decide(t.dataset.rej, false);
    if (t.dataset.unit) { Hs = { step: 'check', unitId: t.dataset.unit, ans: {}, obs: {}, fphotos: {}, reading: '', level: null, agree: null }; window.scrollTo(0, 0); return render(); }
    if (t.dataset.tomaback) { Hs = { step: 'unit' }; window.scrollTo(0, 0); return render(); }
    if (t.dataset.agree) { Hs.agree = t.dataset.agree === '1'; return render(); }
    if (t.dataset.est) { D.estado = t.dataset.est; return render(); }
    if (t.dataset.lv) { const S = FORM(); S[t.dataset.lk] = Number(t.dataset.lv); t.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); return; }
    if (t.dataset.k) { const S = FORM(); S[t.dataset.k] = t.dataset.v; return render(); }
    if (t.dataset.photo) return takePhoto(t.dataset.photo);
    if (t.dataset.gps) {
      T.setRealGPS(t.dataset.gps === '1');
      if (t.dataset.gps === '1') { const g = await T.getGPS({ lat: 9.43, lng: -64.46 }); T.toast(g.sim ? 'No se obtuvo permiso de ubicación: se usará la simulada.' : `GPS real activo (±${g.acc} m)`, g.sim ? 'err' : 'ok'); if (g.sim) T.setRealGPS(false); }
      return render();
    }
    if (t.dataset.a) { Hs.ans[t.dataset.a] = t.dataset.v; return render(); }
  });
  $('#view').addEventListener('input', e => {
    const id = e.target.id, val = e.target.value;
    if (screen === 'fuel' && F) { if (id === 'fa') F.amount = val; if (id === 'fr') F.reading = val; if (id === 'fl') F.liters = val; if (id === 'fi') { F.invoice = val; return; } showFuelAlert(T.effectiveDb()); }
    if (screen === 'pedir' && P) { if (id === 'pl') P.liters = val; if (id === 'pn') P.note = val; }
    if (screen === 'despacho' && X) { if (id === 'xs') X.meterStart = val; if (id === 'xe') X.meterEnd = val; if (id === 'xr') X.reading = val; if (id === 'xo') { X.operator = val; return; } showDespAlert(T.effectiveDb()); }
    if (screen === 'toma' && Hs) {
      if (e.target.dataset.o) Hs.obs[e.target.dataset.o] = val;
      if (id === 'tdis') Hs.disagreeNote = val;
      if (id === 'trd') { Hs.reading = val; const db = T.effectiveDb(), u = db.units.find(x => x.id === Hs.unitId), c = readCheck(db, u, num(val), true); $('#tAlert').innerHTML = alertBox(c); e.target.classList.toggle('bad', c.length > 0); }
    }
    if (screen === 'entrega' && D) {
      if (id === 'dobs') D.obs = val;
      if (id === 'dr') { D.reading = val; const db = T.effectiveDb(), u = db.units.find(x => x.id === D.unitId), c = readCheck(db, u, num(val), true); $('#dAlert').innerHTML = alertBox(c); e.target.classList.toggle('bad', c.length > 0); }
    }
    if (screen === 'devol' && V && id === 'vr') V.ref = val;
    if (screen === 'llenado' && Lf) {
      const map = { lp2: 'provider', ll: 'liters', lc: 'cost', lg: 'guia', lvb: 'vb', lva: 'va' }; if (map[id]) Lf[map[id]] = val;
      if (id === 'll' || id === 'lc') { const db = T.effectiveDb(), t = T.tankStatus(db), rate = T.rateOn(db, today()), l = num(Lf.liters), c = num(Lf.cost);
        $('#lcHint').textContent = !isNaN(l) && !isNaN(c) && l > 0 ? `${T.fmtVES(c / l)} por litro · equivale a ${T.fmtUSD(c / rate)} (${T.fmtUSD(c / rate / l)}/L) a la tasa BCV de hoy (${T.fmtNum(rate, 2)})` : `Tasa BCV de hoy: ${T.fmtNum(rate, 2)} Bs. por dólar`;
        $('#lAlert').innerHTML = !isNaN(l) && l > t.room ? alertBox([`No caben ${T.fmtNum(l, 0)} L: el tanque pasaría el tope de ${T.fmtNum(t.top, 0)} L.`]) : ''; $('#ll').classList.toggle('bad', !isNaN(l) && l > t.room); }
    }
  });

  /* ---------- Tiempo real / red ---------- */
  window.addEventListener('storage', e => {
    if (!me || (e.key !== T.KEY && e.key !== T.QKEY && e.key !== 'tmg_net_off')) return;
    const db = T.effectiveDb(), b = (db.balances[me.id] || {}).bs;
    if (lastBs != null && b != null && b > lastBs + 0.004) T.toast('La oficina te asignó dinero', 'ok');
    lastBs = b ?? lastBs;
    if (['home', 'hist', 'toma', 'devol'].includes(screen) && !(screen === 'toma' && Hs && Hs.step === 'check')) render(); else top();
  });
  window.addEventListener('online', () => { doSync(); render(); });
  window.addEventListener('offline', () => top());
  setInterval(() => { if (me && T.getQueue().length && T.isOnline()) { doSync(); if (screen === 'home' || screen === 'hist') render(); else top(); } }, 5000);

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  if (isMobile()) T.setRealGPS(true);
  checkClock(); setInterval(checkClock, 5 * 60e3); window.addEventListener('online', checkClock);
  T.ready.then(() => T.ensureRate());
  me = loadMe();
  if (me) doSync();
  render();
})();
