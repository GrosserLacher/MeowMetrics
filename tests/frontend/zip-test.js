const { create, read, crc32 } = require('../../app/static/local/zip.js');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
let fails = 0; const ok = (c, m) => { console.log((c ? '  OK  ' : ' FEHL ') + m); if (!c) fails++; };
const enc = (s) => new TextEncoder().encode(s);
ok(crc32(enc('123456789')) === 0xCBF43926, 'CRC32 stimmt mit dem Standardwert überein');
const e = [{ name: 'a.txt', data: enc('Hallo Welt') }, { name: 'uploads/ü ö.bin', data: new Uint8Array([0, 255, 1, 2, 3]) }, { name: 'leer', data: new Uint8Array(0) }];
const z = create(e), back = read(z);
ok(back.length === 3 && back.every((x, i) => x.name === e[i].name && Buffer.from(x.data).equals(Buffer.from(e[i].data))), 'Rundlauf mit Umlauten, Binärdaten und leerer Datei');
const bad = z.slice(); bad[30 + 'a.txt'.length] ^= 0xff;   // erstes Datenbyte von a.txt
let err = ''; try { read(bad); } catch (x) { err = x.message; }
ok(/Prüfsumme/.test(err), 'beschädigter Inhalt wird erkannt (' + err + ')');
let err2 = ''; try { read(new Uint8Array([1, 2, 3])); } catch (x) { err2 = x.message; }
ok(/keine ZIP/.test(err2), 'Müll wird abgelehnt');
try {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), 't.zip'); fs.writeFileSync(f, z);
    const out = execFileSync('python3', ['-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(",".join(sorted(z.namelist())))', f]).toString().trim();
    ok(out === ['a.txt', 'leer', 'uploads/ü ö.bin'].sort().join(','), 'Python liest die ZIP-Datei und prüft sie (' + out + ')');
} catch (x) { ok(false, 'Python-Prüfung: ' + x.message); }
console.log(fails ? `\n${fails} FEHLER` : '\nalles ok'); process.exit(fails ? 1 : 0);
