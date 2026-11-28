// Tiny renderer for the fomo design screens: {{values}}, sc-if, sc-for, events and links.
(() => {
  const stage = document.getElementById('stage');
  const css = document.getElementById('screen-css');
  const cache = {};
  // Appearance: the phone's setting unless Light or Dark was picked in Settings.
  const system = matchMedia('(prefers-color-scheme: dark)');
  const choice = () => FOMO.store.get('theme', 'system') || 'system';
  const resolve = () => (choice() === 'dark' || (choice() === 'system' && system.matches) ? 'Dark' : '');
  let theme = resolve();
  let current = null;

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(patch) { Object.assign(this.state, patch); if (current && current.logic === this) current.render(); }
  }

  const get = (scope, path) => path.trim().split('.').reduce((v, k) =>
    k === 'true' ? true : k === 'false' ? false : v == null ? v : v[k], scope);
  const fill = (text, scope) => text.replace(/\{\{([^}]*)\}\}/g, (_, p) => get(scope, p) ?? '');
  const braces = (v) => v.slice(2, -2);

  let ids = 0;
  function build(node, scope, out) {
    if (node.nodeType === 3) { out.appendChild(document.createTextNode(fill(node.nodeValue, scope))); return; }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    if (tag === 'sc-if') { if (get(scope, braces(node.getAttribute('value')))) node.childNodes.forEach((k) => build(k, scope, out)); return; }
    if (tag === 'sc-for') {
      (get(scope, braces(node.getAttribute('list'))) || []).forEach((item) =>
        node.childNodes.forEach((k) => build(k, { ...scope, [node.getAttribute('as')]: item }, out)));
      return;
    }
    node._id = node._id || ++ids;
    const el = document.createElementNS(node.namespaceURI, node.localName);
    el._key = node._id;
    el._on = {};
    for (const a of node.attributes) {
      if (a.name.startsWith('on')) {
        const m = a.value.match(/^\{\{([^}]*)\}\}$/);
        if (m) el._on[a.name === 'onchange' ? 'input' : a.name.slice(2)] = get(scope, m[1]);
        continue;
      }
      el.setAttribute(a.name, fill(a.value, scope));
    }
    node.childNodes.forEach((k) => build(k, scope, el));
    for (const type in el._on) el.addEventListener(type, (e) => e.currentTarget._on[type]?.(e));
    out.appendChild(el);
  }

  // Update in place so animations and typed text survive a re-render.
  function morph(old, next) {
    const pool = [...old.childNodes];
    let ref = old.firstChild;
    for (const n of [...next.childNodes]) {
      const i = pool.findIndex((o) => o && o.nodeType === n.nodeType && (n.nodeType === 3 || o._key === n._key));
      let use = n;
      if (i >= 0) {
        use = pool[i]; pool[i] = null;
        if (n.nodeType === 3) { if (use.nodeValue !== n.nodeValue) use.nodeValue = n.nodeValue; }
        else {
          for (const a of n.attributes) if (use.getAttribute(a.name) !== a.value) use.setAttribute(a.name, a.value);
          use._on = n._on;
          morph(use, n);
        }
      }
      if (use !== ref) old.insertBefore(use, ref); else ref = ref.nextSibling;
    }
    pool.forEach((o) => o && o.remove());
  }

  async function load(name) {
    if (!cache[name]) {
      const res = await fetch('screens/' + name + '.dc.txt');
      if (!res.ok) throw new Error('missing screen ' + name);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const helmet = doc.querySelector('helmet');
      const styles = helmet ? [...helmet.querySelectorAll('style')].map((s) => s.textContent).join('\n') : '';
      helmet?.remove();
      const tpl = document.createElement('template');
      tpl.innerHTML = doc.querySelector('x-dc').innerHTML;
      cache[name] = { styles, tpl, code: doc.querySelector('script[data-dc-script]').textContent };
    }
    return cache[name];
  }

  let wanted = 0;
  async function show() {
    const ticket = ++wanted;
    const base = decodeURIComponent(location.hash.slice(2)) || 'Welcome';
    if (!/^[A-Za-z]+$/.test(base)) { location.hash = '#/Welcome'; return; }
    const screen = FOMO.alias(base);
    let data;
    await FOMO.ready;
    try { data = await load(screen + theme).catch(() => load(screen)); }
    catch { location.hash = '#/NavB'; return; }
    if (ticket !== wanted) return;
    FOMO.leave();
    css.textContent = data.styles;
    const host = document.createElement('x-screen');
    stage.replaceChildren(host);
    const Component = new Function('DCLogic', 'FOMO', data.code + '\nreturn Component')(DCLogic, FOMO);
    const logic = new Component({});
    current = {
      logic,
      render() {
        const frag = document.createDocumentFragment();
        const scope = logic.renderVals();
        data.tpl.content.childNodes.forEach((k) => build(k, scope, frag));
        morph(host, frag);
        FOMO.patch(screen, host, { data, theme, base, logic });
      },
    };
    current.render();
    FOMO.mount(screen, host, { data, theme, base, build, logic });
    document.body.style.background = theme ? '#111113' : '#F6F6FA';
  }

  const go = (name) => { if (location.hash === '#/' + name) show(); else location.hash = '#/' + name; };
  FOMO.go = go;

  stage.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link) return;
    const pick = (decodeURIComponent(location.hash.slice(2)) === 'Settings') && link.textContent.trim().toLowerCase();
    if (['light', 'dark', 'system'].includes(pick)) {
      e.preventDefault();
      FOMO.store.set('theme', pick);
      theme = resolve();
      show();
      return;
    }
    const m = link.getAttribute('href').match(/^([A-Za-z]+)\.dc\.html$/);
    if (!m) return;
    e.preventDefault();
    if (FOMO.intercept(link, m[1].replace(/Dark$/, ''))) return;
    const here = decodeURIComponent(location.hash.slice(2)) || 'Welcome';
    const next = m[1].replace(/Dark$/, '');
    go(next);
  });

  function fit() {
    if (document.activeElement?.matches('input,textarea') && stage.style.transform) return;
    const s = Math.min(innerWidth / 390, innerHeight / 844);
    stage.style.transform = `scale(${s})`;
    stage.style.left = (innerWidth - 390 * s) / 2 + 'px';
    stage.style.top = (innerHeight - 844 * s) / 2 + 'px';
  }
  addEventListener('resize', fit);
  system.addEventListener('change', () => { if (choice() === 'system') { theme = resolve(); show(); } });
  addEventListener('hashchange', show);
  fit();
  show();
})();
