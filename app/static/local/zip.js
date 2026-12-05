/* local/zip.js – minimaler ZIP-Schreiber und -Leser (nur "gespeichert", ohne Kompression, mit CRC32). */
(function (root) {
    const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    const u8 = (s) => new TextEncoder().encode(s);
    const concat = (parts) => { const n = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

    function create(entries) {
        if (entries.length > 65535) throw new Error('Zu viele Dateien');
        const d = new Date();
        const dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
        const dd = ((((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate())) & 0xFFFF;
        const chunks = [], cds = [];
        let off = 0;
        for (const e of entries) {
            const nm = u8(e.name), data = e.data, crc = crc32(data);
            if (data.length > 0xFFFFFFFE || off > 0xFFFFFFFE) throw new Error('Sicherung zu groß');
            const h = new DataView(new ArrayBuffer(30));
            h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
            h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true);
            h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
            chunks.push(new Uint8Array(h.buffer), nm, data);
            const c = new DataView(new ArrayBuffer(46));
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
            c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true);
            c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true);
            c.setUint16(30, 0, true); c.setUint16(32, 0, true); c.setUint16(34, 0, true); c.setUint16(36, 0, true); c.setUint32(38, 0, true); c.setUint32(42, off, true);
            cds.push(new Uint8Array(c.buffer), nm);
            off += 30 + nm.length + data.length;
        }
        const cdSize = cds.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
        end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
        end.setUint32(12, cdSize, true); end.setUint32(16, off, true); end.setUint16(20, 0, true);
        return concat([...chunks, ...cds, new Uint8Array(end.buffer)]);
    }

    function read(b) {
        const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
        let e = -1;
        for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) { if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; } }
        if (e < 0) throw new Error('keine ZIP-Datei');
        const n = dv.getUint16(e + 10, true);
        let p = dv.getUint32(e + 16, true);
        const out = [];
        for (let i = 0; i < n; i++) {
            if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('Verzeichnis beschädigt');
            const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), cs = dv.getUint32(p + 20, true), us = dv.getUint32(p + 24, true);
            const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
            const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
            if (method !== 0) throw new Error('komprimierte ZIP-Dateien werden nicht unterstützt');
            if (lo + 30 > b.length || dv.getUint32(lo, true) !== 0x04034b50) throw new Error('Datei-Kopf beschädigt: ' + name);
            const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
            if (start + cs > b.length) throw new Error('Datei abgeschnitten: ' + name);
            const data = b.slice(start, start + cs);
            if (cs !== us || crc32(data) !== crc) throw new Error('Prüfsumme falsch: ' + name);
            if (!name.endsWith('/')) out.push({ name, data });
            p += 46 + nl + el + cl;
        }
        return out;
    }

    const api = { create, read, crc32 };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LocalZip = api;
})(typeof window !== 'undefined' ? window : globalThis);
