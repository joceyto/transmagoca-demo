/* TRANSMAGOCA · App de campo (choferes y operadores) */
(function () {
  'use strict';
  const T = TMG, $ = s => document.querySelector(s), ic = T.icon, esc = T.esc;
  const SESS = 'tmg_sess_chofer';
  const CATS = ['Comida', 'Peaje', 'Cauchera', 'Reparación menor', 'Otro'];
  let me = null, screen = 'home', F = null, E = null, Hs = null, D = null, sig = null, lastTotal = null, busy = false;
  const isMobile = () => matchMedia('(pointer:coarse)').matches;

  function num(s) {
    s = String(s ?? '').trim().replace(/\s/g, '');
    if (s === '') return NaN;
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return Number(s);
  }
  const METHODS = { ves: [['pago_movil', 'Pago Móvil'], ['efectivo', 'Efectivo']], usd: [['efectivo', 'Efectivo'], ['otro', 'Otro']] };
  const methodSeg = S => `<div class="seg">${METHODS[S.currency].map(([v, t]) => `<button data-k="method" data-v="${v}" class="${S.method === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const curSeg = S => `<div class="seg"><button data-k="currency" data-v="ves" class="${S.currency === 'ves' ? 'on' : ''}">Bs. Bolívares</button><button data-k="currency" data-v="usd" class="${S.currency === 'usd' ? 'on' : ''}">$ Dólares</button></div>`;
  const fmtRead = (kind, n) => kind === 'km' ? T.fmtNum(n, 0) + ' km' : T.fmtNum(n, 1) + ' h';

  function loadMe() {
    const id = sessionStorage.getItem(SESS);
    if (!id) return null;
    return T.load().users.find(u => u.id === id && u.role === 'chofer' && u.active !== false) || null;
  }
  const needsHSE = db => { const sh = db.shifts[me.id]; return !(sh && sh.day === T.dayKey(Date.now())); };
  const defProject = db => { const act = db.projects.filter(p => p.active !== false), ok = id => act.some(p => p.id === id); const l = lastOf(db, 'projectId'), m = (db.users.find(x => x.id === me.id) || {}).projectId; return ok(l) ? l : ok(m) ? m : (act[0] || db.projects[0]).id; };
  const lastOf = (db, field) => { const r = db.records.filter(x => x.driverId === me.id && x[field]).sort((a, b) => b.ts - a.ts)[0]; return r ? r[field] : null; };
  const balTotal = db => { const b = db.balances[me.id]; return b ? b.usd + b.ves / 1000 : 0; };

  function markSeen() {
    const db = T.load(), l = db.notices[me.id] || [];
    if (!l.some(n => !n.seen)) return;
    l.forEach(n => n.seen = true); T.save(db);
  }
  // Factura: número o "sin factura" (queda marcado para revisión)
  const invField = (S, id) => `<div class="field"><label>Factura o recibo</label><div class="seg">
      <button data-k="noinv" data-v="0" class="${S.noinv !== '1' ? 'on' : ''}">Con factura</button>
      <button data-k="noinv" data-v="1" class="${S.noinv === '1' ? 'on' : ''}">Sin factura</button></div>
      ${S.noinv === '1' ? '<span class="hint">La oficina revisará el gasto con la foto que tomes del soporte.</span>' : `<input class="input" id="${id}" style="margin-top:8px" placeholder="N° de factura. Ej. 00012345" value="${esc(S.invoice || '')}">`}</div>`;
  const pendingRec = db => db.records.filter(r => r.type === 'cierre' && r.driverId === me.id && r.status === 'por_liquidar').sort((a, b) => b.ts - a.ts)[0] || null;
  function renderWait(v, db) {
    const c = pendingRec(db), b = db.balances[me.id] || { usd: 0, ves: 0 };
    const pend = db.records.filter(r => r.driverId === me.id && r.status === 'pendiente' && (r.type === 'expense' || (r.type === 'fuel' && r.dispatch === 'externa'))).length;
    v.innerHTML = `<div><div class="m-title">Cierre en espera</div><div class="m-sub">Solicitaste el cierre ${T.dayKey(c.ts) === T.dayKey(Date.now()) ? 'hoy' : 'el ' + T.fmtDate(c.ts)} a las ${T.fmtTime(c.ts)}. La oficina debe liquidar tu guardia antes de que inicies otra.</div></div>
      ${[['usd', 'Dólares'], ['ves', 'Bolívares']].map(([cu, l]) => { const st = T.settle(cu, b[cu] + (cu === 'usd' ? b.debtUsd || 0 : b.debtVes || 0)); return `<div class="settle ${st.neg ? 'neg' : ''}"><div><span class="lbl">${l}</span><span class="who">${st.who}</span></div><b class="num">${st.amt}</b></div>`; }).join('')}
      ${pend ? `<div class="queue-note">${ic('clock', 18)} Tienes ${pend} gasto(s) que la oficina aún no revisa. Si rechazan alguno, ese monto se suma a lo que debes entregar.</div>` : ''}
      <div class="actions"><button class="action" data-go="hist"><span class="ic">${ic('list', 22)}</span><span style="flex:1">Mis registros</span>${T.unseen(db, me.id).length ? `<span class="cnt-badge">${T.unseen(db, me.id).length}</span>` : ''}</button></div>
      <button class="logout" data-logout="1">${ic('logout', 16)} Cerrar sesión · ${esc(me.name)}</button>`;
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
  function pendingClose(db) {
    const c = db.records.filter(r => r.type === 'cierre' && r.driverId === me.id && r.status === 'por_liquidar').sort((a, b) => b.ts - a.ts)[0];
    return c ? `<div class="queue-note">${ic('clock', 18)} Tu cierre del ${T.dayKey(c.ts) === T.dayKey(Date.now()) ? 'día de hoy' : T.fmtDate(c.ts)} a las ${T.fmtTime(c.ts)} está esperando la liquidación en oficina.</div>` : '';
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
  // Inicio desde cualquier pantalla
  function goHome() {
    document.querySelectorAll('.overlay').forEach(o => o.remove());
    Hs = null; screen = 'home'; window.scrollTo(0, 0); render();
  }
  function logout() { sessionStorage.removeItem(SESS); me = null; screen = 'home'; F = E = Hs = null; render(); }
  function toggleNet() {
    if (T.isOnline()) {
      T.setForcedOffline(true);
      T.toast('Sin señal (simulado). Los registros se guardan en el teléfono.', '');
    } else {
      T.setForcedOffline(false);
      if (!navigator.onLine) T.toast('El teléfono sigue sin internet real.', 'err');
    }
    doSync();
    if (screen === 'home' || screen === 'hist') render(); else top();
  }
  function doSync() {
    const n = T.sync();
    if (n) T.toast(`${n} registro(s) sincronizado(s) con la nube`, 'ok');
    return n;
  }

  /* ---------- Render principal ---------- */
  function render() {
    top();
    const v = $('#view');
    if (!me) return renderLogin(v);
    const db = T.effectiveDb();
    lastTotal = balTotal(db);
    if (clockBad != null) return renderClock(v);
    const sh0 = db.shifts[me.id], wait = !sh0 && pendingRec(db);
    if (wait) { if (screen === 'hist') return renderHist(v, db); screen = 'home'; return renderWait(v, db); }
    if (needsHSE(db)) {
      if (screen === 'entrega' && D) return renderEntrega(v, db);
      if (screen !== 'hse') { screen = 'hse'; Hs = null; }
      // Guardia de varios días: la unidad sigue asignada; cada día se firma la inspección de esa misma unidad
      if (!Hs && sh0 && sh0.unitId) {
        const u = db.units.find(x => x.id === sh0.unitId), bl = u ? T.unitBlocks(db, u, db.users.find(x => x.id === me.id) || me) : ['La unidad ya no existe'];
        Hs = bl.length ? { step: 'blocked', unitId: sh0.unitId, bl } : { step: 'check', unitId: sh0.unitId, ans: {}, obs: {}, keep: true };
      }
      return renderHSE(v, db);
    }
    if (screen === 'hse' && Hs && Hs.switching) return renderHSE(v, db);
    if (screen === 'hse' || screen === 'success') screen = 'home';
    ({ home: renderHome, fuel: renderFuel, exp: renderExp, hist: renderHist, entrega: renderEntrega })[screen](v, db);
    if (screen !== shown) window.scrollTo(0, 0);
    shown = screen;
  }
  let shown = null;

  /* ---------- Login ---------- */
  function renderLogin(v) {
    const users = T.load().users.filter(u => u.role === 'chofer' && u.active !== false);
    v.innerHTML = `
      <div class="login-hero">
        <button class="icon-btn hero-theme" id="themeBtn2" data-theme-icon title="Modo día / noche"></button>
        <img class="logo" src="logo-blanco.svg" alt="TRANSMAGOCA">
        <div class="hero-sub">Control de flota, combustible y HSE</div>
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
          <div class="section-label" style="margin-bottom:10px">Usuarios de demostración</div>
          <div class="demo-users">${users.map(u => `<button class="chip" data-fill="${u.user}">${esc(u.name)}</button>`).join('')}</div>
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
      if (u.role !== 'chofer') return err('Este usuario es de oficina. Ingresa por el panel de la oficina.');
      const enter = () => { sessionStorage.setItem(SESS, u.id); me = T.load().users.find(x => x.id === u.id); screen = 'home'; doSync(); render(); };
      if (u.tempPass) return T.askNewPass(u.id, enter);
      enter();
    };
    $('#lgo').onclick = go;
    $('#lp').onkeydown = e => { if (e.key === 'Enter') go(); };
  }

  /* ---------- Inspección HSE ---------- */
  function renderHSE(v, db) {
    if (!Hs) Hs = { step: 'unit', unitId: null, ans: {}, obs: {} };
    const last = lastOf(db, 'unitId');
    if (Hs.step === 'blocked') {
      const u = db.units.find(x => x.id === Hs.unitId);
      v.innerHTML = `<div><div class="m-title">Tu unidad quedó bloqueada</div><div class="m-sub">${u ? esc(u.name) + ' · ' + esc(u.plate) : ''}</div></div>
        <div class="alert-box">${ic('alert', 18)}<div>${Hs.bl.map(esc).join('<br>')}</div></div>
        <div class="queue-note">${ic('truck', 18)} No puedes seguir operándola. Entrégala para tomar otra unidad o cerrar la guardia.</div>
        <button class="btn btn-primary btn-block" data-switch="1">${ic('check', 18)} Entregar unidad</button>
        <button class="btn btn-outline btn-block" data-close="1">${ic('lock', 18)} Entregar y cerrar guardia</button>
        <button class="logout" data-logout="1">${ic('logout', 16)} Cerrar sesión · ${esc(me.name)}</button>`;
      return;
    }
    if (Hs.step === 'unit') {
      v.innerHTML = `
        ${Hs.switching ? `<button class="back" data-hseback="home">${ic('back', 18)} Inicio</button>` : ''}
        ${pendingClose(db)}
        <div><div class="m-title">${Hs.switching ? 'Cambiar de unidad' : '¿Qué vas a usar hoy?'}</div><div class="m-sub">Elige el vehículo o equipo de la empresa. Todo el turno trabajará con esa unidad.</div></div>
        <div class="actions">
          ${(() => { const busy = T.unitsInUse(db, me.id), meU = db.users.find(x => x.id === me.id) || me; return db.units.map(u => { const bl = T.unitBlocks(db, u, meU); return busy[u.id]
            ? `<div class="action is-busy"><span class="ic">${ic('lock', 22)}</span><span style="flex:1">${esc(u.name)}<small>${esc(u.plate)} · en uso por ${esc(busy[u.id])}</small></span><span class="badge b-gray">En uso</span></div>`
            : bl.length ? `<div class="action is-busy is-blocked"><span class="ic">${ic('lock', 22)}</span><span style="flex:1">${esc(u.name)}<small>${bl.map(esc).join('<br>')}</small></span><span class="badge b-red">Bloqueada</span></div>`
            : `<button class="action" data-unit="${u.id}"><span class="ic">${ic('truck', 22)}</span><span style="flex:1">${esc(u.name)}<small>${esc(u.plate)} · ${u.kind === 'km' ? 'odómetro' : 'horómetro'}</small></span>${u.id === last ? '<span class="badge b-blue">Última usada</span>' : ''}</button>`; }).join(''); })()}
        </div>
        <div class="section-label">Sin unidad de la empresa</div>
        <button class="action" data-unit="none"><span class="ic">${ic('wallet', 22)}</span><span>No usaré unidad de la empresa<small>Vehículo propio o diligencia: solo registrar gastos</small></span></button>`;
      return;
    }
    const none = Hs.unitId === 'none', u = db.units.find(x => x.id === Hs.unitId);
    v.innerHTML = `
      ${Hs.keep ? `<button class="back" data-switch="1">${ic('back', 18)} Entregar y cambiar de unidad</button>` : `<button class="back" data-hseback="unit">${ic('back', 18)} Cambiar unidad</button>`}
      <div><div class="m-title">${none ? 'Inicio de turno' : Hs.keep ? 'Inspección de hoy' : 'Inspección pre-operacional'}</div><div class="m-sub">${none ? 'Sin unidad de la empresa: no aplica la inspección del vehículo.' : `${esc(u.name)} · ${esc(u.plate)}`}</div></div>
      ${none ? `<div class="queue-note">${ic('wallet', 18)} En este turno solo podrás registrar gastos y viáticos. Si luego tomas una unidad, cámbiala desde el inicio.</div>`
      : `<div class="queue-note">${ic('lock', 18)} Combustible y viáticos quedan bloqueados hasta firmar.</div>
      ${T.HSE_ITEMS.map(it => `
        <div class="card check-item ${Hs.ans[it.id] === 'ok' ? 'is-ok' : Hs.ans[it.id] === 'falla' ? 'is-bad' : ''}">
          <h4>${it.t}</h4><p>${it.d}</p>
          <div class="chk"><button class="ok ${Hs.ans[it.id] === 'ok' ? 'on' : ''}" data-a="${it.id}" data-v="ok"><span class="i">${ic('check', 15)}</span>Conforme</button><button class="bad ${Hs.ans[it.id] === 'falla' ? 'on' : ''}" data-a="${it.id}" data-v="falla"><span class="i">${ic('x', 15)}</span>Falla</button></div>
          <textarea class="input ${Hs.ans[it.id] === 'falla' ? '' : 'hidden'}" style="margin-top:10px" data-o="${it.id}" placeholder="Describe la falla">${esc(Hs.obs[it.id] || '')}</textarea>
        </div>`).join('')}`}
      <div class="card" style="padding:14px">
        <h4 style="color:var(--head);margin-bottom:8px">Firma del trabajador</h4>
        <div class="sig-wrap"><canvas id="sig"></canvas><div class="ph" id="sigph">Firme aquí con el dedo</div></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span class="hint">${esc(me.name)} · ${T.fmtDate(Date.now())}</span><button class="btn btn-outline btn-sm" id="sigclr">Borrar firma</button></div>
      </div>
      <button class="btn btn-primary btn-block" id="hgo">${ic('shield', 18)} Firmar e iniciar ${Hs.switching ? 'con esta unidad' : 'turno'}</button>`;
    sig = setupSig($('#sig'), () => $('#sigph').classList.add('hidden'));
    $('#sigclr').onclick = () => { sig.clear(); $('#sigph').classList.remove('hidden'); };
    $('#hgo').onclick = submitHSE;
  }
  function setupSig(c, onDraw) {
    const dpr = window.devicePixelRatio || 1;
    const r = c.getBoundingClientRect();
    c.width = r.width * dpr; c.height = r.height * dpr;
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    x.strokeStyle = '#180161'; x.lineWidth = 2.6; x.lineCap = 'round'; x.lineJoin = 'round';
    let down = false, last = null, len = 0;
    const pos = e => { const b = c.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    c.onpointerdown = e => { down = true; last = pos(e); c.setPointerCapture(e.pointerId); onDraw(); };
    c.onpointermove = e => { if (!down) return; const p = pos(e); x.beginPath(); x.moveTo(last.x, last.y); x.lineTo(p.x, p.y); x.stroke(); len += Math.hypot(p.x - last.x, p.y - last.y); last = p; };
    c.onpointerup = c.onpointercancel = () => { down = false; };
    return {
      isEmpty: () => len < 40,
      clear: () => { x.clearRect(0, 0, c.width, c.height); len = 0; },
      data: () => { const o = document.createElement('canvas'); o.width = 520; o.height = 180; const ox = o.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, 520, 180); ox.drawImage(c, 0, 0, 520, 180); return o.toDataURL('image/png'); }
    };
  }
  async function submitHSE() {
    if (busy) return;
    const none = Hs.unitId === 'none';
    const missing = none ? [] : T.HSE_ITEMS.filter(it => !Hs.ans[it.id]);
    if (missing.length) return T.toast('Responde todos los puntos de la inspección', 'err');
    if (sig.isEmpty()) return T.toast('Falta la firma del trabajador', 'err');
    const fails = none ? [] : T.HSE_ITEMS.filter(it => Hs.ans[it.id] === 'falla');
    if (fails.some(it => !(Hs.obs[it.id] || '').trim())) return T.toast('Describe cada falla marcada', 'err');
    busy = true;
    const db = T.effectiveDb();
    const g = await T.getGPS(db.patio);
    const rec = { type: 'hse', status: 'firmado', driverId: me.id, unitId: none ? null : Hs.unitId, noUnit: none, ts: Date.now(), lat: g.lat, lng: g.lng, gpsSim: g.sim, checks: { ...Hs.ans }, obs: { ...Hs.obs }, fails: fails.map(f => f.t), signature: sig.data() };
    try { T.submit(rec); } catch (e) { busy = false; return T.toast('Memoria llena. Restablece los datos de prueba desde el panel.', 'err'); }
    busy = false; Hs = null; screen = 'home';
    T.toast(none ? 'Turno iniciado sin unidad: solo gastos.' : fails.length ? 'Turno iniciado. La oficina fue notificada de las fallas.' : 'Inspección firmada. Turno iniciado.', fails.length ? '' : 'ok');
    render();
  }

  /* ---------- Inicio ---------- */
  function renderHome(v, db) {
    const b = db.balances[me.id] || { usd: 0, ves: 0 };
    const balCard = (cur, lbl) => { const v = b[cur], dv = cur === 'usd' ? b.debtUsd : b.debtVes;
      const debt = dv > 0.004 ? `<div class="row debt"><span>Deuda anterior</span><b>${T.fmtMoney(cur, dv)}</b></div>` : '';
      return v < -0.004
      ? `<div class="card bal neg"><div class="cur">${lbl}</div><div class="amt">${T.fmtMoney(cur, -v)}</div><div class="row"><span>La empresa te debe</span></div>${debt}</div>`
      : `<div class="card bal"><div class="cur">${lbl}</div><div class="amt">${T.fmtMoney(cur, v)}</div><div class="row"><span>Combustible y viáticos</span></div>${debt}</div>`; };
    const nts = T.unseen(db, me.id).sort((a, c) => c.ts - a.ts);
    const sh = db.shifts[me.id], u = db.units.find(x => x.id === sh.unitId);
    const q = T.getQueue().filter(r => r.driverId === me.id).length;
    v.innerHTML = `
      <div><div class="m-title">Hola, ${esc(me.name.split(' ')[0])}</div>
        <div class="m-sub" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${ic('shield', 14)} Turno desde ${T.fmtTime(sh.ts)} · ${u ? esc(u.name) : 'Sin unidad (solo gastos)'} <button class="linkbtn" data-switch="1">${u ? 'Entregar y cambiar' : 'Tomar una unidad'}</button></div></div>
      ${q ? `<div class="queue-note">${ic('cloud', 18)} ${q} registro(s) guardado(s) en el teléfono. Se enviarán solos al volver la señal.</div>` : ''}
      ${nts.length ? `<div class="card notices"><div class="n-head">${ic('alert', 16)} Avisos de la oficina</div>${nts.slice(0, 3).map(n => `<div class="notice n-${n.kind}"><span class="dot"></span><div><p>${esc(n.msg)}</p><small>${T.dayKey(n.ts) === T.dayKey(Date.now()) ? 'Hoy' : T.fmtDate(n.ts)} · ${T.fmtTime(n.ts)}</small></div></div>`).join('')}${nts.length > 3 ? `<div class="hint">y ${nts.length - 3} más en Mis registros</div>` : ''}<button class="btn btn-outline btn-sm" data-seen="1">Entendido</button></div>` : ''}
      <div class="section-label">Mi billetera</div>
      <div class="bal-grid">
        ${balCard('usd', 'Dólares')}
        ${balCard('ves', 'Bolívares')}
      </div>
      <div class="section-label">Registrar</div>
      <div class="actions">
        ${u ? `<button class="action primary" data-go="fuel"><span class="ic">${ic('fuel', 22)}</span><span>Cargar combustible</span></button>` : ''}
        <button class="action ${u ? '' : 'primary'}" data-go="exp"><span class="ic">${ic('receipt', 22)}</span><span>Registrar gasto</span></button>
        <button class="action" data-go="hist"><span class="ic">${ic('list', 22)}</span><span style="flex:1">Mis registros</span>${nts.length ? `<span class="cnt-badge">${nts.length}</span>` : ''}</button>
        <button class="action" data-close="1"><span class="ic">${ic('lock', 22)}</span><span>Cerrar guardia</span></button>
      </div>
      ${isMobile() ? '' : `<div class="gps-row"><span style="display:flex;gap:5px;align-items:center">${ic('pin', 14)} Ubicación (solo en computadora)</span>
        <div class="seg"><button data-gps="0" class="${!T.useRealGPS() ? 'on' : ''}">Simulada</button><button data-gps="1" class="${T.useRealGPS() ? 'on' : ''}">GPS real</button></div></div>`}
      <button class="logout" data-logout="1">${ic('logout', 16)} Cerrar sesión · ${esc(me.name)}</button>`;
  }

  /* ---------- Combustible ---------- */
  function newFuel(db) {
    return { unitId: db.shifts[me.id].unitId || db.units[0].id, projectId: defProject(db), dispatch: 'externa', currency: 'ves', method: 'pago_movil', amount: '', reading: '', liters: '', photos: {}, lastAttempt: null };
  }
  const fuelFallback = db => F.dispatch === 'externa' ? db.projects.find(p => p.id === F.projectId) : db.patio;
  function fuelCheck(db) {
    const u = db.units.find(x => x.id === F.unitId);
    const r = num(F.reading), l = num(F.liters), a = num(F.amount);
    const fraud = [], other = []; let c_warn = null;
    if (!isNaN(l) && l > u.tank) fraud.push(`${T.fmtNum(l, 1)} L supera la capacidad del tanque de ${u.name} (${u.tank} L).`);
    if (!isNaN(r)) { const imp = T.impossibleHours(u, r, Date.now(), db.maxKmh); if (imp) fraud.push(imp.replace('Horas imposibles: el', 'Las horas de motor no cuadran: el').replace('Km imposibles: el', 'El kilometraje no cuadra: el') + '.'); }
    if (!isNaN(r) && r <= u.last) fraud.push(`${u.kind === 'km' ? 'El kilometraje' : 'El horómetro'} (${fmtRead(u.kind, r)}) debe ser mayor a la última lectura (${fmtRead(u.kind, u.last)}).`);
    if (F.dispatch === 'interna' && !isNaN(l)) { const lv = T.tankLevel(db); if (l > lv) fraud.push(`El tanque del patio solo tiene ${T.fmtNum(lv, 0)} L registrados.`); }
    if (F.dispatch === 'externa' && !isNaN(a)) {
      const bal = db.balances[me.id][F.currency];
      if (a > bal) c_warn = `El monto supera tu saldo en ${F.currency === 'usd' ? 'dólares' : 'bolívares'} (${T.fmtMoney(F.currency, bal)}). Se registra igual y la empresa te reembolsa ${T.fmtMoney(F.currency, a - Math.max(bal, 0))}.`;
    }
    return { u, r, l, a, fraud, other, warn: c_warn };
  }
  function showFuelAlert(db) {
    const c = fuelCheck(db), all = [...c.fraud, ...c.other], box = $('#fAlert');
    if (!box) return c;
    box.innerHTML = (all.length ? `<div class="alert-box">${ic('alert', 18)}<div>${all.map(esc).join('<br>')}</div></div>` : '') + (c.warn ? `<div class="queue-note">${ic('wallet', 18)} ${esc(c.warn)}</div>` : '');
    $('#fl') && $('#fl').classList.toggle('bad', c.fraud.some(m => m.includes(' L supera')));
    $('#fr') && $('#fr').classList.toggle('bad', c.fraud.some(m => m.includes('debe ser mayor') || m.includes('no cuadran')));
    $('#fa') && $('#fa').classList.toggle('bad', c.other.length > 0);
    return c;
  }
  function photoBtn(slot, title, sub, p) {
    return `<button class="photo-btn ${p ? 'done' : ''}" data-photo="${slot}">
      ${p ? `<img src="${T.photoSrc(p.src)}" alt="">` : `<span class="ph-ic">${ic('camera', 26)}</span>`}
      <span>${title}<small>${p ? `Tomada ${T.fmtTime(p.ts)} · GPS ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}${p.sim ? ' (simulado)' : ''} · tocar para repetir` : sub}</small></span></button>`;
  }
  function renderFuel(v, db) {
    if (!F) F = newFuel(db);
    const u = db.units.find(x => x.id === F.unitId), patioOk = u.fuel === db.tank.fuel;
    if (!patioOk) F.dispatch = 'externa';
    const ext = F.dispatch === 'externa', isKm = u.kind === 'km';
    const bal = db.balances[me.id];
    v.innerHTML = `
      <button class="back" data-go="home">${ic('back', 18)} Inicio</button>
      <div><div class="m-title">Cargar combustible</div><div class="m-sub">Todos los campos y las dos fotos son obligatorios.</div></div>
      <div>
      <div class="field"><label>Unidad</label><select class="select" id="fu">${(db.shifts[me.id] && db.shifts[me.id].unitId ? db.units.filter(x => x.id === db.shifts[me.id].unitId) : db.units).map(x => `<option value="${x.id}" ${x.id === F.unitId ? 'selected' : ''}>${esc(x.name)} · ${esc(x.plate)}</option>`).join('')}</select></div>
      <div class="field"><label>Centro de costo / Proyecto / Taladro</label><select class="select" id="fp">${db.projects.filter(p => p.active !== false).map(p => `<option value="${p.id}" ${p.id === F.projectId ? 'selected' : ''}>${esc(p.name)} · ${esc(p.area)}</option>`).join('')}</select></div>
      <div class="hint" style="margin:-6px 0 14px">${ic('droplet', 13)} Combustible de esta unidad: <b>${T.FUEL[u.fuel] || '—'}</b></div>
      ${patioOk ? `<div class="field"><label>Tipo de despacho</label><div class="seg">
        <button data-k="dispatch" data-v="externa" class="${ext ? 'on' : ''}">Estación externa</button>
        <button data-k="dispatch" data-v="interna" class="${!ext ? 'on' : ''}">Tanque de patio</button></div></div>` : `<div class="hint" style="margin:-6px 0 14px">El tanque del patio es de ${(T.FUEL[db.tank.fuel] || '').toLowerCase()}: esta unidad solo carga en estación externa.</div>`}
      ${ext ? `
        <div class="field"><label>Moneda</label>${curSeg(F)}</div>
        <div class="field"><label>Método de pago</label>${methodSeg(F)}</div>
        <div class="field"><label>Monto pagado</label><input class="input" id="fa" inputmode="decimal" placeholder="0,00" value="${esc(F.amount)}">
          <span class="hint">Saldo disponible: ${T.fmtMoney(F.currency, bal[F.currency])}</span></div>
        ${invField(F, 'fi')}` : `
        <div class="queue-note" style="margin-bottom:14px">${ic('droplet', 18)} Despacho propio de la empresa: no descuenta de tu saldo.</div>`}
      <div class="field"><label>¿Llenaste el tanque?</label><div class="seg">
        <button data-k="full" data-v="si" class="${F.full !== 'no' ? 'on' : ''}">Sí, tanque lleno</button>
        <button data-k="full" data-v="no" class="${F.full === 'no' ? 'on' : ''}">No, carga parcial</button></div>
        <span class="hint">El rendimiento se calcula de tanque lleno a tanque lleno.</span></div>
      <div class="field"><label>${isKm ? 'Kilometraje actual (odómetro)' : 'Horas de motor (horómetro)'}</label>
        <input class="input" id="fr" inputmode="decimal" placeholder="${isKm ? 'Ej. ' + (u.last + 350) : 'Ej. ' + (u.last + 8)}" value="${esc(F.reading)}">
        <span class="hint">Última lectura registrada: ${fmtRead(u.kind, u.last)}${u.kind === 'h' && u.lastTs ? ` · hace ${T.fmtNum(Math.max(0, (Date.now() - u.lastTs) / 3600e3), 1)} h de reloj` : ''}</span></div>
      <div class="field"><label>Litros despachados</label>
        <input class="input" id="fl" inputmode="decimal" placeholder="0" value="${esc(F.liters)}">
        <span class="hint">Capacidad del tanque: ${u.tank} L</span></div>
      </div>
      <div id="fAlert"></div>
      <div class="section-label">Fotos en vivo · no se permite galería</div>
      ${photoBtn('tablero', '1. Tomar foto del tablero', isKm ? 'Odómetro visible y legible' : 'Horómetro visible y legible', F.photos.tablero)}
      ${photoBtn('surtidor', '2. Tomar foto del surtidor / factura', ext ? 'Litros y monto visibles' : 'Contador del tanque de patio', F.photos.surtidor)}
      <button class="btn btn-primary btn-block" id="fgo">${ic('cloud', 18)} Enviar registro</button>
      <p class="hint" style="text-align:center">${T.isOnline() ? 'Llega al panel de la oficina al instante.' : 'Sin señal: se guarda en el teléfono y se envía solo.'}</p>`;
    $('#fu').onchange = e => { F.unitId = e.target.value; F.photos = {}; render(); };
    $('#fp').onchange = e => F.projectId = e.target.value;
    $('#fgo').onclick = submitFuel;
    showFuelAlert(db);
  }
  async function submitFuel() {
    if (busy) return;
    const db = T.effectiveDb(), c = showFuelAlert(db), ext = F.dispatch === 'externa';
    if (c.fraud.length) {
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
      const key = `${F.unitId}|${c.r}|${c.l}`;
      if (F.lastAttempt !== key) {
        F.lastAttempt = key;
        const g = await T.getGPS(fuelFallback(db));
        try { T.submit({ type: 'intento', status: 'pendiente', driverId: me.id, unitId: F.unitId, projectId: F.projectId, ts: Date.now(), lat: g.lat, lng: g.lng, gpsSim: g.sim, liters: isNaN(c.l) ? null : c.l, reading: isNaN(c.r) ? null : c.r, reason: 'Intento bloqueado: ' + c.fraud.join(' ') }); } catch (e) { }
        top();
      }
      $('#fAlert').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return T.toast('Envío bloqueado. El intento quedó registrado para la oficina.', 'err', 4200);
    }
    const missing = [];
    if (isNaN(c.r)) missing.push(c.u.kind === 'km' ? 'kilometraje' : 'horómetro');
    if (isNaN(c.l) || c.l <= 0) missing.push('litros');
    if (ext && (isNaN(c.a) || c.a <= 0)) missing.push('monto');
    if (ext && F.noinv !== '1' && !(F.invoice || '').trim()) missing.push('número de factura');
    if (missing.length) return T.toast('Falta: ' + missing.join(', '), 'err');
    if (c.other.length) return T.toast(c.other[0], 'err');
    if (!F.photos.tablero || !F.photos.surtidor) return T.toast('Faltan las fotos obligatorias', 'err');
    const at = F.photos.surtidor;
    const rec = {
      type: 'fuel', status: 'pendiente', driverId: me.id, unitId: F.unitId, projectId: F.projectId, ts: Date.now(),
      lat: at.lat, lng: at.lng, gpsSim: at.sim, dispatch: F.dispatch,
      currency: ext ? F.currency : 'usd', method: ext ? F.method : '', amount: ext ? c.a : 0, reading: c.r, liters: c.l, full: F.full !== 'no',
      ...(ext ? (F.noinv === '1' ? { noInvoice: true } : { invoice: F.invoice.trim() }) : {}),
      photos: { tablero: F.photos.tablero.src, surtidor: F.photos.surtidor.src }
    };
    let res;
    try { res = T.submit(rec); } catch (e) { return T.toast('Memoria llena. Restablece los datos de prueba desde el panel.', 'err'); }
    F = null; showSuccess(res, 'Combustible registrado');
  }

  /* ---------- Gastos / viáticos ---------- */
  function newExp(db) { return { category: 'Comida', currency: 'ves', method: 'pago_movil', amount: '', reason: '', projectId: defProject(db), photo: null }; }
  function renderExp(v, db) {
    if (!E) E = newExp(db);
    const bal = db.balances[me.id][E.currency];
    v.innerHTML = `
      <button class="back" data-go="home">${ic('back', 18)} Inicio</button>
      <div><div class="m-title">Registrar gasto</div><div class="m-sub">Se descuenta de tu saldo.</div></div>
      <div>
      <div class="field"><label>Tipo de gasto</label><div class="chips">${CATS.map(c => `<button class="chip ${E.category === c ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('')}</div></div>
      <div class="field"><label>Moneda</label>${curSeg(E)}</div>
      <div class="field"><label>Método</label>${methodSeg(E)}</div>
      <div class="field"><label>Monto</label><input class="input" id="ea" inputmode="decimal" placeholder="0,00" value="${esc(E.amount)}">
        <span class="hint" id="eah"></span></div>
      ${invField(E, 'ei')}
      <div class="field"><label>Motivo</label><input class="input" id="er" placeholder="Ej. almuerzo de la cuadrilla" value="${esc(E.reason)}"></div>
      <div class="field"><label>Centro de costo / Proyecto</label><select class="select" id="ep">${db.projects.filter(p => p.active !== false).map(p => `<option value="${p.id}" ${p.id === E.projectId ? 'selected' : ''}>${esc(p.name)} · ${esc(p.area)}</option>`).join('')}</select></div>
      </div>
      <div id="eAlert"></div>
      ${photoBtn('recibo', 'Tomar foto del recibo', 'Factura o nota de entrega legible', E.photo)}
      <button class="btn btn-primary btn-block" id="ego">${ic('cloud', 18)} Guardar gasto</button>`;
    $('#ep').onchange = e => E.projectId = e.target.value;
    $('#ego').onclick = submitExp;
    expHint(db, bal);
  }
  function expHint(db, bal) {
    if (bal == null) bal = db.balances[me.id][E.currency];
    const a = num(E.amount), h = $('#eah'); if (!h) return;
    const after = isNaN(a) ? bal : bal - a;
    h.innerHTML = `Saldo disponible: <b>${T.fmtMoney(E.currency, bal)}</b>`;
    $('#eAlert').innerHTML = (!isNaN(a) && after < 0) ? `<div class="queue-note">${ic('wallet', 18)} El monto supera tu saldo. Se registra igual y la empresa te reembolsa ${T.fmtMoney(E.currency, -after - Math.max(-bal, 0))} al cerrar la guardia.</div>` : '';
  }
  async function submitExp() {
    if (busy) return;
    const db = T.effectiveDb(), a = num(E.amount);
    if (isNaN(a) || a <= 0) return T.toast('Indica el monto', 'err');
    if (E.noinv !== '1' && !(E.invoice || '').trim()) return T.toast('Indica el número de factura o marca "Sin factura"', 'err');
    if (!E.reason.trim()) return T.toast('Indica el motivo del gasto', 'err');
    if (!E.photo) return T.toast('Falta la foto del recibo', 'err');
    const rec = { type: 'expense', status: 'pendiente', driverId: me.id, projectId: E.projectId, ts: Date.now(), lat: E.photo.lat, lng: E.photo.lng, gpsSim: E.photo.sim, category: E.category, currency: E.currency, method: E.method, amount: a, ...(E.noinv === '1' ? { noInvoice: true } : { invoice: E.invoice.trim() }), reason: E.reason.trim(), photo: E.photo.src };
    let res;
    try { res = T.submit(rec); } catch (e) { return T.toast('Memoria llena. Restablece los datos de prueba desde el panel.', 'err'); }
    E = null; showSuccess(res, 'Gasto registrado', db.balances[me.id][rec.currency] - a, rec.currency);
  }

  /* ---------- Fotos (cámara en vivo) ---------- */
  let camCb = null;
  $('#cam').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f && camCb) camCb(f); camCb = null; });
  async function takePhoto(slot) {
    const db = T.effectiveDb();
    let label, spec, fb, set;
    if (screen === 'fuel') {
      const u = db.units.find(x => x.id === F.unitId), r = num(F.reading), l = num(F.liters), a = num(F.amount);
      fb = fuelFallback(db);
      if (slot === 'tablero') { label = (u.kind === 'km' ? 'Odómetro · ' : 'Horómetro · ') + u.name; spec = { demo: 'tablero', kind: u.kind, value: isNaN(r) ? '------' : fmtRead(u.kind, r) }; }
      else { label = F.dispatch === 'externa' ? 'Surtidor / Factura' : 'Surtidor · Tanque patio'; spec = { demo: 'surtidor', fuel: (db.units.find(x => x.id === F.unitId) || {}).fuel, liters: isNaN(l) ? 0 : l, amount: F.dispatch === 'externa' ? (isNaN(a) ? '' : T.fmtMoney(F.currency, a)) : 'Despacho interno' }; }
      set = p => { F.photos[slot] = p; render(); };
    } else if (screen === 'entrega') {
      const u = db.units.find(x => x.id === D.unitId), r = num(D.reading);
      fb = db.patio;
      label = 'Entrega · ' + (u.kind === 'km' ? 'Odómetro · ' : 'Horómetro · ') + u.name; spec = { demo: 'tablero', kind: u.kind, value: isNaN(r) ? '------' : fmtRead(u.kind, r) };
      set = p => { D.photo = p; render(); };
    } else {
      const a = num(E.amount);
      fb = db.projects.find(p => p.id === E.projectId);
      label = 'Recibo · ' + E.category; spec = { demo: 'recibo', title: E.category, amount: isNaN(a) ? '' : T.fmtMoney(E.currency, a) };
      set = p => { E.photo = p; render(); };
    }
    if (isMobile()) {
      camCb = async f => {
        if (Date.now() - f.lastModified > 10 * 60e3) return T.toast('Foto rechazada: debe tomarse en este momento con la cámara.', 'err', 4500);
        T.toast('Procesando foto y ubicación…', '', 1800);
        const g = await T.getGPS(fb), ts = Date.now();
        try { const src = await T.stampFile(f, { label, ts, lat: g.lat, lng: g.lng }); set({ src, lat: g.lat, lng: g.lng, sim: g.sim, ts }); }
        catch (e) { T.toast('No se pudo procesar la foto', 'err'); }
      };
      $('#cam').click();
    } else {
      const g = await T.getGPS(fb), ts = Date.now();
      set({ src: Object.assign(spec, { label, ts, lat: g.lat, lng: g.lng }), lat: g.lat, lng: g.lng, sim: g.sim, ts });
      T.toast('En computadora se usa una foto simulada. En el teléfono se abre la cámara.', '', 3800);
    }
  }

  /* ---------- Historial ---------- */
  function renderHist(v, db) {
    markSeen();
    const qids = new Set(T.getQueue().map(r => r.id));
    const list = db.records.filter(r => r.driverId === me.id).sort((a, b) => b.ts - a.ts).slice(0, 40);
    v.innerHTML = `
      <button class="back" data-go="home">${ic('back', 18)} Inicio</button>
      <div><div class="m-title">Mis registros</div><div class="m-sub">Últimos movimientos y su estado.</div></div>
      ${(db.notices[me.id] || []).length ? `<div class="card notices"><div class="n-head">${ic('alert', 16)} Avisos de la oficina</div>${(db.notices[me.id] || []).slice().sort((a, c) => c.ts - a.ts).slice(0, 6).map(n => `<div class="notice n-${n.kind}"><span class="dot"></span><div><p>${esc(n.msg)}</p><small>${T.dayKey(n.ts) === T.dayKey(Date.now()) ? 'Hoy' : T.fmtDate(n.ts)} · ${T.fmtTime(n.ts)}</small></div></div>`).join('')}</div>` : ''}
      ${list.length ? list.map(r => {
        const d = T.describe(db, r);
        return `<div class="card hist-item"><div><h5>${T.TYPE[r.type]}</h5><p>${esc(d.detail)}</p><p>${T.dayKey(r.ts) === T.dayKey(Date.now()) ? 'Hoy' : T.fmtDate(r.ts)} · ${T.fmtTime(r.ts)}</p></div>
          <div class="r"><b class="num" style="color:var(--head)">${d.amount && d.amount !== '—' ? d.amount : ''}</b>${qids.has(r.id) ? `<span class="badge b-amber">${ic('cloud', 12)} En el teléfono</span>` : T.statusBadge(r)}</div></div>`;
      }).join('') : '<div class="card empty">Sin registros todavía.</div>'}`;
  }

  /* ---------- Entrega de unidad ---------- */
  function startEntrega(then) {
    const db = T.effectiveDb();
    D = { unitId: db.shifts[me.id].unitId, reading: '', estado: null, obs: '', photo: null, then, lastAttempt: null };
    screen = 'entrega'; render();
  }
  function entregaCheck(db) {
    const u = db.units.find(x => x.id === D.unitId), r = num(D.reading), fraud = [];
    if (!isNaN(r) && r < u.last) fraud.push(`${u.kind === 'km' ? 'El kilometraje' : 'El horómetro'} (${fmtRead(u.kind, r)}) no puede ser menor a la última lectura (${fmtRead(u.kind, u.last)}).`);
    if (!isNaN(r)) { const imp = T.impossibleHours(u, r, Date.now(), db.maxKmh); if (imp) fraud.push(imp.replace('Horas imposibles: el', 'Las horas de motor no cuadran: el').replace('Km imposibles: el', 'El kilometraje no cuadra: el') + '.'); }
    return { u, r, fraud };
  }
  function entregaAlert(db) {
    const c = entregaCheck(db), box = $('#dAlert'); if (!box) return c;
    box.innerHTML = c.fraud.length ? `<div class="alert-box">${ic('alert', 18)}<div>${c.fraud.map(esc).join('<br>')}</div></div>` : '';
    $('#dr') && $('#dr').classList.toggle('bad', c.fraud.length > 0);
    return c;
  }
  function renderEntrega(v, db) {
    if (!D) { screen = 'home'; return renderHome(v, db); }
    const u = db.units.find(x => x.id === D.unitId), isKm = u.kind === 'km';
    v.innerHTML = `
      <button class="back" data-go="home">${ic('back', 18)} Inicio</button>
      <div><div class="m-title">Entregar unidad</div><div class="m-sub">${esc(u.name)} · ${esc(u.plate)}</div></div>
      <div class="queue-note">${ic('truck', 18)} ${D.then === 'cierre' ? 'Para cerrar la guardia, primero registra cómo entregas la unidad.' : 'Para cambiar de unidad, primero registra cómo entregas esta.'}</div>
      <div>
      <div class="field"><label>${isKm ? 'Kilometraje final (odómetro)' : 'Horas de motor finales (horómetro)'}</label>
        <input class="input" id="dr" inputmode="decimal" placeholder="Ej. ${isKm ? T.fmtNum(u.last, 0).replace(/\./g, '') : u.last}" value="${esc(D.reading)}">
        <span class="hint">Última lectura registrada: ${fmtRead(u.kind, u.last)}</span></div>
      <div id="dAlert"></div>
      <div class="field"><label>Estado de la unidad</label>
        <div class="chk"><button class="ok ${D.estado === 'ok' ? 'on' : ''}" data-est="ok"><span class="i">${ic('check', 15)}</span>Sin novedad</button><button class="bad ${D.estado === 'novedad' ? 'on' : ''}" data-est="novedad"><span class="i">${ic('alert', 14)}</span>Con novedad</button></div>
        ${D.estado === 'novedad' ? `<textarea class="input" id="dobs" style="margin-top:10px" placeholder="Describe la novedad (golpe, caucho bajo, luz quemada…)">${esc(D.obs)}</textarea>` : ''}</div>
      </div>
      ${photoBtn('tablero', 'Tomar foto del tablero', isKm ? 'Odómetro visible y legible' : 'Horómetro visible y legible', D.photo)}
      <div class="card" style="padding:14px">
        <h4 style="color:var(--head);margin-bottom:8px">Firma de entrega</h4>
        <div class="sig-wrap"><canvas id="sig"></canvas><div class="ph" id="sigph">Firme aquí con el dedo</div></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span class="hint">${esc(me.name)} · ${T.fmtDate(Date.now())}</span><button class="btn btn-outline btn-sm" id="sigclr">Borrar firma</button></div>
      </div>
      <button class="btn btn-primary btn-block" id="dgo">${ic('check', 18)} Entregar unidad${D.then === 'cierre' ? ' y cerrar guardia' : ''}</button>`;
    sig = setupSig($('#sig'), () => $('#sigph').classList.add('hidden'));
    $('#sigclr').onclick = () => { sig.clear(); $('#sigph').classList.remove('hidden'); };
    $('#dgo').onclick = submitEntrega;
    entregaAlert(db);
  }
  async function submitEntrega() {
    if (busy) return;
    const db = T.effectiveDb(), c = entregaAlert(db);
    if (isNaN(c.r)) return T.toast('Indica la lectura final de la unidad', 'err');
    if (c.fraud.length) {
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
      const key = `E|${D.unitId}|${c.r}`;
      if (D.lastAttempt !== key) {
        D.lastAttempt = key; const g = await T.getGPS(db.patio);
        try { T.submit({ type: 'intento', status: 'pendiente', driverId: me.id, unitId: D.unitId, projectId: lastOf(db, 'projectId'), ts: Date.now(), lat: g.lat, lng: g.lng, gpsSim: g.sim, liters: null, reading: c.r, reason: 'Intento bloqueado en entrega de unidad: ' + c.fraud.join(' ') }); } catch (e) { }
        top();
      }
      return T.toast('Entrega bloqueada. El intento quedó registrado para la oficina.', 'err', 4200);
    }
    if (!D.estado) return T.toast('Indica el estado de la unidad', 'err');
    if (D.estado === 'novedad' && !D.obs.trim()) return T.toast('Describe la novedad', 'err');
    if (!D.photo) return T.toast('Falta la foto del tablero', 'err');
    if (sig.isEmpty()) return T.toast('Falta la firma de entrega', 'err');
    busy = true;
    const rec = { type: 'entrega', status: D.estado === 'novedad' ? 'pendiente' : 'entregada', driverId: me.id, unitId: D.unitId, projectId: lastOf(db, 'projectId'), ts: Date.now(), lat: D.photo.lat, lng: D.photo.lng, gpsSim: D.photo.sim, reading: c.r, estado: D.estado, obs: D.obs.trim(), photo: D.photo.src, signature: sig.data() };
    try { T.submit(rec); } catch (e) { busy = false; return T.toast('Memoria llena. Restablece los datos de prueba desde el panel.', 'err'); }
    busy = false;
    const then = D.then; D = null;
    T.toast('Unidad entregada.', 'ok');
    if (then === 'cierre') { Hs = null; screen = 'home'; render(); return closeShift(); }
    Hs = { step: 'unit', unitId: null, ans: {}, obs: {}, switching: true }; screen = 'hse'; window.scrollTo(0, 0); render();
  }

  /* ---------- Cierre de guardia ---------- */
  function closeShift() {
    const db = T.effectiveDb(), b = db.balances[me.id];
    const o = document.createElement('div'); o.className = 'overlay';
    o.innerHTML = `<div class="card modal">
      <h3>Cerrar guardia</h3><p class="muted" style="margin-bottom:14px">Cuadre de caja del turno. La oficina confirma el cierre al recibir el dinero y te entrega el comprobante de paz y salvo.</p>
      ${[['usd', 'Dólares'], ['ves', 'Bolívares']].map(([c, l]) => { const st = T.settle(c, b[c] + (c === 'usd' ? b.debtUsd || 0 : b.debtVes || 0)); return `<div class="settle ${st.neg ? 'neg' : ''}"><div><span class="lbl">${l}</span><span class="who">${st.who}</span></div><b class="num">${st.amt}</b></div>`; }).join('')}
      <div style="height:16px"></div>
      <div style="display:flex;gap:10px"><button class="btn btn-outline" style="flex:1" id="cx">Cancelar</button><button class="btn btn-primary" style="flex:1" id="cok">Solicitar cierre</button></div></div>`;
    document.body.appendChild(o);
    o.querySelector('#cx').onclick = () => o.remove();
    o.querySelector('#cok').onclick = async () => {
      o.remove();
      const g = await T.getGPS(db.patio);
      let res; try { res = T.submit({ type: 'cierre', status: 'cerrado', driverId: me.id, unitId: db.shifts[me.id].unitId, ts: Date.now(), lat: g.lat, lng: g.lng, gpsSim: g.sim }); } catch (e) { return; }
      showSuccess(res, 'Cierre solicitado', null, null, 'Pasa por la oficina a entregar tu saldo. Cuando lo reciban, liquidan tu guardia.');
    };
  }

  function showSuccess(res, title, after, cur, note) {
    top();
    const q = res === 'queued';
    screen = 'success';
    $('#view').innerHTML = `<div class="card success">
      <div class="big ${q ? 'warn' : ''}">${ic(q ? 'cloud' : 'check', 38)}</div>
      <div class="m-title">${title}</div>
      <p class="muted">${q ? 'Sin señal: quedó guardado en el teléfono con fecha, hora y GPS. Se enviará solo al recuperar la conexión.' : 'Enviado. La oficina ya lo ve en el panel.'}</p>
      ${note ? `<p>${esc(note)}</p>` : ''}
      ${after != null ? (after < -0.004 ? `<p>La empresa te debe: <b>${T.fmtMoney(cur, -after)}</b></p>` : `<p>Saldo restante: <b>${T.fmtMoney(cur, after)}</b></p>`) : ''}
      <button class="btn btn-primary btn-block" id="okgo">Volver al inicio</button></div>`;
    $('#okgo').onclick = () => { screen = 'home'; render(); };
    window.scrollTo(0, 0);
  }

  /* ---------- Eventos delegados ---------- */
  $('#view').addEventListener('click', async e => {
    const t = e.target.closest('[data-seen],[data-go],[data-k],[data-photo],[data-cat],[data-gps],[data-a],[data-close],[data-logout],[data-unit],[data-switch],[data-hseback],[data-est]');
    if (!t) return;
    if (t.dataset.go) { screen = t.dataset.go; if (screen === 'fuel') F = null; if (screen === 'exp') E = null; return render(); }
    if (t.dataset.seen) { markSeen(); return render(); }
    if (t.dataset.close) { const sh = T.effectiveDb().shifts[me.id]; return sh && sh.unitId ? startEntrega('cierre') : closeShift(); }
    if (t.dataset.logout) return logout();
    if (t.dataset.unit) { Hs.unitId = t.dataset.unit; Hs.step = 'check'; Hs.ans = {}; Hs.obs = {}; window.scrollTo(0, 0); return render(); }
    if (t.dataset.switch) { const sh = T.effectiveDb().shifts[me.id]; if (sh && sh.unitId) return startEntrega('switch'); Hs = { step: 'unit', unitId: null, ans: {}, obs: {}, switching: true }; screen = 'hse'; window.scrollTo(0, 0); return render(); }
    if (t.dataset.est) { D.estado = t.dataset.est; return render(); }
    if (t.dataset.hseback) { if (t.dataset.hseback === 'home') { Hs = null; screen = 'home'; } else { Hs.step = 'unit'; } window.scrollTo(0, 0); return render(); }
    if (t.dataset.k) { const S = screen === 'fuel' ? F : E; S[t.dataset.k] = t.dataset.v; if (t.dataset.k === 'currency') S.method = METHODS[S.currency][0][0]; if (screen === 'fuel' && t.dataset.k === 'dispatch') delete F.photos.surtidor; return render(); }
    if (t.dataset.cat) { E.category = t.dataset.cat; return render(); }
    if (t.dataset.photo) return takePhoto(t.dataset.photo);
    if (t.dataset.gps) {
      T.setRealGPS(t.dataset.gps === '1');
      if (t.dataset.gps === '1') { const g = await T.getGPS({ lat: 9.43, lng: -64.46 }); T.toast(g.sim ? 'No se obtuvo permiso de ubicación: se usará la simulada.' : `GPS real activo (±${g.acc} m)`, g.sim ? 'err' : 'ok'); if (g.sim) T.setRealGPS(false); }
      return render();
    }
    if (t.dataset.a) {
      Hs.ans[t.dataset.a] = t.dataset.v;
      const card = t.closest('.check-item');
      card.querySelectorAll('[data-a]').forEach(b => b.classList.toggle('on', b.dataset.v === t.dataset.v));
      card.classList.toggle('is-ok', t.dataset.v === 'ok'); card.classList.toggle('is-bad', t.dataset.v === 'falla');
      card.querySelector('textarea').classList.toggle('hidden', t.dataset.v !== 'falla');
    }
  });
  $('#view').addEventListener('input', e => {
    const id = e.target.id;
    if (screen === 'fuel' && F) {
      if (id === 'fa') F.amount = e.target.value;
      if (id === 'fr') F.reading = e.target.value;
      if (id === 'fl') F.liters = e.target.value;
      if (id === 'fi') { F.invoice = e.target.value; return; }
      showFuelAlert(T.effectiveDb());
    }
    if (screen === 'exp' && E) {
      if (id === 'ea') { E.amount = e.target.value; expHint(T.effectiveDb()); }
      if (id === 'er') E.reason = e.target.value;
      if (id === 'ei') E.invoice = e.target.value;
    }
    if (screen === 'hse' && Hs && e.target.dataset.o) Hs.obs[e.target.dataset.o] = e.target.value;
    if (screen === 'entrega' && D) {
      if (id === 'dr') { D.reading = e.target.value; entregaAlert(T.effectiveDb()); }
      if (id === 'dobs') D.obs = e.target.value;
    }
  });

  /* ---------- Tiempo real / red ---------- */
  window.addEventListener('storage', e => {
    if (!me || (e.key !== T.KEY && e.key !== T.QKEY && e.key !== 'tmg_net_off')) return;
    const db = T.effectiveDb(), tot = balTotal(db);
    if (lastTotal != null && tot > lastTotal + 0.001) T.toast('La oficina recargó tu saldo', 'ok');
    lastTotal = tot;
    if (screen === 'home' || screen === 'hist') render(); else top();
  });
  window.addEventListener('online', () => { doSync(); render(); });
  window.addEventListener('offline', () => top());
  setInterval(() => { if (me && T.getQueue().length && T.isOnline()) { doSync(); if (screen === 'home' || screen === 'hist') render(); else top(); } }, 5000);

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });

  if (isMobile()) T.setRealGPS(true);
  checkClock(); setInterval(checkClock, 5 * 60e3); window.addEventListener('online', checkClock);
  me = loadMe();
  if (me) doSync();
  render();
})();
