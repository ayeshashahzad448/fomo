// Demo behaviour on top of the design screens: choices, unread dots, calendar chat,
// adding your own event, new badges, album images and the album grid.
(() => {
  const { store } = FOMO;
  const $ = (r, s) => r.querySelector(s);
  const $$ = (r, s) => [...r.querySelectorAll(s)];
  const here = () => location.hash.slice(2) || 'Welcome';
  const make = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };

  function pickImage(done) {
    const input = document.getElementById('photo-input');
    input.removeAttribute('capture');
    input.value = '';
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        done(c.toDataURL('image/jpeg', 0.8));
      };
      img.src = URL.createObjectURL(file);
    };
    input.click();
  }
  const fullImage = (src) => { const i = make('img', 'width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block'); i.src = src; i.alt = 'Your photo'; return i; };

  // ---------- unread dots ----------
  const UNREAD = ['Design After Hours · 3', 'Sara Ahmed'];
  const readChats = () => store.get('readChats', []);
  const markChat = (name) => store.set('readChats', [...new Set([...readChats(), name])]);
  const chatsUnread = () => UNREAD.some((n) => !readChats().includes(n));

  function dots(host) {
    $$(host, 'a[aria-label="Notifications"]').forEach((a) => {
      const dot = a.querySelector(':scope > span');
      if (dot) dot.style.display = store.get('readNotif', false) ? 'none' : '';
    });
    $$(host, 'a[aria-label="Chat"]').forEach((a) => {
      let dot = a.querySelector(':scope > .fm-dot');
      if (!chatsUnread()) { dot?.remove(); return; }
      if (!dot) {
        dot = make('span', 'position:absolute;top:9px;right:9px;width:9px;height:9px;border-radius:50%;background:#DE9C89');
        dot.className = 'fm-dot';
        a.appendChild(dot);
      }
    });
  }

  function chatRows(host) {
    $$(host, 'a[href^="Chat"]').forEach((row) => {
      const name = row.querySelector('b')?.textContent;
      if (!name || !(UNREAD.includes(name)) || !readChats().includes(name)) return;
      const count = $$(row, 'span').find((s) => /^\d+$/.test(s.textContent.trim()) && !s.children.length);
      if (count) count.style.display = 'none';
    });
  }

  // ---------- badges ----------
  const WHY = {
    Bronze: 'You went to your first event.',
    Silver: 'You went to 5 events.',
    Regular: 'You went to events 3 weeks running.',
    'First walk-in': 'You checked in with your group for the first time.',
    'Walk-ins': 'You walked in with a group 3 times.',
    'Photo cards': 'You made a photo card to remember an event.',
    Gold: 'Go to 3 more events to unlock this.',
    Platinum: 'Go to 18 more events to unlock this.',
    'New people': 'Meet new people at events to unlock this.',
  };
  const fresh = () => store.get('newBadges', []);

  // A badge is only "new" the first time it is earned.
  function earn(name) {
    const had = store.get('badges', []) || [];
    if (had.includes(name)) return;
    store.set('badges', [...had, name]);
    store.set('newBadges', [...(fresh() || []), name]);
  }

  function badgeDetail(host, tile, name) {
    const night = /Dark/.test(host.dataset.theme || '');
    const locked = /to go|progress/i.test(tile.getAttribute('aria-label'));
    const veil = make('div', 'position:absolute;inset:0;z-index:40;background:rgba(20,18,40,.55);display:flex;align-items:center;justify-content:center');
    veil.setAttribute('role', 'dialog'); veil.setAttribute('aria-label', name + ' badge');
    const card = make('div', `width:290px;border-radius:32px;padding:30px 22px 20px;background:${night ? '#1B1B1F' : '#fff'};color:${night ? '#F1F0F7' : '#26233F'};text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px;font-family:'DM Sans',sans-serif`);
    const art = tile.querySelector('svg').cloneNode(true);
    art.setAttribute('width', '130'); art.setAttribute('height', '130');
    const date = tile.getAttribute('aria-label').split(', ')[1];
    const close = make('button', `margin-top:10px;width:100%;height:50px;border:0;border-radius:99px;background:${night ? '#6C63B5' : '#3B3764'};color:#fff;font:600 16px 'DM Sans',sans-serif;cursor:pointer`, 'Close');
    close.type = 'button'; close.onclick = () => veil.remove();
    veil.onclick = (ev) => { if (ev.target === veil) veil.remove(); };
    card.append(art, make('div', 'font:700 26px Urbanist,sans-serif', name),
      make('div', 'font:600 13px "DM Sans",sans-serif;color:#8B83D0', locked ? 'Not yet unlocked' : `Earned ${date}`),
      make('div', 'font-size:15px;line-height:22px', WHY[name] || ''), close);
    veil.appendChild(card);
    (host.firstElementChild || host).appendChild(veil);
    if (card.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      card.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1.05)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
    }
  }

  function badges(host) {
    $$(host, '[role="img"][aria-label*=" badge, "]').forEach((tile) => {
      const name = tile.getAttribute('aria-label').split(' badge, ')[0];
      tile.setAttribute('role', 'button'); tile.tabIndex = 0;
      tile.style.cursor = 'pointer'; tile.style.position = 'relative';
      let shake = null, tag = null;
      if ((fresh() || []).includes(name)) {
        const today = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(new Date());
        tile.setAttribute('aria-label', `${name} badge, ${today}`);
        if (tile.lastElementChild) tile.lastElementChild.textContent = today.toLowerCase();
        tag = make('span', "position:absolute;top:-4px;right:2px;border-radius:99px;padding:2px 7px;background:#DE9C89;color:#1F1D36;font:700 10px 'DM Sans',sans-serif", 'NEW');
        tile.appendChild(tag);
        if (tile.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          shake = tile.animate([
            { transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-11deg) scale(1.08)', offset: 0.08 },
            { transform: 'rotate(10deg) scale(1.08)', offset: 0.18 }, { transform: 'rotate(-8deg) scale(1.06)', offset: 0.28 },
            { transform: 'rotate(6deg) scale(1.04)', offset: 0.38 }, { transform: 'rotate(0) scale(1)', offset: 0.48 },
            { transform: 'rotate(0) scale(1)' },
          ], { duration: 1500, iterations: Infinity });
        }
      }
      tile.addEventListener('click', () => {
        shake?.cancel(); tag?.remove();
        store.set('newBadges', (fresh() || []).filter((n) => n !== name));
        badgeDetail(host, tile, name);
      });
    });
  }

  // ---------- albums ----------
  const POOL = ['images/ballroom.jpg', 'images/crowd-hall.jpg', 'images/room.jpg', 'images/capture.jpg'];
  const offset = Math.floor(Math.random() * POOL.length);
  const poolImage = (i) => POOL[(i + offset) % POOL.length];

  // Cards you saved on 28 November 2026 belong in that day's album.
  const londonDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(iso));
  const todaysCards = () => (store.get('cards', []) || []).filter((c) => londonDay(c.date) === '2026-11-28');

  function showMine(tile, card, count) {
    const img = tile.children[1]?.querySelector('img');
    if (img && img.getAttribute('src') !== card.photo) img.src = card.photo;
    tile.dataset.mine = 'yes';
    const label = tile.firstElementChild?.children[1];
    if (label && count) label.textContent = `${count} photo${count === 1 ? '' : 's'}`;
  }

  function albums(host, ctx) {
    const s = ctx.logic.state;
    const grid = s.level !== 'm';
    $$(host, '.deal').forEach((tile, i) => {
      const middle = tile.children[1];
      if (middle && (middle.firstElementChild?.dataset.fm !== 'cover' || tile.dataset.mine)) {
        const img = fullImage(poolImage(i + (s.level === 'm' ? 1 : s.level === 'd' ? 2 : 0)));
        img.alt = 'Event photo'; img.dataset.fm = 'cover';
        middle.replaceChildren(img);
      }
      tile.dataset.i = i;
      delete tile.dataset.mine;
      const today = todaysCards();
      const isToday = (s.level === 'y' && i === 2) || (s.y === 2 && ((s.level === 'm' && i === 3) || (s.level === 'd' && s.m === 3 && i === 3)));
      if (today.length && isToday) showMine(tile, today[0], s.level === 'd' ? today.length : 0);
      if (!grid) return;
      Object.assign(tile.style, { left: `${18 + (i % 2) * 182}px`, top: `${196 + Math.floor(i / 2) * 226}px`, width: '172px', height: '214px', right: 'auto', bottom: 'auto', padding: '4px 10px 6px', borderRadius: '24px', boxShadow: '0 8px 18px rgba(38,35,63,.16)' });
      const foot = tile.lastElementChild;
      foot.firstElementChild.style.fontSize = '18px';
      if (s.level === 'y') foot.firstElementChild.textContent = `${tile.firstElementChild.firstElementChild.textContent} memories`;
      foot.lastElementChild.style.display = 'none';
      foot.style.height = '32px';
    });
  }

  // ---------- add your own event ----------
  const DEMO = {
    'Event name': 'Sunday Chai Social', Date: 'Sun 29 Nov', Time: '16:00', Location: 'Shoreditch, London',
    About: 'Chai, new faces and an easy chat. Come solo.',
  };
  let cover = null;

  function typeInto(field, text) {
    let n = 0;
    const timer = setInterval(() => {
      field.value = text.slice(0, ++n);
      if (n >= text.length || !field.isConnected) { clearInterval(timer); field.readOnly = false; }
    }, 28);
  }
  const coverButton = (host) => $$(host, 'button').find((b) => /cover photo/i.test(b.textContent));
  function showCover(host) {
    const button = coverButton(host);
    if (!button || !cover) return;
    button.style.backgroundImage = `linear-gradient(rgba(20,18,40,.25),rgba(20,18,40,.25)),url(${cover})`;
    button.style.backgroundSize = 'cover'; button.style.backgroundPosition = 'center';
    button.style.color = '#fff'; button.style.height = '120px'; button.style.flex = 'none';
    button.textContent = 'Cover photo added ✓';
  }

  function addEvent(host) {
    const value = (label) => $(host, `[aria-label="${label}"]`)?.value.trim() || '';
    const title = value('Event name');
    if (!title) { FOMO.toast(host, 'Tap the event name first.'); return false; }
    const type = $(host, 'button[aria-pressed="true"]')?.textContent.trim() || 'Social';
    const date = value('Date'), time = value('Time'), area = value('Location') || 'London';
    const event = {
      id: 'mine-' + Date.now(), mine: true, title, type, tags: [type], area,
      whenText: [date, time].filter(Boolean).join(' ') || 'Date to be confirmed',
      about: value('About'), lat: 51.5255 + (FOMO.mine().length * 0.004), lng: -0.0786, image: cover,
    };
    if (!store.set('mine', [event, ...FOMO.mine()].slice(0, 3))) { FOMO.toast(host, 'Phone storage is full.'); return false; }
    store.set('selected', event.id);
    cover = null;
    return true;
  }

  function showAdded(host) {
    const e = FOMO.mine()[0];
    if (!e) return;
    const line = $$(host, 'div').find((d) => !d.children.length && d.textContent.startsWith('Sunday Chai Social ·'));
    if (line) line.textContent = `${e.title} · ${e.whenText} · ${e.area}`;
    const pin = $(host, 'a[aria-label^="Your new event"]');
    if (!pin) return;
    pin.setAttribute('aria-label', 'Your new event: ' + e.title);
    $$(pin, 'textPath').forEach((t) => { t.textContent = e.type; });
    const placeholder = $$(pin, 'svg > g')[0];
    if (e.image && placeholder) {
      const img = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      Object.entries({ href: e.image, x: 18, y: 32, width: 94, height: 79, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#c-new)' }).forEach(([k, v]) => img.setAttribute(k, v));
      placeholder.replaceWith(img);
    }
  }

  // ---------- profile and onboarding choices ----------
  const pressed = (host) => [...new Set($$(host, 'button[aria-pressed="true"]').map((b) => b.textContent.trim()))];

  function profileChoices(host) {
    const avatar = store.get('avatar', null);
    if (avatar) {
      const face = $(host, 'img[alt="Amira"]') || $$(host, 'span').find((s) => !s.children.length && /^[A-Z]{1,2}$/.test(s.textContent) && s.style.fontSize === '30px');
      if (face && face.tagName === 'IMG') face.src = avatar;
      else if (face) { face.textContent = ''; face.appendChild(fullImage(avatar)); }
    }
    const uni = $$(host, 'span').find((s) => s.textContent === 'University of Leeds');
    const chosenUni = store.get('uni', null);
    if (uni) { if (chosenUni) uni.textContent = chosenUni; else uni.remove(); }
    const heading = $$(host, 'div').find((d) => !d.children.length && d.textContent === 'Into');
    const row = heading?.nextElementSibling;
    if (!row?.firstElementChild) return;
    const model = row.firstElementChild;
    const picks = store.get('interests', []).slice(0, 6);
    row.style.flexWrap = 'wrap';
    row.replaceChildren(...(picks.length ? picks : ['Nothing picked yet']).map((p) => { const c = model.cloneNode(); c.textContent = p; return c; }));
  }

  // ---------- wiring ----------
  const base = { patch: FOMO.patch, mount: FOMO.mount, intercept: FOMO.intercept };

  FOMO.patch = (name, host, ctx) => {
    base.patch(name, host, ctx);
    dots(host);
    if (name === 'Chats') chatRows(host);
    if (name === 'Cards' || name === 'Month') albums(host, ctx);
    if (name === 'Card') {
      const pick = store.get('albumPick', null);
      if (pick) $$(host, 'img[alt="Event photo"], img[data-fm="photo"]').forEach((i) => { i.src = pick; });
    }
    if (name === 'Profile') profileChoices(host);
    if (name === 'AddEvent') showCover(host);
    if (name === 'EventAdded') showAdded(host);
    if (name === 'OnboardAbout') {
      const avatar = store.get('avatar', null);
      const add = $(host, 'button[aria-label="Add photo"]');
      if (avatar && add) { add.style.padding = '0'; add.style.overflow = 'hidden'; add.replaceChildren(fullImage(avatar)); }
    }
  };

  FOMO.mount = (name, host, ctx) => {
    // A fresh sign-up starts the demo again: nothing chosen, everything unread.
    if (name === 'Welcome') ['readNotif', 'readChats', 'badges', 'newBadges', 'interests', 'uni', 'albumPick'].forEach((k) => store.set(k, null));
    if (name === 'Notifications') store.set('readNotif', true);
    if (name === 'ChatThread') markChat('Design After Hours · 3');
    base.mount(name, host, ctx);
    dots(host);

    if (name === 'Chats') {
      host.addEventListener('click', (ev) => { const n = ev.target.closest('a')?.querySelector('b')?.textContent; if (n) markChat(n); }, true);
    }
    if (name === 'Notifications') {
      const dot = $(host, 'a[aria-label="Notifications"] > span');
      if (dot) dot.style.display = 'none';
    }
    if (name === 'OnboardAbout' || name === 'OnboardInterests') {
      host.addEventListener('click', (ev) => {
        const add = ev.target.closest('button[aria-label="Add photo"]');
        if (add) {
          ev.stopPropagation();
          pickImage((src) => { store.set('avatar', src); add.style.padding = '0'; add.style.overflow = 'hidden'; add.replaceChildren(fullImage(src)); });
          return;
        }
        setTimeout(() => {
          if (name === 'OnboardInterests') store.set('interests', pressed(host));
          else store.set('uni', pressed(host).find((p) => ['Leeds', 'UCL', 'King’s', 'Manchester'].includes(p)) || null);
        });
      }, true);
    }
    if (name === 'ChatThread') {
      host.addEventListener('click', (ev) => {
        if (ev.target.closest('button')?.textContent.trim() === 'I’m here') earn('First walk-in');
      }, true);
    }
    if (name === 'Saved') earn('Photo cards');
    if (name === 'Badges') { host.dataset.theme = ctx.theme; badges(host); }
    if (name === 'Calendar' || name === 'CalendarMonth') {
      // The whole card for a group you are already in opens its chat.
      host.addEventListener('click', (ev) => {
        const chat = $(host, 'a[href^="ChatThread"]');
        let card = chat;
        while (card && !card.querySelector?.('a[href^="Details"]')) card = card.parentElement;
        if (card && card.contains(ev.target) && !ev.target.closest('a[href^="ChatThread"]')) {
          ev.preventDefault(); ev.stopPropagation(); FOMO.go('ChatThread');
        }
      }, true);
    }
    if (name === 'Settings') {
      // Highlight the appearance that is actually selected.
      const picked = store.get('theme', 'system') || 'system';
      const night = ctx.theme === 'Dark';
      $$(host, 'a').filter((a) => ['Light', 'Dark', 'System'].includes(a.textContent.trim())).forEach((a) => {
        const on = a.textContent.trim().toLowerCase() === picked;
        a.style.background = on ? (night ? '#6C63B5' : '#3B3764') : 'transparent';
        a.style.color = on ? '#fff' : (night ? '#F1F0F7' : '#26233F');
      });
    }
    if (name === 'AddEvent') {
      cover = null;
      $$(host, 'input, textarea').forEach((field) => {
        const label = field.getAttribute('aria-label');
        field.value = '';
        if (!DEMO[label]) return;
        field.readOnly = true;
        field.addEventListener('click', () => { if (!field.value && field.readOnly) typeInto(field, DEMO[label]); });
      });
      host.addEventListener('click', (ev) => {
        if (ev.target.closest('button') !== coverButton(host) && !/Cover photo added/.test(ev.target.closest('button')?.textContent || '')) return;
        ev.stopPropagation();
        pickImage((src) => { cover = src; showCover(host); });
      }, true);
    }
    if (name === 'Cards' || name === 'Month') {
      host.addEventListener('click', (ev) => {
        const tile = ev.target.closest('.deal');
        const level = ctx.logic.state.level;
        if (!tile || level === 'm') return;
        ev.preventDefault(); ev.stopPropagation();
        if (level === 'y') ctx.logic.setState({ y: Number(tile.dataset.i), level: 'm' });
        else { store.set('albumPick', tile.dataset.mine ? null : tile.querySelector('img')?.getAttribute('src')); FOMO.go('Card'); }
      }, true);
    }
  };

  FOMO.intercept = (link, target) => {
    const host = document.querySelector('x-screen');
    if (here() === 'AddEvent' && target === 'EventAdded') return !addEvent(host);
    if (here() === 'EventAdded' && target === 'Details' && FOMO.mine()[0]) {
      store.set('open', FOMO.mine()[0].id);
      FOMO.go('NavB');
      return true;
    }
    if (here() === 'Capture' && target === 'Saved') store.set('albumPick', null);
    return base.intercept(link, target);
  };
})();
