(() => {
  const CFG = window.APP_CONFIG;
  const main = document.getElementById('main');

  if (!window.supabase) {
    main.innerHTML = '<p class="empty">The booking service did not load. Check your connection and refresh.</p>';
    return;
  }
  const db = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { flowType: 'pkce' } });

  const state = {
    rooms: [], user: null,
    day: Time.split(new Date()).day,
    filters: { q: '', floor: '', building: '', type: '', capacity: 0, equipment: new Set(), accessibility: new Set(), freeNow: false },
    recovering: new URLSearchParams(location.search).has('reset'),
    moreOpen: false,
  };
  let renderId = 0;      // ignores results from a screen the user has left
  let refreshView = null; // re-reads availability without rebuilding forms

  /* ---------- helpers ---------- */
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el = main) => el.querySelector(sel);
  const $$ = (sel, el = main) => [...el.querySelectorAll(sel)];
  const tags = list => list.map(t => `<li>${esc(t)}</li>`).join('');
  const location_ = r => `${esc(r.building)}, ${esc(r.floor)}`;
  const hours = r => ({ open: Time.fromSql(r.open_time), close: Time.fromSql(r.close_time) });
  const roomUrl = r => `${location.origin}${location.pathname}#/room/${r.slug}`;

  let toastTimer;
  function toast(message, bad) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.className = bad ? 'show bad' : 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = ''), 6000);
  }

  function explain(error) {
    if (error.code === '23P01') return 'Someone has just booked part of that time. Choose another slot.';
    if (error.code === '42501') return `Only signed-in @${CFG.emailDomain} accounts can book.`;
    if (/fetch|network/i.test(error.message)) return 'No connection. Check your internet and try again.';
    return error.message;
  }

  function must({ data, error }) {
    if (error) throw error;
    return data;
  }

  /* ---------- data ---------- */
  // busy_slots holds times only, never who booked or why.
  async function busyOn(day) {
    return must(await db.from('busy_slots').select('booking_id,room_id,starts_at,ends_at')
      .lt('starts_at', Time.toDate(day, 1440).toISOString())
      .gt('ends_at', Time.toDate(day, 0).toISOString()));
  }

  async function myIds() {
    if (!state.user) return new Set();
    const rows = must(await db.from('bookings').select('id').gt('ends_at', new Date().toISOString()));
    return new Set(rows.map(r => r.id));
  }

  const toSpan = s => ({ id: s.booking_id, from: Time.split(new Date(s.starts_at)).minute, to: Time.split(new Date(s.ends_at)).minute });

  function roomStatus(room, spans) {
    const now = Time.split(new Date()).minute;
    const { open, close } = hours(room);
    if (now >= close) return { free: false, text: 'Closed for today' };
    if (now < open) return { free: false, text: `Opens at ${Time.label(open)}` };
    const sorted = [...spans].sort((a, b) => a.from - b.from);
    const current = sorted.find(s => s.from <= now && s.to > now);
    if (current) {
      let until = current.to;
      for (const s of sorted) if (s.from <= until && s.to > until) until = s.to;
      return { free: false, text: `In use until ${Time.label(until)}` };
    }
    const next = sorted.find(s => s.from > now);
    return { free: true, text: `Free until ${Time.label(next ? next.from : close)}` };
  }

  function track(room, spans, mine, day, scale) {
    const pos = m => Math.max(0, Math.min(100, ((m - scale.open) / (scale.close - scale.open)) * 100));
    const block = (from, to, cls, title) =>
      `<i class="${cls}" style="left:${pos(from)}%;width:${pos(to) - pos(from)}%" title="${title}"></i>`;
    const { open, close } = hours(room);
    const now = Time.split(new Date());
    let html = '';
    if (open > scale.open) html += block(scale.open, open, 'shut', 'Closed');
    if (close < scale.close) html += block(close, scale.close, 'shut', 'Closed');
    if (day === now.day) html += block(scale.open, now.minute, 'past', 'Earlier today');
    for (const s of spans) {
      const own = mine.has(s.id);
      html += block(s.from, s.to, own ? 'taken own' : 'taken', `${own ? 'Your booking' : 'Booked'} ${Time.label(s.from)} to ${Time.label(s.to)}`);
    }
    const text = spans.length
      ? 'Booked ' + spans.map(s => `${Time.label(s.from)} to ${Time.label(s.to)}`).join(', ')
      : 'No bookings';
    return `<span class="track" role="img" aria-label="${text}">${html}</span>`;
  }

  const dayOptions = () => {
    const today = Time.split(new Date()).day;
    return Array.from({ length: CFG.daysAhead + 1 }, (_, i) => Time.addDays(today, i));
  };

  function dayStrip() {
    return `<div class="days" role="group" aria-label="Choose a day">${dayOptions().map((d, i) =>
      `<button type="button" data-day="${d}" aria-pressed="${d === state.day}">
        <span>${i === 0 ? 'Today' : Time.format(d, { weekday: 'short' })}</span>
        <b>${Time.format(d, { day: 'numeric', month: 'short' })}</b></button>`).join('')}</div>`;
  }

  function bindDays(onChange) {
    $('.days').addEventListener('click', e => {
      const b = e.target.closest('[data-day]');
      if (!b) return;
      state.day = b.dataset.day;
      $$('[data-day]').forEach(x => x.setAttribute('aria-pressed', x === b));
      onChange();
    });
    const picked = $('.days [aria-pressed="true"]');
    if (picked) picked.parentElement.scrollLeft = picked.offsetLeft - picked.parentElement.offsetLeft - 8;
  }

  /* ---------- room directory ---------- */
  function directory(id) {
    const f = state.filters;
    const uniq = fn => [...new Set(state.rooms.flatMap(fn))].sort();
    const select = (name, label, values) => `<label>${label}<select name="${name}">
      <option value="">Any</option>${values.map(v => `<option ${f[name] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
    const checks = (name, legend, values) => `<fieldset><legend>${legend}</legend>${values.map(v =>
      `<label class="chip"><input type="checkbox" name="${name}" value="${esc(v)}" ${f[name].has(v) ? 'checked' : ''}>${esc(v)}</label>`).join('')}</fieldset>`;

    main.innerHTML = `
      <h1>Find a room</h1>
      ${dayStrip()}
      <form class="filters" onsubmit="return false">
        <div class="row">
          <label>Search<input type="search" name="q" value="${esc(f.q)}" placeholder="Room name"></label>
          ${select('type', 'Room type', uniq(r => [r.room_type]))}
          ${select('building', 'Building', uniq(r => [r.building]))}
          ${select('floor', 'Floor', uniq(r => [r.floor]))}
          <label>People<input type="number" name="capacity" min="1" max="100" inputmode="numeric" value="${f.capacity || ''}" placeholder="Any"></label>
        </div>
        <details ${state.moreOpen ? 'open' : ''}><summary>Equipment and accessibility</summary>
          ${checks('equipment', 'Equipment', uniq(r => r.equipment))}
          ${checks('accessibility', 'Accessibility', uniq(r => r.accessibility))}
        </details>
        <div class="row end">
          <label class="chip"><input type="checkbox" name="freeNow" ${f.freeNow ? 'checked' : ''}>Free right now</label>
          <button type="button" class="link" id="clear">Clear filters</button>
        </div>
      </form>
      <p class="key"><span><i class="k free"></i>Free</span><span><i class="k taken"></i>Booked</span><span><i class="k own"></i>Yours</span><span><i class="k past"></i>Past or closed</span></p>
      <div id="list" aria-live="polite"><p class="empty">Checking availability…</p></div>`;

    let busy = null, mine = new Set();
    const scale = {
      open: Math.min(...state.rooms.map(r => hours(r).open)),
      close: Math.max(...state.rooms.map(r => hours(r).close)),
    };

    function draw() {
      if (!busy || id !== renderId) return;
      const isToday = state.day === Time.split(new Date()).day;
      const freeBox = $('[name="freeNow"]');
      freeBox.disabled = !isToday;
      const spansFor = r => busy.filter(s => s.room_id === r.id).map(toSpan);
      const shown = state.rooms.filter(r =>
        (!f.q || r.name.toLowerCase().includes(f.q.toLowerCase())) &&
        (!f.type || r.room_type === f.type) &&
        (!f.building || r.building === f.building) &&
        (!f.floor || r.floor === f.floor) &&
        r.capacity >= f.capacity &&
        [...f.equipment].every(e => r.equipment.includes(e)) &&
        [...f.accessibility].every(a => r.accessibility.includes(a)) &&
        (!f.freeNow || !isToday || roomStatus(r, spansFor(r)).free));

      const ticks = [];
      for (let m = Math.ceil(scale.open / 120) * 120; m < scale.close; m += 120)
        ticks.push(`<span style="left:${((m - scale.open) / (scale.close - scale.open)) * 100}%">${Time.label(m)}</span>`);

      $('#list').innerHTML = shown.length ? `
        <p class="count">${shown.length} of ${state.rooms.length} rooms</p>
        <div class="ruler" aria-hidden="true"><div></div><div class="ticks">${ticks.join('')}</div></div>
        <ul class="rooms">${shown.map(r => {
          const spans = spansFor(r);
          const status = isToday ? roomStatus(r, spans) : null;
          return `<li><a href="#/room/${esc(r.slug)}">
            <span class="info"><strong>${esc(r.name)}</strong>
              <span>${location_(r)} · up to ${r.capacity}</span>
              ${status ? `<em class="${status.free ? 'yes' : 'no'}">${status.text}</em>` : ''}</span>
            ${track(r, spans, mine, state.day, scale)}</a></li>`;
        }).join('')}</ul>`
        : '<p class="empty">No rooms match those filters. Remove one or clear them all.</p>';
    }

    async function load() {
      const day = state.day;
      try {
        const [b, m] = await Promise.all([busyOn(day), myIds()]);
        if (day !== state.day || id !== renderId) return;
        busy = b; mine = m; draw();
      } catch (e) {
        if (id === renderId) $('#list').innerHTML = `<p class="empty">Availability did not load. ${esc(explain(e))}</p>`;
      }
    }

    const form = $('.filters');
    form.addEventListener('input', e => {
      const { name, value, checked } = e.target;
      if (name === 'equipment' || name === 'accessibility') f[name][checked ? 'add' : 'delete'](value);
      else if (name === 'freeNow') f.freeNow = checked;
      else f[name] = name === 'capacity' ? Number(value) || 0 : value;
      draw();
    });
    $('details').addEventListener('toggle', e => (state.moreOpen = e.target.open));
    $('#clear').addEventListener('click', () => {
      Object.assign(f, { q: '', floor: '', building: '', type: '', capacity: 0, freeNow: false });
      f.equipment.clear(); f.accessibility.clear();
      route();
    });
    bindDays(() => { busy = null; load(); });
    refreshView = load;
    load();
  }

  /* ---------- room page and booking form ---------- */
  async function roomPage(id, slug, editId) {
    const room = state.rooms.find(r => r.slug === slug);
    if (!room) { main.innerHTML = '<p class="empty">That room does not exist. <a href="#/">See all rooms</a></p>'; return; }

    let editing = null;
    if (editId) {
      if (!state.user) { location.hash = '#/account'; return; }
      editing = must(await db.from('bookings').select('*').eq('id', editId).maybeSingle());
      if (id !== renderId) return;
      if (!editing) { location.hash = '#/bookings'; return; }
    }
    const started = editing && new Date(editing.starts_at) <= new Date();
    const pick = { start: null, length: 30 };
    if (editing) {
      const from = Time.split(new Date(editing.starts_at));
      state.day = from.day;
      pick.start = from.minute;
      pick.length = (new Date(editing.ends_at) - new Date(editing.starts_at)) / 60000;
    } else if (!dayOptions().includes(state.day)) state.day = dayOptions()[0];

    const { open, close } = hours(room);
    main.innerHTML = `
      <p><a href="#/">All rooms</a></p>
      <div class="room">
        <section>
          <h1>${esc(room.name)}</h1>
          <p class="where">${location_(room)}</p>
          <p id="status" class="status" aria-live="polite">Checking…</p>
          ${/^https:\/\//.test(room.image_url || '') ? `<img class="photo" src="${esc(room.image_url)}" alt="${esc(room.name)}">` : ''}
          <p>${esc(room.description)}</p>
          <dl>
            <dt>Capacity</dt><dd>Up to ${room.capacity} people</dd>
            <dt>Hours</dt><dd>${Time.label(open)} to ${Time.label(close)}, max ${Time.duration(room.max_minutes)} per booking</dd>
            ${room.rules ? `<dt>Rules</dt><dd>${esc(room.rules)}</dd>` : ''}
          </dl>
          <ul class="tags">${tags([...room.equipment, ...room.accessibility])}</ul>
          <details class="share"><summary>QR code and share link</summary>
            <div id="qr"></div>
            <p><a href="${esc(roomUrl(room))}">${esc(roomUrl(room))}</a></p>
            <p class="row"><button type="button" id="copy">Copy link</button><button type="button" id="print">Print door sign</button></p>
          </details>
        </section>
        <section class="book">
          <h2>${editing ? 'Change your booking' : 'Book this room'}</h2>
          ${started ? '<p>This booking has started, so only its length and details can change.</p>' : dayStrip()}
          <p class="hint">Choose a start time</p>
          <div id="slots" class="slots" role="group" aria-label="Start time"></div>
          <form id="book">
            <label>Length<select name="length"></select></label>
            <label>People<input type="number" name="attendees" min="1" max="${room.capacity}" value="${editing?.attendees ?? 1}" required inputmode="numeric"></label>
            <label>What is it for? (optional)<input name="purpose" maxlength="200" value="${esc(editing?.purpose)}"></label>
            <p id="summary" class="summary" aria-live="polite"></p>
            <button class="primary" type="submit" disabled>${editing ? 'Save changes' : 'Book room'}</button>
          </form>
        </section>
      </div>`;

    if (window.qrcode) {
      const q = window.qrcode(0, 'M');
      q.addData(roomUrl(room)); q.make();
      $('#qr').innerHTML = q.createSvgTag({ cellSize: 5, margin: 8, scalable: true });
    } else $('#qr').textContent = 'The QR code did not load. Use the link below.';
    $('#copy').onclick = () => navigator.clipboard.writeText(roomUrl(room))
      .then(() => toast('Link copied'), () => toast('Copy the link shown above.', true));
    $('#print').onclick = () => window.print();

    let spans = null;
    const form = $('#book');
    const button = $('button[type="submit"]', form);

    const taken = m => spans.some(s => s.from < m + 30 && s.to > m);
    function available(m) {
      if (taken(m)) return false;
      if (started) return m === pick.start;
      const starts = Time.toDate(state.day, m).getTime();
      if (editing && starts === Date.parse(editing.starts_at)) return true;
      return starts > Date.now() && starts <= Date.now() + CFG.daysAhead * 864e5;
    }
    function maxLength(start) {
      const next = Math.min(close, ...spans.filter(s => s.from >= start).map(s => s.from));
      return Math.min(room.max_minutes, next - start);
    }

    function draw() {
      if (!spans || id !== renderId) return;
      if (pick.start !== null && !available(pick.start) && !(started && !taken(pick.start))) {
        pick.start = null;
      }
      const slots = [];
      for (let m = open; m < close; m += 30) {
        const inPick = pick.start !== null && m >= pick.start && m < pick.start + pick.length;
        const ok = available(m);
        slots.push(`<button type="button" data-m="${m}" class="${taken(m) ? 'taken' : ''} ${inPick ? 'picked' : ''}"
          aria-pressed="${m === pick.start}" ${ok ? '' : 'disabled'}>${Time.label(m)}<span>${taken(m) ? 'Booked' : ''}</span></button>`);
      }
      $('#slots').innerHTML = slots.join('');

      const select = form.elements.namedItem('length');
      const max = pick.start === null ? room.max_minutes : maxLength(pick.start);
      pick.length = Math.max(30, Math.min(pick.length, max));
      select.innerHTML = Array.from({ length: max / 30 }, (_, i) => (i + 1) * 30)
        .map(n => `<option value="${n}" ${n === pick.length ? 'selected' : ''}>${Time.duration(n)}</option>`).join('');

      $('#summary').textContent = pick.start === null ? '' :
        `${Time.format(state.day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${Time.label(pick.start)} to ${Time.label(pick.start + pick.length)}`;
      button.disabled = !!state.user && pick.start === null;
      if (!state.user) button.textContent = 'Sign in to book';
    }

    async function load() {
      const day = state.day;
      try {
        const today = Time.split(new Date()).day;
        const [rows, todayRows] = await Promise.all([busyOn(day), day === today ? null : busyOn(today)]);
        if (day !== state.day || id !== renderId) return;
        const here = list => list.filter(s => s.room_id === room.id).map(toSpan);
        spans = here(rows).filter(s => s.id !== editing?.id);
        const status = roomStatus(room, here(todayRows || rows));
        $('#status').textContent = status.text;
        $('#status').className = 'status ' + (status.free ? 'yes' : 'no');
        draw();
      } catch (e) {
        if (id === renderId) $('#slots').innerHTML = `<p class="empty">Times did not load. ${esc(explain(e))}</p>`;
      }
    }

    $('#slots').addEventListener('click', e => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      pick.start = Number(b.dataset.m);
      draw();
    });
    form.elements.namedItem('length').addEventListener('change', e => { pick.length = Number(e.target.value); draw(); });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!state.user) { sessionStorage.setItem('returnTo', location.hash); location.hash = '#/account'; return; }
      if (pick.start === null) return;
      button.disabled = true;
      const values = {
        starts_at: Time.toDate(state.day, pick.start).toISOString(),
        ends_at: Time.toDate(state.day, pick.start + pick.length).toISOString(),
        attendees: Number(form.elements.attendees.value),
        purpose: form.elements.purpose.value.trim() || null,
      };
      const { data, error } = editing
        ? await db.from('bookings').update(values).eq('id', editing.id).select('id')
        : await db.from('bookings').insert({ ...values, room_id: room.id }).select('id');
      if (error || !data?.length) {
        toast(error ? explain(error) : 'That booking can no longer be changed.', true);
        button.disabled = false;
        load();
        return;
      }
      toast(editing ? 'Changes saved' : `${room.name} booked`);
      location.hash = '#/bookings';
    });

    if (!started) bindDays(() => { spans = null; pick.start = null; load(); });
    refreshView = load;
    load();
  }

  /* ---------- my bookings ---------- */
  async function myBookings(id) {
    if (!state.user) {
      main.innerHTML = '<h1>My bookings</h1><p class="empty"><a href="#/account">Sign in</a> to see and manage your bookings.</p>';
      return;
    }
    async function load() {
      const rows = must(await db.from('bookings').select('*').order('starts_at'));
      if (id !== renderId) return;
      const now = Date.now();
      const upcoming = rows.filter(b => Date.parse(b.ends_at) > now);
      const past = rows.filter(b => Date.parse(b.ends_at) <= now).reverse().slice(0, 10);
      const card = (b, live) => {
        const room = state.rooms.find(r => r.id === b.room_id);
        const from = Time.split(new Date(b.starts_at)), to = Time.split(new Date(b.ends_at));
        return `<li>
          <div><strong>${esc(room?.name)}</strong>
            <span>${Time.format(from.day, { weekday: 'short', day: 'numeric', month: 'short' })}, ${Time.label(from.minute)} to ${Time.label(to.minute)}</span>
            <span>${room ? location_(room) : ''} · ${b.attendees} ${b.attendees === 1 ? 'person' : 'people'}${b.purpose ? ' · ' + esc(b.purpose) : ''}</span></div>
          ${live && room ? `<div class="row"><a class="button" href="#/room/${esc(room.slug)}?edit=${b.id}">Change</a>
            <button type="button" class="danger" data-cancel="${b.id}">Cancel booking</button></div>` : ''}</li>`;
      };
      main.innerHTML = `<h1>My bookings</h1>
        <h2>Upcoming (${upcoming.length} of ${CFG.maxUpcoming})</h2>
        ${upcoming.length ? `<ul class="mine">${upcoming.map(b => card(b, true)).join('')}</ul>` : '<p class="empty">Nothing booked yet. <a href="#/">Find a room</a></p>'}
        ${past.length ? `<h2>Past</h2><ul class="mine old">${past.map(b => card(b, false)).join('')}</ul>` : ''}`;

      $$('[data-cancel]').forEach(btn => btn.addEventListener('click', async () => {
        // Two taps to cancel, so a stray tap does nothing.
        if (!btn.dataset.armed) {
          btn.dataset.armed = '1';
          btn.textContent = 'Tap again to cancel';
          setTimeout(() => { delete btn.dataset.armed; btn.textContent = 'Cancel booking'; }, 4000);
          return;
        }
        btn.disabled = true;
        const { data, error } = await db.from('bookings').delete().eq('id', btn.dataset.cancel).select('id');
        toast(error ? explain(error) : data.length ? 'Booking cancelled' : 'That booking has already ended.', !!error);
        load().catch(e => toast(explain(e), true));
      }));
    }
    main.innerHTML = '<h1>My bookings</h1><p class="empty">Loading…</p>';
    await load();
  }

  /* ---------- account ---------- */
  function account(mode = 'signin') {
    const base = location.origin + location.pathname;
    if (state.user && !state.recovering) {
      main.innerHTML = `<h1>Your account</h1><p>Signed in as <strong>${esc(state.user.email)}</strong></p>
        <button type="button" id="out">Sign out</button>`;
      $('#out').onclick = async () => { await db.auth.signOut(); toast('Signed out'); location.hash = '#/'; };
      return;
    }
    const view = state.recovering && state.user ? 'newpass' : mode;
    const copy = {
      signin: ['Sign in', 'Sign in'],
      signup: ['Create your account', 'Create account'],
      forgot: ['Reset your password', 'Email me a reset link'],
      newpass: ['Choose a new password', 'Save password'],
    }[view];
    main.innerHTML = `<div class="auth"><h1>${copy[0]}</h1>
      <form id="auth">
        ${view !== 'newpass' ? `<label>College email<input type="email" name="email" autocomplete="username" required placeholder="name@${CFG.emailDomain}"></label>` : ''}
        ${view !== 'forgot' ? `<label>Password<input type="password" name="password" required minlength="8" autocomplete="${view === 'signin' ? 'current-password' : 'new-password'}"></label>` : ''}
        <p id="msg" role="alert"></p>
        <button class="primary" type="submit">${copy[1]}</button>
      </form>
      <p class="row">
        ${view === 'signin' ? '<button class="link" data-mode="signup">Create an account</button><button class="link" data-mode="forgot">Forgot password?</button>' : ''}
        ${view === 'signup' || view === 'forgot' ? '<button class="link" data-mode="signin">Back to sign in</button>' : ''}
      </p></div>`;

    $$('[data-mode]').forEach(b => (b.onclick = () => account(b.dataset.mode)));
    $('#auth').addEventListener('submit', async e => {
      e.preventDefault();
      const form = e.target, msg = $('#msg'), button = $('button', form);
      const email = form.elements.email?.value.trim().toLowerCase();
      const password = form.elements.password?.value;
      msg.textContent = '';
      if (view === 'signup' && !email.endsWith('@' + CFG.emailDomain)) {
        msg.textContent = `Use your @${CFG.emailDomain} email address.`;
        return;
      }
      button.disabled = true;
      const { data, error } = await (
        view === 'signin' ? db.auth.signInWithPassword({ email, password }) :
        view === 'signup' ? db.auth.signUp({ email, password, options: { emailRedirectTo: base } }) :
        view === 'forgot' ? db.auth.resetPasswordForEmail(email, { redirectTo: base + '?reset=1' }) :
        db.auth.updateUser({ password }));
      button.disabled = false;
      if (error) { msg.textContent = explain(error); return; }
      if (view === 'signup' && !data.session) msg.textContent = 'Check your college inbox and open the link to finish.';
      else if (view === 'forgot') msg.textContent = 'If that account exists, a reset link is on its way.';
      else {
        if (view === 'newpass') { state.recovering = false; history.replaceState(null, '', base + '#/'); toast('Password saved'); }
        const back = sessionStorage.getItem('returnTo');
        sessionStorage.removeItem('returnTo');
        state.user = data.session?.user || data.user;
        updateNav();
        location.hash = back || '#/';
        if (!back) route();
      }
    });
  }

  /* ---------- routing ---------- */
  function updateNav() {
    document.getElementById('account-link').textContent = state.user ? 'Account' : 'Sign in';
  }

  async function route() {
    const id = ++renderId;
    refreshView = null;
    const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
    const [page, slug] = path.split('/');
    const nav = page === 'bookings' || page === 'account' ? page : 'rooms';
    document.querySelectorAll('[data-nav]').forEach(a =>
      a.dataset.nav === nav ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    try {
      if (state.recovering && state.user) account();
      else if (page === 'room') await roomPage(id, slug, new URLSearchParams(query).get('edit'));
      else if (page === 'bookings') await myBookings(id);
      else if (page === 'account') account();
      else directory(id);
    } catch (e) {
      if (id === renderId) main.innerHTML = `<p class="empty">${esc(explain(e))} <a href="#/">Back to rooms</a></p>`;
    }
  }

  async function start() {
    try {
      const { data } = await db.auth.getSession();
      state.user = data.session?.user ?? null;
      state.rooms = must(await db.from('rooms').select('*').order('id'));
      if (!state.rooms.length) throw new Error('No rooms have been added yet.');
    } catch (e) {
      main.innerHTML = `<p class="empty">Rooms did not load. ${esc(explain(e))}</p>`;
      return;
    }
    updateNav();
    window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });

    db.auth.onAuthStateChange((event, session) => {
      const before = state.user?.id;
      state.user = session?.user ?? null;
      if (event === 'PASSWORD_RECOVERY') state.recovering = true;
      updateNav();
      // Deferred: calling Supabase inside this callback can deadlock.
      if (before !== state.user?.id || event === 'PASSWORD_RECOVERY') setTimeout(route);
    });

    // Live updates, with a timer and tab-focus check in case the socket drops.
    let pending;
    const refresh = () => { clearTimeout(pending); pending = setTimeout(() => refreshView?.(), 250); };
    db.channel('availability')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'busy_slots' }, refresh)
      .subscribe();
    setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', () => document.hidden || refresh());

    route();
  }

  start();
})();
