"""qr_svg.py – Offline-QR-Code-Generator (1:1 Python-Port von app/static/qr.js, ECC Level M, Version 1–10)."""

_EXP = [0] * 512
_LOG = [0] * 256
_x = 1
for _i in range(255):
    _EXP[_i] = _x
    _LOG[_x] = _i
    _x <<= 1
    if _x & 256:
        _x ^= 0x11D
for _i in range(255, 512):
    _EXP[_i] = _EXP[_i - 255]

_VERSIONS = [
    None,
    (16, 10, [(1, 16)], []),
    (28, 16, [(1, 28)], [6, 18]),
    (44, 26, [(1, 44)], [6, 22]),
    (64, 18, [(2, 32)], [6, 26]),
    (86, 24, [(2, 43)], [6, 30]),
    (108, 16, [(4, 27)], [6, 34]),
    (124, 18, [(4, 31)], [6, 22, 38]),
    (154, 22, [(2, 38), (2, 39)], [6, 24, 42]),
    (182, 22, [(3, 36), (2, 37)], [6, 26, 46]),
    (216, 26, [(4, 43), (1, 44)], [6, 28, 50]),
]


def _gf_mul(a: int, b: int) -> int:
    return 0 if (a == 0 or b == 0) else _EXP[_LOG[a] + _LOG[b]]


def _rs_encode(data, ec_len: int):
    gen = [1]
    for i in range(ec_len):
        nxt = [0] * (len(gen) + 1)
        for j, g in enumerate(gen):
            nxt[j] ^= g
            nxt[j + 1] ^= _gf_mul(g, _EXP[i])
        gen = nxt
    rem = [0] * ec_len
    for b in data:
        factor = b ^ rem[0]
        for j in range(ec_len - 1):
            rem[j] = rem[j + 1] ^ _gf_mul(gen[j + 1], factor)
        rem[ec_len - 1] = _gf_mul(gen[ec_len], factor)
    return rem


def _format_bits(mask: int) -> int:
    data = mask & 7
    rem = data << 10
    for i in range(14, 9, -1):
        if (rem >> i) & 1:
            rem ^= 0x537 << (i - 10)
    return ((data << 10) | rem) ^ 0x5412


def _version_bits(v: int) -> int:
    rem = v << 12
    for i in range(17, 11, -1):
        if (rem >> i) & 1:
            rem ^= 0x1F25 << (i - 12)
    return (v << 12) | rem


def qr_svg(text: str, size: int = 120, quiet: int = 4) -> str:
    raw = str(text or "").encode("utf-8")
    v = 0
    for cand in range(1, len(_VERSIONS)):
        cap = _VERSIONS[cand][0]
        hdr = 4 + (8 if cand <= 9 else 16)
        if hdr + len(raw) * 8 <= cap * 8:
            v = cand
            break
    if not v:
        return ""
    total_data, ec_per_block, groups, align = _VERSIONS[v]
    bits = []

    def push(val: int, nbits: int):
        for i in range(nbits - 1, -1, -1):
            bits.append((val >> i) & 1)

    push(0x4, 4)
    push(len(raw), 8 if v <= 9 else 16)
    for b in raw:
        push(b, 8)
    bits.extend([0] * min(4, total_data * 8 - len(bits)))
    while len(bits) % 8:
        bits.append(0)
    data = []
    for i in range(0, len(bits), 8):
        val = 0
        for j in range(8):
            val = (val << 1) | bits[i + j]
        data.append(val)
    pad = 0xEC
    while len(data) < total_data:
        data.append(pad)
        pad = 0x11 if pad == 0xEC else 0xEC

    blocks, ecs = [], []
    off = 0
    for cnt, blen in groups:
        for _ in range(cnt):
            blk = data[off:off + blen]
            off += blen
            blocks.append(blk)
            ecs.append(_rs_encode(blk, ec_per_block))
    cw = []
    for i in range(max(len(b) for b in blocks)):
        for blk in blocks:
            if i < len(blk):
                cw.append(blk[i])
    for i in range(ec_per_block):
        for ec in ecs:
            cw.append(ec[i])

    n = 17 + 4 * v
    mod = [[0] * n for _ in range(n)]
    func = [[0] * n for _ in range(n)]

    def put(r: int, c: int, val: int):
        if 0 <= r < n and 0 <= c < n:
            mod[r][c] = 1 if val else 0
            func[r][c] = 1

    for r0, c0 in ((0, 0), (0, n - 7), (n - 7, 0)):
        for r in range(-1, 8):
            for c in range(-1, 8):
                on = 0 <= r <= 6 and 0 <= c <= 6 and (r in (0, 6) or c in (0, 6) or (2 <= r <= 4 and 2 <= c <= 4))
                put(r0 + r, c0 + c, 1 if on else 0)
    for r0 in align:
        for c0 in align:
            if func[r0][c0]:
                continue
            for r in range(-2, 3):
                for c in range(-2, 3):
                    put(r0 + r, c0 + c, 1 if max(abs(r), abs(c)) != 1 else 0)
    for i in range(8, n - 8):
        if not func[6][i]:
            put(6, i, 1 if i % 2 == 0 else 0)
        if not func[i][6]:
            put(i, 6, 1 if i % 2 == 0 else 0)
    put(4 * v + 9, 8, 1)
    for i in range(9):
        func[8][i] = func[8][i] or 1
        func[i][8] = func[i][8] or 1
    for i in range(n - 8, n):
        func[8][i] = func[8][i] or 1
        func[i][8] = func[i][8] or 1
    if v >= 7:
        vb = _version_bits(v)
        for i in range(18):
            bit = (vb >> i) & 1
            r, c = i // 3, n - 11 + (i % 3)
            put(r, c, bit)
            put(c, r, bit)

    bi = 0
    tot = len(cw) * 8
    right = n - 1
    while right >= 1:
        if right == 6:
            right = 5
        upward = ((right + 1) & 2) == 0
        for step in range(n):
            r = (n - 1 - step) if upward else step
            for j in range(2):
                c = right - j
                if func[r][c]:
                    continue
                mod[r][c] = ((cw[bi >> 3] >> (7 - (bi & 7))) & 1) if bi < tot else 0
                bi += 1
        right -= 2

    masks = [
        lambda r, c: (r + c) % 2 == 0,
        lambda r, c: r % 2 == 0,
        lambda r, c: c % 3 == 0,
        lambda r, c: (r + c) % 3 == 0,
        lambda r, c: (r // 2 + c // 3) % 2 == 0,
        lambda r, c: ((r * c) % 2) + ((r * c) % 3) == 0,
        lambda r, c: (((r * c) % 2) + ((r * c) % 3)) % 2 == 0,
        lambda r, c: (((r + c) % 2) + ((r * c) % 3)) % 2 == 0,
    ]

    def write_fmt(m, mask):
        fb = _format_bits(mask)
        for i in range(6):
            m[8][i] = (fb >> (14 - i)) & 1
        m[8][7] = (fb >> 8) & 1
        m[8][8] = (fb >> 7) & 1
        m[7][8] = (fb >> 6) & 1
        for i in range(9, 15):
            m[14 - i][8] = (fb >> (14 - i)) & 1
        for i in range(7):
            m[n - 1 - i][8] = (fb >> (14 - i)) & 1
        for i in range(7, 15):
            m[8][n - 15 + i] = (fb >> (14 - i)) & 1

    def penalty(m):
        sc = 0
        for r in range(n):
            run = 1
            for c in range(1, n):
                if m[r][c] == m[r][c - 1]:
                    run += 1
                    sc += 3 if run == 5 else (1 if run > 5 else 0)
                else:
                    run = 1
        for c in range(n):
            run = 1
            for r in range(1, n):
                if m[r][c] == m[r - 1][c]:
                    run += 1
                    sc += 3 if run == 5 else (1 if run > 5 else 0)
                else:
                    run = 1
        dark = 0
        for r in range(n):
            for c in range(n):
                dark += m[r][c]
                if r + 1 < n and c + 1 < n:
                    v0 = m[r][c]
                    if v0 == m[r][c + 1] == m[r + 1][c] == m[r + 1][c + 1]:
                        sc += 3
        sc += int(abs((dark * 100) / (n * n) - 50) // 5) * 10
        return sc

    best, best_sc = None, 10**9
    for mk, fn in enumerate(masks):
        m = [row[:] for row in mod]
        for r in range(n):
            for c in range(n):
                if not func[r][c] and fn(r, c):
                    m[r][c] ^= 1
        write_fmt(m, mk)
        sc = penalty(m)
        if sc < best_sc:
            best, best_sc = m, sc

    dim = n + quiet * 2
    path = "".join(f"M{c + quiet},{r + quiet}h1v1h-1z" for r in range(n) for c in range(n) if best[r][c])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" width="{size}" height="{size}" '
            f'role="img" aria-label="QR-Code" style="display:block;background:#fff">'
            f'<rect width="{dim}" height="{dim}" fill="#fff"/><path d="{path}" fill="#111"/></svg>')
