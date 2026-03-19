/**
 * SecureVault Encryption Utilities
 * Uses Web Crypto API (AES-GCM 256-bit) for secure local encryption.
 * Master password is never stored — only a PBKDF2-derived key is used.
 */

const CryptoUtils = {
  // Derive a cryptographic key from the master password using PBKDF2
  async deriveKey(password, salt) {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt,
        iterations: 600000, // OWASP recommended minimum
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  },

  // Generate a random salt
  generateSalt() {
    return crypto.getRandomValues(new Uint8Array(16));
  },

  // Generate a random IV for AES-GCM
  generateIV() {
    return crypto.getRandomValues(new Uint8Array(12));
  },

  // Encrypt plaintext using AES-GCM
  async encrypt(plaintext, key) {
    const encoder = new TextEncoder();
    const iv = CryptoUtils.generateIV();

    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      encoder.encode(plaintext)
    );

    // Combine IV + ciphertext for storage
    const combined = new Uint8Array(iv.length + ciphertext.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(ciphertext), iv.length);

    return CryptoUtils.arrayBufferToBase64(combined.buffer);
  },

  // Decrypt ciphertext using AES-GCM
  async decrypt(encryptedBase64, key) {
    const decoder = new TextDecoder();
    const combined = new Uint8Array(CryptoUtils.base64ToArrayBuffer(encryptedBase64));

    // Extract IV (first 12 bytes) and ciphertext
    const iv = combined.slice(0, 12);
    const ciphertext = combined.slice(12);

    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      ciphertext
    );

    return decoder.decode(plaintext);
  },

  // Create a verification token to validate master password
  async createVerificationToken(key) {
    const token = 'SECUREVAULT_VERIFY_TOKEN_V1';
    return CryptoUtils.encrypt(token, key);
  },

  // Verify master password by decrypting the verification token
  async verifyPassword(encryptedToken, key) {
    try {
      const decrypted = await CryptoUtils.decrypt(encryptedToken, key);
      return decrypted === 'SECUREVAULT_VERIFY_TOKEN_V1';
    } catch {
      return false;
    }
  },

  // Utility: ArrayBuffer to Base64
  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  },

  // Utility: Base64 to ArrayBuffer
  base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  },

  // Utility: Uint8Array to Base64
  uint8ArrayToBase64(uint8Array) {
    return CryptoUtils.arrayBufferToBase64(uint8Array.buffer);
  },

  // Utility: Base64 to Uint8Array
  base64ToUint8Array(base64) {
    return new Uint8Array(CryptoUtils.base64ToArrayBuffer(base64));
  },

  // Generate a strong random password
  generatePassword(length = 16, options = {}) {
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

    return password;
  }
};

// Make available in different contexts
if (typeof module !== 'undefined' && module.exports) {
  module.exports = CryptoUtils;
}
