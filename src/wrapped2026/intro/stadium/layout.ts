/*
 * Track geometry in race coordinates:
 *   s = distance along the running direction (measured on the inner edge of lane 1)
 *   d = lateral offset outward from the inner edge of lane 1
 * Every layout provides the same mapping twice: in GLSL (world → s,d) for the ground shader
 * and in JS (s,d → world) for placing the camera, labels, hurdles and lights.
 */

export interface TrackPoint {
  x: number
  z: number
  /** Unit vector of the running direction */
  fx: number
  fz: number
}

export interface TrackLayout {
  /** GLSL that defines `vec2 trackCoord(vec2 xz)` returning (s, d) */
  glsl: string
  at(s: number, d: number): TrackPoint
  /** 1 / radius of the lane-1 line at s; positive when the track turns left */
  curvature(s: number): number
  /** Ground plane centre and size, big enough for the whole stadium */
  ground: { x: number; z: number; width: number; depth: number }
}

/** A straight: running toward -z, lane 1's inner edge at x = -width / 2 */
export function straightLayout(width: number, from: number, to: number): TrackLayout {
  const half = width / 2
  return {
    glsl: /* glsl */ `
      vec2 trackCoord(vec2 p) {
        return vec2(-p.y, p.x + ${half.toFixed(4)});
      }
    `,
    at: (s, d) => ({ x: d - half, z: -s, fx: 0, fz: -1 }),
    curvature: () => 0,
    ground: { x: 0, z: -(from + to) / 2, width: 340, depth: to - from + 600 },
  }
}

/** Standard 400m oval. Home straight runs toward -z with the finish at its far end */
export const BEND_RADIUS = 36.5
export const STRAIGHT_LENGTH = 84.39

export function ovalLayout(trackWidth: number): TrackLayout {
  const R = BEND_RADIUS
  const LS = STRAIGHT_LENGTH
  // Home straight's inner edge sits at x = -trackWidth / 2, so it lines up with the straight layout
  const innerX = -trackWidth / 2
  const cx = innerX - R
  const loop = 2 * LS + 2 * Math.PI * R

  return {
    glsl: /* glsl */ `
      vec2 trackCoord(vec2 p) {
        const float R = ${R.toFixed(4)};
        const float LS = ${LS.toFixed(4)};
        const float CX = ${cx.toFixed(4)};
        const float PI = 3.14159265;
        if (p.y > 0.0) {
          // The bend before the home straight (where the 200m starts): s runs -PI*R → 0
          vec2 q = p - vec2(CX, 0.0);
          return vec2(-R * atan(q.y, q.x), length(q) - R);
        }
        if (p.y < -LS) {
          // The bend after the finish
          vec2 q = p - vec2(CX, -LS);
          return vec2(LS + R * atan(-q.y, q.x), length(q) - R);
        }
        if (p.x >= CX) return vec2(-p.y, p.x - (CX + R));
        // Back straight, running toward +z
        return vec2(LS + PI * R + (p.y + LS), (CX - R) - p.x);
      }
    `,
    at(s, d) {
      // Wrap into (-PI*R, loop - PI*R]
      while (s <= -Math.PI * R) s += loop
      while (s > loop - Math.PI * R) s -= loop
      const r = R + d
      if (s <= 0) {
        const b = -s / R
        return { x: cx + r * Math.cos(b), z: r * Math.sin(b), fx: Math.sin(b), fz: -Math.cos(b) }
      }
      if (s <= LS) return { x: cx + r, z: -s, fx: 0, fz: -1 }
      if (s <= LS + Math.PI * R) {
        const a = (s - LS) / R
        return { x: cx + r * Math.cos(a), z: -LS - r * Math.sin(a), fx: -Math.sin(a), fz: -Math.cos(a) }
      }
      return { x: cx - R - d, z: -LS + (s - LS - Math.PI * R), fx: 0, fz: 1 }
    },
    curvature(s) {
      while (s <= -Math.PI * R) s += loop
      const onBend = s <= 0 || (s > LS && s <= LS + Math.PI * R)
      return onBend ? 1 / R : 0
    },
    ground: { x: cx, z: -LS / 2, width: 520, depth: 640 },
  }
}
