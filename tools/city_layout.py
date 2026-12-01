"""A hand-shaped street network and deterministic, non-repeating urban lots."""

import math
import random


def distance(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(
        0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz or 1))
    )
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def curve(nodes):
    result = []
    for i in range(len(nodes) - 1):
        p0, p1, p2, p3 = (
            nodes[max(0, i - 1)],
            nodes[i],
            nodes[i + 1],
            nodes[min(len(nodes) - 1, i + 2)],
        )
        for k in range(6):
            t = k / 6
            result.append(
                {
                    axis: round(
                        0.5
                        * (
                            (2 * p1[j])
                            + (-p0[j] + p2[j]) * t
                            + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t
                            + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t * t * t
                        ),
                        2,
                    )
                    for j, axis in enumerate(["x", "z"])
                }
            )
    result.append(dict(x=nodes[-1][0], z=nodes[-1][1]))
    return result


def build_layout(zones):
    rng = random.Random(2107)
    city = dict(
        version="2.0",
        name="해온동",
        width=480,
        height=400,
        scale=1,
        zones=zones,
        roads=[],
        roads_x=[],
        roads_z=[],
        buildings=[],
        anchors=[],
        cameras=[],
        blocks=[],
        parks=[],
        trees=[],
        landmarks=[],
    )
    grid = {}
    for c in range(6):
        for r in range(5):
            grid[c, r] = (
                -195
                + c * 78
                + (rng.randint(-14, 14) if 0 < c < 5 else rng.randint(-5, 5)),
                -156 + r * 78 + rng.randint(-13, 13),
            )

    def road(name, nodes, width=8, kind="street"):
        city["roads"].append(
            dict(
                id=f'road-{len(city["roads"])}',
                name=name,
                width=width,
                kind=kind,
                points=curve(nodes),
            )
        )

    # Curving spines, broken cross streets, junctions and connected market alleys.
    for c in range(6):
        road(
            ["해안로", "시장길", "마을길", "중앙로", "등대로", "공원로"][c],
            [grid[c, r] for r in range(5)],
            11 if c in (0, 3) else 7,
            "arterial" if c in (0, 3) else "street",
        )
    for r in (0, 2, 4):
        road(
            ["북문길", "중앙가로", "바닷길"][r // 2],
            [grid[c, r] for c in range(6)],
            10 if r == 2 else 8,
        )
    road("시장 안길", [grid[0, 1], (-169, -68), (-143, -61), grid[2, 1]], 5, "alley")
    road("주택 골목", [grid[1, 3], (-94, 96), (-68, 91), (-53, 115)], 4, "alley")
    road("등대 진입길", [grid[3, 1], (71, -95), (98, -84), grid[5, 1]], 7)
    road(
        "해안 순환로",
        [
            grid[0, 4],
            (-149, 177),
            (-82, 170),
            (-16, 180),
            (62, 168),
            (145, 179),
            grid[5, 4],
        ],
        12,
        "arterial",
    )
    road(
        "해온대로",
        [
            (-226, 105),
            (-164, 78),
            (-104, 50),
            (-48, 26),
            (14, -12),
            (76, -50),
            (139, -107),
            (218, -151),
        ],
        13,
        "arterial",
    )
    road(
        "광장 둘레길",
        [
            (-49, -49),
            (-20, -64),
            (20, -55),
            (43, -30),
            (32, -3),
            (5, 8),
            (-25, -9),
            (-49, -49),
        ],
        5,
        "street",
    )
    for i, (start, end) in enumerate(
        [
            ((-175, -154), (-154, -117)),
            ((-127, 9), (-149, 34)),
            ((-28, 77), (-9, 103)),
            ((104, 3), (89, 32)),
            ((149, 78), (170, 102)),
            ((40, 139), (21, 155)),
        ]
    ):
        road(
            f"생활골목 {i+1}",
            [start, ((start[0] + end[0]) / 2 + 9, (start[1] + end[1]) / 2), end],
            4,
            "alley",
        )
    # Keep the original incident/camera coordinates, including stored reports.
    for col in range(5):
        for row in range(4):
            cx, cz = (col - 2) * 78, (row - 1.5) * 78
            i = col * 4 + row
            city["blocks"].append(dict(x=cx, z=cz, zone=zones[col]))
            for v, offset in enumerate([-4, 4]):
                city["anchors"].append(
                    dict(
                        id=f"anchor-{i}-{v}",
                        cell=i,
                        zone=zones[col],
                        x=cx - 23 + offset,
                        z=cz - 24,
                        variant=v,
                    )
                )
            city["cameras"].append(
                dict(
                    id=f"cam-{i+1:02d}",
                    name=f"{zones[col]} {row+1}번 CCTV",
                    zone=zones[col],
                    x=cx - 34,
                    y=7,
                    z=cz + 1,
                    yaw=math.atan2(11, -25),
                    pitch=-0.18,
                    fov=85,
                    range=160,
                )
            )
    city["parks"] = [
        dict(
            name="해온광장",
            kind="plaza",
            points=[
                [-37, -41],
                [-13, -52],
                [16, -46],
                [28, -24],
                [17, -8],
                [-11, -2],
                [-32, -17],
            ],
        ),
        dict(
            name="바다마을 쉼터",
            kind="park",
            points=[
                [-105, 116],
                [-78, 104],
                [-48, 120],
                [-46, 145],
                [-87, 151],
                [-109, 135],
            ],
        ),
        dict(
            name="해안 산책공원",
            kind="park",
            points=[
                [124, 118],
                [155, 110],
                [178, 121],
                [220, 113],
                [224, 148],
                [179, 160],
                [144, 151],
            ],
        ),
    ]
    city["landmarks"] = [
        dict(name="해안시장", kind="market", x=-161, z=-103),
        dict(name="바다마을", kind="village", x=-88, z=27),
        dict(name="중앙광장", kind="square", x=-3, z=-27),
        dict(name="등대상가", kind="mall", x=90, z=-104),
        dict(name="해안공원", kind="park", x=173, z=137),
    ]
    segments = [
        ((a["x"], a["z"]), (b["x"], b["z"]), r["width"])
        for r in city["roads"]
        for a, b in zip(r["points"], r["points"][1:])
    ]
    rays = [
        ((c["x"], c["z"]), (a["x"], a["z"]))
        for c in city["cameras"]
        for a in city["anchors"]
        if a["cell"] == int(c["id"][-2:]) - 1
    ]
    profiles = [
        ("shop", 27, (7, 15), (7, 14), (5, 11)),
        ("house", 24, (9, 18), (8, 16), (6, 16)),
        ("office", 16, (13, 25), (11, 22), (15, 37)),
        ("apartment", 16, (13, 23), (12, 22), (25, 62)),
        ("cafe", 15, (8, 19), (8, 17), (5, 13)),
    ]
    for zone, (kind, count, ws, ds, hs) in enumerate(profiles):
        attempts = 0
        while (
            sum(b["zone"] == zones[zone] for b in city["buildings"]) < count
            and attempts < 18000
        ):
            attempts += 1
            x = rng.uniform(-226 + zone * 88, -141 + zone * 88)
            z = rng.uniform(-174, 168)
            w, d, h = rng.randint(*ws), rng.randint(*ds), rng.randint(*hs)
            radius = math.hypot(w, d) / 2
            if any(
                distance((x, z), a, b) < radius + width / 2 + 1
                for a, b, width in segments
            ):
                continue
            if any(distance((x, z), a, b) < radius + 4 for a, b in rays):
                continue
            if any(
                math.hypot(x - a["x"], z - a["z"]) < radius + 5 for a in city["anchors"]
            ):
                continue
            if any(
                math.hypot(x - b["x"], z - b["z"])
                < radius + math.hypot(b["w"], b["d"]) / 2 + 2
                for b in city["buildings"]
            ):
                continue
            if any(
                min(p[0] for p in park["points"]) - radius
                < x
                < max(p[0] for p in park["points"]) + radius
                and min(p[1] for p in park["points"]) - radius
                < z
                < max(p[1] for p in park["points"]) + radius
                for park in city["parks"]
            ):
                continue
            nearest = min(segments, key=lambda s: distance((x, z), s[0], s[1]))
            a, b, _ = nearest
            angle = math.atan2(b[0] - a[0], b[1] - a[1]) - math.pi / 2
            city["buildings"].append(
                dict(
                    x=round(x, 2),
                    z=round(z, 2),
                    w=w,
                    d=d,
                    h=h,
                    style=zone,
                    kind=kind,
                    rotation=round(angle, 4),
                    zone=zones[zone],
                    roof="pitched" if kind == "house" else "flat",
                    accent=rng.randrange(4),
                )
            )
    # A second camera per block, so most incidents are seen from two angles. Placed after the
    # buildings so the rng sequence (and the existing city) stays unchanged.
    def inside(x, z, margin):
        for b in city["buildings"]:
            c, s = math.cos(b["rotation"]), math.sin(b["rotation"])
            dx, dz = x - b["x"], z - b["z"]
            if abs(c * dx - s * dz) < b["w"] / 2 + margin and abs(s * dx + c * dz) < b["d"] / 2 + margin:
                return True
        return False

    def clear(p, q):
        steps = int(math.dist(p, q) * 2)
        return not any(inside(p[0] + (q[0] - p[0]) * t / steps, p[1] + (q[1] - p[1]) * t / steps, 0)
                       for t in range(1, steps))

    for i in range(20):
        col, row = divmod(i, 4)
        ax, az = (col - 2) * 78 - 23, (row - 1.5) * 78 - 24
        targets = [(a["x"], a["z"]) for a in city["anchors"] if a["cell"] == i]
        # Opposite side of the existing camera (south-west) first, then sweep both ways.
        for turn in (0, 20, -20, 40, -40, 60, -60, 80, -80, 100, -100):
            angle = math.radians(24 + turn)
            for reach in (26, 32, 22, 38):
                x, z = ax + reach * math.sin(angle), az - reach * math.cos(angle)
                if inside(x, z, 2) or any(math.hypot(x - c["x"], z - c["z"]) < 15 for c in city["cameras"]):
                    continue
                if all(clear((x, z), t) for t in targets):
                    break
            else:
                continue
            break
        else:
            raise SystemExit(f"no second camera spot for cell {i}")
        city["cameras"].append(
            dict(
                id=f"cam-{i+21:02d}",
                name=f"{zones[col]} {row+5}번 CCTV",
                zone=zones[col],
                x=round(x, 2),
                y=7,
                z=round(z, 2),
                yaw=math.atan2(ax - x, az - z),
                pitch=-0.18,
                fov=85,
                range=160,
            )
        )
        rays += [((x, z), t) for t in targets]
    # Street greenery follows individual plots; parks use clustered trees.
    for park in city["parks"]:
        if park["kind"] == "park":
            for _ in range(8):
                x = rng.uniform(
                    min(p[0] for p in park["points"]) + 4,
                    max(p[0] for p in park["points"]) - 4,
                )
                z = rng.uniform(
                    min(p[1] for p in park["points"]) + 4,
                    max(p[1] for p in park["points"]) - 4,
                )
                if all(math.hypot(x - a["x"], z - a["z"]) > 5 for a in city["anchors"]):
                    city["trees"].append(dict(x=round(x, 2), z=round(z, 2)))
    for b in city["buildings"][::3]:
        city["trees"].append(dict(x=b["x"] + b["w"] / 2 + 3, z=b["z"]))
    city["trees"] = [
        tree
        for tree in city["trees"]
        if all(distance((tree["x"], tree["z"]), a, b) > 3.5 for a, b in rays)
    ]
    return city
