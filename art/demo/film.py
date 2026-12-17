from graphics import *

parts = json.load(open("timeline.json"))
box = json.load(open("boxes.json"))
keys = list(parts)
FPS = 30
total = sum(p["frames"] for p in parts.values())


def chapter(n, word, t):
    a = out(0, 0.45, t)
    rect(86, 173, 45 * a, 3, 1, orange, a)
    label(word, 151, 182, orange, a, z=23)


def heading(word, t, sub):
    title(word, 82, 199, t, 0.015, 70)
    body(sub, 86, 254, 32, muted, a=out(0.17, 0.6, t), m=841)


def credit(t=1):
    txt("EMBR", 1650, 174, 24, pale, 560, t)


def tick(x, y, v=orange, q=1):
    if q <= 0:
        return
    line(x, y, x + 9 * min(1, 3 * q), y + 9 * min(1, 3 * q), v, 1, 4)
    if q > 0.33:
        line(
            x + 9,
            y + 9,
            x + 9 + 19 * lim((q - 0.33) / 0.67),
            y + 9 - 21 * lim((q - 0.33) / 0.67),
            v,
            1,
            4,
        )


def pop(t, d=0):
    return out(d, d + 0.47, t)


def fillrow(x, y, w, txt1, txt2, t, d, v=white):
    a = pop(t, d)
    y += 20 * (1 - a)
    body(txt1, x, y, 29, muted, 450, a)
    txt(txt2, x + w, y + 1, 36, v, 650, a, 1)
    line(x, y + 28, x + w, y + 28, "766057", 0.45 * a, 1.5)


def arrow(x, y, t, w=75, v=orange):
    q = out(0, 0.55, t)
    line(x, y, x + w * q, y, v, q, 4)
    line(x + w * q - 13, y - 13, x + w * q, y, v, q, 4)
    line(x + w * q - 13, y + 13, x + w * q, y, v, q, 4)


def opening(t, d, poster=False):
    background(t, "hero")
    xx = 1393 + 18 * cos(0.8 * t)
    yy = 535 + 8 * sin(t)
    q = out(0.0, 2.05, t)
    z = 806 + 372 * (1 - q) + 14 * sin(1.6 * t)
    orbit(t, xx, yy, False, pop(t))
    token(t, xx, yy, z, int(round(t * 30)) if t < 2.14 and not poster else -1)
    orbit(t, xx, yy, True, pop(t))
    if poster:
        label("Solana launch simulator", 93, 304)
        title("Launch tokens.", 86, 468, 1, z=128)
        title("Your way.", 86, 612, 1, z=142, v=orange)
        body("Meteora DBC   /   Raydium LaunchLab", 94, 737, 36, white)
        addbrand(86, 95, 69)
        return
    y = 531 - 148 * sm(2.98, 3.6, t)
    label("Token supply", 92, y - 158, orange, pop(t, 0.08))
    title("100", 86, y, t, 0.14, z=165, v=white)
    arrow(371, y - 52, t - 1.89, 104)
    p = out(1.98, 2.47, t)
    txt("1B", 515 + 45 * (1 - p), y, 165, orange, 650, p)
    title("tokens", 89, y + 101, t, 0.33, z=78, v=muted)
    title("Same starting", 86, 713, t, 3.35, 101)
    title("valuation?", 86, 834, t, 3.58, 123, orange)
    addbrand()
    bug(t)


def intro(t, d):
    pos = key(
        t,
        [
            (0, 640, 360, 1280),
            (2.1, 640, 360, 1280),
            (4.35, 574, 557, 1120),
            (5.15, 574, 557, 1120),
            (6.47, 640, 463, 1270),
            (d, 640, 463, 1270),
        ],
    )
    m = camera("home", *pos)
    bx, by, bw, bh = box["home"][".compare"]
    compare_button = bx + bw / 2, by + bh / 2
    x, y = key(
        t,
        [
            (0, 586, 299),
            (1.2, 586, 299),
            (2.45, 261, 419),
            (4.2, 218, 602),
            (5.1, 398, 592),
            (5.78, 850, 507),
            (6.5, *compare_button),
        ],
    )
    cur(*m(x, y), t - 6.57, sm(0.4, 1.1, t))


def choice(t, d):
    background(t, "warm")
    pic("meteora.png", 100, 251, 114, 114, pop(t, 0.04))
    title("Meteora", 103, 491, t, 0.11, 102)
    title("DBC", 103, 595, t, 0.2, 102, orange)
    a = pop(t, 1.7)
    line(109, 665, 515, 665, "6c554d", a, 1.5)
    body("Minimum supply", 110, 734, 32, a=a)
    title("100 tokens", 105, 818, t, 2.14, 70, pale)
    m = middle(
        "compare",
        [191, 532, 898, 516],
        1230 + 140 * (1 - pop(t)),
        534,
        1204 + 21 * t / d,
        29,
        pop(t),
    )
    focus(*m(504, 710), 375, 57, t - 2, 10)
    x, y = key(
        t,
        [
            (0, 974, 850),
            (1.2, 974, 850),
            (2.4, 628, 740),
            (3.29, 612, 740),
            (4.24, 576, 971),
        ],
    )
    cur(*m(x, y), t - 4.35, sm(0.4, 0.75, t))


def identity(t, d):
    pos = key(
        t,
        [
            (0, 640, 426, 1280),
            (0.94, 355, 465, 610),
            (2.8, 355, 465, 606),
            (4.8, 355, 465, 614),
        ],
    )
    k = "empty" if t < 2.82 else "billion"
    m = camera(k, *pos)
    if 0.8 < t < 2.82:
        k = (
            "name" + str(1 + min(4, int((t - 0.80) * 7.9)))
            if t < 1.7
            else "symbol" + str(1 + min(3, int((t - 1.7) * 9)))
        )
        x, y = m(140, 395)
        u, v = m(650, 515)
        pic(asset(k), x, y, u - x, v - y)
    xy = key(
        t,
        [
            (0, 460, 391),
            (0.58, 290, 462),
            (1.17, 295, 469),
            (1.62, 533, 469),
            (2.06, 533, 469),
            (2.68, 125, 454),
            (3.07, 125, 454),
            (3.8, 262, 522),
            (4.74, 352, 533),
        ],
    )
    cur(
        *m(*xy),
        t - max((x for x in [0.68, 1.63, 2.73] if x <= t), default=-5),
        1 - sm(3.37, 4.13, t),
    )
    focus(*m(80, 409), 265, 272, t - 2.88, 36, orange, 0.85)


def scale(t, d):
    background(t)
    heading("Change the supply.", t, "Keep the standard curve and the 80 SOL target.")
    k = "billion" if t < 3.83 else "hundred"
    s = pop(t)
    a = pop(t, 0.13)
    m = middle(k, [62, 303, 585, 326], 483, 618 + 46 * (1 - s), 822 + 16 * t / d, 30, s)
    w = 863 + 12 * t / d
    m2 = middle(k, [673, 225, 546, 473], 1405, 618 + 42 * (1 - a), w, 29, a)
    focus(*m(83, 565), 765, 79, t - 1.6, 21)
    xy = key(
        t,
        [
            (0.53, 399, 489),
            (1.8, 465, 593),
            (2.64, 588, 591),
            (3.71, 509, 591),
            (4.07, 509, 591),
            (5.33, 379, 638),
        ],
    )
    cur(*m(*xy), t - 3.83, sm(0.46, 0.92, t) * (1 - sm(4.24, 4.89, t)))
    focus(*m2(689, 615), 243, 116, t - 3.91, 18)


def proof(t, d):
    background(t)
    title("Same valuation.", 90, 238, t, 0.0, 90)
    title("Different unit price.", 90, 338, t, 0.12, 90, orange)
    for i, (a, b) in enumerate(
        [("100 tokens", "0.25 SOL"), ("1 billion tokens", "0.000000025 SOL")]
    ):
        q = pop(t, 0.37 + i * 0.52)
        xx = 95 + (1 - q) * 26
        body(a, xx, 460 + 161 * i, 35, muted, a=q)
        txt(b, xx, 529 + 161 * i, 56, white, 650, q)
        line(96, 560 + 161 * i, 747, 560 + 161 * i, "514139", q * 0.7)
    q = pop(t, 2.34)
    label("Initial valuation", 96, 830, pale, q)
    title("25 SOL", 93, 931, t, 3.55, 98, orange)
    # valuations are the same function for both supplies
    x0 = 967
    x1 = 1765
    y0 = 824
    y1 = 325
    label("Fully diluted valuation", 900, 235, white, pop(t, 0.2), z=22)
    body("SOL", 1771, 235, 24, muted, 560, 1, 1)
    for j in range(5):
        y = lerp(y0, y1, j / 4)
        line(x0, y, x1, y, "443936", 0.85, 1.6)
        body(str(j * 100), x0 - 24, y + 8, 24, muted, align=1)
        x = lerp(x0, x1, j / 4)
        body(str(j * 20) + "%", x, y0 + 46, 24, muted, align=0.5)
        line(x, y1, x, y0, "443936", 0.5)
    body("Supply sold", 1366, 936, 28, muted, align=0.5)

    def xy(q):
        return lerp(x0, x1, q), lerp(y0, y1, (25 / (1 - 0.75 * q) ** 2) / 400)

    q = sm(0.82, 4.12, t)
    p = sk.Path()
    p.moveTo(*xy(0))
    for j in range(121):
        p.lineTo(*xy(q * j / 120))
    fill = sk.Path(p)
    fill.lineTo(xy(q)[0], y0)
    fill.lineTo(x0, y0)
    fill.close()
    c.drawPath(
        fill,
        sk.Paint(
            Shader=sk.GradientShader.MakeLinear(
                [(0, y1), (0, y0)], [color("ff7938", 0.42), color("fc6135", 0.03)]
            )
        ),
    )
    for sw, a in ((24, 0.045), (15, 0.12), (6, 1)):
        c.drawPath(p, paint(orange, a, sw))
    for f in [0, q]:
        x, y = xy(f)
        glow(x, y, 57, orange, 0.58)
        dot(x, y, 11, orange)
        dot(x, y, 6, "fff6ed")
    if t > 5.12:
        f = sm(5.12, 8.16, t)
        x, y = xy(f)
        glow(x, y, 90, pale, 0.62)
        dot(x, y, 13, "fff2de")
        p = sk.Path()
        p.moveTo(*xy(0))
        for j in range(121):
            p.lineTo(*xy(f * j / 120))
        c.drawPath(p, paint(pale, 0.96, 3.5))
    a = pop(t, 2.76)
    body("25 SOL", x0 + 4, y0 - 76, 33, pale, 650, a)
    a = pop(t, 4.03)
    body("400 SOL", x1 - 32, y1 - 15, 33, pale, 650, a, 1)


def split(t, d):
    background(t)
    label("Standard preset", 106, 260, orange, pop(t))
    title("Where do the", 103, 389, t, 0.12, 93)
    title("tokens go?", 103, 491, t, 0.22, 93)
    for i, (v, z, name) in enumerate(
        [(orange, "80", "Bonding curve"), ("ffd4a1", "20", "Liquidity pool")]
    ):
        y = 675 + 138 * i
        q = pop(t, [1.42, 3.53][i])
        txt(z, 106, y, 98, v, 650, q)
        body(name, 297, y - 16, 46, white, 560, q)
    q = sm(1.1, 2.84, t)
    s = sm(3.58, 5.3, t)
    for i in range(100):
        x = 1080 + i % 10 * 72
        y = 206 + i // 10 * 72 + sm(3.52, 4.34, t) * (30 if i >= 80 else -6)
        b = pop(t, 0.005 * i)
        dot(x, y + 10 * (1 - b), 24 * b, "342823")
        dot(x, y + 10 * (1 - b), 24 * b, "684a39", 1, 1.2)
        a = sm(i - 1, i + 3, q * 84) if i < 80 else sm(i - 80, i - 77, s * 23)
        if t < 1.1 and i < 80:
            a = 0
        if a > 0:
            col = orange if i < 80 else "ffd4a1"
            dot(x, y, (24 + 2 * sin(pi * a)) * a, col)
            dot(x, y, 17 * a, "782c13", 0.33, 1.1)
            rect(x - 6, y - 6, 12, 12, 6, "9f330e", 0.61)


def paired(t, d, which):
    background(t)
    if which == "curve":
        heading(
            "Shape the curve.", t, "Change the entry price and keep the same target."
        )
        step = round(sm(2.08, 3.36, t) * 15)
        k = ("hundred" if t < 0.96 else "custom") if not step else "bend" + str(step)
        src = [62, 645, 585, 320]
        h = 843 * 320 / 585
        if t < 0.96:
            src = [62, 645, 585, 320]
        px = key(
            t,
            [
                (0.15, 370, 693),
                (0.9, 557, 721),
                (1.19, 557, 721),
                (2, 353, 901),
                (3.38, 209, 901),
                (3.69, 209, 901),
                (4.38, 320, 1025),
            ],
        )
        click = 0.96 if t < 2.08 else 2.08
        v = 1 - sm(3.66, 4.2, t)
    elif which == "target":
        heading("Set the migration target.", t, "How much SOL must the curve collect?")
        step = round(sm(1.78, 3.92, t) * 20)
        k = "target" + str(step) if step else "bend15"
        src = [62, 959, 585, 111]
        h = 843 * 111 / 585
        px = key(
            t,
            [
                (0.22, 510, 961),
                (1.68, 213, 1028),
                (1.77, 213, 1028),
                (3.93, 308, 1028),
                (4.29, 308, 1028),
                (5.24, 464, 1060),
            ],
        )
        click = 1.78
        v = 1 - sm(4.18, 5.04, t)
    else:
        heading(
            "Choose the float.",
            t,
            "A vesting schedule limits the amount available at launch.",
        )
        step = round(sm(3.67, 5.04, t) * 15)
        k = "target20" if t < 2.86 else "vest" + str(step)
        src = [62, 1173, 585, 192 if t >= 2.86 else 42]
        h = 843 * src[3] / 585
        px = key(
            t,
            [
                (0.68, 367, 1194),
                (2.72, 601, 1195),
                (2.92, 601, 1195),
                (3.61, 597, 1277),
                (5.06, 262, 1277),
                (5.45, 262, 1277),
                (6.2, 364, 1339),
            ],
        )
        click = 2.86 if t < 3.65 else 3.65
        v = 1 - sm(5.38, 5.99, t)
    a = pop(t)
    x = 492
    y = {"curve": 624, "target": 483, "float": 592}[which] + (1 - a) * 38
    if which == "float":
        y = 602 - (1 - sm(2.86, 3.24, t)) * 108 + (1 - a) * 36
    m = middle(k, src, x, y, 843, 24 if which != "float" or t >= 2.86 else 17, a)
    if which == "float":
        src2 = [673, 719, 546, 187 if t >= 2.86 else 158]
        y2 = 605
    else:
        src2 = [673, 225, 546, 473]
        y2 = 615
    m2 = middle(k, src2, 1409, y2 + (1 - pop(t, 0.10)) * 59, 868, 31, pop(t, 0.10))
    if which == "curve":
        focus(*m2(683, 622), 251, 98, t - 3.43)
        focus(*m2(1054, 622), 239, 98, t - 4.3)
    if which == "target":
        title("80 SOL", 97, 757, t, 0.45, 74, muted)
        arrow(353, 730, t - 2.54, 94)
        title("120 SOL", 490, 757, t, 3.16, 75, orange)
        title("+40 SOL to migrate", 99, 847, t, 4.85, 45, white)
        focus(*m2(1051, 622), 248, 98, t - 4.17)
    if which == "float":
        focus(*m2(691, 861), 807, 53, t - 5.02)
        title("25 of 100 tokens vest", 85, 867, t, 5.03, 50, pale)
    cur(*m(*px), t - click, sm(0.37, 0.75, t) * v)


def buy(t, d):
    background(t)
    label("Creator buy", 94, 233, orange, pop(t))
    title("Test the first", 88, 361, t, 0.07, 92)
    title("purchase.", 88, 463, t, 0.14, 92)
    fillrow(93, 621, 584, "Max. unlocked share", "5%", t, 0.55)
    fillrow(93, 720, 584, "Max. price impact", "20%", t, 0.75)
    body("Estimates before fees", 94, 814, 29, muted, a=pop(t, 0.9))
    k = "vest15" if t < 2.07 else "over" if t < 5.45 else "valid"
    x = 1298
    m = middle(
        k,
        [62, 1073, 585, 102],
        x,
        454 + 56 * (1 - pop(t, 0.22)),
        1091,
        30,
        pop(t, 0.22),
    )
    xy = key(
        t,
        [
            (0, 362, 1124),
            (1.65, 505, 1118),
            (2.07, 509, 1118),
            (2.61, 555, 1168),
            (3.69, 565, 1184),
            (5.07, 501, 1118),
            (5.48, 503, 1118),
            (6.15, 578, 1158),
        ],
    )
    q = pop(t, 2.26) * (1 - sm(5.32, 5.56, t))
    if q > 0:
        middle("over", [87, 1436, 535, 64], x, 668 + 34 * (1 - q), 997, 19, q, False)
    q = pop(t, 5.5)
    if q > 0:
        m2 = middle(
            "valid", [672, 923, 547, 54], x, 670 + 28 * (1 - q), 1040, 23, q, False
        )
        a = sm(5.85, 6.36, t)
        px, py = between(m(*xy), m2(1051, 949), a)
        cur(px, py, t - 6.7, 1)
    else:
        cur(*m(*xy), t - (5.12 if t > 4.87 else 1.76), pop(t, 0.55))


def review(t, d):
    background(t)
    pic("ember.png", 97, 240, 95, 95, a=pop(t), r=26)
    title("Ember", 213, 311, t, 0.09, 73)
    body("$EMBR", 469, 309, 36, muted, 560, pop(t, 0.25))
    title("Review the plan.", 89, 466, t, 0.32, 86, maxw=710)
    fillrow(94, 601, 656, "Curve / pool / vested", "60% / 15% / 25%", t, 1.38, pale)
    fillrow(94, 703, 656, "Curve fee / pool fee", "1% / 0.25%", t, 2.63)
    fillrow(94, 805, 656, "Est. migration price", "8 SOL", t, 3.89, orange)
    m = middle(
        "review",
        [398, 465, 484, 506],
        1358 + 18 * (1 - pop(t)),
        541 + 66 * (1 - pop(t)),
        785 + 19 * sm(0, d, t),
        31,
        pop(t),
    )
    for y, st, stop in [(623, 1.35, 2.5), (819, 2.62, 3.87), (707, 3.94, 6)]:
        focus(*m(415, y), 736, 38, t - st, 8, a=1 - sm(stop - 0.2, stop, t))


def save(t, d):
    background(t, "blue" if t > 4.33 else "warm")
    a = pop(t)
    title("Save a copy.", 84 - 980 * sm(1.54, 2.04, t), 190, t, z=72)
    body(
        "Return to your draft from this browser.",
        88 - 980 * sm(1.54, 2.04, t),
        241,
        31,
        muted,
        a=pop(t, 0.18),
    )
    q = sm(1.54, 2.25, t)
    m = middle(
        "valid" if t < 0.91 else "saved",
        [672, 718, 548, 261],
        951 - 1680 * q,
        576 + 33 * (1 - a),
        1275,
        32,
        a,
        False,
    )
    if t >= 0.91:
        middle(
            "saved",
            [528, 1503, 224, 47],
            951 - 1680 * q,
            914,
            446,
            35,
            pop(t, 0.95),
            False,
        )
    if t < 2.1:
        xy = key(
            t, [(0, 1003, 888), (0.76, 767, 949), (1.21, 767, 949), (1.87, 839, 954)]
        )
        cur(*m(*xy), t - 0.89, 1 - sm(1.27, 1.63, t))
    if t > 1.54:
        title("Switch to Raydium.", 81, 212, t, 1.97, 74, white)
        body("Restore the standard preset first.", 87, 273, 31, muted, a=pop(t, 2.07))
        k = "valid" if t < 2.98 else "restored" if t < 4.44 else "raywarn"
        m = middle(k, [62, 308, 585, 444], 1350 + 1240 * (1 - q), 564, 950, 31, q)
        if t > 2.05:
            s = pop(t, 2.15)
            pic("../../public/raydium.png", 101, 416, 118, 118, s)
            title("Raydium", 98, 663, t, 2.31, 102)
            title("LaunchLab", 98, 768, t, 2.42, 102, ice)
            xy = key(
                t,
                [
                    (2.08, 461, 749),
                    (2.79, 574, 673),
                    (3.17, 574, 673),
                    (4.21, 501, 377),
                    (4.93, 501, 377),
                    (5.4, 568, 511),
                ],
            )
            cur(
                *m(*xy),
                t - (2.98 if t < 4.27 else 4.44),
                pop(t, 2.12) * (1 - sm(4.8, 5.28, t)),
            )


def ray(t, d):
    background(t, "blue")
    heading("Check the supply limit.", t, "Raydium LaunchLab   /   SOL configuration")
    q = pop(t)
    k = "raywarn" if t < 5.34 else "rayvalid"
    x = 574
    m = middle(k, [62, 311, 585, 361], x - 114 * (1 - q), 609, 982, 30, q)
    label("Minimum supply", 1166, 430, ice, pop(t, 0.4))
    title("10,000,000", 1160, 535, t, 0.89, 91)
    if t < 5.46:
        b = pop(t, 1.14) * (1 - sm(5.27, 5.5, t))
        middle(
            "raywarn", [87, 1108, 535, 45], 1489, 683 + (1 - b) * 26, 666, 13, b, False
        )
        focus(*m(82, 591), 911, 99, t - 1.6, 18, ice)
    else:
        s = pop(t, 5.38)
        tick(1168, 626, ice, s)
        body("1B meets the minimum", 1216, 639, 36, white, 560, s)
        m2 = middle(
            "rayvalid", [672, 894, 548, 54], 1491, 761 + 19 * (1 - s), 684, 18, s, False
        )
    xy = key(
        t,
        [
            (0.35, 575, 487),
            (1.65, 347, 532),
            (3.06, 285, 590),
            (5.14, 594, 624),
            (5.51, 594, 624),
        ],
    )
    xx, yy = m(*xy)
    if t >= 5.46:
        xx, yy = between((xx, yy), m2(1050, 917), ease(5.72, 7.13, t))
    cur(xx, yy, t - (5.34 if t < 7.54 else 7.63), sm(0.44, 1.35, t))


def export(t, d):
    background(t, "blue")
    q = pop(t)
    e = sm(1.5, 2.42, t)
    x = 566 - 26 * e
    m = middle("rayreview", [398, 810, 484, 325], x, 540 + (1 - q) * 56, 939, 28, q)
    focus(*m(415, 863), 864, 166, t - 0.1, 18, ice, 0.85)
    xy = key(t, [(0, 668, 903), (1.2, 744, 1091), (1.78, 744, 1091)])
    cur(*m(*xy), t - 1.53, 1 - sm(1.68, 2.06, t))
    label("Launch plan", 1101, 270, ice, pop(t, 0.1))
    title("Export JSON.", 1094, 374, t, 0.23, 88)
    title("customora-EMBR.json", 1099, 492, t, 1.68, 48, white)
    if e:
        lines = [
            ("mode", '"simulation"'),
            ("protocol", '"raydium"'),
            ("supply", "1000000000"),
            ("target", "80"),
            ("buy", '"0.5"'),
        ]
        for j, (k, v) in enumerate(lines):
            u = pop(t, 2.05 + 0.23 * j)
            y = 577 + 49 * j
            txt(k, 1102, y, 31, muted, 450, u)
            txt(v, 1439, y, 34, ice, 560, u)
        tick(1105, 891, ice, pop(t, 4.6))
        body("No transaction sent", 1154, 902, 35, white, 560, pop(t, 4.76))


def outro(t, d):
    background(t, "hero")
    q = out(0, 0.98, t)
    x = 1413 + 130 * (1 - q) + 18 * cos(t * 0.73)
    y = 532 + 9 * sin(1.2 * t)
    orbit(t, x, y, False, q)
    token(t, x, y, 840 - 70 * sm(0, 5, t), -1, q)
    orbit(t, x, y, True, q)
    addbrand(100, 281, 90, pop(t))
    title("Design your launch.", 95, 507, t, 1.03, 103, white, maxw=903)
    title("Test every change.", 95, 632, t, 2.26, 103, orange, maxw=895)
    body("Solana launch simulator", 106, 783, 36, muted, 450, pop(t, 3))


def sceneAt(k, i):
    d = parts[k]["frames"] / FPS
    t = i / FPS
    if k in ["curve", "target", "float"]:
        paired(t, d, k)
    elif k == "question":
        opening(t, d)
    else:
        globals()[k](t, d)
    if k not in ["intro", "identity", "question", "outro"]:
        addbrand()
        bug(t)
        progress((parts[k]["start"] + i) / total)
    if k == "question":
        rect(0, 0, W, H, 0, ink, 1 - sm(0, 0.37, t))
    elif k == "outro":
        rect(0, 0, W, H, 0, ink, sm(d - 0.71, d, t))
