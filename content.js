// Light Switch: content script.
// Runs at document_start in the top frame of every page.
//
// For a site with a saved mode ('light' or 'dark'):
//   1. Check if the page already matches the mode. If yes, do nothing.
//   2. Try the site's own theme switch (class or data-attribute on <html>/<body>).
//   3. If that does not work, invert the page colors and flip media back.
(() => {
  'use strict';

  const host = location.hostname.replace(/^www\./, '');
  if (!host || window.top !== window) return;

  const MODE_KEY = 'm:' + host;  // chrome.storage.sync  -> 'light' | 'dark'
  const CACHE_KEY = 'c:' + host; // chrome.storage.local -> last method, applied early to avoid a flash
  const FILTER = 'invert(1) hue-rotate(180deg)';
  const MEDIA = 'img,video,canvas,iframe,embed,object';
  // Modal dialogs, popovers and fullscreen elements are drawn in the top layer,
  // outside the filter on <html>, so they need their own.
  const TOP_LAYER = 'dialog:modal,:popover-open,:fullscreen';
  const DARK_THRESHOLD = 0.18;   // relative luminance below this counts as a dark background

  // Class names and attributes that sites often use for their own theme switch.
  const DARK_CLASSES = ['dark', 'dark-mode', 'dark-theme', 'theme-dark', 'darkmode', 'is-dark'];
  const LIGHT_CLASSES = ['light', 'light-mode', 'light-theme', 'theme-light', 'lightmode', 'is-light'];
  const THEME_ATTRS = ['data-theme', 'data-color-mode', 'data-color-scheme', 'data-bs-theme', 'data-mode', 'data-mantine-color-scheme'];
  const WATCHED_ATTRS = ['class', ...THEME_ATTRS];

  let mode = 'original'; // what the user picked for this site
  let method = 'none';   // how the mode is applied: 'none' | 'native' | 'invert'
  let nativeFailed = false;
  let swaps = [];        // undo log for native theme changes
  let swapTimes = [];
  let invertStyle = null;
  let freezeStyle = null;
  let observer = null;
  let observedBody = null;
  let lastSaved = '';

  // ---------- Colors ----------

  let ctx = null;
  function toRGBA(str) {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(str);
    if (m) {
      const a = m[4] === undefined ? 1 : m[5] ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      return { r: +m[1], g: +m[2], b: +m[3], a };
    }
    if (!str || str === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    // oklch(), lab(), color(...) and other modern formats: let a canvas convert them.
    if (!ctx) {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      ctx = c.getContext('2d', { willReadFrequently: true });
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillStyle = str;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  }

  function luminance({ r, g, b }) {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }

  function over(top, base) {
    const a = top.a;
    return {
      r: top.r * a + base.r * (1 - a),
      g: top.g * a + base.g * (1 - a),
      b: top.b * a + base.b * (1 - a),
      a: 1,
    };
  }

  const cssColor = (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

  // The color Chrome paints when no element has a background.
  function canvasColor() {
    const scheme = getComputedStyle(document.documentElement).colorScheme || '';
    const dark = scheme.includes('dark') &&
      (!scheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
    return dark ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
  }

  // The visible background behind an element, found by walking up its ancestors.
  // With minHeight, elements shorter than that (banners, cards, overlays) are skipped,
  // so the result is the page's own background at that point.
  // imageEl is the element whose background image or gradient covers the point, if any.
  function backgroundBehind(el, minHeight = 0) {
    const root = document.documentElement;
    const layers = [];
    let imageEl = null;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (minHeight && n !== root && n !== document.body &&
          n.getBoundingClientRect().height < minHeight) continue;
      const cs = getComputedStyle(n);
      if (!imageEl && cs.backgroundImage && cs.backgroundImage !== 'none') imageEl = n;
      const c = toRGBA(cs.backgroundColor);
      if (c.a > 0.02) layers.push(c);
      if (c.a >= 0.95) break;
    }
    let color = canvasColor();
    for (let i = layers.length - 1; i >= 0; i--) color = over(layers[i], color);
    return { color, imageEl };
  }

  // Samples points across the viewport and votes on the page-level background there.
  // A dark banner at the top of a light page does not count, and neither does
  // whatever part of the page is scrolled into view.
  function pageIsDark() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const docHeight = Math.max(document.documentElement.scrollHeight, h);
    const minHeight = docHeight * 0.6;
    const points = [[0.5, 0.5], [0.5, 0.3], [0.3, 0.5], [0.7, 0.5], [0.5, 0.7], [0.2, 0.2], [0.8, 0.8], [0.5, 0.1]];
    const targets = [];
    if (w > 0 && h > 0) {
      for (const [px, py] of points) {
        const el = document.elementFromPoint(w * px, h * py);
        if (el) targets.push(el);
      }
    }
    if (!targets.length) targets.push(document.body || document.documentElement);

    let dark = 0;
    for (const el of targets) {
      const { color, imageEl } = backgroundBehind(el, minHeight);
      // A background image or gradient hides the real color. Trust its text color instead.
      const isDark = imageEl
        ? luminance(toRGBA(getComputedStyle(imageEl).color)) > 0.4
        : luminance(color) < DARK_THRESHOLD;
      if (isDark) dark++;
    }
    return dark > targets.length / 2;
  }

  function contrast(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Checks text spread through the whole document, not just the viewport, against
  // the background behind it. Setting color-scheme darkens a page with no background
  // of its own, but text the site colored dark stays dark: that is not a usable theme.
  function textReadable() {
    const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const parents = [];
    for (let walked = 0, t = walker.nextNode(); t && walked < 400; t = walker.nextNode(), walked++) {
      const p = t.parentElement;
      if (p && !skip.has(p.tagName) && t.data.trim() && p !== parents[parents.length - 1] &&
          p.getClientRects().length) parents.push(p);
    }
    if (!parents.length) return true;

    const count = Math.min(parents.length, 24);
    let readable = 0;
    for (let i = 0; i < count; i++) {
      const el = parents[Math.floor((i * parents.length) / count)];
      const { color, imageEl } = backgroundBehind(el);
      const text = over(toRGBA(getComputedStyle(el).color), color);
      // Text over an image can't be judged, so it counts as readable.
      if (imageEl || contrast(text, color) >= 3) readable++;
    }
    return readable >= count * 0.75;
  }

  // ---------- Styles ----------

  function attach(el) {
    const root = document.documentElement;
    if (root && !el.isConnected) root.appendChild(el);
  }

  function setInvert(on, bg) {
    if (!on) {
      if (invertStyle) invertStyle.textContent = '';
      return;
    }
    if (!invertStyle) {
      invertStyle = document.createElement('style');
      invertStyle.id = 'light-switch-invert';
    }
    invertStyle.textContent =
      `html{filter:${FILTER}!important;background-color:${bg}!important}` +
      `${MEDIA},svg image{filter:${FILTER}!important}` +
      // :is() ignores selectors the browser doesn't know, so one rule can list them all.
      `:is(${TOP_LAYER}):not(${MEDIA}){filter:${FILTER}!important}` +
      // A fullscreen video or embed is outside the page filter: show it as it is.
      `:is(${MEDIA}):is(${TOP_LAYER}){filter:none!important}`;
    attach(invertStyle);
  }

  // Turn off CSS transitions while measuring, so computed colors are final.
  function freeze(on) {
    if (on) {
      if (!freezeStyle) {
        freezeStyle = document.createElement('style');
        freezeStyle.textContent = '*,*::before,*::after{transition:none!important}';
      }
      attach(freezeStyle);
    } else if (freezeStyle) {
      void document.documentElement.offsetHeight; // commit final values before transitions return
      freezeStyle.remove();
    }
  }

  // ---------- Native theme switch ----------

  // Flips the site's own theme markers toward `target`. Returns true if anything changed.
  function swapMarkers(target) {
    const fromClasses = target === 'light' ? DARK_CLASSES : LIGHT_CLASSES;
    const toClasses = target === 'light' ? LIGHT_CLASSES : DARK_CLASSES;
    const fromWord = target === 'light' ? 'dark' : 'light';
    let changed = false;

    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      fromClasses.forEach((cls, i) => {
        if (!el.classList.contains(cls)) return;
        const add = el.classList.contains(toClasses[i]) ? null : toClasses[i];
        el.classList.remove(cls);
        if (add) el.classList.add(add);
        swaps.push({ type: 'class', el, removed: cls, added: add });
        changed = true;
      });
      for (const attr of THEME_ATTRS) {
        const v = el.getAttribute(attr);
        if (v === null) continue;
        const lv = v.toLowerCase();
        if (lv.includes(fromWord) || lv === 'auto' || lv === 'system') {
          el.setAttribute(attr, target);
          swaps.push({ type: 'attr', el, attr, old: v });
          changed = true;
        }
      }
    }

    // Sites built on color-scheme / light-dark() follow this property.
    const html = document.documentElement;
    if (html && html.style.getPropertyValue('color-scheme') !== target) {
      swaps.push({
        type: 'scheme',
        el: html,
        old: html.style.getPropertyValue('color-scheme'),
        prio: html.style.getPropertyPriority('color-scheme'),
      });
      html.style.setProperty('color-scheme', target, 'important');
      changed = true;
    }
    return changed;
  }

  function undoSwaps() {
    for (let i = swaps.length - 1; i >= 0; i--) {
      const s = swaps[i];
      if (s.type === 'class') {
        if (s.added) s.el.classList.remove(s.added);
        s.el.classList.add(s.removed);
      } else if (s.type === 'attr') {
        s.el.setAttribute(s.attr, s.old);
      } else if (s.type === 'scheme') {
        if (s.old) s.el.style.setProperty('color-scheme', s.old, s.prio);
        else s.el.style.removeProperty('color-scheme');
      }
    }
    swaps = [];
  }

  // ---------- Watching the page ----------

  function observeBody() {
    const body = document.body;
    if (observer && body && body !== observedBody) {
      observer.observe(body, { attributes: true, attributeFilter: WATCHED_ATTRS });
      observedBody = body;
    }
  }

  function startObserver() {
    if (observer || !document.documentElement) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: WATCHED_ATTRS, childList: true });
    observeBody();
  }

  function stopObserver() {
    if (observer) observer.disconnect();
    observer = null;
    observedBody = null;
  }

  function onMutations() {
    if (mode === 'original') return;
    observeBody();
    // Some frameworks remove unknown nodes from <html>. Put the invert style back.
    if (method === 'invert' && invertStyle && invertStyle.textContent) attach(invertStyle);
    // The site set its theme again (for example after hydration). Flip it back.
    if (method === 'native' && swapMarkers(mode)) {
      const now = Date.now();
      swapTimes = swapTimes.filter((t) => now - t < 2000);
      swapTimes.push(now);
      if (swapTimes.length > 20) {
        // The site keeps switching back. Stop fighting it and invert instead.
        nativeFailed = true;
        undoSwaps();
        method = 'none';
        evaluate();
      }
    }
  }

  // ---------- Main logic ----------

  function evaluate() {
    if (!document.documentElement) return;
    if (mode === 'original') {
      undoSwaps();
      setInvert(false);
      method = 'none';
      persist();
      return;
    }
    if (!document.body) return; // runs again at DOMContentLoaded

    const wantDark = mode === 'dark';
    freeze(true);
    setInvert(false); // measure the page's own colors

    // A native switch must also leave the text readable (see textReadable).
    let ok = pageIsDark() === wantDark && (method !== 'native' || textReadable());
    if (!ok && method === 'native') {
      // The native switch stopped working.
      undoSwaps();
      method = 'none';
      nativeFailed = true;
    }
    if (!ok && method !== 'native' && !nativeFailed) {
      if (swapMarkers(mode)) {
        ok = pageIsDark() === wantDark && textReadable();
        if (ok) method = 'native';
        else undoSwaps();
      }
    }

    let bg = null;
    if (!ok) {
      method = 'invert';
      bg = cssColor(backgroundBehind(document.body).color);
      setInvert(true, bg);
    } else if (method !== 'native') {
      method = 'none';
    }
    freeze(false);
    persist(bg);
  }

  function persist(bg) {
    const data = mode === 'original' ? null : { mode, method, bg: bg || null };
    const s = JSON.stringify(data);
    if (s === lastSaved) return;
    lastSaved = s;
    try {
      if (data) chrome.storage.local.set({ [CACHE_KEY]: data }).catch(() => {});
      else chrome.storage.local.remove(CACHE_KEY).catch(() => {});
    } catch { /* extension was reloaded */ }
  }

  function sendBadge() {
    try {
      chrome.runtime.sendMessage({ type: 'badge', mode }).catch(() => {});
    } catch { /* extension was reloaded */ }
  }

  function applyMode(next) {
    if (next === mode) return;
    undoSwaps();
    setInvert(false);
    method = 'none';
    nativeFailed = false;
    swapTimes = [];
    mode = next;
    if (mode === 'original') stopObserver();
    else startObserver();
    evaluate();
    sendBadge();
  }

  async function setMode(next) {
    if (next === 'original') await chrome.storage.sync.remove(MODE_KEY);
    else await chrome.storage.sync.set({ [MODE_KEY]: next });
    applyMode(next);
  }

  const state = () => ({ host, mode, method });
  const NEXT = { original: 'light', light: 'dark', dark: 'original' };

  // Always reply, so a failed save (for example the sync storage limits) reaches the popup.
  function replyAfter(promise, reply) {
    promise.then(
      () => reply(state()),
      (e) => reply({ ...state(), error: String((e && e.message) || e) }),
    );
    return true;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'get') {
      reply(state());
    } else if (msg.type === 'set' && ['original', 'light', 'dark'].includes(msg.mode)) {
      return replyAfter(setMode(msg.mode), reply);
    } else if (msg.type === 'cycle') {
      return replyAfter(setMode(NEXT[mode] || 'original'), reply);
    }
  });

  // Another tab on the same site, or the popup's saved list, changed the mode.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && MODE_KEY in changes) applyMode(changes[MODE_KEY].newValue || 'original');
  });

  function whenRoot(cb) {
    if (document.documentElement) return cb();
    const mo = new MutationObserver(() => {
      if (document.documentElement) {
        mo.disconnect();
        cb();
      }
    });
    mo.observe(document, { childList: true });
  }

  async function init() {
    let saved = {};
    let cache = null;
    try {
      const [s, l] = await Promise.all([
        chrome.storage.sync.get(MODE_KEY),
        chrome.storage.local.get(CACHE_KEY),
      ]);
      saved = s;
      cache = l[CACHE_KEY] || null;
    } catch {
      return;
    }
    lastSaved = JSON.stringify(cache);
    const startMode = saved[MODE_KEY] || 'original';

    whenRoot(() => {
      mode = startMode;
      sendBadge();
      if (mode === 'original') return;

      // Apply last visit's result right away, before the page paints.
      if (cache && cache.mode === mode) {
        if (cache.method === 'invert' && cache.bg) {
          method = 'invert';
          setInvert(true, cache.bg);
        } else if (cache.method === 'native') {
          method = 'native';
          swapMarkers(mode);
        }
      }
      startObserver();

      const run = () => evaluate();
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
      else run();
      window.addEventListener('load', run, { once: true });
      setTimeout(run, 1500); // late CSS or client-side rendering
    });
  }

  // Back/Forward can restore this page from memory without running the script again.
  // Chrome cleared the badge on that navigation, and the mode may have changed meanwhile.
  async function resync() {
    let saved;
    try {
      saved = await chrome.storage.sync.get(MODE_KEY);
    } catch {
      return; // extension was reloaded
    }
    const next = saved[MODE_KEY] || 'original';
    if (next !== mode) {
      applyMode(next); // also sends the badge
    } else {
      sendBadge();
      evaluate();
    }
  }

  window.addEventListener('pageshow', (e) => {
    if (e.persisted) resync();
  });

  init();
})();
