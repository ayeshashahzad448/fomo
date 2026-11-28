// Demo behaviour on top of the design screens: choices, unread dots, calendar chat,
// adding your own event, new-badge pop, album images and the album grid.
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

  // ---------- new badge ----------
  function badgePop(host, title, text) {
    const veil = make('div', 'position:absolute;inset:0;z-index:40;background:rgba(20,18,40,.55);display:flex;align-items:center;justify-content:center');
    veil.setAttribute('role', 'dialog'); veil.setAttribute('aria-label', 'New badge');
    const card = make('div', "position:relative;width:290px;border-radius:32px;padding:30px 22px 20px;background:#fff;color:#26233F;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px;font-family:'DM Sans',sans-serif");
    const medal = make('div', 'width:120px;height:120px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#FFF3C4,#E9B949);border:7px solid #FBE7A6;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font-size:56px;color:#fff', '★');
    const close = make('button', "margin-top:10px;width:100%;height:50px;border:0;border-radius:99px;background:#3B3764;color:#fff;font:600 16px 'DM Sans',sans-serif;cursor:pointer", 'Yay!');
    close.type = 'button'; close.onclick = () => veil.remove();
    card.append(medal, make('div', 'margin-top:8px;font:600 13px "DM Sans",sans-serif;color:#6C63B5', 'NEW BADGE'),
      make('div', 'font:700 26px Urbanist,sans-serif', title), make('div', 'font-size:14px;color:#55526B', text), close);
    veil.appendChild(card);
    (host.firstElementChild || host).appendChild(veil);
    if (!card.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    card.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
    medal.animate([{ transform: 'scale(0) rotate(-200deg)' }, { transform: 'scale(1.25) rotate(15deg)', offset: 0.7 }, { transform: 'scale(1) rotate(0)' }], { duration: 800, delay: 150, fill: 'backwards', easing: 'ease-out' });
    for (let i = 0; i < 22; i++) {
      const bit = make('span', `position:absolute;left:141px;top:84px;width:9px;height:9px;border-radius:${i % 2 ? '50%' : '2px'};background:${['#DE9C89', '#A9B866', '#6C63B5', '#CAD8EF'][i % 4]}`);
      card.appendChild(bit);
      const angle = (i / 22) * Math.PI * 2, far = 100 + (i % 3) * 35;
      bit.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(angle) * far}px,${Math.sin(angle) * far + 40}px) rotate(300deg)`, opacity: 0 }], { duration: 1100, delay: 350, fill: 'both', easing: 'ease-out' }).onfinish = () => bit.remove();
    }
  }

  // ---------- albums ----------
  const POOL = ['images/ballroom.jpg', 'images/crowd-hall.jpg', 'images/room.jpg', 'images/capture.jpg'];
  const offset = Math.floor(Math.random() * POOL.length);
  const poolImage = (i) => POOL[(i + offset) % POOL.length];

  function albums(host, ctx) {
    const s = ctx.logic.state;
    const grid = s.level !== 'm';
    $$(host, '.deal').forEach((tile, i) => {
      const middle = tile.children[1];
      if (middle && middle.firstElementChild?.dataset.fm !== 'cover') {
        const img = fullImage(poolImage(i + (s.level === 'm' ? 1 : s.level === 'd' ? 2 : 0)));
        img.alt = 'Event photo'; img.dataset.fm = 'cover';
        middle.replaceChildren(img);
      }
      tile.dataset.i = i;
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
    if (name === 'Welcome') ['readNotif', 'readChats', 'badges', 'interests', 'uni', 'albumPick'].forEach((k) => store.set(k, null));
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
        if (ev.target.closest('button')?.textContent.trim() === 'I’m here') {
          setTimeout(() => badgePop(host, 'First walk-in', 'You turned up. That’s the hard part.'), 150);
        }
      }, true);
    }
    if (name === 'Saved' && !(store.get('badges', null) || []).includes('photo')) {
      store.set('badges', ['photo']);
      setTimeout(() => { if (host.isConnected) badgePop(host, 'Photo cards', 'You made your first memory card.'); }, 600);
    }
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
        else { store.set('albumPick', tile.querySelector('img')?.getAttribute('src')); FOMO.go('Card'); }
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
