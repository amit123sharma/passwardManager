/**
 * PassVault Popup Controller
 * Simple password manager — no master password needed.
 */

document.addEventListener('DOMContentLoaded', init);

const screens = {
  vault: document.getElementById('vaultScreen'),
  add: document.getElementById('addScreen'),
  settings: document.getElementById('settingsScreen'),
};

let allPasswords = [];
let currentDomain = '';

async function init() {
  // Get current tab domain
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      const url = new URL(tab.url);
      currentDomain = url.hostname;
    }
  } catch (e) {}

  bindEvents();
  await loadPasswords();
}

// === Screen Management ===

function showScreen(name) {
  Object.values(screens).forEach((s) => (s.style.display = 'none'));
  screens[name].style.display = 'block';
}

// === Event Bindings ===

function bindEvents() {
  // Header actions
  document.getElementById('btnAdd').addEventListener('click', () => showAddScreen());
  document.getElementById('btnSettings').addEventListener('click', () => showScreen('settings'));

  // Add screen
  document.getElementById('btnBackFromAdd').addEventListener('click', () => {
    showScreen('vault');
    loadPasswords();
  });
  document.getElementById('btnSavePassword').addEventListener('click', handleSavePassword);
  document.getElementById('btnGenerate').addEventListener('click', handleGeneratePassword);
  document.getElementById('btnAddFirst').addEventListener('click', () => showAddScreen());

  // Settings
  document.getElementById('btnBackFromSettings').addEventListener('click', () => {
    showScreen('vault');
    loadPasswords();
  });
  document.getElementById('btnExport').addEventListener('click', handleExport);
  document.getElementById('btnImport').addEventListener('click', () => document.getElementById('importFile').click());
  document.getElementById('importFile').addEventListener('change', handleImport);
  document.getElementById('btnResetVault').addEventListener('click', handleResetVault);

  // Search
  document.getElementById('searchInput').addEventListener('input', handleSearch);

  // Toggle password visibility
  document.querySelectorAll('.toggle-pw').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      if (target) {
        target.type = target.type === 'password' ? 'text' : 'password';
      }
    });
  });
}

// === Load & Display Passwords ===

async function loadPasswords() {
  const result = await sendMessage({ action: 'getPasswords' });
  allPasswords = (result.success && result.passwords) ? result.passwords : [];
  renderPasswords(allPasswords);

  // Show current site banner
  if (currentDomain) {
    const siteBanner = document.getElementById('currentSiteBanner');
    const domainEl = document.getElementById('currentSiteDomain');
    const matching = allPasswords.filter(
      (p) => currentDomain.includes(p.domain) || p.domain.includes(currentDomain)
    );
    if (matching.length > 0) {
      domainEl.textContent = currentDomain;
      siteBanner.style.display = 'block';
    } else {
      siteBanner.style.display = 'none';
    }
  }
}

function renderPasswords(passwords) {
  const listEl = document.getElementById('passwordList');
  const emptyEl = document.getElementById('emptyState');

  if (passwords.length === 0) {
    listEl.innerHTML = '';
    emptyEl.style.display = 'block';
    return;
  }

  emptyEl.style.display = 'none';

  // Sort: current domain first, then alphabetical
  const sorted = [...passwords].sort((a, b) => {
    const aMatch = currentDomain && (currentDomain.includes(a.domain) || a.domain.includes(currentDomain));
    const bMatch = currentDomain && (currentDomain.includes(b.domain) || b.domain.includes(currentDomain));
    if (aMatch && !bMatch) return -1;
    if (!aMatch && bMatch) return 1;
    return a.domain.localeCompare(b.domain);
  });

  listEl.innerHTML = sorted.map((entry) => createPasswordItemHTML(entry)).join('');

  // Bind item events
  listEl.querySelectorAll('.password-item').forEach((item) => {
    const id = item.dataset.id;
    const entry = passwords.find((p) => p.id === id);
    if (!entry) return;

    item.querySelector('.fill-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      handleFill(entry);
    });

    item.querySelector('.copy-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      copyToClipboard(entry.password);
      showToast('Password copied!', 'success');
    });

    item.querySelector('.delete-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      handleDelete(entry.id, entry.domain);
    });
  });
}

function createPasswordItemHTML(entry) {
  const initial = entry.domain.charAt(0).toUpperCase();
  const isCurrentSite =
    currentDomain && (currentDomain.includes(entry.domain) || entry.domain.includes(currentDomain));

  return `
    <div class="password-item${isCurrentSite ? ' current-site' : ''}" data-id="${entry.id}">
      <div class="password-item-icon">${initial}</div>
      <div class="password-item-info">
        <div class="password-item-domain">${escapeHTML(entry.domain)}</div>
        <div class="password-item-username">${escapeHTML(entry.username)}</div>
      </div>
      <div class="password-item-actions">
        <button class="icon-btn fill-btn" title="Fill in page">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </button>
        <button class="icon-btn copy-btn" title="Copy password">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
          </svg>
        </button>
        <button class="icon-btn delete-btn delete" title="Delete">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    </div>
  `;
}

// === Search ===

function handleSearch() {
  const query = document.getElementById('searchInput').value.toLowerCase().trim();
  if (!query) {
    renderPasswords(allPasswords);
    return;
  }

  const filtered = allPasswords.filter(
    (p) => p.domain.toLowerCase().includes(query) || p.username.toLowerCase().includes(query)
  );
  renderPasswords(filtered);
}

// === Add Password ===

function showAddScreen() {
  showScreen('add');
  document.getElementById('addDomain').value = currentDomain || '';
  document.getElementById('addUsername').value = '';
  document.getElementById('addPassword').value = '';
  document.getElementById('addNotes').value = '';
  document.getElementById('addError').textContent = '';
}

async function handleSavePassword() {
  const domain = document.getElementById('addDomain').value.trim();
  const username = document.getElementById('addUsername').value.trim();
  const password = document.getElementById('addPassword').value;
  const notes = document.getElementById('addNotes').value.trim();
  const errorEl = document.getElementById('addError');

  errorEl.textContent = '';

  if (!domain) { errorEl.textContent = 'Domain is required'; return; }
  if (!username) { errorEl.textContent = 'Username is required'; return; }
  if (!password) { errorEl.textContent = 'Password is required'; return; }

  const btn = document.getElementById('btnSavePassword');
  btn.classList.add('loading');

  const result = await sendMessage({
    action: 'savePassword',
    entry: { domain, username, password, notes },
  });

  btn.classList.remove('loading');

  if (result.success) {
    showToast('Password saved!', 'success');
    showScreen('vault');
    await loadPasswords();
  } else {
    errorEl.textContent = result.error || 'Failed to save';
  }
}

async function handleGeneratePassword() {
  const result = await sendMessage({
    action: 'generatePassword',
    length: 20,
    options: { uppercase: true, lowercase: true, numbers: true, symbols: true },
  });

  if (result.success) {
    const input = document.getElementById('addPassword');
    input.value = result.password;
    input.type = 'text';
    showToast('Strong password generated!', 'success');
  }
}

// === Fill Credentials ===

async function handleFill(entry) {
  const result = await sendMessage({
    action: 'fillCredentials',
    username: entry.username,
    password: entry.password,
  });

  if (result.success) {
    showToast('Credentials filled!', 'success');
    setTimeout(() => window.close(), 500);
  } else {
    showToast('Could not fill — try manually', 'error');
  }
}

// === Delete ===

async function handleDelete(id, domain) {
  if (!confirm(`Delete password for ${domain}?`)) return;

  const result = await sendMessage({ action: 'deletePassword', id });
  if (result.success) {
    showToast('Password deleted', 'success');
    await loadPasswords();
  } else {
    showToast(result.error || 'Failed to delete', 'error');
  }
}

// === Settings Handlers ===

async function handleExport() {
  const result = await sendMessage({ action: 'exportPasswords' });
  if (result.success) {
    const blob = new Blob([result.data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `securevault-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Passwords exported!', 'success');
  } else {
    showToast(result.error || 'Export failed', 'error');
  }
}

async function handleImport(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    const result = await sendMessage({
      action: 'importPasswords',
      data: e.target.result,
    });

    if (result.success) {
      showToast(`Imported ${result.imported} passwords!`, 'success');
      await loadPasswords();
    } else {
      showToast(result.error || 'Import failed', 'error');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

async function handleResetVault() {
  if (!confirm('⚠️ This will permanently delete ALL your passwords. Continue?')) return;
  if (!confirm('Are you absolutely sure?')) return;

  await chrome.storage.local.clear();
  showToast('All passwords deleted', 'success');
  await loadPasswords();
}

// === Utilities ===

function sendMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      resolve(response || { success: false, error: 'No response' });
    });
  });
}

function showToast(message, type = '') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast show ${type}`;
  setTimeout(() => { toast.className = 'toast'; }, 2500);
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).catch(() => {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  });
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
