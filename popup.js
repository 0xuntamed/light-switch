// Light Switch: popup.
const $ = (id) => document.getElementById(id);
let tabId = null;

function statusText({ mode, method }) {
  if (mode === 'original') return 'Showing the site as it is.';
  if (method === 'native') return `Using the site's own ${mode} theme.`;
  if (method === 'invert') return `Colors inverted to ${mode}.`;
  return `This site is already ${mode}. Nothing to change.`;
}

function errorText(error) {
  if (/MAX_ITEMS/.test(error)) return 'Too many saved sites. Forget some under Saved sites, then try again.';
  if (/MAX_WRITE_OPERATIONS/.test(error)) return 'Too many changes at once. Wait a minute, then try again.';
  return `Couldn't save this site's mode: ${error}`;
}

function render(state) {
  $('unreachable').hidden = true;
  $('main').hidden = false;
  $('host').textContent = state.host;
  for (const b of document.querySelectorAll('.seg button')) {
    const on = b.dataset.mode === state.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  const status = $('status');
  status.classList.toggle('error', Boolean(state.error));
  status.textContent = state.error ? errorText(state.error) : statusText(state);
}

async function refreshState() {
  if (tabId == null) return showUnreachable();
  try {
    render(await chrome.tabs.sendMessage(tabId, { type: 'get' }));
  } catch {
    showUnreachable();
  }
}

function showUnreachable() {
  $('main').hidden = true;
  $('unreachable').hidden = false;
}

async function refreshList() {
  const all = await chrome.storage.sync.get(null);
  const sites = Object.entries(all)
    .filter(([k]) => k.startsWith('m:'))
    .map(([k, v]) => [k.slice(2), v])
    .sort((a, b) => a[0].localeCompare(b[0]));

  $('count').textContent = `(${sites.length})`;
  const list = $('list');
  list.replaceChildren();

  if (!sites.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No saved sites yet.';
    list.append(li);
    return;
  }

  for (const [site, mode] of sites) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'h';
    name.textContent = site;
    name.title = site;
    const pill = document.createElement('span');
    pill.className = 'pill ' + mode;
    pill.textContent = mode === 'dark' ? 'Dark' : 'Light';
    const forget = document.createElement('button');
    forget.type = 'button';
    forget.className = 'x';
    forget.textContent = '×';
    forget.title = `Forget ${site}`;
    forget.addEventListener('click', async () => {
      await chrome.storage.sync.remove('m:' + site);
      await chrome.storage.local.remove('c:' + site);
      refreshList();
      setTimeout(refreshState, 150); // let the page apply the change first
    });
    li.append(name, pill, forget);
    list.append(li);
  }
}

async function showShortcut() {
  const el = $('shortcut');
  const cmds = await chrome.commands.getAll();
  const sc = (cmds.find((c) => c.name === 'cycle-mode') || {}).shortcut;
  el.replaceChildren();
  if (!sc) {
    el.textContent = 'No shortcut set';
    return;
  }
  const keys = sc.includes('+') ? sc.split('+') : [sc];
  keys.forEach((k, i) => {
    if (i) el.append('+');
    const kbd = document.createElement('kbd');
    kbd.textContent = k;
    el.append(kbd);
  });
  el.append(' cycles modes');
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id != null ? tab.id : null;

  for (const b of document.querySelectorAll('.seg button')) {
    b.addEventListener('click', async () => {
      try {
        render(await chrome.tabs.sendMessage(tabId, { type: 'set', mode: b.dataset.mode }));
        refreshList();
      } catch {
        showUnreachable();
      }
    });
  }

  $('reload').addEventListener('click', () => {
    if (tabId != null) chrome.tabs.reload(tabId);
    window.close();
  });

  $('shortcuts').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  await Promise.all([refreshState(), refreshList(), showShortcut()]);
})();
