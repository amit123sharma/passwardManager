# 🔒 PassVault — Local Password Manager (Chrome Extension)

A simple, fast, and free local password manager Chrome extension. Save, autofill, and manage your passwords — everything stored **locally on your device**. No accounts, no cloud, no tracking.

## Features

- **💾 100% Local** — All passwords stored in Chrome's local storage, never sent anywhere
- **✨ Auto-detect Login Forms** — Automatically detects password fields on any website
- **⚡ Instant Autofill** — Password list appears directly when you click a password field
- **💡 Auto-save** — Prompts to save new passwords when you log into a site
- **🔄 Works with SPAs** — Detects dynamically loaded forms (React, Angular, Vue)
- **👥 Multiple Accounts** — Save multiple usernames per website
- **🔄 Smart Updates** — Detects when you change a password and offers to update
- **🎲 Password Generator** — Generate strong random passwords
- **📋 Copy to Clipboard** — Quick copy any password
- **🔍 Search** — Instant search across all saved passwords
- **📤 Export / Import** — Backup and restore your passwords as JSON
- **🚫 No Master Password** — Zero friction, instant access

## Installation

### Load in Chrome (Developer Mode)

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right corner)
3. fore Click **"Load unpacked"**
4. Select the `passwardManager` folder
5. The PassVault icon will appear in your toolbar — done!

### Project Structure

```
passwardManager/
├── manifest.json          # Extension config
├── background/
│   └── background.js      # Service worker — storage & logic
├── content/
│   ├── content.js          # Auto-detect forms, autofill, auto-save
│   └── content.css         # Overlay & banner styles
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── popup/
│   ├── popup.html          # Extension popup UI
│   ├── popup.css
│   └── popup.js
└── README.md
```

## How to Use

### Save a Password
- **Automatic:** Log into any website → PassVault shows a banner asking "Save password?" → Click "Save password"
- **Manual:** Click the PassVault icon → Click **+** → Enter domain, username, password → Save

### Autofill a Password
1. Go to a login page
2. Click on the password field
3. A dropdown shows all saved passwords for that site
4. Click one to fill both username and password instantly

### Multiple Accounts
- Save as many different usernames per site as you want
- All accounts appear in the dropdown when you click the password field
- Pick the one you need

### Password Updates
- If you change your password on a site, PassVault detects the same username with a different password
- It shows an "Update password" prompt instead of "Save"

### Other Actions
- **Copy password** — Click the copy icon next to any entry in the popup
- **Search** — Type in the search bar to filter by domain or username
- **Generate password** — Click "Generate strong password" when adding a new entry
- **Export** — Settings → Export Passwords (JSON file)
- **Import** — Settings → Import Passwords
- **Delete all** — Settings → Delete All Passwords

## Privacy

- **No accounts needed** — Works immediately after install
- **No analytics** — Zero tracking or telemetry
- **No network requests** — The extension makes no HTTP calls
- **No cloud sync** — Everything stays on your device
- **Open source** — Read every line of code yourself

## Permissions

| Permission | Why |
|-----------|-----|
| `storage` | Store passwords locally in Chrome |
| `activeTab` | Read current tab URL for domain matching |
| `tabs` | Send autofill commands to active tab |

## FAQ

**Where are my passwords stored?**
In Chrome's local storage (`chrome.storage.local`). They never leave your computer.

**Can I sync across devices?**
Not built-in. Use Export/Import to manually transfer passwords between devices.

**What happens if I uninstall the extension?**
All passwords are deleted. Export a backup first!

**Is this secure?**
Passwords are stored in plain text in Chrome's local storage. This is designed for convenience and simplicity. If you need encryption, consider a dedicated password manager like Bitwarden.

## License

MIT — Use freely, modify freely, share freely.
