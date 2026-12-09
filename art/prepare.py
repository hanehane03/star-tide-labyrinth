from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
ORIGINALS = ROOT / "art" / "originals"
ASSETS = ROOT / "src" / "assets"


def load(name):
    return Image.open(ORIGINALS / f"{name}.png").convert("RGBA")


def split(image, cols, rows):
    for y in range(rows):
        for x in range(cols):
            yield image.crop((
                round(x * image.width / cols), round(y * image.height / rows),
                round((x + 1) * image.width / cols), round((y + 1) * image.height / rows),
            ))


def sprite(tile, extent=28, baseline=30, opacity_cutoff=105, size=32):
    alpha = tile.getchannel("A").point(lambda value: 255 if value >= opacity_cutoff else 0)
    tile.putalpha(alpha)
    box = alpha.getbbox()
    if not box:
        raise ValueError("空のスプライト")
    tile = ImageOps.contain(tile.crop(box), (extent, extent), Image.Resampling.NEAREST)
    frame = Image.new("RGBA", (size, size))
    frame.paste(tile, ((size - tile.width) // 2, baseline - tile.height))
    return frame


def sheet(name, frames, cols):
    size = frames[0].width
    atlas = Image.new("RGBA", (size * cols, size * ((len(frames) + cols - 1) // cols)))
    for i, tile in enumerate(frames):
        atlas.paste(tile, ((i % cols) * size, (i // cols) * size))
    atlas.save(ASSETS / f"{name}.webp", lossless=True)


def corridor_sheets():
    terrain = [tile.resize((32, 32), Image.Resampling.NEAREST)
               for tile in split(load("corridor-terrain"), 3, 2)]
    sheet("corridor-terrain", terrain, 3)
    for name, extents in (("props", (30, 30, 24, 18, 14, 26, 23, 22)), ("items", (28,) * 8)):
        frames = [sprite(tile, extent, 28, 150)
                  for tile, extent in zip(split(load(f"corridor-{name}"), 4, 2), extents)]
        sheet(f"corridor-{name}", frames, 4)

    frames = []
    for row, tiles in enumerate(split(load("corridor-enemies"), 1, 3)):
        poses = []
        for tile in split(tiles, 5, 1):
            alpha = tile.getchannel("A").point(lambda value: 255 if value >= 165 else 0)
            tile.putalpha(alpha)
            poses.append(tile.crop(alpha.getbbox()))
        scale = min((24, 26, 22)[row] / poses[0].height, 31 / max(pose.width for pose in poses),
                    28 / max(pose.height for pose in poses))
        for pose in poses:
            pose = pose.resize((round(pose.width * scale), round(pose.height * scale)), Image.Resampling.NEAREST)
            frame = Image.new("RGBA", (32, 32))
            frame.paste(pose, ((32 - pose.width) // 2, (29 if row < 2 else 25) - pose.height))
            frames.append(frame)
    sheet("corridor-enemies", frames, 5)


def dungeon_terrain_sheets():
    for region in ("tide", "depth", "far"):
        frames = [tile.resize((32, 32), Image.Resampling.NEAREST)
                  for tile in split(load(f"terrain-{region}"), 5, 3)]
        sheet(f"terrain-{region}", frames, 5)
    beacons = [sprite(tile, 22, 29, 150) for tile in split(load("terrain-beacons"), 3, 3)]
    sheet("terrain-beacons", beacons, 3)


def expanded_relic_sheets():
    for group in ("hunt", "ward", "trail"):
        name = f"relic-{group}"
        frames = [sprite(tile, 28, 28, 150) for tile in split(load(name), 4, 3)]
        sheet(name, frames, 4)


def keep_subject(tile, preserve_aspect=False):
    # Remove disconnected remnants from the generated transparent reward strip.
    tile = (ImageOps.contain(tile, (160, 160), Image.Resampling.NEAREST) if preserve_aspect
            else tile.resize((128, 128), Image.Resampling.NEAREST))
    alpha = tile.getchannel("A")
    remaining = {(x, y) for y in range(tile.height) for x in range(tile.width) if alpha.getpixel((x, y)) >= 190}
    largest = []
    while remaining:
        component = [remaining.pop()]
        for x, y in component:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
                neighbor = (x + dx, y + dy)
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    component.append(neighbor)
        if len(component) > len(largest):
            largest = component
    mask = Image.new("L", tile.size)
    for point in largest:
        mask.putpixel(point, 255)
    tile.putalpha(mask)
    return tile


def expanded_foe_sheets():
    for name in ("foes-tide", "foes-weft", "foes-veil", "boss-tide", "boss-stars"):
        boss = name.startswith("boss")
        size, count, standing, anchor = (48, 2, 39, 42) if boss else (32, 3, 25, 29)
        frames = []
        for row in split(load(name), 1, count):
            poses = []
            for tile in split(row, 5, 1):
                alpha = tile.getchannel("A").point(lambda value: 255 if value >= 180 else 0)
                tile.putalpha(alpha)
                poses.append(tile.crop(alpha.getbbox()))
            scale = min(standing / poses[0].height, (size - 1) / max(pose.width for pose in poses),
                        anchor / max(pose.height for pose in poses))
            for pose in poses:
                pose = pose.resize((round(pose.width * scale), round(pose.height * scale)), Image.Resampling.NEAREST)
                frame = Image.new("RGBA", (size, size))
                frame.paste(pose, ((size - pose.width) // 2, anchor - pose.height))
                frames.append(frame)
        sheet(name, frames, 5)
    rewards = [sprite(keep_subject(tile), 28, 28) for tile in split(load("boss-rewards"), 4, 1)]
    sheet("boss-rewards", rewards, 4)


def expedition_sheets():
    for name, cols, rows in (("tools", 4, 3), ("bags", 5, 1), ("traps", 4, 3)):
        key = f"expedition-{name}"
        raw = list(split(load(key), cols, rows))
        if name == "traps":
            raw = [keep_subject(tile) for tile in raw[:11]]
        frames = [sprite(tile, 28, 29, 150) for tile in raw]
        sheet(key, frames, cols)


def final_collection_sheets():
    for name in ("lantern", "ruins", "moon", "depth", "spire", "abyss", "endless", "silent", "altar", "deep", "wander"):
        key = f"final-foes-{name}"
        frames = []
        for row in split(load(key), 1, 5):
            poses = [keep_subject(tile, preserve_aspect=True) for tile in split(row, 5, 1)]
            if any(not pose.getbbox() for pose in poses):
                raise ValueError(f"{key} に空の敵姿勢があります")
            poses = [pose.crop(pose.getbbox()) for pose in poses]
            anchor = 25 if name in {"ruins", "depth"} and len(frames) in {0, 15} else 29
            scale = min(25 / poses[0].height, 30 / max(pose.width for pose in poses), anchor / max(pose.height for pose in poses))
            for pose in poses:
                pose = pose.resize((round(pose.width * scale), round(pose.height * scale)), Image.Resampling.NEAREST)
                frame = Image.new("RGBA", (32, 32))
                frame.paste(pose, ((32 - pose.width) // 2, anchor - pose.height))
                frames.append(frame)
        sheet(key, frames, 5)
    for name, count in (("relics-shore", 16), ("relics-current", 16), ("relics-gloam", 16), ("relics-night", 13),
                        ("tools-field", 14), ("tools-depth", 12)):
        key = f"final-{name}"
        tiles = list(split(load(key), 4, 4))
        frames = [sprite(keep_subject(tile, preserve_aspect=True), 28, 29) for tile in tiles[:count]]
        sheet(key, frames + [Image.new("RGBA", (32, 32)) for _ in range(16 - count)], 4)


def walk_sheet(costume, original):
    frames = [sprite(tile, 30, 31) for tile in split(load(original), 4, 4)]
    # The original SE idle and step are both drawn facing screen-left. Keep SW intact.
    for i in (2, 3):
        frames[i] = ImageOps.mirror(frames[i])
    sheet(f"mio{costume}-walk", frames, 4)


def attack_sheet(costume):
    # Each column is a heading, each row is ready, strike or recovery.
    east = list(split(load(f"mio{costume}-attack-east"), 4, 3))
    west = list(split(load(f"mio{costume}-attack-west"), 4, 3))
    frames = []
    for row in range(3):
        for tiles in (east, west):
            for column in range(4):
                tile = tiles[row * 4 + column]
                alpha = tile.getchannel("A").point(lambda value: 255 if value >= 170 else 0)
                tile.putalpha(alpha)
                left, top, right, bottom = alpha.getbbox()
                ready = tiles[column].getchannel("A").point(lambda value: 255 if value >= 170 else 0).getbbox()
                anchor = (ready[0] + ready[2]) / 2
                scale = 29 / (ready[3] - ready[1])
                tile = tile.crop((left, top, right, bottom)).resize((
                    round((right - left) * scale), round((bottom - top) * scale)
                ), Image.Resampling.NEAREST)
                frame = Image.new("RGBA", (40, 40))
                x, y = 20 + round((left - anchor) * scale), 35 - tile.height
                if x < 0 or y < 0 or x + tile.width > 40:
                    raise ValueError(f"攻撃セルの外にはみ出した {costume}, {row}, {column}")
                frame.paste(tile, (x, y))
                frames.append(frame)
    sheet(f"mio{costume}-attack", frames, 8)
    sheet(f"mio{costume}-dialogue",
          [sprite(tile, 46, 48, 170, size=48) for tile in split(load(f"mio{costume}-dialogue"), 4, 2)], 4)


walk_sheet("", "mio")
sheet("mio-actions", [sprite(tile, 30, 31) for tile in split(load("actions"), 4, 2)], 4)
walk_sheet("-moon", "moon-walk")
sheet("mio-moon-actions", [sprite(tile, 30, 31) for tile in split(load("moon-actions"), 4, 2)], 4)
attack_sheet("")
attack_sheet("-moon")
sheet("enemies", [sprite(tile, 29, 30) for tile in split(load("enemies"), 5, 2)], 5)
sheet("shop-foes", [sprite(load(name), 29, 30) for name in ("merchant", "pursuer")], 2)
sheet("boss", [sprite(load("astral-warden"), 30, 31, 170), sprite(load("orbit-shard"), 26, 29)], 2)
sheet("tide-foes", [sprite(load(name), 29, 30, 145) for name in ("tide-healer", "needle-fish")], 2)
sheet("tide-loot", [sprite(load(name), 26, 29, 145) for name in ("wake-needle", "ebb-mantle", "calm-sand")], 3)
sheet("sanctum", [tile.resize((32, 32), Image.Resampling.NEAREST) for tile in split(load("sanctum-tiles"), 3, 1)] +
      [sprite(load("undertow-sigil"), 27, 29, 145)], 4)
sheet("depths", [sprite(load("weft-matron"), 29, 30, 145)] +
      [sprite(load(name), 26, 29, 145) for name in ("undertide-comb", "float-sling", "flare-salt")], 4)
sheet("craft", [sprite(load(name), 27, 29, 145) for name in ("forge-spindle", "forge-mariner")], 2)
sheet("deep-traps", [sprite(load(name), 27, 29, 145) for name in ("trap-rust", "trap-haze", "trap-call", "trap-spill")], 4)
for terrain in ("spire-tiles", "abyss-tiles", "endless-tiles", "silent-tiles"):
    sheet(terrain, [tile.resize((32, 32), Image.Resampling.NEAREST) for tile in split(load(terrain), 2, 1)], 2)
sheet("trial-loot", [sprite(load(name), 27, 29, 145) for name in ("endless-glass", "silent-pearl")], 2)
sheet("lunar", [sprite(load(name), extent, 30, 150) for name, extent in (
    ("lunar-oracle", 30), ("lunar-lens", 27), ("glint-guard", 29),
    ("dawn-tonic", 26), ("star-net", 26), ("night-silk", 27))], 3)
sheet("special", [sprite(load("secret-wall"), 28, 30), sprite(load("secret-relic"), 28, 29)], 2)
sheet("dungeon-tiles", [tile.resize((32, 32), Image.Resampling.NEAREST) for tile in split(load("dungeon-tiles"), 2, 1)], 2)
extra = list(split(load("extras"), 4, 1))
relic = list(split(load("items"), 5, 4))
sheet("loot", [sprite(tile, 26, 29) for tile in relic[:18] + extra[:2] + relic[18:] + extra[2:3]], 8)
sheet("supplies", [sprite(tile, 25, 28) for tile in split(load("supplies"), 4, 4)], 4)
sheet("forge", [sprite(load(name), 28, 29) for name in ("forge-crucible", "forge-slot", "forge-beacon")], 3)
sheet("ritual", [sprite(load(name), 27, 29) for name in ("talisman-identify", "talisman-cleanse", "relic-unknown")], 3)
sprite(load("resonance"), 82, 88, size=96).save(ASSETS / "resonance.webp", lossless=True)
sprite(load("achievement"), 28, 29).save(ASSETS / "achievement.webp", lossless=True)
# This sheet has a partly opaque background below the foreground's alpha range.
sheet("facilities", [sprite(tile, 28, 29, 225) for tile in split(load("facilities"), 3, 1)], 3)
tiles = list(split(load("tiles"), 4, 3))
sheet("tiles", [tile.resize((32, 32), Image.Resampling.NEAREST) for tile in tiles[:4]] +
      [sprite(tile, 30, 31) for tile in tiles[4:] + extra[3:]], 4)
title = load("title").convert("RGB")
title.resize((768, 1152), Image.Resampling.LANCZOS).save(ASSETS / "star-gate.webp", quality=88)
logo = load("logo")
logo = logo.crop(logo.getchannel("A").getbbox())
logo.thumbnail((640, 250), Image.Resampling.LANCZOS)
logo.save(ASSETS / "title-logo.webp", lossless=True)
plaza = load("harbor-plaza").convert("RGB")
plaza.resize((768, 1024), Image.Resampling.LANCZOS).save(ASSETS / "harbor-plaza.webp", quality=88)
buildings = split(load("harbor-facilities"), 4, 2)
sheet("harbor-facilities", [sprite(tile, 120, 125, size=128) for tile in buildings], 4)

room_assets = ASSETS / "rooms"
room_assets.mkdir(exist_ok=True)
for room in sorted((ORIGINALS / "rooms").glob("*.png")):
    with Image.open(room) as image:
        interior = ImageOps.fit(image.convert("RGB"), (576, 768), Image.Resampling.LANCZOS)
        interior.save(room_assets / f"{room.stem}.webp", quality=87, method=6)

corridor_sheets()
dungeon_terrain_sheets()
expanded_relic_sheets()
expanded_foe_sheets()
expedition_sheets()
sheet("collection-forge", [sprite(keep_subject(tile)) for tile in split(load("collection-forge"), 4, 4)], 4)
final_collection_sheets()
