/**
 * faceCompareService.js
 * So sánh hai ảnh khuôn mặt (base64 JPEG) bằng:
 *   1. Resize về 64×64
 *   2. Grayscale
 *   3. Normalized Cross-Correlation (NCC)
 *
 * NCC = 1 → giống hoàn toàn, -1 → ngược hoàn toàn.
 * Ngưỡng chấp nhận: NCC ≥ 0.72
 */

const Jimp = require('jimp');

const THUMB = 64;
const THRESHOLD = 0.72;

async function getPixels(base64) {
  const buf = Buffer.from(base64, 'base64');
  const img = await Jimp.read(buf);
  img.resize(THUMB, THUMB).grayscale();

  const pixels = new Float32Array(THUMB * THUMB);
  let i = 0;
  img.scan(0, 0, THUMB, THUMB, (_x, _y, idx) => {
    pixels[i++] = img.bitmap.data[idx]; // R = G = B sau grayscale
  });
  return pixels;
}

function ncc(a, b) {
  const n = a.length;
  let sumA = 0, sumB = 0;
  for (let i = 0; i < n; i++) { sumA += a[i]; sumB += b[i]; }
  const mA = sumA / n;
  const mB = sumB / n;

  let num = 0, denA = 0, denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - mA;
    const db = b[i] - mB;
    num  += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  return denom === 0 ? 0 : num / denom;
}

async function compareFaces(storedBase64, capturedBase64) {
  const [pA, pB] = await Promise.all([
    getPixels(storedBase64),
    getPixels(capturedBase64),
  ]);
  const score = ncc(pA, pB);
  return {
    match: score >= THRESHOLD,
    score: parseFloat(score.toFixed(4)),
  };
}

module.exports = { compareFaces };
