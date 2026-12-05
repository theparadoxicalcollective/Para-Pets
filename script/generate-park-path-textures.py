"""Original, seamless ground-paint textures. Offline only (Pillow + numpy).
Run from repository root: python script/generate-park-path-textures.py
The game consumes the small opaque WebP files; no Python/runtime dependency.
All lighting, noise and shapes wrap on both axes of the repeat.
"""
from pathlib import Path
import math
import numpy as np
from PIL import Image

W, H = 384, 256
OUT = Path("client/public")
OUT.mkdir(parents=True, exist_ok=True)

# Gaussian-smoothed periodic noise: organic washes instead of a repeated
# diagonal grid. FFT convolution wraps at every edge of the material.
def noise(rng, scale):
    ky = np.fft.fftfreq(H)[:, None]
    kx = np.fft.rfftfreq(W)[None, :]
    kernel = np.exp(-2 * np.pi**2 * scale**2 * (kx*kx + ky*ky))
    n = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(H, W))) * kernel, s=(H, W))
    return np.tanh(n / max(n.std(), 1e-9))

def rgb(color):
    return np.array(color, dtype=float)

def field(rng, base, amount):
    variation = noise(rng, 19)*.52 + noise(rng, 6)*.22 + noise(rng, 1.7)*.13 + noise(rng,.45)*.06
    return rgb(base) + (variation * amount)[..., None]

def mix(canvas, cx, cy, rx, ry, rng, color, style="stone"):
    """Smooth irregular organic pebble / soil inclusion with soft, directional
    highlights and a low contact shadow. Rotate and vary silhouette per stone."""
    angle = rng.uniform(-.45, .45)
    extent = math.ceil(max(rx, ry) * 1.55 + 3)
    xs = np.arange(math.floor(cx) - extent, math.floor(cx) + extent + 1)
    ys = np.arange(math.floor(cy) - extent, math.floor(cy) + extent + 1)
    y, x = np.meshgrid(ys - cy, xs - cx, indexing="ij")
    a = (x * math.cos(angle) + y * math.sin(angle)) / rx
    b = (-x * math.sin(angle) + y * math.cos(angle)) / ry
    theta = np.arctan2(b, a)
    r = np.hypot(a, b)
    boundary = 1 + rng.uniform(.035,.1) * np.sin(3*theta+rng.uniform(0,6.28)) + rng.uniform(.018,.07)*np.sin(5*theta+rng.uniform(0,6.28)) + .035*np.sin(2*theta+rng.uniform(0,6.28))
    d = r / boundary
    # Shadow extends below the rounded silhouette, never a black outline.
    region = canvas[np.ix_(ys % H, xs % W)].copy()
    shadow_r = np.hypot(a*.93,(b-.13)*.92) / boundary
    shadow = np.clip((1.11-shadow_r)*4.5,0,.7)
    region *= (1-shadow[...,None]*(.22 if style == "stone" else .11))
    alpha = np.clip((1.025-d)*min(rx,ry)*1.5,0,1)
    surface = np.clip(1-r*r,0,1)
    light = (-a*.24-b*.48)*surface + .42*surface - .22*d**3
    mineral = .07*np.sin(x*.54+y*.27+rng.uniform(0,6.28)) + .055*np.cos(x*.21-y*.48+rng.uniform(0,6.28))
    shade = light*(34 if style=="stone" else 20) + mineral*16
    shaded = rgb(color) + shade[...,None]
    # Upper bevel catches a gentle golden light, lower edge remains soft.
    rim = np.clip((1-d)*5,0,1)*np.clip((d-.66)*5,0,1)*np.clip(-b+.22,0,1)
    shaded += rim[...,None]*rgb([17,15,10])
    region = region*(1-alpha[...,None])+shaded*alpha[...,None]
    canvas[np.ix_(ys % H, xs % W)] = region

def spacing_ok(points, x, y, rx, ry, gap):
    for px,py,prx,pry in points:
        dx = min(abs(x-px), W-abs(x-px))
        dy = min(abs(y-py), H-abs(y-py))
        if (dx/(rx+prx+gap))**2+(dy/(ry+pry+gap*.5))**2 < 1:
            return False
    return True

def stones(canvas, rng, colors, rx_range, ry_factor, attempts=2400, gap=1.0):
    points = []
    for _ in range(attempts):
        x,y = rng.uniform(0,W),rng.uniform(0,H)
        rx = rng.uniform(*rx_range)
        ry = rx*rng.uniform(*ry_factor)
        if not spacing_ok(points,x,y,rx,ry,gap): continue
        points.append((x,y,rx,ry))
    # Larger pebbles are naturally surrounded by smaller ones, not regular rows.
    for x,y,rx,ry in points:
        color = rgb(colors[rng.integers(len(colors))]) + rng.uniform(-8,8)
        mix(canvas,x,y,rx,ry,rng,color)
    return points

def dirt(name, seed, base, pebble, amount, density):
    rng = np.random.default_rng(seed)
    canvas = field(rng,base,amount)
    # Subtle, close-grained warm and cool variations, with tiny embedded grit.
    for _ in range(density):
        rx = rng.uniform(1.0,4.6)
        ry = rx*rng.uniform(.42,.73)
        color = rgb(pebble) + rng.uniform(-19,19)
        mix(canvas,rng.uniform(0,W),rng.uniform(0,H),rx,ry,rng,color,"soil")
    save(name,canvas)

def stone(name, seed, base, colors, radii, factor):
    rng = np.random.default_rng(seed)
    canvas = field(rng,base,15)
    stones(canvas,rng,colors,radii,factor)
    # Grit in the gaps shares the soil palette; never a contrasting grid.
    save(name,canvas)

def color_line(canvas, x0,y0,x1,y1, color, width):
    # Short rounded brush strokes used for actual blades, with wrapped pixels.
    extent = math.ceil(max(abs(x1-x0),abs(y1-y0))+width+2)
    xs=np.arange(math.floor(x0)-extent,math.floor(x0)+extent+1)
    ys=np.arange(math.floor(y0)-extent,math.floor(y0)+extent+1)
    Y,X=np.meshgrid(ys,xs,indexing="ij")
    dx,dy=x1-x0,y1-y0
    t=np.clip(((X-x0)*dx+(Y-y0)*dy)/(dx*dx+dy*dy+1e-9),0,1)
    distance=np.hypot(X-x0-t*dx,Y-y0-t*dy)
    a=np.clip(width*.5+.65-distance,0,1)*.8
    old=canvas[np.ix_(ys%H,xs%W)]
    canvas[np.ix_(ys%H,xs%W)]=old*(1-a[...,None])+rgb(color)*a[...,None]

def grass(name, seed, base, colors, count, gravel=False):
    rng=np.random.default_rng(seed)
    canvas=field(rng,base,26)
    # Tufts vary in height, lean, brightness and density; no rigid grid.
    for _ in range(count):
        x,y=rng.uniform(0,W),rng.uniform(0,H)
        for lean in rng.uniform(-3.0,3.0,rng.integers(2,5)):
            height=rng.uniform(2.2,6.8)
            shade=rgb(colors[rng.integers(len(colors))])+rng.uniform(-7,7)
            color_line(canvas,x,y,x+lean,y-height,shade,rng.uniform(.8,1.8))
    if gravel:
        stones(canvas,rng,[(139,137,104),(154,149,118),(101,109,82),(123,128,99)],(4,10),(.45,.68),attempts=100,gap=4)
    save(name,canvas)

def save(name,canvas):
    image=Image.fromarray(np.uint8(np.clip(np.round(canvas),0,255)),"RGB")
    image.save(OUT / f"park-path-{name}.webp","WEBP",quality=90,method=6)

# Existing earth and stone identifiers keep their recognizable palettes,
# but get new organic material surfaces. Three grass paints are additive.
dirt("earth", 101, (107,80,50), (119,96,70), 25, 440)
dirt("sand", 102, (169,139,91), (182,155,111), 22, 560)
dirt("clay", 103, (142,88,59), (151,108,78), 25, 390)
dirt("dark-earth",104,(72,56,45),(101,84,65),23,470)
stone("river-stone", 201, (82,79,65), [(142,145,130),(127,132,123),(161,158,140),(110,118,109)], (10,24), (.43,.64))
stone("cobble", 202, (100,90,73), [(154,149,128),(135,128,106),(172,165,141),(120,124,111)], (6,14), (.48,.73))
stone("sandstone", 203, (122,99,67), [(185,161,112),(167,139,95),(202,180,130),(147,122,85)], (13,28), (.36,.62))
stone("slate", 204, (56,66,71), [(91,110,116),(112,125,129),(76,91,99),(121,131,126)], (10,25), (.34,.59))
grass("meadow",301,(77,115,55),[(116,152,76),(91,129,60),(47,83,43),(143,166,81)],1800)
grass("moss",302,(55,83,51),[(83,116,63),(66,98,49),(42,68,43),(99,123,65)],2100)
grass("grassy-pebbles",303,(73,102,52),[(107,138,74),(85,119,62),(51,83,39),(133,143,77)],1450,True)
