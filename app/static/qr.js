/* qr.js – Offline-QR-Code-Generator (reines JS -> inline SVG, keine externen APIs, ECC Level M, Version 1–10).
   Nutzung: window.MMQR.svg(text, { size: 200 }) */
(function (root) {
  'use strict';

  // GF(256) Tabellen (Polynom 0x11d)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenPoly(deg) {
    let p = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(p.length + 1).fill(0);
      for (let j = 0; j < p.length; j++) {
        next[j] ^= p[j];
        next[j + 1] ^= gfMul(p[j], EXP[i]);
      }
      p = next;
    }
    return p;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      rem[ecLen - 1] = gfMul(gen[ecLen], factor);
    }
    return rem;
  }

  // Version 1..10, ECC Level M: [totalDataBytes, ecPerBlock, [[count, dataPerBlock], ...], alignPositions]
  const VERSIONS = [
    null,
    [16, 10, [[1, 16]], []],
    [28, 16, [[1, 28]], [6, 18]],
    [44, 26, [[1, 44]], [6, 22]],
    [64, 18, [[2, 32]], [6, 26]],
    [86, 24, [[2, 43]], [6, 30]],
    [108, 16, [[4, 27]], [6, 34]],
    [124, 18, [[4, 31]], [6, 22, 38]],
    [154, 22, [[2, 38], [2, 39]], [6, 24, 42]],
    [182, 22, [[3, 36], [2, 37]], [6, 26, 46]],
    [216, 26, [[4, 43], [1, 44]], [6, 28, 50]],
  ];

  function toUtf8(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
    const s = unescape(encodeURIComponent(str));
    const out = [];
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function pickVersion(byteLen) {
    for (let v = 1; v < VERSIONS.length; v++) {
      const cap = VERSIONS[v][0];
      const hdrBits = 4 + (v <= 9 ? 8 : 16);
      if (hdrBits + byteLen * 8 <= cap * 8) return v;
    }
    return 0;
  }

  function buildCodewords(bytes, v) {
    const [totalData, ecPerBlock, groups] = VERSIONS[v];
    const bits = [];
    const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    push(0x4, 4); // Byte-Modus
    push(bytes.length, v <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) push(bytes[i], 8);
    const maxBits = totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    let pad = 0xec;
    while (data.length < totalData) {
      data.push(pad);
      pad = pad === 0xec ? 0x11 : 0xec;
    }
    const blocks = [];
    const ecs = [];
    let offset = 0;
    for (const [count, len] of groups) {
      for (let i = 0; i < count; i++) {
        const blk = data.slice(offset, offset + len);
        offset += len;
        blocks.push(blk);
        ecs.push(rsEncode(blk, ecPerBlock));
      }
    }
    const out = [];
    const maxLen = Math.max(...blocks.map((b) => b.length));
    for (let i = 0; i < maxLen; i++) {
      for (const blk of blocks) if (i < blk.length) out.push(blk[i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecs) out.push(ec[i]);
    }
    return out;
  }

  function formatBits(mask) {
    // ECC Level M = 00
    const data = (0x0 << 3) | (mask & 7);
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(v) {
    let rem = v << 12;
    for (let i = 17; i >= 12; i--) {
      if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (v << 12) | rem;
  }

  function makeMatrix(v, codewords) {
    const n = 17 + 4 * v;
    const mod = Array.from({ length: n }, () => new Uint8Array(n));
    const func = Array.from({ length: n }, () => new Uint8Array(n));

    const set = (r, c, val) => {
      if (r < 0 || c < 0 || r >= n || c >= n) return;
      mod[r][c] = val ? 1 : 0;
      func[r][c] = 1;
    };

    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 &&
            (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          set(r0 + r, c0 + c, on);
        }
      }
    };
    finder(0, 0);
    finder(0, n - 7);
    finder(n - 7, 0);

    // Alignment patterns
    const pos = VERSIONS[v][3];
    for (const r0 of pos) {
      for (const c0 of pos) {
        if (func[r0][c0]) continue;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            set(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < n - 8; i++) {
      if (!func[6][i]) set(6, i, i % 2 === 0);
      if (!func[i][6]) set(i, 6, i % 2 === 0);
    }

    // Dark module + reserve format info
    set(4 * v + 9, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (!func[8][i]) func[8][i] = 1;
      if (!func[i][8]) func[i][8] = 1;
    }
    for (let i = n - 8; i < n; i++) {
      if (!func[8][i]) func[8][i] = 1;
      if (!func[i][8]) func[i][8] = 1;
    }

    // Version info (V7+)
    if (v >= 7) {
      const vb = versionBits(v);
      for (let i = 0; i < 18; i++) {
        const bit = (vb >> i) & 1;
        const r = Math.floor(i / 3);
        const c = n - 11 + (i % 3);
        set(r, c, bit);
        set(c, r, bit);
      }
    }

    // Daten platzieren (Zickzack von rechts nach links)
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let step = 0; step < n; step++) {
        const r = upward ? n - 1 - step : step;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (func[r][c]) continue;
          const bit = bitIdx < totalBits ? (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1 : 0;
          mod[r][c] = bit;
          bitIdx++;
        }
      }
    }

    const maskFn = [
      (r, c) => (r + c) % 2 === 0,
      (r) => r % 2 === 0,
      (_, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
    ];

    const writeFormat = (m, mask) => {
      const fb = formatBits(mask);
      for (let i = 0; i <= 5; i++) m[8][i] = (fb >> (14 - i)) & 1;
      m[8][7] = (fb >> 8) & 1;
      m[8][8] = (fb >> 7) & 1;
      m[7][8] = (fb >> 6) & 1;
      for (let i = 9; i < 15; i++) m[14 - i][8] = (fb >> (14 - i)) & 1;
      for (let i = 0; i < 7; i++) m[n - 1 - i][8] = (fb >> (14 - i)) & 1;
      for (let i = 7; i < 15; i++) m[8][n - 15 + i] = (fb >> (14 - i)) & 1;
    };

    const penalty = (m) => {
      let score = 0;
      for (let r = 0; r < n; r++) {
        let run = 1;
        for (let c = 1; c < n; c++) {
          if (m[r][c] === m[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < n; c++) {
        let run = 1;
        for (let r = 1; r < n; r++) {
          if (m[r][c] === m[r - 1][c]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      let dark = 0;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          dark += m[r][c];
          if (r + 1 < n && c + 1 < n) {
            const v0 = m[r][c];
            if (v0 === m[r][c + 1] && v0 === m[r + 1][c] && v0 === m[r + 1][c + 1]) score += 3;
          }
        }
      }
      score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
      return score;
    };

    let best = null;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const m = mod.map((row) => row.slice());
      const fn = maskFn[mask];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!func[r][c] && fn(r, c)) m[r][c] ^= 1;
        }
      }
      writeFormat(m, mask);
      const sc = penalty(m);
      if (sc < bestScore) {
        bestScore = sc;
        best = m;
      }
    }
    return best;
  }

  function encode(text) {
    const bytes = toUtf8(String(text || ''));
    const v = pickVersion(bytes.length);
    if (!v) return null;
    return makeMatrix(v, buildCodewords(bytes, v));
  }

  function svg(text, opts) {
    const m = encode(text);
    if (!m) return '';
    const quiet = (opts && opts.quiet) != null ? opts.quiet : 4;
    const size = (opts && opts.size) || 200;
    const n = m.length;
    const dim = n + quiet * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r][c]) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${size}" height="${size}" role="img" aria-label="QR-Code" style="display:block;max-width:100%;height:auto;border-radius:10px;background:#fff"><rect width="${dim}" height="${dim}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`;
  }

  const api = { encode, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MMQR = api;
})(typeof window !== 'undefined' ? window : globalThis);
