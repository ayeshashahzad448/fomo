// Real features layered on the design screens: live map, events, camera and photo cards.
const FOMO = (() => {
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('fomo.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('fomo.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  };
  const $ = (root, sel) => root.querySelector(sel);
  const $$ = (root, sel) => [...root.querySelectorAll(sel)];
  const MAP_SCREENS = ['NavB'];

  // ---------- events ----------
  let events = store.get('live', null)?.events || [];
  let live = events.length > 0;
  let selected = null;
  let mapRefresh = null;
  let samples = [];
  const mine = () => store.get('mine', []);
  const all = () => [...mine(), ...events];

  const dayLabel = (d) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(d);
  const timeLabel = (d) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(d);
  const shortDay = (d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(d);
  const when = (e) => {
    if (e.whenText) return e.whenText;
    if (!e.start) return 'Date on listing';
    const d = new Date(e.start);
    const day = dayLabel(d) === dayLabel(new Date()) ? 'Today' : dayLabel(d);
    return e.dateOnly ? day : `${day} ${timeLabel(d)}`;
  };
  const samplePhoto = (e) => e.image || 'images/crowd-hall.jpg';

  async function loadSample() {
    const j = await (await fetch('sample-events.json')).json();
    return j.events.map((e) => ({
      id: e.id, title: e.title, type: e.type, start: `${e.day}T${e.time}:00+00:00`, area: e.area,
      lat: e.lat, lng: e.lng, host: e.host, about: e.about, tagline: e.tagline, price: e.price,
      going: e.going, tags: e.tags, image: 'images/' + e.image, sample: true,
    }));
  }

  const ready = (async () => {
    samples = await loadSample().catch(() => []);
    if (!live) events = samples;
    fetch('/.netlify/functions/events').then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j?.events?.length) return;
      events = j.events; live = true; store.set('live', { events });
      mapRefresh?.();
    }).catch(() => {});
  })();

  const eventById = (id) => all().find((e) => e.id === id) || samples.find((e) => e.id === id);
  const currentEvent = () => eventById(selected) || eventById(store.get('selected', '')) || all()[0] ||
    { id: 'none', title: 'London meetup', area: 'London', start: new Date().toISOString() };
  const select = (id) => { selected = id; store.set('selected', id); };

  function searchList() {
    return all().map((e) => ({
      id: e.id, title: e.title, type: e.type, when: `${when(e)} · ${e.area}`,
      tag: e.tags?.[0] || 'London',
      meta: e.mine ? 'Added by you' : e.sample ? `${e.going} going · ${e.price} · Sample data` : `${e.price || 'See listing'} · Live listing`,
      img: samplePhoto(e),
    }));
  }

  // ---------- helpers ----------
  function toast(host, text) {
    const t = document.createElement('div');
    t.className = 'fm-toast'; t.setAttribute('role', 'status'); t.textContent = text;
    (host.firstElementChild || host).appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const setSrc = (img, src) => { if (img && img.getAttribute('src') !== src) img.setAttribute('src', src); };
  const textLeaf = (root, text) => $$(root, '*').find((el) => !el.children.length && el.textContent.trim() === text);

  // ---------- map ----------
  let leaflet = null;
  function pinIcon(template, e, i) {
    const wrap = template.cloneNode(true);
    const svg = wrap.querySelector('svg');
    const tag = e.tags?.[0] || e.type || 'Event';
    const label = tag.length <= 9 ? tag : tag.split(' ')[0].slice(0, 9);
    const path = svg.querySelector('path[id]'), clip = svg.querySelector('clipPath');
    path.id = 'fm-t' + i; clip.id = 'fm-c' + i;
    const image = svg.querySelector('image');
    if (e.image) { image.setAttribute('href', e.image); image.setAttribute('clip-path', `url(#fm-c${i})`); }
    else {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      Object.entries({ x: 18, y: 32, width: 94, height: 79, rx: 25, fill: ['#D9D6F5', '#CAD8EF', '#F3D5CD', '#DFE3B0'][i % 4] }).forEach(([k, v]) => r.setAttribute(k, v));
      image.replaceWith(r);
    }
    svg.querySelectorAll('textPath').forEach((t) => { t.setAttribute('href', '#fm-t' + i); t.textContent = label; });
    return L.divIcon({ className: 'fm-pin', html: wrap.outerHTML, iconSize: [88, 80], iconAnchor: [44, 60] });
  }

  // A little hop and wiggle on the tapped sticker, then open.
  let poking = false;
  function poke(marker, done) {
    const art = marker?.querySelector('svg');
    if (!art?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
    if (poking) return;
    poking = true;
    art.style.transformOrigin = '50% 100%';
    art.animate([
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(3px) scale(1.12, .86)', offset: .15 },
      { transform: 'translateY(-22px) scale(.95, 1.1) rotate(-7deg)', offset: .45 },
      { transform: 'translateY(0) scale(1.14, .88) rotate(5deg)', offset: .72 },
      { transform: 'translateY(-5px) scale(1) rotate(-2deg)', offset: .86 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 460, easing: 'ease-out' });
    setTimeout(() => { poking = false; done(); }, 400);
  }

  // Pull one block (photo card or details sheet) out of the screen template.
  function block(ctx, name) {
    const node = $$(ctx.data.tpl.content, 'sc-if').find((n) => n.getAttribute('value') === `{{ ${name} }}`);
    const out = document.createDocumentFragment();
    node.childNodes.forEach((k) => ctx.build(k, { ox: 195, oy: 500, close() {}, more() {}, back() {} }, out));
    return out.firstElementChild;
  }

  function photoCard(root, ctx, e, origin) {
    closeSheets(root);
    const card = block(ctx, 'card0');
    // The card grows out of the tapped sticker.
    if (origin) card.style.transformOrigin = `${origin.x}px ${origin.y}px`;
    card.classList.add('fm-sheet');
    const open = $(card, 'button[aria-label^="Open"]');
    open.setAttribute('aria-label', 'Open ' + e.title);
    const img = $(open, 'img');
    img.src = samplePhoto(e); img.alt = e.sample || !e.image ? 'Illustrative photo' : 'Event photo';
    img.onerror = () => { img.onerror = null; img.src = 'images/crowd-hall.jpg'; };
    setText($(open, 'b'), e.title);
    setText($(open, 'b + span'), e.tagline || e.host || e.area);
    const body = open.nextElementSibling;
    setText(body.children[0], `${when(e)} · ${e.area}`);
    setText(body.children[1], e.mine ? 'Added by you' : e.sample ? `Sample event · ${e.going} going` : 'Live listing · found with Parallel');
    const chip = [...card.firstElementChild.children].find((c) => c.tagName === 'SPAN');
    setText(chip, e.tags?.[0] || e.type);
    $(card, 'button[aria-label="Close preview"]').onclick = () => closeSheets(root);
    open.onclick = body.querySelector('button').onclick = () => details(root, ctx, e);
    root.appendChild(card);
  }

  function details(root, ctx, e) {
    closeSheets(root);
    const sheet = block(ctx, 'det0');
    sheet.classList.add('fm-sheet');
    sheet.firstElementChild.onclick = () => closeSheets(root);
    const h = $(sheet, 'h1');
    setText(h, e.title);
    const meta = h.nextElementSibling;
    meta.replaceChildren(`${when(e)} · ${e.area}`, document.createElement('br'));
    if (e.mine) meta.append('Added by you');
    else if (e.sample) meta.append(`Hosted by ${e.host} · Source: sample data`);
    else {
      const a = document.createElement('a');
      a.href = e.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = 'View the original listing';
      a.style.cssText = 'font-weight:600;color:#6C63B5';
      meta.append(...(e.host ? [`Hosted by ${e.host} · `] : []), a);
    }
    const chips = meta.nextElementSibling;
    const model = chips.firstElementChild;
    chips.replaceChildren(...(e.tags?.length ? e.tags : [e.type]).slice(0, 3).map((t, i) => {
      const c = model.cloneNode(); c.textContent = t; c.style.background = ['#DFE3B0', '#CAD8EF', '#F3D5CD'][i]; return c;
    }));
    const p = $(sheet, 'p');
    p.textContent = e.about || 'See the original listing for the full description.';
    const row = p.nextElementSibling;
    const photo = row.querySelector('img');
    photo.src = samplePhoto(e); photo.onerror = () => row.remove();
    row.replaceChildren(photo);
    const people = row.nextElementSibling;
    if (!e.sample || e.mine) people.remove();
    else setText(people.lastElementChild, `${e.going} going (sample)`);
    if (!e.image) row.remove();
    const going = $$(sheet, 'a[href]').find((a) => a.textContent.includes('going'));
    going?.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      store.set('going', [...new Set([...store.get('going', []), e.id])]);
      confirmGoing(root, ctx, e);
    });
    root.appendChild(sheet);
  }
  // Confirmation after "I'm going". It never claims a booking: registration happens with the organiser.
  function confirmGoing(root, ctx, e) {
    closeSheets(root);
    const night = ctx.theme === 'Dark';
    const ink = night ? '#F1F0F7' : '#26233F', muted = night ? '#A5A3B5' : '#55526B', link = night ? '#A59DE8' : '#3B3764';
    const el = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };
    const sheet = el('div', `position:absolute;left:10px;right:10px;top:84px;bottom:10px;z-index:9;box-sizing:border-box;border-radius:32px;padding:28px 20px 16px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;overflow:auto;background:${night ? '#1B1B1F' : '#fff'};color:${ink};box-shadow:0 -6px 30px rgba(38,35,63,.22);font-family:'DM Sans',sans-serif`);
    sheet.className = 'fm-sheet flip';
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'You are going');
    const tick = el('div', 'width:84px;height:84px;flex:none;border-radius:50%;background:#DFE3B0;color:#1F1D36;display:flex;align-items:center;justify-content:center;font-size:42px;font-weight:700', '✓');
    const title = el('h1', 'margin:6px 0 0;font:700 28px Urbanist,sans-serif', 'You’re going!');
    const card = el('div', `align-self:stretch;border-radius:22px;padding:16px;background:${night ? '#26262C' : '#F6F6FA'}`);
    card.append(el('div', 'font:700 19px Urbanist,sans-serif', e.title), el('div', `margin-top:4px;font-size:14px;color:${muted}`, `${when(e)} · ${e.area}`));
    const note = el('p', `margin:0;font-size:14px;line-height:21px;color:${muted}`,
      e.mine ? 'This is your own event.' : e.sample ? 'This is a sample event, so no place is booked.' : 'One more step: register on the event page to secure your place.');
    const actions = el('div', 'margin-top:auto;align-self:stretch;display:flex;flex-direction:column;gap:10px');
    const primary = 'height:52px;flex:none;border-radius:99px;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:16px;';
    const solid = primary + `background:${night ? '#6C63B5' : '#3B3764'};color:#fff`;
    const outline = primary + `box-sizing:border-box;border:1px solid ${night ? '#3A3A43' : '#C9C7D6'};color:${ink}`;
    const anchor = (css, text, href) => { const a = el('a', css, text); a.href = href; return a; };
    if (!e.sample && !e.mine) {
      const register = anchor(solid, 'Register on the event page', e.url);
      register.target = '_blank'; register.rel = 'noopener noreferrer';
      actions.append(register);
    }
    actions.append(anchor(e.sample || e.mine ? solid : outline, 'View calendar', 'Calendar.dc.html'));
    const back = el('button', `height:40px;border:0;background:transparent;cursor:pointer;color:${link};font:600 15px 'DM Sans',sans-serif`, 'Back to map');
    back.type = 'button'; back.onclick = () => closeSheets(root);
    actions.append(back);
    sheet.append(tick, title, card, note, actions);
    root.appendChild(sheet);
  }
  const closeSheets = (root) => $$(root, '.fm-sheet').forEach((s) => s.remove());

  function mountMap(host, ctx) {
    const root = host.firstElementChild;
    const pan = [...root.querySelectorAll('div')].find((d) => d._on?.pointerdown);
    if (!pan) return;
    const screen = pan.parentElement;
    const template = pan.querySelector('button.pin span');
    const box = document.createElement('div');
    box.className = 'fm-map';
    pan.replaceWith(box);
    const badge = document.createElement('span');
    badge.className = 'fm-badge';
    screen.appendChild(badge);
    const view = store.get('view', { c: [51.515, -0.105], z: 13 });
    leaflet = L.map(box, { zoomControl: false }).setView(view.c, view.z);
    // OpenStreetMap tiles need no key; CSS softens them (and darkens them in dark mode).
    box.classList.toggle('fm-dark', ctx.theme === 'Dark');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors', maxZoom: 19,
    }).addTo(leaflet);
    const pins = L.layerGroup().addTo(leaflet);
    leaflet.on('moveend', () => store.set('view', { c: [leaflet.getCenter().lat, leaflet.getCenter().lng], z: leaflet.getZoom() }));
    mapRefresh = () => {
      pins.clearLayers();
      all().forEach((e, i) => L.marker([e.lat, e.lng], { icon: pinIcon(template, e, i), title: e.title })
        .on('click', (ev) => {
        select(e.id);
        closeSheets(screen);
        const at = map.latLngToContainerPoint(ev.target.getLatLng());
        poke(ev.target.getElement(), () => { if (leaflet === map) photoCard(screen, ctx, e, { x: at.x - 16, y: at.y - 300 }); });
      }).addTo(pins));
      setText(badge, live ? `${events.length} live events` : 'Sample events');
    };
    const map = leaflet;
    requestAnimationFrame(() => { if (leaflet === map) map.invalidateSize(); });
    ready.then(() => {
      if (leaflet !== map) return;
      mapRefresh();
      const focus = store.get('open', null);
      store.set('open', null);
      const e = focus && eventById(focus);
      if (e) { map.setView([e.lat, e.lng], 15); details(screen, ctx, e); }
    });
  }

  // ---------- camera ----------
  let stream = null, facing = 'environment';
  const stopCamera = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };

  function shrink(source, w, h) {
    const s = Math.min(1, 900 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  }

  function usePhoto(dataUrl) {
    const e = currentEvent();
    const now = new Date();
    pending = { photo: dataUrl, title: e.title, area: e.area, date: now.toISOString(), note: '' };
    store.set('pending', pending);
    stopCamera();
    FOMO.go('Capture');
  }

  function pickFile(useCamera) {
    const input = document.getElementById('photo-input');
    if (useCamera) input.setAttribute('capture', 'environment'); else input.removeAttribute('capture');
    input.value = '';
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => { usePhoto(shrink(img, img.naturalWidth, img.naturalHeight)); URL.revokeObjectURL(img.src); };
      img.src = URL.createObjectURL(file);
    };
    input.click();
  }

  async function startCamera(host) {
    stopCamera();
    const still = $(host, 'img[alt="Event photo"], img[data-viewfinder]');
    const video = $(host, 'video') || document.createElement('video');
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
      if (!host.isConnected) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      video.autoplay = true; video.muted = true; video.playsInline = true;
      video.style.cssText = still ? still.style.cssText : video.style.cssText;
      video.style.objectFit = 'cover';
      video.srcObject = s;
      still?.replaceWith(video);
    } catch { toast(host, 'Camera blocked. Tap the shutter to use your phone camera.'); }
  }

  function mountCamera(host) {
    const chip = $$(host, 'button').find((b) => b.textContent.trim() && !b.getAttribute('aria-label'));
    const label = () => {
      const node = [...chip.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (node) node.nodeValue = currentEvent().title.slice(0, 30);
    };
    ready.then(() => {
      if (!chip) return;
      label();
      chip.addEventListener('click', (ev) => {
        ev.stopImmediatePropagation();
        const list = all();
        const i = list.findIndex((e) => e.id === currentEvent().id);
        select(list[(i + 1) % list.length].id); label();
      }, true);
      chip._on = {};
    });
    const flip = $(host, '[aria-label="Flip camera"]');
    if (flip) { flip._on = {}; flip.addEventListener('click', () => { facing = facing === 'user' ? 'environment' : 'user'; startCamera(host); }); }
    startCamera(host);
  }

  // ---------- cards ----------
  let pending = store.get('pending', null);
  const cards = () => store.get('cards', []);
  const latest = () => cards()[0];

  function fillCard(host, card, name) {
    if (!card) return;
    const d = new Date(card.date);
    $$(host, 'img[alt="Event photo"], img[data-fm="photo"]').forEach((img) => { img.dataset.fm = 'photo'; setSrc(img, card.photo); });
    $$(host, '*').filter((el) => !el.children.length).forEach((el) => {
      const text = el.textContent.trim();
      if (text === 'Design After Hours' && !el.dataset.fm) el.dataset.fm = 'title';
      if (el.dataset.fm === 'title') setText(el, card.title);
      const m = text.match(/^(\d{1,2} Nov)( 2026)? · Shoreditch( · fomo)?$/);
      if (m) el.textContent = `${shortDay(d)}${m[2] ? ' ' + d.getFullYear() : ''} · ${card.area}${m[3] || ''}`;
    });
    $$(host, 'text, textPath').forEach((t) => {
      if (t.children.length) return;
      const v = t.textContent.trim();
      if (v === 'SHOREDITCH') t.textContent = card.area.toUpperCase().slice(0, 12);
      if (/^\d{1,2} NOV$/.test(v)) t.textContent = shortDay(d).toUpperCase();
    });
    if (name === 'Card') {
      const note = $(host, 'h1 ~ p');
      setText(note, card.note || 'I was there.');
    }
    if (name === 'Saved') {
      const p = textLeaf(host, 'Added to your November memories');
      if (p) p.textContent = `Added to your ${new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(d)} memories`;
    }
  }

  async function drawCard(card) {
    const img = new Image();
    img.src = card.photo;
    await img.decode();
    await document.fonts.load('700 64px Caveat').catch(() => {});
    const c = document.createElement('canvas');
    c.width = 900; c.height = 1180;
    const g = c.getContext('2d');
    g.fillStyle = '#FFFEF8'; g.fillRect(0, 0, 900, 1180);
    const s = Math.max(820 / img.width, 880 / img.height);
    const sw = 820 / s, sh = 880 / s;
    g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 40, 40, 820, 880);
    g.fillStyle = '#26233F';
    g.font = '700 64px Caveat, cursive'; g.fillText(card.title, 44, 1000, 812);
    g.font = '400 30px "DM Sans", sans-serif'; g.fillStyle = '#55526B';
    g.fillText(`${shortDay(new Date(card.date))} · ${card.area}`, 44, 1050, 812);
    g.font = '500 40px Caveat, cursive'; g.fillText(card.note || '', 44, 1110, 700);
    g.font = '700 32px Urbanist, sans-serif'; g.fillStyle = '#3B3764'; g.fillText('fomo', 780, 1140);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }

  async function shareCard(host) {
    const card = latest();
    if (!card) { toast(host, 'Take a photo first to make a card.'); return; }
    const file = new File([await drawCard(card)], 'fomo-card.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: card.title }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    toast(host, 'Card downloaded.');
  }

  // ---------- profile ----------
  function fillProfile(host) {
    const name = store.get('name', '');
    if (!name) return;
    const h = textLeaf(host, 'Amira Khan');
    if (!h) return;
    h.textContent = name;
    const avatar = $(host, 'img[alt="Amira"]');
    if (avatar) {
      const initials = document.createElement('span');
      initials.textContent = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
      initials.style.cssText = avatar.style.cssText + ';display:flex;align-items:center;justify-content:center;background:#D9D6F5;color:#1F1D36;font:700 30px Urbanist,sans-serif';
      avatar.replaceWith(initials);
    }
  }

  return {
    store, mine, toast, ready, searchList,
    alias: (name) => (name === 'Preview' || name === 'Details' ? 'NavB' : name),
    leave() { stopCamera(); mapRefresh = null; leaflet?.remove(); leaflet = null; },

    patch(name, host) {
      if (name === 'Capture') fillCard(host, pending, name);
      if (name === 'Saved' || name === 'Card' || name === 'Share') fillCard(host, latest(), name);
      if (name === 'Profile') fillProfile(host);
    },

    mount(name, host, ctx) {
      // Demo sign-in: tapping a field fills it, so nobody types real details. Nothing is sent anywhere.
      if (name === 'Welcome' || name === 'Login') {
        $$(host, 'input').forEach((input) => {
          const isEmail = /email/i.test(input.getAttribute('aria-label') || '');
          input.readOnly = true;
          input.setAttribute('autocomplete', 'off');
          input.addEventListener('click', () => { input.value = isEmail ? 'demo123@gmail.com' : 'demo1234'; });
        });
      }
      if (MAP_SCREENS.includes(name)) mountMap(host, ctx);
      if (name === 'Camera') mountCamera(host);
      if (name === 'OnboardAbout') {
        const input = $(host, 'input[aria-label="Your name"]');
        if (input) { input.value = store.get('name', ''); input.addEventListener('input', () => store.set('name', input.value.trim())); }
      }
      if (name === 'Capture') {
        const note = $(host, 'input[placeholder^="write"]');
        if (note && pending) { note.value = pending.note; note.addEventListener('input', () => { pending.note = note.value.slice(0, 60); store.set('pending', pending); }); }
      }
      if (name === 'Search') ready.then(() => host.addEventListener('input', () => {
        const q = host.querySelector('input').value.toLowerCase();
        $$(host, 'a[href^="Details"]').forEach((a) => { a.style.display = a.textContent.toLowerCase().includes(q) ? '' : 'none'; });
      }));
      if (name === 'Share' || name === 'Card') {
        host.addEventListener('click', (ev) => {
          const label = ev.target.closest('button')?.textContent.trim();
          if (label === 'Copy link') {
            ev.stopPropagation();
            navigator.clipboard?.writeText(location.origin).then(() => toast(host, 'Link copied.'));
            return;
          }
          if (!['Stories', 'WhatsApp', 'LinkedIn', 'More', 'Save image'].includes(label)) return;
          ev.stopPropagation();
          shareCard(host);
        }, true);
      }
    },

    // Links that need to do something real first. Return true to stop normal navigation.
    intercept(link, target) {
      const here = location.hash.slice(2) || 'Welcome';
      const host = document.querySelector('x-screen');
      if (here === 'Camera' && target === 'Capture') {
        if (link.textContent.trim() === 'Upload') { pickFile(false); return true; }
        const video = host.querySelector('video');
        if (stream && video?.videoWidth) usePhoto(shrink(video, video.videoWidth, video.videoHeight));
        else pickFile(true);
        return true;
      }
      if (here === 'Capture' && target === 'Saved') {
        if (!pending) { FOMO.go('Camera'); return true; }
        if (!store.set('cards', [pending, ...cards()].slice(0, 12))) { toast(host, 'Phone storage is full. Card not saved.'); return true; }
        pending = null; store.set('pending', null);
        return false;
      }
      if (target === 'Details') {
        const title = link.querySelector('span span')?.textContent || link.textContent.trim();
        const e = [...all(), ...samples].find((x) => x.title === title) || currentEvent();
        select(e.id); store.set('open', e.id);
        FOMO.go('NavB');
        return true;
      }
      return false;
    },
  };
})();
