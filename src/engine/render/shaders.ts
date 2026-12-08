/**
 * WGSL shaders for the NEXUS enhancement pipeline.
 *
 * FSR 1 (EASU + RCAS) and CAS are independent WGSL implementations of the algorithms AMD published
 * under the MIT license in FidelityFX FSR 1 / FidelityFX CAS (see THIRD_PARTY_NOTICES.md).
 * They are spatial filters: they use only the current decoded frame, so they add GPU time but no
 * frame of buffering.
 */

export const PARAMS_WGSL = /* wgsl */ `
struct Params {
  srcSize: vec2f,
  dstSize: vec2f,
  brightness: f32,
  contrast: f32,
  saturation: f32,
  gamma: f32,
  sharpness: f32,
  deband: f32,
  artifact: f32,
  split: f32,
  flags: u32,
  frame: u32,
  pad0: u32,
  pad1: u32,
}
// flags: 1 = expand limited range, 2 = deband, 4 = artifact reduction, 8 = before/after compare (final pass)

struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }

@vertex fn vs(@builtin(vertex_index) i: u32) -> VOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -3.0), vec2f(-1.0, 1.0), vec2f(3.0, 1.0));
  var o: VOut;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f((p[i].x + 1.0) * 0.5, (1.0 - p[i].y) * 0.5);
  return o;
}

fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.299, 0.587, 0.114)); }
fn fsrLuma(c: vec3f) -> f32 { return c.b * 0.5 + (c.r * 0.5 + c.g); }
fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`

/** Pass 1 (source resolution): range expansion, artifact reduction, deband, colour controls. */
export const PREPARE_WGSL = /* wgsl */ `
${PARAMS_WGSL}
@group(0) @binding(0) var ext: texture_external;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> P: Params;

fn src(uv: vec2f) -> vec3f { return textureSampleBaseClampToEdge(ext, samp, uv).rgb; }

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let px = 1.0 / P.srcSize;
  let uv = in.uv;
  var c = src(uv);

  if ((P.flags & 4u) != 0u) {
    // Edge-preserving 3x3 range filter on luma differences: smooths blocking/ringing in flat
    // regions while leaving real edges (large luma steps) untouched.
    let lc = luma(c);
    let sigma = mix(0.012, 0.055, P.artifact);
    var acc = c;
    var wsum = 1.0;
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        if (x == 0 && y == 0) { continue; }
        let s = src(uv + vec2f(f32(x), f32(y)) * px);
        let d = luma(s) - lc;
        let ws = select(0.7, 0.4, x != 0 && y != 0);
        let w = ws * exp(-(d * d) / (2.0 * sigma * sigma));
        acc += s * w;
        wsum += w;
      }
    }
    c = mix(c, acc / wsum, P.artifact);
  }

  if ((P.flags & 2u) != 0u) {
    // Gradient-aware deband: replaces a pixel with the average of four rotated samples only when
    // all of them are within a small threshold (i.e. inside a banded flat gradient).
    let r = mix(4.0, 18.0, P.deband);
    let thr = mix(0.005, 0.02, P.deband);
    let ang = hash12(in.pos.xy) * 6.2831853;
    let dist = (0.5 + 0.5 * hash12(in.pos.yx + 7.0)) * r;
    let o = vec2f(cos(ang), sin(ang)) * dist * px;
    let s1 = src(uv + o);
    let s2 = src(uv - o);
    let s3 = src(uv + vec2f(-o.y, o.x));
    let s4 = src(uv + vec2f(o.y, -o.x));
    let diff = max(max(abs(s1 - c), abs(s2 - c)), max(abs(s3 - c), abs(s4 - c)));
    if (all(diff < vec3f(thr))) { c = (s1 + s2 + s3 + s4) * 0.25; }
    c += vec3f((hash12(in.pos.xy * 1.37 + 3.1) - 0.5) / 255.0);
  }

  if ((P.flags & 1u) != 0u) {
    c = (c - vec3f(16.0 / 255.0)) * (255.0 / 219.0);
  }

  c = (c - 0.5) * P.contrast + 0.5 + P.brightness;
  c = mix(vec3f(luma(c)), c, P.saturation);
  c = pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / P.gamma));
  return vec4f(c, 1.0);
}
`

const COMPARE_WGSL = /* wgsl */ `
fn compareRaw(in: VOut) -> vec4f {
  return vec4f(textureSampleBaseClampToEdge(ext, samp, in.uv).rgb, 1.0);
}
fn isCompare(in: VOut) -> bool {
  return (P.flags & 8u) != 0u && in.pos.x < P.split * P.dstSize.x;
}
fn divider(in: VOut) -> bool {
  return (P.flags & 8u) != 0u && abs(in.pos.x - P.split * P.dstSize.x) < 1.0;
}
`

const SCALE_HEAD = /* wgsl */ `
${PARAMS_WGSL}
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> P: Params;
@group(0) @binding(3) var ext: texture_external;
${COMPARE_WGSL}
fn ld(p: vec2i) -> vec3f {
  return textureLoad(tex, clamp(p, vec2i(0), vec2i(P.srcSize) - vec2i(1)), 0).rgb;
}
`

export const BILINEAR_WGSL = /* wgsl */ `
${SCALE_HEAD}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  if (divider(in)) { return vec4f(1.0); }
  if (isCompare(in)) { return compareRaw(in); }
  return vec4f(textureSampleLevel(tex, samp, in.uv, 0.0).rgb, 1.0);
}
`

export const LANCZOS_WGSL = /* wgsl */ `
${SCALE_HEAD}
fn lanczos2(x: f32) -> f32 {
  let ax = abs(x);
  if (ax < 1e-5) { return 1.0; }
  if (ax >= 2.0) { return 0.0; }
  let px = 3.14159265 * ax;
  return 2.0 * sin(px) * sin(px * 0.5) / (px * px);
}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  if (divider(in)) { return vec4f(1.0); }
  if (isCompare(in)) { return compareRaw(in); }
  let pos = in.uv * P.srcSize - 0.5;
  let f = floor(pos);
  let t = pos - f;
  let ip = vec2i(f);
  var acc = vec3f(0.0);
  var wsum = 0.0;
  var mn = vec3f(1.0);
  var mx = vec3f(0.0);
  for (var j = -1; j <= 2; j++) {
    let wy = lanczos2(f32(j) - t.y);
    for (var i = -1; i <= 2; i++) {
      let c = ld(ip + vec2i(i, j));
      let w = lanczos2(f32(i) - t.x) * wy;
      acc += c * w;
      wsum += w;
      if (i >= 0 && i <= 1 && j >= 0 && j <= 1) { mn = min(mn, c); mx = max(mx, c); }
    }
  }
  // Anti-ringing: clamp to the 2x2 neighbourhood.
  return vec4f(clamp(acc / wsum, mn, mx), 1.0);
}
`

export const EASU_WGSL = /* wgsl */ `
${SCALE_HEAD}
fn easuSet(dir: ptr<function, vec2f>, len: ptr<function, f32>, w: f32, lA: f32, lB: f32, lC: f32, lD: f32, lE: f32) {
  let dc = lD - lC;
  let cb = lC - lB;
  let dirX = lD - lB;
  var lenX = clamp(abs(dirX) / max(max(abs(dc), abs(cb)), 1e-5), 0.0, 1.0);
  lenX = lenX * lenX;
  let ec = lE - lC;
  let ca = lC - lA;
  let dirY = lE - lA;
  var lenY = clamp(abs(dirY) / max(max(abs(ec), abs(ca)), 1e-5), 0.0, 1.0);
  lenY = lenY * lenY;
  *dir += vec2f(dirX, dirY) * w;
  *len += (lenX + lenY) * w;
}

fn easuTap(aC: ptr<function, vec3f>, aW: ptr<function, f32>, off: vec2f, dir: vec2f, len: vec2f, lob: f32, clp: f32, c: vec3f) {
  var v = vec2f(off.x * dir.x + off.y * dir.y, off.x * (-dir.y) + off.y * dir.x);
  v *= len;
  let d2 = min(v.x * v.x + v.y * v.y, clp);
  var wB = 0.4 * d2 - 1.0;
  var wA = lob * d2 - 1.0;
  wB *= wB;
  wA *= wA;
  wB = 1.5625 * wB - 0.5625;
  let w = wB * wA;
  *aC += c * w;
  *aW += w;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  if (divider(in)) { return vec4f(1.0); }
  if (isCompare(in)) { return compareRaw(in); }
  let pp0 = in.pos.xy * (P.srcSize / P.dstSize) - 0.5;
  let fp = floor(pp0);
  let pp = pp0 - fp;
  let ip = vec2i(fp);
  //    b c
  //  e f g h
  //  i j k l
  //    n o
  let bC = ld(ip + vec2i(0, -1)); let cC = ld(ip + vec2i(1, -1));
  let eC = ld(ip + vec2i(-1, 0)); let fC = ld(ip);               let gC = ld(ip + vec2i(1, 0)); let hC = ld(ip + vec2i(2, 0));
  let iC = ld(ip + vec2i(-1, 1)); let jC = ld(ip + vec2i(0, 1)); let kC = ld(ip + vec2i(1, 1)); let lC = ld(ip + vec2i(2, 1));
  let nC = ld(ip + vec2i(0, 2)); let oC = ld(ip + vec2i(1, 2));
  let bL = fsrLuma(bC); let cL = fsrLuma(cC); let eL = fsrLuma(eC); let fL = fsrLuma(fC);
  let gL = fsrLuma(gC); let hL = fsrLuma(hC); let iL = fsrLuma(iC); let jL = fsrLuma(jC);
  let kL = fsrLuma(kC); let lL = fsrLuma(lC); let nL = fsrLuma(nC); let oL = fsrLuma(oC);

  var dir = vec2f(0.0);
  var len = 0.0;
  easuSet(&dir, &len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
  easuSet(&dir, &len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
  easuSet(&dir, &len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
  easuSet(&dir, &len, pp.x * pp.y, gL, jL, kL, lL, oL);

  let dir2 = dir * dir;
  var dirR = dir2.x + dir2.y;
  let zro = dirR < (1.0 / 32768.0);
  dirR = inverseSqrt(max(dirR, 1e-12));
  if (zro) { dirR = 1.0; dir.x = 1.0; }
  dir *= dirR;
  len = len * 0.5;
  len *= len;
  let stretch = (dir.x * dir.x + dir.y * dir.y) / max(abs(dir.x), abs(dir.y));
  let len2 = vec2f(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  let lob = 0.5 + ((1.0 / 4.0 - 0.04) - 0.5) * len;
  let clp = 1.0 / lob;

  var aC = vec3f(0.0);
  var aW = 0.0;
  easuTap(&aC, &aW, vec2f(0.0, -1.0) - pp, dir, len2, lob, clp, bC);
  easuTap(&aC, &aW, vec2f(1.0, -1.0) - pp, dir, len2, lob, clp, cC);
  easuTap(&aC, &aW, vec2f(-1.0, 1.0) - pp, dir, len2, lob, clp, iC);
  easuTap(&aC, &aW, vec2f(0.0, 1.0) - pp, dir, len2, lob, clp, jC);
  easuTap(&aC, &aW, vec2f(0.0, 0.0) - pp, dir, len2, lob, clp, fC);
  easuTap(&aC, &aW, vec2f(-1.0, 0.0) - pp, dir, len2, lob, clp, eC);
  easuTap(&aC, &aW, vec2f(1.0, 1.0) - pp, dir, len2, lob, clp, kC);
  easuTap(&aC, &aW, vec2f(2.0, 1.0) - pp, dir, len2, lob, clp, lC);
  easuTap(&aC, &aW, vec2f(2.0, 0.0) - pp, dir, len2, lob, clp, hC);
  easuTap(&aC, &aW, vec2f(1.0, 0.0) - pp, dir, len2, lob, clp, gC);
  easuTap(&aC, &aW, vec2f(1.0, 2.0) - pp, dir, len2, lob, clp, oC);
  easuTap(&aC, &aW, vec2f(0.0, 2.0) - pp, dir, len2, lob, clp, nC);

  let mn = min(min(fC, gC), min(jC, kC));
  let mx = max(max(fC, gC), max(jC, kC));
  return vec4f(clamp(aC / aW, mn, mx), 1.0);
}
`

const SHARPEN_HEAD = /* wgsl */ `
${PARAMS_WGSL}
@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> P: Params;
@group(0) @binding(3) var ext: texture_external;
${COMPARE_WGSL}
fn ld(p: vec2i) -> vec3f {
  return textureLoad(tex, clamp(p, vec2i(0), vec2i(P.dstSize) - vec2i(1)), 0).rgb;
}
`

export const RCAS_WGSL = /* wgsl */ `
${SHARPEN_HEAD}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  if (divider(in)) { return vec4f(1.0); }
  if (isCompare(in)) { return compareRaw(in); }
  let p = vec2i(in.pos.xy);
  //   b
  // d e f
  //   h
  let b = ld(p + vec2i(0, -1));
  let d = ld(p + vec2i(-1, 0));
  let e = ld(p);
  let f = ld(p + vec2i(1, 0));
  let h = ld(p + vec2i(0, 1));
  let mn4 = min(min(b, d), min(f, h));
  let mx4 = max(max(b, d), max(f, h));
  let hitMin = min(mn4, e) / max(4.0 * mx4, vec3f(1e-5));
  let hitMax = (vec3f(1.0) - max(mx4, e)) / min(4.0 * min(mn4, e) - vec3f(4.0), vec3f(-1e-5));
  let lobeRGB = max(-hitMin, hitMax);
  var lobe = max(-(0.25 - 1.0 / 16.0), min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * P.sharpness;
  // Noise detection: reduce sharpening on isolated noisy pixels (compression grain).
  let bL = fsrLuma(b); let dL = fsrLuma(d); let eL = fsrLuma(e); let fL = fsrLuma(f); let hL = fsrLuma(h);
  let nz0 = 0.25 * (bL + dL + fL + hL) - eL;
  let rng = max(max(max(bL, dL), max(fL, hL)), eL) - min(min(min(bL, dL), min(fL, hL)), eL);
  let nz = 1.0 - 0.5 * clamp(abs(nz0) / max(rng, 1e-5), 0.0, 1.0);
  lobe *= nz;
  let c = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
`

export const CAS_WGSL = /* wgsl */ `
${SHARPEN_HEAD}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  if (divider(in)) { return vec4f(1.0); }
  if (isCompare(in)) { return compareRaw(in); }
  let p = vec2i(in.pos.xy);
  // a b c
  // d e f
  // g h i
  let a = ld(p + vec2i(-1, -1)); let b = ld(p + vec2i(0, -1)); let c = ld(p + vec2i(1, -1));
  let d = ld(p + vec2i(-1, 0));  let e = ld(p);                let f = ld(p + vec2i(1, 0));
  let g = ld(p + vec2i(-1, 1));  let h = ld(p + vec2i(0, 1));  let i = ld(p + vec2i(1, 1));
  var mn = min(min(min(d, e), min(f, b)), h);
  mn += min(mn, min(min(a, c), min(g, i)));
  var mx = max(max(max(d, e), max(f, b)), h);
  mx += max(mx, max(max(a, c), max(g, i)));
  var amp = clamp(min(mn, vec3f(2.0) - mx) / max(mx, vec3f(1e-5)), vec3f(0.0), vec3f(1.0));
  amp = sqrt(amp);
  let peak = -1.0 / mix(8.0, 5.0, P.sharpness);
  let w = amp * peak;
  let outc = (b * w + d * w + f * w + h * w + e) / (vec3f(1.0) + 4.0 * w);
  return vec4f(clamp(outc, vec3f(0.0), vec3f(1.0)), 1.0);
}
`

/** Plain copy used when sharpening is off but an intermediate texture exists. */
export const COPY_WGSL = /* wgsl */ `
${SHARPEN_HEAD}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  if (divider(in)) { return vec4f(1.0); }
  if (isCompare(in)) { return compareRaw(in); }
  return vec4f(ld(vec2i(in.pos.xy)), 1.0);
}
`
