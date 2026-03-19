/**
 * PassVault Background Service Worker
 * Simple local password manager — no master password required.
 * Passwords stored in Chrome's local storage.
 */

// Pending credentials waiting to be saved (survives page navigation)
let pendingCredentials = null;

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch((err) => {
    sendResponse({ success: false, error: err.message });
  });
  return true;
});

async function handleMessage(message, sender) {
  switch (message.action) {
    case 'isSetup':
      return { success: true, isSetup: true };

    case 'isUnlocked':
      return { success: true, unlocked: true };

    case 'savePassword':
      return handleSavePassword(message);

    case 'updatePassword':
      return handleUpdatePassword(message);

    case 'getPasswords':
      return handleGetPasswords();

    case 'getPasswordsForDomain':
      return handleGetPasswordsForDomain(message);

    case 'deletePassword':
      return handleDeletePassword(message);

    case 'fillCredentials':
      return handleFillCredentials(message);

    case 'generatePassword':
      return handleGeneratePassword(message);

    case 'exportPasswords':
      return handleExportPasswords();

    case 'importPasswords':
      return handleImportPasswords(message);

    case 'setPendingCredentials':
      return handleSetPendingCredentials(message);

    case 'getPendingCredentials':
      return handleGetPendingCredentials(message);

    case 'clearPendingCredentials':
      pendingCredentials = null;
      return { success: true };

    // Legacy actions — just succeed silently
    case 'setup':
    case 'unlock':
    case 'lock':
      return { success: true };

    default:
      return { success: false, error: 'Unknown action' };
  }
}

// Save a password entry — if same domain+username exists, update it; otherwise create new
async function handleSavePassword(message) {
  const { entry } = message;
  const data = await chrome.storage.local.get(['sv_passwords']);
  const passwords = data.sv_passwords || [];

  // Check if an entry with the same domain + username already exists
  const existingIndex = passwords.findIndex((p) => {
    const domainMatch = entry.domain.includes(p.domain) || p.domain.includes(entry.domain);
    return domainMatch && p.username === entry.username;
  });

  if (existingIndex !== -1) {
    // Update existing entry
    passwords[existingIndex] = {
      ...passwords[existingIndex],
      password: entry.password,
      notes: entry.notes || passwords[existingIndex].notes,
      updatedAt: new Date().toISOString(),
    };
    await chrome.storage.local.set({ sv_passwords: passwords });
    return { success: true, id: passwords[existingIndex].id, updated: true };
  }

  // Create new entry
  const newEntry = {
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    domain: entry.domain,
    username: entry.username,
    password: entry.password,
    notes: entry.notes || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  passwords.push(newEntry);
  await chrome.storage.local.set({ sv_passwords: passwords });
  return { success: true, id: newEntry.id, updated: false };
}

// Update password for existing entry (same username, new password)
async function handleUpdatePassword(message) {
  const { domain, username, password } = message;
  const data = await chrome.storage.local.get(['sv_passwords']);
  const passwords = data.sv_passwords || [];

  let updated = false;
  for (let i = 0; i < passwords.length; i++) {
    const entry = passwords[i];
    const matchesDomain = domain.includes(entry.domain) || entry.domain.includes(domain);
    if (matchesDomain && entry.username === username) {
      passwords[i] = {
        ...entry,
        password: password,
        updatedAt: new Date().toISOString(),
      };
      updated = true;
      break;
    }
  }

  if (updated) {
    await chrome.storage.local.set({ sv_passwords: passwords });
    return { success: true };
  }
  return { success: false, error: 'No matching entry found' };
}

// Get all passwords
async function handleGetPasswords() {
  const data = await chrome.storage.local.get(['sv_passwords']);
  return { success: true, passwords: data.sv_passwords || [] };
}

// Get passwords for a specific domain
async function handleGetPasswordsForDomain(message) {
  const { domain } = message;
  const data = await chrome.storage.local.get(['sv_passwords']);
  const passwords = data.sv_passwords || [];

  const matching = passwords.filter((entry) => {
    return domain.includes(entry.domain) || entry.domain.includes(domain);
  });

  return { success: true, passwords: matching };
}

// Delete a password entry
async function handleDeletePassword(message) {
  const { id } = message;
  const data = await chrome.storage.local.get(['sv_passwords']);
  let passwords = data.sv_passwords || [];
  passwords = passwords.filter((entry) => entry.id !== id);
  await chrome.storage.local.set({ sv_passwords: passwords });
  return { success: true };
}

// Fill credentials in active tab
async function handleFillCredentials(message) {
  const { username, password } = message;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return { success: false, error: 'No active tab' };

  await chrome.tabs.sendMessage(tab.id, {
    action: 'fillForm',
    username,
    password,
  });
  return { success: true };
}

// Generate a random password
async function handleGeneratePassword(message) {
  const { length = 16, options = {} } = message;
  const {
    uppercase = true,
    lowercase = true,
    numbers = true,
    symbols = true,
  } = options;

  let charset = '';
  if (lowercase) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (numbers) charset += '0123456789';
  if (symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';
  if (!charset) charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  const array = new Uint32Array(length);
  crypto.getRandomValues(array);
  let password = '';
  for (let i = 0; i < length; i++) {
    password += charset[array[i] % charset.length];
  }
  return { success: true, password };
}

// Store pending credentials (before page navigates)
async function handleSetPendingCredentials(message) {
  const { domain, username, password } = message;
  pendingCredentials = { domain, username, password, timestamp: Date.now() };
  return { success: true };
}

// Get pending credentials (on new page load)
async function handleGetPendingCredentials(message) {
  if (!pendingCredentials) return { success: true, pending: null };
  const age = Date.now() - pendingCredentials.timestamp;
  if (age > 30000) {
    pendingCredentials = null;
    return { success: true, pending: null };
  }
  return { success: true, pending: pendingCredentials };
}

// Export passwords
async function handleExportPasswords() {
  const data = await chrome.storage.local.get(['sv_passwords']);
  const exportData = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    passwords: data.sv_passwords || [],
  };
  return { success: true, data: JSON.stringify(exportData, null, 2) };
}

// Import passwords
async function handleImportPasswords(message) {
  try {
    const importData = JSON.parse(message.data);
    if (!importData.version || !importData.passwords) {
      return { success: false, error: 'Invalid import file' };
    }

    const data = await chrome.storage.local.get(['sv_passwords']);
    const existing = data.sv_passwords || [];
    const existingIds = new Set(existing.map((e) => e.id));
    const newEntries = importData.passwords.filter((e) => !existingIds.has(e.id));
    const merged = [...existing, ...newEntries];
    await chrome.storage.local.set({ sv_passwords: merged });
    return { success: true, imported: newEntries.length };
  } catch (err) {
    return { success: false, error: 'Failed to parse import data' };
  }
}
