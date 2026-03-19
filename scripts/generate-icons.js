/**
 * Generate extension icons as simple PNG files using pure Node.js
 * Run: node scripts/generate-icons.js
 */

const fs = require('fs');
const path = require('path');

// Simple PNG generator (no external dependencies)
function createPNG(size, bgColor, fgColor) {
  // Create a simple PNG with a lock-like shape
  const width = size;
  const height = size;
  const pixels = Buffer.alloc(width * height * 4);

  const bg = hexToRGB(bgColor);
  const fg = hexToRGB(fgColor);

  // Fill background with rounded look (circle mask)
  const cx = width / 2;
  const cy = height / 2;
  const radius = width / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);

      if (dist <= radius) {
        // Check if this pixel is part of the lock icon
        if (isLockPixel(x, y, width, height)) {
          pixels[idx] = fg.r;
          pixels[idx + 1] = fg.g;
          pixels[idx + 2] = fg.b;
          pixels[idx + 3] = 255;
        } else {
          pixels[idx] = bg.r;
          pixels[idx + 1] = bg.g;
          pixels[idx + 2] = bg.b;
          pixels[idx + 3] = 255;
        }
      } else {
        // Transparent
        pixels[idx] = 0;
        pixels[idx + 1] = 0;
        pixels[idx + 2] = 0;
        pixels[idx + 3] = 0;
      }
    }
  }

  return encodePNG(width, height, pixels);
}

function isLockPixel(x, y, w, h) {
  const s = w; // size
  const relX = x / s;
  const relY = y / s;

  // Lock body (rounded rectangle) — center bottom area
  const bodyLeft = 0.28;
  const bodyRight = 0.72;
  const bodyTop = 0.45;
  const bodyBottom = 0.78;
  const bodyCorner = 0.05;

  const inBody =
    relX >= bodyLeft + bodyCorner &&
    relX <= bodyRight - bodyCorner &&
    relY >= bodyTop &&
    relY <= bodyBottom;

  const inBodyCornerTL =
    relX >= bodyLeft && relX < bodyLeft + bodyCorner &&
    relY >= bodyTop && relY < bodyTop + bodyCorner &&
    Math.sqrt((relX - (bodyLeft + bodyCorner)) ** 2 + (relY - (bodyTop + bodyCorner)) ** 2) <= bodyCorner;

  const inBodyCornerTR =
    relX > bodyRight - bodyCorner && relX <= bodyRight &&
    relY >= bodyTop && relY < bodyTop + bodyCorner &&
    Math.sqrt((relX - (bodyRight - bodyCorner)) ** 2 + (relY - (bodyTop + bodyCorner)) ** 2) <= bodyCorner;

  const inBodySides =
    (relX >= bodyLeft && relX <= bodyRight && relY >= bodyTop + bodyCorner && relY <= bodyBottom - bodyCorner) ||
    (relX >= bodyLeft + bodyCorner && relX <= bodyRight - bodyCorner && relY >= bodyTop && relY <= bodyBottom);

  const isBody = inBody || inBodyCornerTL || inBodyCornerTR || inBodySides;

  // Lock shackle (arc at top)
  const shackleCX = 0.5;
  const shackleCY = 0.38;
  const shackleOuterR = 0.18;
  const shackleInnerR = 0.11;
  const shackleDist = Math.sqrt((relX - shackleCX) ** 2 + (relY - shackleCY) ** 2);
  const isShackle =
    shackleDist <= shackleOuterR &&
    shackleDist >= shackleInnerR &&
    relY <= shackleCY + 0.08;

  // Lock shackle sides (vertical bars connecting to body)
  const isShackleSideL =
    relX >= shackleCX - shackleOuterR && relX <= shackleCX - shackleInnerR &&
    relY >= shackleCY && relY <= bodyTop + 0.02;
  const isShackleSideR =
    relX >= shackleCX + shackleInnerR && relX <= shackleCX + shackleOuterR &&
    relY >= shackleCY && relY <= bodyTop + 0.02;

  // Keyhole (small circle in body center) — cut out
  const keyholeCX = 0.5;
  const keyholeCY = 0.59;
  const keyholeR = 0.04;
  const keyholeDist = Math.sqrt((relX - keyholeCX) ** 2 + (relY - keyholeCY) ** 2);
  const isKeyhole = keyholeDist <= keyholeR;

  // Keyhole line below circle
  const isKeyholeLine =
    relX >= 0.48 && relX <= 0.52 &&
    relY >= keyholeCY + keyholeR && relY <= keyholeCY + keyholeR + 0.07;

  if (isKeyhole || isKeyholeLine) return false;

  return isBody || isShackle || isShackleSideL || isShackleSideR;
}

function hexToRGB(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { r, g, b };
}

// Minimal PNG encoder
function encodePNG(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // color type (RGBA)
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace
  const ihdr = createChunk('IHDR', ihdrData);

  // IDAT chunk — raw pixel data with filter byte per row
  const rawData = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    rawData[y * (1 + width * 4)] = 0; // filter: none
    pixels.copy(rawData, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const zlib = require('zlib');
  const compressed = zlib.deflateSync(rawData);
  const idat = createChunk('IDAT', compressed);

  // IEND chunk
  const iend = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdr, idat, iend]);
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(type, 'ascii');
  const crcData = Buffer.concat([typeBuffer, data]);

  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcData), 0);

  return Buffer.concat([length, typeBuffer, data, crc]);
}

// CRC32 for PNG
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      if (crc & 1) {
        crc = (crc >>> 1) ^ 0xedb88320;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Generate icons
const iconsDir = path.join(__dirname, '..', 'icons');
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

const sizes = [16, 48, 128];
sizes.forEach((size) => {
  const png = createPNG(size, '#6C63FF', '#FFFFFF');
  const filePath = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`✅ Created ${filePath} (${size}x${size})`);
});

console.log('\n🎉 All icons generated!');
