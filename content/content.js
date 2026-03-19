/**
 * PassVault Content Script
 * Detects login forms on web pages, shows autofill overlay,
 * fills credentials, and auto-saves passwords on form submission.
 */

(function () {
  'use strict';

  let overlay = null;
  let activeInput = null;
  let saveBanner = null;
  let wasAutofilled = false; // Track if credentials were filled from saved list

  // Listen for messages from background/popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'fillForm') {
      fillForm(message.username, message.password);
      sendResponse({ success: true });
    }
    return true;
  });

  // Initialize everything
  function init() {
    observeDOM();
    scanForLoginForms();
    interceptFormSubmissions();
  }

  // ====== FORM DETECTION & AUTOFILL ======

  function scanForLoginForms() {
    const passwordFields = document.querySelectorAll('input[type="password"]');
    passwordFields.forEach((field) => {
      if (field.dataset.svProcessed) return;
      field.dataset.svProcessed = 'true';
      attachAutofillButton(field);
    });
  }

  function observeDOM() {
    const observer = new MutationObserver((mutations) => {
      let shouldScan = false;
      for (const mutation of mutations) {
        if (mutation.addedNodes.length > 0) {
          shouldScan = true;
          break;
        }
      }
      if (shouldScan) {
        setTimeout(scanForLoginForms, 300);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  function attachAutofillButton(passwordField) {
    const usernameField = findUsernameField(passwordField);

    // Helper to set active input and show overlay for any field
    function activateOverlay(anchorField) {
      activeInput = { passwordField, usernameField: findUsernameField(passwordField) };
      setTimeout(() => {
        showOverlayForField(anchorField);
      }, 150);
    }

    function handleBlur() {
      setTimeout(() => {
        if (overlay && !overlay.matches(':hover')) {
          removeOverlay();
        }
      }, 250);
    }

    function handleEscape(e) {
      if (e.key === 'Escape') removeOverlay();
    }

    // Inline save bar element (persistent below password field)
    let inlineSaveBar = null;

    async function showInlineSaveBar() {
      const uField = findUsernameField(passwordField);
      const username = uField ? uField.value.trim() : '';
      const password = passwordField.value;

      // Only show if both fields have values
      if (!username || !password) {
        removeInlineSaveBar();
        return;
      }

      // Check if these exact credentials are already saved
      const domain = window.location.hostname;
      const existing = await sendMessage({ action: 'getPasswordsForDomain', domain });
      if (existing.success && existing.passwords) {
        const alreadySaved = existing.passwords.some(
          (p) => p.username === username && p.password === password
        );
        if (alreadySaved) {
          removeInlineSaveBar();
          return;
        }
      }

      if (!inlineSaveBar) {
        inlineSaveBar = document.createElement('div');
        inlineSaveBar.className = 'sv-inline-save';
        inlineSaveBar.innerHTML = `
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6C63FF" stroke-width="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
          <span class="sv-inline-save-text">Save to PassVault</span>
        `;

        inlineSaveBar.addEventListener('mousedown', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const u = findUsernameField(passwordField);
          const uname = u ? u.value.trim() : '';
          const pw = passwordField.value;

          if (!uname || !pw) return;

          const domain = window.location.hostname;
          const result = await sendMessage({
            action: 'savePassword',
            entry: { domain, username: uname, password: pw, notes: '' },
          });

          if (result.success) {
            showSaveConfirmation('Password saved to PassVault!');
            removeInlineSaveBar();
          } else {
            showSaveConfirmation(result.error || 'Failed to save');
          }
        });

        // Insert after the password field's parent
        const parent = passwordField.parentElement;
        if (parent && parent.parentElement) {
          parent.parentElement.insertBefore(inlineSaveBar, parent.nextSibling);
        } else {
          passwordField.insertAdjacentElement('afterend', inlineSaveBar);
        }
      }

      // Update the text with current username
      const text = inlineSaveBar.querySelector('.sv-inline-save-text');
      if (text) {
        text.textContent = `Save to PassVault — ${username}`;
      }
    }

    function removeInlineSaveBar() {
      if (inlineSaveBar && inlineSaveBar.parentNode) {
        inlineSaveBar.parentNode.removeChild(inlineSaveBar);
      }
      inlineSaveBar = null;
    }

    // Add toggle icon inside the password field — only if parent is a small wrapper, not a form
    function addToggleIcon(field) {
      const wrapper = field.parentElement;
      if (!wrapper || wrapper.tagName === 'FORM' || wrapper.tagName === 'BODY') return;

      const icon = document.createElement('div');
      icon.className = 'sv-field-icon';
      icon.title = 'PassVault — click to show/hide passwords';
      icon.innerHTML = `
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#6C63FF" stroke-width="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
          <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          <circle cx="12" cy="16" r="1"/>
        </svg>
      `;

      wrapper.style.position = wrapper.style.position || 'relative';
      wrapper.appendChild(icon);

      icon.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        activeInput = { passwordField, usernameField: findUsernameField(passwordField) };
        if (overlay) {
          removeOverlay();
        } else {
          showOverlayForField(field);
        }
      });
    }

    // Only add icon to visible password field (skip hidden ones)
    if (passwordField.offsetParent !== null) {
      addToggleIcon(passwordField);
    }

    // Check if current credentials match a saved entry
    async function isAlreadySaved() {
      const uField = findUsernameField(passwordField);
      const username = uField ? uField.value.trim() : '';
      const password = passwordField.value;
      if (!username || !password) return false;

      const domain = window.location.hostname;
      const result = await sendMessage({ action: 'getPasswordsForDomain', domain });
      if (result.success && result.passwords) {
        return result.passwords.some(
          (p) => p.username === username && p.password === password
        );
      }
      return false;
    }

    // --- Password field listeners ---
    passwordField.addEventListener('focus', async () => {
      // Don't show overlay if current credentials already match a saved entry
      if (await isAlreadySaved()) return;
      activateOverlay(passwordField);
    });
    passwordField.addEventListener('click', async () => {
      activeInput = { passwordField, usernameField: findUsernameField(passwordField) };
      if (await isAlreadySaved()) return;
      if (!overlay) showOverlayForField(passwordField);
    });
    passwordField.addEventListener('input', () => {
      wasAutofilled = false; // User is typing manually — reset autofill flag
      activeInput = { passwordField, usernameField: findUsernameField(passwordField) };
      clearTimeout(passwordField._svTypingTimer);
      passwordField._svTypingTimer = setTimeout(() => {
        showOverlayForField(passwordField);
        if (!wasAutofilled) showInlineSaveBar();
      }, 400);
    });
    passwordField.addEventListener('blur', handleBlur);
    passwordField.addEventListener('keydown', handleEscape);

    // --- Username/email field — show overlay positioned below the input field ---
    if (usernameField && !usernameField.dataset.svUsernameProcessed) {
      usernameField.dataset.svUsernameProcessed = 'true';

      usernameField.addEventListener('focus', () => {
        activeInput = { passwordField, usernameField };
        // Always position below the username INPUT, never a wrapper or icon
        setTimeout(() => showOverlayForField(usernameField), 150);
      });
      usernameField.addEventListener('click', () => {
        activeInput = { passwordField, usernameField };
        if (!overlay) showOverlayForField(usernameField);
      });
      usernameField.addEventListener('blur', handleBlur);
      usernameField.addEventListener('keydown', handleEscape);
    }

    // Disable Chrome's built-in autofill on password field too
    passwordField.setAttribute('autocomplete', 'new-password');
    passwordField.setAttribute('data-lpignore', 'true');
    passwordField.setAttribute('data-form-type', 'other');
  }

  // Show overlay positioned below the given anchor field (can be username or password field)
  async function showOverlayForField(anchorField) {
    removeOverlay();
    const domain = window.location.hostname;
    const passwordField = activeInput ? activeInput.passwordField : null;
    const usernameField = activeInput ? activeInput.usernameField : null;
    const currentUsername = usernameField ? usernameField.value.trim() : '';
    const currentPassword = passwordField ? passwordField.value : '';

    const result = await sendMessage({ action: 'getPasswordsForDomain', domain });
    const hasSavedPasswords = result.success && result.passwords && result.passwords.length > 0;

    // If no saved passwords AND no credentials typed yet, don't show anything
    if (!hasSavedPasswords && !currentPassword) {
      return;
    }

    overlay = document.createElement('div');
    overlay.className = 'sv-overlay';

    const header = document.createElement('div');
    header.className = 'sv-overlay-header';
    header.innerHTML = `
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6C63FF" stroke-width="2">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
      </svg>
      <span>PassVault${hasSavedPasswords ? ' — ' + result.passwords.length + ' saved' : ''}</span>
    `;
    overlay.appendChild(header);

    // Show saved passwords — filtered by typed username if any
    if (hasSavedPasswords) {
      let filteredPasswords = result.passwords;
      if (currentUsername) {
        // Filter: show only entries whose username contains what user typed
        const query = currentUsername.toLowerCase();
        const matched = result.passwords.filter(
          (p) => p.username.toLowerCase().includes(query)
        );
        // If filter matches something, show filtered; otherwise show all
        if (matched.length > 0) {
          filteredPasswords = matched;
        }
      }

      filteredPasswords.forEach((entry) => {
        const item = document.createElement('div');
        item.className = 'sv-overlay-item';
        item.innerHTML = `
          <div class="sv-overlay-item-info">
            <div class="sv-overlay-item-user">${escapeHTML(entry.username)}</div>
            <div class="sv-overlay-item-domain">${escapeHTML(entry.domain)}</div>
          </div>
        `;
        item.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          wasAutofilled = true; // Mark as autofilled — suppress save prompts
          if (activeInput) {
            fillFields(activeInput.usernameField, activeInput.passwordField, entry.username, entry.password);
          }
          removeOverlay();
        });
        overlay.appendChild(item);
      });
    }

    // Check if current credentials already match a saved entry
    let alreadySaved = false;
    if (hasSavedPasswords && currentUsername && currentPassword) {
      alreadySaved = result.passwords.some(
        (p) => p.username === currentUsername && p.password === currentPassword
      );
    }

    // Show "Save this password" option ONLY when NOT autofilled, NOT already saved, and user has typed credentials
    if (!wasAutofilled && !alreadySaved && currentPassword && currentPassword.length >= 1) {
      const saveItem = document.createElement('div');
      saveItem.className = 'sv-overlay-item sv-overlay-save-item';

      if (currentUsername) {
        const maskedPw = '•'.repeat(Math.min(currentPassword.length, 8));
        saveItem.innerHTML = `
          <div class="sv-overlay-save-icon">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#6C63FF" stroke-width="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
              <polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>
            </svg>
          </div>
          <div class="sv-overlay-item-info">
            <div class="sv-overlay-item-user">Save to PassVault</div>
            <div class="sv-overlay-item-domain">${escapeHTML(currentUsername)} &bull; ${maskedPw}</div>
          </div>
        `;
      } else {
        saveItem.innerHTML = `
          <div class="sv-overlay-save-icon">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#6C63FF" stroke-width="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
              <polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>
            </svg>
          </div>
          <div class="sv-overlay-item-info">
            <div class="sv-overlay-item-user">Save to PassVault</div>
            <div class="sv-overlay-item-domain">Enter username first</div>
          </div>
        `;
      }

      saveItem.addEventListener('mousedown', async (e) => {
        e.preventDefault();
        e.stopPropagation();

        // Re-read current values at click time
        const uField = activeInput ? activeInput.usernameField : null;
        const pField = activeInput ? activeInput.passwordField : passwordField;
        const username = uField ? uField.value.trim() : '';
        const password = pField ? pField.value : '';

        if (!username) {
          showSaveConfirmation('Please enter a username/email first');
          removeOverlay();
          return;
        }
        if (!password) {
          showSaveConfirmation('Please enter a password first');
          removeOverlay();
          return;
        }

        const saveResult = await sendMessage({
          action: 'savePassword',
          entry: { domain, username, password, notes: '' },
        });

        if (saveResult.success) {
          showSaveConfirmation('Password saved to PassVault!');
        } else {
          showSaveConfirmation(saveResult.error || 'Failed to save');
        }
        removeOverlay();
      });

      // Add separator if there were saved passwords above
      if (hasSavedPasswords) {
        const separator = document.createElement('div');
        separator.className = 'sv-overlay-separator';
        overlay.appendChild(separator);
      }

      overlay.appendChild(saveItem);
    }

    // Position below the focused field (username or password)
    const rect = anchorField.getBoundingClientRect();
    overlay.style.position = 'fixed';
    overlay.style.top = `${rect.bottom + 4}px`;
    overlay.style.left = `${rect.left}px`;
    overlay.style.minWidth = `${Math.max(rect.width, 260)}px`;
    overlay.style.zIndex = '2147483647';

    document.body.appendChild(overlay);

    setTimeout(() => {
      document.addEventListener('click', onOutsideClick, true);
    }, 100);
  }

  function findUsernameField(passwordField) {
    const form = passwordField.closest('form');
    if (form) {
      const inputs = form.querySelectorAll(
        'input[type="text"], input[type="email"], input[name*="user"], input[name*="email"], input[name*="login"], input[id*="user"], input[id*="email"], input[autocomplete="username"], input[autocomplete="email"]'
      );
      if (inputs.length > 0) return inputs[0];
    }

    const allInputs = document.querySelectorAll('input');
    let prevInput = null;
    for (const input of allInputs) {
      if (input === passwordField) break;
      if (input.type === 'text' || input.type === 'email' ||
          input.autocomplete === 'username' || input.autocomplete === 'email') {
        prevInput = input;
      }
    }
    return prevInput;
  }

  // ====== AUTOFILL OVERLAY ======

  async function showOverlay(anchorEl) {
    removeOverlay();
    const domain = window.location.hostname;

    const unlockStatus = await sendMessage({ action: 'isUnlocked' });
    if (!unlockStatus.unlocked) {
      showLockedOverlay(anchorEl);
      return;
    }

    const result = await sendMessage({ action: 'getPasswordsForDomain', domain });

    if (!result.success || !result.passwords || result.passwords.length === 0) {
      showEmptyOverlay(anchorEl);
      return;
    }

    overlay = document.createElement('div');
    overlay.className = 'sv-overlay';

    const header = document.createElement('div');
    header.className = 'sv-overlay-header';
    header.innerHTML = `
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6C63FF" stroke-width="2">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
      </svg>
      <span>PassVault — ${result.passwords.length} saved</span>
    `;
    overlay.appendChild(header);

    // Show ALL matching passwords (supports multiple accounts per site)
    result.passwords.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'sv-overlay-item';
      item.innerHTML = `
        <div class="sv-overlay-item-info">
          <div class="sv-overlay-item-user">${escapeHTML(entry.username)}</div>
          <div class="sv-overlay-item-domain">${escapeHTML(entry.domain)}</div>
        </div>
      `;
      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeInput) {
          fillFields(activeInput.usernameField, activeInput.passwordField, entry.username, entry.password);
        }
        removeOverlay();
      });
      overlay.appendChild(item);
    });

    positionOverlay(overlay, anchorEl);
    document.body.appendChild(overlay);

    setTimeout(() => {
      document.addEventListener('click', onOutsideClick, true);
    }, 100);
  }

  function showLockedOverlay(anchorEl) {
    overlay = document.createElement('div');
    overlay.className = 'sv-overlay';
    overlay.innerHTML = `
      <div class="sv-overlay-header">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6C63FF" stroke-width="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        <span>PassVault</span>
      </div>
      <div class="sv-overlay-message">
        <p>🔒 Vault is locked</p>
        <p class="sv-small">Click the extension icon to unlock</p>
      </div>
    `;
    positionOverlay(overlay, anchorEl);
    document.body.appendChild(overlay);
    setTimeout(() => document.addEventListener('click', onOutsideClick, true), 100);
  }

  function showEmptyOverlay(anchorEl) {
    overlay = document.createElement('div');
    overlay.className = 'sv-overlay';
    overlay.innerHTML = `
      <div class="sv-overlay-header">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#6C63FF" stroke-width="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        <span>PassVault</span>
      </div>
      <div class="sv-overlay-message">
        <p>No saved passwords for this site</p>
        <p class="sv-small">Click the extension icon to add one</p>
      </div>
    `;
    positionOverlay(overlay, anchorEl);
    document.body.appendChild(overlay);
    setTimeout(() => document.addEventListener('click', onOutsideClick, true), 100);
  }

  function positionOverlay(overlayEl, anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    overlayEl.style.position = 'fixed';
    overlayEl.style.top = `${rect.bottom + 4}px`;
    overlayEl.style.left = `${rect.left}px`;
    overlayEl.style.zIndex = '2147483647';
  }

  function removeOverlay() {
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    overlay = null;
    document.removeEventListener('click', onOutsideClick, true);
  }

  function onOutsideClick(e) {
    if (overlay && !overlay.contains(e.target)) {
      removeOverlay();
    }
  }

  // ====== FORM FILLING ======

  function fillForm(username, password) {
    const passwordFields = document.querySelectorAll('input[type="password"]');
    if (passwordFields.length === 0) return;
    const passwordField = passwordFields[0];
    const usernameField = findUsernameField(passwordField);
    fillFields(usernameField, passwordField, username, password);
  }

  function fillFields(usernameField, passwordField, username, password) {
    if (usernameField) setNativeValue(usernameField, username);
    if (passwordField) setNativeValue(passwordField, password);
  }

  function setNativeValue(element, value) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value'
    ).set;
    nativeInputValueSetter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  }

  // ====== AUTO-SAVE: Capture credentials and save to background before page navigates ======

  function captureCredentials() {
    const passwordFields = document.querySelectorAll('input[type="password"]');
    for (const passwordField of passwordFields) {
      if (!passwordField.value) continue;
      const usernameField = findUsernameField(passwordField);
      const username = usernameField ? usernameField.value : '';
      if (username && passwordField.value) {
        return {
          domain: window.location.hostname,
          username: username,
          password: passwordField.value,
        };
      }
    }
    return null;
  }

  function interceptFormSubmissions() {
    // Intercept form submit — save credentials to background IMMEDIATELY
    // so they survive page navigation
    document.addEventListener('submit', (e) => {
      const creds = captureFromForm(e.target);
      if (creds) {
        // Fire and forget — send to background before page navigates
        sendMessage({
          action: 'setPendingCredentials',
          ...creds,
        });
      }
    }, true);

    // Intercept Enter key on password fields
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target && e.target.type === 'password') {
        const creds = captureCredentials();
        if (creds) {
          sendMessage({
            action: 'setPendingCredentials',
            ...creds,
          });
        }
      }
    }, true);

    // Intercept click on submit buttons
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button[type="submit"], input[type="submit"], button:not([type])');
      if (!btn) return;
      const form = btn.closest('form');
      if (!form) return;
      const creds = captureFromForm(form);
      if (creds) {
        sendMessage({
          action: 'setPendingCredentials',
          ...creds,
        });
      }
    }, true);
  }

  function captureFromForm(form) {
    if (!form || form.tagName !== 'FORM') return null;
    const passwordField = form.querySelector('input[type="password"]');
    if (!passwordField || !passwordField.value) return null;
    const usernameField = findUsernameField(passwordField);
    const username = usernameField ? usernameField.value : '';
    if (!username) return null;
    return {
      domain: window.location.hostname,
      username,
      password: passwordField.value,
    };
  }

  // Detect SPA logins (password field disappears = login success)
  function interceptXHRNavigation() {
    let lastCapturedCredentials = null;

    // Periodically capture credentials from visible password fields
    setInterval(() => {
      const creds = captureCredentials();
      if (creds) {
        lastCapturedCredentials = { ...creds, timestamp: Date.now() };
      }
    }, 1000);

    // When password fields disappear, it likely means login succeeded
    const loginObserver = new MutationObserver(() => {
      if (!lastCapturedCredentials) return;
      const age = Date.now() - lastCapturedCredentials.timestamp;
      if (age > 5000) {
        lastCapturedCredentials = null;
        return;
      }

      const visiblePasswordFields = document.querySelectorAll('input[type="password"]');
      let hasVisible = false;
      visiblePasswordFields.forEach((f) => {
        if (f.offsetParent !== null) hasVisible = true;
      });

      if (!hasVisible && lastCapturedCredentials) {
        // SPA login detected — show save banner directly (no navigation)
        offerToSaveCredentials(
          lastCapturedCredentials.username,
          lastCapturedCredentials.password,
          lastCapturedCredentials.domain
        );
        lastCapturedCredentials = null;
      }
    });

    loginObserver.observe(document.body, { childList: true, subtree: true });
  }

  // ====== CHECK PENDING CREDENTIALS ON PAGE LOAD ======

  async function checkPendingCredentials() {
    // Small delay to let the page settle
    await new Promise((r) => setTimeout(r, 1000));

    const domain = window.location.hostname;
    const result = await sendMessage({
      action: 'getPendingCredentials',
      domain,
    });

    if (result.success && result.pending) {
      const { username, password } = result.pending;
      // Clear pending immediately
      sendMessage({ action: 'clearPendingCredentials' });
      // Show save banner on this new page
      offerToSaveCredentials(username, password, result.pending.domain);
    }
  }

  // ====== SAVE BANNER ======

  async function offerToSaveCredentials(username, password, domain) {
    if (!domain) domain = window.location.hostname;

    // Don't show save prompt if credentials were autofilled from saved list
    if (wasAutofilled) return;

    // Don't show if vault is locked
    const unlockStatus = await sendMessage({ action: 'isUnlocked' });
    if (!unlockStatus.unlocked) return;

    // Check existing passwords for this domain
    const existing = await sendMessage({ action: 'getPasswordsForDomain', domain });

    if (existing.success && existing.passwords && existing.passwords.length > 0) {
      // Check if SAME username exists
      const sameUser = existing.passwords.find((p) => p.username === username);

      if (sameUser) {
        // Same username exists — check if password is different
        if (sameUser.password === password) {
          // Exact same credentials already saved — skip silently
          return;
        }
        // Same username, DIFFERENT password — show UPDATE prompt
        showSaveBanner(username, password, domain, 'update');
        return;
      }

      // Different username — this is a NEW account for the same site — show SAVE
      showSaveBanner(username, password, domain, 'new');
      return;
    }

    // No existing passwords for this domain — show SAVE
    showSaveBanner(username, password, domain, 'new');
  }

  function showSaveBanner(username, password, domain, mode) {
    // mode: 'new' | 'update'
    removeSaveBanner();

    saveBanner = document.createElement('div');
    saveBanner.className = 'sv-save-banner';

    const maskedPw = '•'.repeat(Math.min(password.length, 12));
    const isUpdate = mode === 'update';
    const actionText = isUpdate ? 'Update password' : 'Save password';
    const titleText = isUpdate
      ? `Update password for <strong>${escapeHTML(domain)}</strong>?`
      : `Save password for <strong>${escapeHTML(domain)}</strong>?`;

    saveBanner.innerHTML = `
      <div class="sv-save-banner-inner">
        <div class="sv-save-banner-icon">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="white" stroke-width="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            <circle cx="12" cy="16" r="1"/>
          </svg>
        </div>
        <div class="sv-save-banner-info">
          <div class="sv-save-banner-title">${titleText}</div>
          <div class="sv-save-banner-details">${escapeHTML(username)} &bull; ${maskedPw}</div>
        </div>
        <div class="sv-save-banner-actions">
          <button class="sv-save-banner-btn sv-save-btn">${actionText}</button>
          <button class="sv-save-banner-btn sv-dismiss-btn">Not now</button>
        </div>
      </div>
    `;

    document.body.appendChild(saveBanner);

    // Animate in
    requestAnimationFrame(() => {
      saveBanner.classList.add('sv-save-banner-visible');
    });

    // Save/Update button
    saveBanner.querySelector('.sv-save-btn').addEventListener('click', async () => {
      let result;
      if (isUpdate) {
        result = await sendMessage({
          action: 'updatePassword',
          domain,
          username,
          password,
        });
      } else {
        result = await sendMessage({
          action: 'savePassword',
          entry: { domain, username, password, notes: '' },
        });
      }

      if (result.success) {
        showSaveConfirmation(isUpdate ? 'Password updated!' : 'Password saved to PassVault!');
      } else {
        showSaveConfirmation(result.error || 'Failed to save');
      }
      removeSaveBanner();
    });

    // Dismiss button
    saveBanner.querySelector('.sv-dismiss-btn').addEventListener('click', () => {
      removeSaveBanner();
    });

    // Auto-dismiss after 30 seconds (giving user plenty of time)
    setTimeout(() => {
      removeSaveBanner();
    }, 30000);
  }

  function removeSaveBanner() {
    if (saveBanner && saveBanner.parentNode) {
      saveBanner.classList.remove('sv-save-banner-visible');
      setTimeout(() => {
        if (saveBanner && saveBanner.parentNode) {
          saveBanner.parentNode.removeChild(saveBanner);
        }
        saveBanner = null;
      }, 300);
    }
  }

  function showSaveConfirmation(message) {
    const toast = document.createElement('div');
    toast.className = 'sv-toast';
    toast.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="white" stroke-width="2">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
      </svg>
      <span>${escapeHTML(message)}</span>
    `;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('sv-toast-visible');
    });

    setTimeout(() => {
      toast.classList.remove('sv-toast-visible');
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 3000);
  }

  // ====== UTILITIES ======

  function sendMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        resolve(response || { success: false });
      });
    });
  }

  function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
