// Decorative furniture built from (rounded) boxes. Each piece is a group in its own frame:
// width along x, depth along z, y up, standing on y = 0 with its front towards +z.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { WALL_HEIGHT } from '../../../floorplan.config'
import type { Furniture } from '../../../lib/floorplan'
import { boxUVsInMetres, createSurfaceNormal, createSurfaceTexture, createWallTileTexture, type SurfaceKind } from './textures'

type Mat = THREE.MeshStandardMaterial

// Height of the kitchen worktops (top face)
const COUNTER_H = 0.72
// Height of the half wall a bar lies on
const BAR_H = 0.95

// Edge radius per kind of surface: upholstery is plump, joinery only loses its sharp arris
const SOFT = 0.06, CRISP = 0.008

/** Smooth pseudo-random folds (sum of sines), about -1..1 */
const folds = (x: number, z: number, seed: number) =>
  (Math.sin(x * 7.1 + z * 3.3 + seed) + Math.sin(z * 9.7 - x * 4.1 + seed * 2.3) * 0.7 + Math.sin(x * 15.3 + z * 12.9 + seed * 1.7) * 0.35) / 2.05

/** Grid in metres over w × d whose points are placed by `at(u, v)`, with u and v in -1..1 */
function gridGeometry(w: number, d: number, nx: number, nz: number, at: (u: number, v: number) => [number, number, number]) {
  const geo = new THREE.PlaneGeometry(2, 2, nx, nz)
  const { position: pos, uv } = geo.attributes
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = -pos.getY(i)
    pos.setXYZ(i, ...at(u, v))
    uv.setXY(i, (u + 1) * w / 2, (v + 1) * d / 2)
  }
  geo.computeVertexNormals()
  return geo
}

/** Stuffed cushion: thick in the middle, thin at the seam, slightly pinched sides */
function cushionGeometry(w: number, h: number, d: number, seed = 0) {
  const face = (sign: number) => gridGeometry(w, d, 16, 16, (u, v) => {
    const puff = Math.pow(Math.max(0, (1 - u ** 6) * (1 - v ** 6)), 0.5)
    const pinch = (a: number) => 1 - 0.05 * (1 - a * a)
    return [u * w / 2 * pinch(v) * sign, sign * (h / 2) * puff * (1 + folds(u, v, seed) * 0.06), v * d / 2 * pinch(u)]
  })
  // The lower face is the upper one turned upside down (mirrored twice, so it still faces outwards)
  return mergeGeometries([face(1), face(-1)])!
}

/** Duvet lying over a mattress: soft folds `fold` metres deep on top, sides hanging `h` */
function duvetGeometry(w: number, h: number, d: number, fold = 0.02) {
  return gridGeometry(w, d, 56, 56, (u, v) => {
    // The last stretch of each side turns down
    const hang = (a: number) => Math.max(0, (Math.abs(a) - 0.9) / 0.1)
    const drop = Math.min(1, Math.hypot(hang(u), v > 0 ? hang(v) : hang(v) * 0.5))
    const top = fold * folds(u * w * 0.8, v * d * 1.1, 1.4) * (1 - drop)
    const flare = 1 + 0.012 * drop * Math.sin((u + v) * 22)
    return [u * w / 2 * flare, h * (1 - drop * drop) + top, v * d / 2 * flare]
  })
}

/** One mesh per material: a piece costs a couple of draw calls however detailed it is */
function mergeByMaterial(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true)
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()) as THREE.BufferGeometry
    geo.applyMatrix4(o.matrixWorld)
    geo.clearGroups()
    const list = parts.get(o.material as THREE.Material) ?? []
    list.push(geo)
    parts.set(o.material as THREE.Material, list)
    o.geometry.dispose()
  })
  const merged = new THREE.Group()
  for (const [material, geos] of parts) {
    merged.add(new THREE.Mesh(mergeGeometries(geos)!, material))
    geos.forEach((geo) => geo.dispose())
  }
  return merged
}

export function createFurnitureBuilder(anisotropy: number): (f: Furniture) => THREE.Group {
  const textures = {
    fabric: createSurfaceTexture('fabric', 4, anisotropy),
    wood: createSurfaceTexture('wood', 0.8, anisotropy),
    stone: createSurfaceTexture('stone', 3, anisotropy),
    // The same linen at a coarser scale reads as a woven rug
    pile: createSurfaceTexture('fabric', 1.4, anisotropy),
  } satisfies Partial<Record<SurfaceKind | 'pile', THREE.Texture>>
  const normals = {
    fabric: createSurfaceNormal('fabric', 4, anisotropy),
    wood: createSurfaceNormal('wood', 0.8, anisotropy),
    stone: createSurfaceNormal('stone', 3, anisotropy),
    pile: createSurfaceNormal('fabric', 1.4, anisotropy),
  } satisfies Partial<Record<SurfaceKind | 'pile', THREE.Texture>>
  // Normal-map strength per unit of the `bump` argument below
  const NORMAL_GAIN = { fabric: 0.5, wood: 1, stone: 2.5, pile: 0.6 }

  /** `surface` adds a detail map (it multiplies the colour) plus its normal map as relief */
  const mat = (color: number, roughness: number, surface?: keyof typeof textures, bump = 1): Mat => {
    const m = new THREE.MeshStandardMaterial({ color, roughness })
    if (surface) {
      m.map = textures[surface]
      m.normalMap = normals[surface]
      const k = bump * NORMAL_GAIN[surface]
      m.normalScale.set(k, k)
    }
    return m
  }
  const wood = mat(0xa9744a, 0.55, 'wood', 0.6)
  const darkWood = mat(0x5e4330, 0.55, 'wood', 0.6)
  const white = mat(0xf6f4ef, 0.95, 'fabric', 1.2)
  const lacquer = mat(0xf3f1ec, 0.45)
  const linen = mat(0x9db0c4, 1, 'fabric', 1.6)
  const fabric = mat(0x7b8290, 1, 'fabric', 1.6)
  const sofaFabric = mat(0xd9cebd, 1, 'fabric', 1.8)
  const cushion = mat(0xe9e1d3, 1, 'fabric', 1.8)
  const accent = mat(0xc06f47, 1, 'fabric', 1.8)
  const rug = mat(0xc9bda9, 1, 'pile', 2.5)
  const rugBorder = mat(0x8d8172, 1, 'pile', 2.5)
  const dark = mat(0x27272a, 0.5)
  const walnut = mat(0x8a5a3c, 0.5, 'wood', 0.6)
  const carbon = mat(0x1a1a1e, 0.55, 'fabric', 0.8)
  const glow = (color: number): Mat => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1.4 })
  const rgbA = glow(0xe11dff), rgbB = glow(0x22d3ee)
  const screenCurved = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.15, side: THREE.DoubleSide })
  const shell = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.5, side: THREE.DoubleSide })
  const stone = mat(0x57565a, 0.28, 'stone', 0.25)
  const mirrorGlass = new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 1, roughness: 0.05 })
  const ceramic = mat(0xfafaf8, 0.12)
  const steel = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.9, roughness: 0.32 })
  const blackSteel = new THREE.MeshStandardMaterial({ color: 0x25262a, metalness: 0.5, roughness: 0.4 })
  const blackGlass = mat(0x0c0c0e, 0.08)
  const redWood = mat(0x70402b, 0.45, 'wood', 0.6)
  const granite = mat(0x161618, 0.12, 'stone', 0.05)
  const espresso = mat(0x46302a, 0.45, 'wood', 0.6)
  const pinkTowel = mat(0xdcae9f, 1, 'fabric', 2)
  const greyPile = mat(0x54565c, 1, 'pile', 2.5)
  const toothpaste = mat(0xc23a34, 0.5)
  const lightTiles = new THREE.MeshStandardMaterial({ map: createWallTileTexture(false, anisotropy), roughness: 0.3 })
  const darkTiles = new THREE.MeshStandardMaterial({ map: createWallTileTexture(true, anisotropy), roughness: 0.3 })
  const greyLacquer = mat(0xc6c7c8, 0.4)
  const brass = new THREE.MeshStandardMaterial({ color: 0xd2ad6b, metalness: 0.6, roughness: 0.4 })
  const lightLine = mat(0xf4f8fa, 0.5)
  const seam = mat(0x8f8b84, 0.8)
  const shadowGap = mat(0x2b2a29, 0.9)
  const pot = mat(0xb9a58e, 0.85, 'stone', 0.3)
  const soil = mat(0x3a2a1e, 1)
  const leaf = new THREE.MeshStandardMaterial({ color: 0x4f7a45, roughness: 0.6, side: THREE.DoubleSide })
  const showerGlass = new THREE.MeshStandardMaterial({ color: 0xcfe8ee, transparent: true, opacity: 0.22, roughness: 0.05 })
  showerGlass.name = 'glass'   // the Blender render swaps it for real glass
  const SOFT_MATS = new Set<Mat>([white, linen, fabric, sofaFabric, cushion, accent, pinkTowel])

  /** Box of size w×h×d centred on (x, z) with its base at height y; edges rounded according to the material */
  const box = (g: THREE.Group, m: Mat, w: number, h: number, d: number, x = 0, y = 0, z = 0) => {
    const radius = Math.min(SOFT_MATS.has(m) ? SOFT : CRISP, Math.min(w, h, d) * 0.45)
    const geo = new RoundedBoxGeometry(w, h, d, SOFT_MATS.has(m) ? 3 : 1, radius)
    boxUVsInMetres(geo, w, h, d)
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y + h / 2, z)
    g.add(mesh)
  }

  /** Any geometry centred on (x, y, z) */
  const put = (g: THREE.Object3D, m: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y, z)
    g.add(mesh)
    return mesh
  }
  const rod = (g: THREE.Object3D, m: THREE.Material, r: number, h: number, x: number, y: number, z: number, r2 = r) =>
    put(g, m, new THREE.CylinderGeometry(r, r2, h, 24), x, y + h / 2, z)

  /** Square bar of section s between two points of the piece's frame */
  const beam = (g: THREE.Object3D, m: Mat, from: [number, number, number], to: [number, number, number], s: number) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
    const len = a.distanceTo(b)
    const geo = new RoundedBoxGeometry(s, len, s, 1, CRISP)
    boxUVsInMetres(geo, s, len, s)
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.copy(a).add(b).multiplyScalar(0.5)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize())
    g.add(mesh)
  }

  const legs = (g: THREE.Group, m: Mat, w: number, d: number, h: number, s = 0.05) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, m, s, h, s, sx * (w / 2 - s), 0, sz * (d / 2 - s))
  }

  /** Hob and sink set into a worktop of depth d */
  const addFixtures = (g: THREE.Group, d: number, fixtures: NonNullable<Furniture['fixtures']>) => {
    for (const { kind, at } of fixtures) {
      if (kind === 'hob') {
        // Gas: steel plate, four burners and their iron grates
        box(g, steel, 0.58, 0.008, 0.5, at, COUNTER_H)
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const x = at + sx * 0.14, z = sz * 0.115
            rod(g, dark, 0.045, 0.012, x, COUNTER_H + 0.008, z)
            rod(g, steel, 0.028, 0.004, x, COUNTER_H + 0.02, z)
            box(g, shadowGap, 0.2, 0.012, 0.012, x, COUNTER_H + 0.026, z)
            box(g, shadowGap, 0.012, 0.012, 0.2, x, COUNTER_H + 0.026, z)
          }
          for (const edge of [0.035, 0.245]) box(g, shadowGap, 0.012, 0.03, 0.44, at + sx * edge, COUNTER_H + 0.008)
          for (const z of [-0.22, 0.22]) box(g, shadowGap, 0.22, 0.03, 0.012, at + sx * 0.14, COUNTER_H + 0.008, z)
        }
        continue
      }
      // One steel sink parted in two bowls, and a swan-neck tap at the back
      box(g, steel, 0.76, 0.006, 0.42, at, COUNTER_H, 0.03)
      for (const sx of [-1, 1]) {
        const x = at + sx * 0.18
        box(g, shadowGap, 0.335, 0.003, 0.36, x, COUNTER_H + 0.005, 0.03)
        box(g, steel, 0.3, 0.003, 0.325, x, COUNTER_H + 0.006, 0.03)
        rod(g, shadowGap, 0.022, 0.003, x, COUNTER_H + 0.009, 0.03)
      }
      rod(g, steel, 0.014, 0.16, at, COUNTER_H, -d / 2 + 0.07)
      put(g, steel, new THREE.TorusGeometry(0.07, 0.012, 10, 20, Math.PI).rotateY(Math.PI / 2), at, COUNTER_H + 0.16, -d / 2 + 0.14)
    }
  }

  const builders: Record<Furniture['kind'], (g: THREE.Group, w: number, d: number, fixtures: NonNullable<Furniture['fixtures']>, wood: boolean, dark: boolean) => void> = {
    // Head at the back (-z), foot at the front
    bed: (g, w, d) => {
      box(g, darkWood, w, 0.28, d)
      box(g, white, w - 0.06, 0.2, d - 0.06, 0, 0.27)
      box(g, darkWood, w, 0.95, 0.08, 0, 0, -d / 2 - 0.04)
      put(g, linen, duvetGeometry(w + 0.05, 0.2, d * 0.66), 0, 0.31, d * 0.17 + 0.01)
      // Sheet folded back over the duvet
      put(g, white, duvetGeometry(w + 0.07, 0.12, 0.3, 0.008), 0, 0.42, -d * 0.12)
      for (const sx of [-1, 1]) {
        const pillow = put(g, white, cushionGeometry(w * 0.42, 0.17, 0.46, sx), sx * w * 0.235, 0.54, -d / 2 + 0.3)
        pillow.rotation.set(0.16, sx * 0.05, 0)
      }
    },
    // Smart nightstand: black glass top with a light line, open marble shelf and two drawers between side panels
    nightstand: (g, w, d) => {
      const t = 0.02, inner = w - t * 2, back = d * 0.72, z = d / 2
      for (const sx of [-1, 1]) box(g, greyLacquer, t, 0.51, back, sx * (w / 2 - t / 2), 0.02, -(d - back) / 2)
      box(g, greyLacquer, inner, 0.51, t, 0, 0.02, -d / 2 + t / 2)
      // The drawers stand out in front of the side panels
      box(g, greyLacquer, inner, 0.22, d - t, 0, 0.03, t / 2)
      box(g, shadowGap, inner - 0.01, 0.004, 0.004, 0, 0.14, z)
      box(g, ceramic, inner, 0.014, d - t, 0, 0.25, t / 2)
      box(g, greyLacquer, inner, 0.115, d - t, 0, 0.363, t / 2)
      box(g, blackGlass, inner, 0.012, d - t, 0, 0.478, t / 2)
      for (const y of [0.075, 0.185]) box(g, brass, 0.09, 0.02, 0.018, 0, y, z + 0.008)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(g, dark, 0.015, 0.03, sx * (inner / 2 - 0.03), 0, sz * (d / 2 - 0.05))
      // Light line: a loop open at the front, around the charging pad
      const lx = inner * 0.36, lz = (d - t) * 0.33, y = 0.49, s = 0.011
      box(g, lightLine, lx * 2, 0.0015, s, 0, y, t / 2 - lz)
      for (const sx of [-1, 1]) {
        box(g, lightLine, s, 0.0015, lz * 2, sx * lx, y, t / 2)
        box(g, lightLine, lx * 0.65, 0.0015, s, sx * lx * 0.675, y, t / 2 + lz)
      }
    },
    // Dining table: white top on a central pedestal of two crossed wooden frames
    table: (g, w, d) => {
      box(g, lacquer, w, 0.035, d, 0, 0.749)
      const s = 0.06
      for (const angle of [Math.PI / 4, -Math.PI / 4]) {
        const frame = new THREE.Group()
        frame.rotation.y = angle
        beam(frame, walnut, [-0.33, s / 2, 0], [0.33, s / 2, 0], s)
        beam(frame, walnut, [-0.2, 0.72, 0], [0.2, 0.72, 0], s)
        for (const sx of [-1, 1]) beam(frame, walnut, [sx * 0.3, s / 2, 0], [sx * 0.17, 0.72, 0], s)
        g.add(frame)
      }
    },
    // Dining chair: upholstered seat and tall back on a wooden frame
    chair: (g, w, d) => {
      legs(g, walnut, w - 0.03, d - 0.03, 0.4, 0.04)
      box(g, walnut, w - 0.04, 0.05, d - 0.06, 0, 0.36)
      put(g, cushion, cushionGeometry(w, 0.13, d, w), 0, 0.445, 0.01)
      box(g, cushion, w, 0.47, 0.09, 0, 0.41, -d / 2 + 0.045)
    },
    // The user sits at the front (+z); the monitor stands at the back
    desk: (g, w, d) => {
      // Gaming desk: carbon-look top with a light strip along each side, on steel side frames
      box(g, carbon, w, 0.035, d, 0, 0.715)
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 - 0.14)
        box(g, dark, 0.07, 0.04, d - 0.08, x)
        box(g, dark, 0.07, 0.68, 0.1, x, 0.04, -0.06)
        box(g, sx < 0 ? rgbA : rgbB, 0.02, 0.03, d - 0.04, sx * (w / 2 + 0.004), 0.718)
      }
      box(g, dark, w - 0.28, 0.06, 0.03, 0, 0.58, -0.06)
      // 49" curved monitor (32:9, 1000R): a slice of a cylinder whose axis is on the user's side
      const R = 1, arc = 1.2 / R, mh = 0.37, z0 = -d / 2 + 0.24, y0 = 0.75 + 0.13
      const slice = (radius: number, height: number, m: THREE.Material) => {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 32, 1, true, Math.PI - arc / 2, arc), m)
        mesh.position.set(0, y0 + mh / 2, z0 + R)
        g.add(mesh)
      }
      slice(R, mh, screenCurved)
      slice(R + 0.03, mh + 0.02, shell)
      box(g, dark, 0.07, y0 - 0.75 + 0.1, 0.04, 0, 0.75, z0 - 0.06)
      box(g, dark, 0.5, 0.015, 0.2, 0, 0.75, z0 - 0.02)
      // Desk mat, keyboard and mouse
      box(g, shadowGap, 0.9, 0.004, 0.32, 0.05, 0.75, d / 2 - 0.2)
      box(g, seam, 0.42, 0.018, 0.13, -0.08, 0.754, d / 2 - 0.2)
      for (let row = 0; row < 4; row++) box(g, dark, 0.4, 0.006, 0.022, -0.08, 0.77, d / 2 - 0.243 + row * 0.028)
      put(g, dark, new THREE.SphereGeometry(0.035, 16, 10).scale(0.85, 0.55, 1.5), 0.32, 0.765, d / 2 - 0.2)
    },
    officeChair: (g, w, d) => {
      // Five-star base on castors
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3
        const x = Math.cos(a) * 0.29, z = Math.sin(a) * 0.29
        beam(g, dark, [0, 0.1, 0], [x, 0.07, z], 0.035)
        put(g, dark, new THREE.SphereGeometry(0.032, 12, 8), x, 0.032, z)
      }
      rod(g, steel, 0.025, 0.34, 0, 0.08, 0)
      put(g, fabric, cushionGeometry(w, 0.15, d, 3), 0, 0.47, 0.01)
      // Back leaning a little, with a headrest
      const back = put(g, fabric, cushionGeometry(w * 0.92, 0.13, 0.62, 5), 0, 0.84, -d / 2 + 0.02)
      back.rotation.x = Math.PI / 2 - 0.12
      box(g, dark, 0.07, 0.4, 0.03, 0, 0.42, -d / 2 - 0.05)
      for (const sx of [-1, 1]) {
        box(g, dark, 0.03, 0.2, 0.04, sx * (w / 2 + 0.01), 0.45)
        box(g, dark, 0.06, 0.025, 0.24, sx * (w / 2 + 0.01), 0.65, 0.02)
      }
    },
    sofa: (g, w, d) => {
      legs(g, walnut, w - 0.06, d - 0.06, 0.09, 0.045)
      box(g, sofaFabric, w, 0.22, d, 0, 0.08)
      box(g, sofaFabric, w, 0.62, 0.2, 0, 0.1, -d / 2 + 0.1)
      const seat = (w - 0.36) / 2
      for (const sx of [-1, 1]) {
        box(g, sofaFabric, 0.18, 0.46, d, sx * (w / 2 - 0.09), 0.1)
        put(g, cushion, cushionGeometry(seat, 0.22, d - 0.2, sx), sx * seat / 2, 0.37, 0.1)
        const back = put(g, cushion, cushionGeometry(seat - 0.02, 0.2, 0.42, sx + 4), sx * seat / 2, 0.63, -d / 2 + 0.27)
        back.rotation.x = Math.PI / 2 - 0.2
      }
      const throwPillow = put(g, accent, cushionGeometry(0.4, 0.16, 0.4, 9), -w / 2 + 0.42, 0.6, -d / 2 + 0.42)
      throwPillow.rotation.set(Math.PI / 2 - 0.45, 0, 0.25)
    },
    // Kitchen run: cabinets with a stone top
    counter: (g, w, d, fixtures, woodDoors) => {
      const body = COUNTER_H - 0.04, front = d / 2 - 0.03
      box(g, shadowGap, w, 0.08, d - 0.09, 0, 0, -0.045)   // recessed plinth
      box(g, woodDoors ? redWood : lacquer, w, body - 0.08, d - 0.03, 0, 0.08, -0.015)
      box(g, woodDoors ? granite : stone, w, 0.04, d, 0, body)
      // Upstand against the wall and an aluminium profile to pull the doors from
      if (woodDoors) {
        box(g, granite, w, 0.05, 0.02, 0, COUNTER_H, -d / 2 + 0.01)
        box(g, steel, w, 0.03, 0.012, 0, body - 0.035, front + 0.004)
      }
      // Doors about 60 cm wide: a gap between them and a bar handle on each
      const doors = Math.max(1, Math.round(w / 0.6)), dw = w / doors
      for (let i = 0; i < doors; i++) {
        const x = -w / 2 + dw * (i + 0.5)
        if (i) box(g, shadowGap, 0.006, body - 0.1, 0.004, x - dw / 2, 0.09, front)
        if (!woodDoors) box(g, steel, dw * 0.5, 0.012, 0.02, x, body - 0.09, front + 0.01)
      }
      addFixtures(g, d, fixtures)
    },
    rug: (g, w, d) => {
      box(g, rugBorder, w, 0.012, d)
      box(g, rug, w - 0.16, 0.004, d - 0.16, 0, 0.012)
      // Fringe on the short sides
      for (const sx of [-1, 1]) for (let z = -d / 2 + 0.02; z < d / 2; z += 0.04) box(g, rug, 0.05, 0.005, 0.012, sx * (w / 2 + 0.02), 0, z)
    },
    // Round low table
    coffeeTable: (g, w) => {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.04, 32), wood)
      top.position.y = 0.36
      g.add(top)
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2
        box(g, darkWood, 0.04, 0.34, 0.04, Math.cos(a) * w * 0.32, 0, Math.sin(a) * w * 0.32)
      }
    },
    // Wall mirror with a white frame (its LED strip is a device)
    mirror: (g, w, d) => {
      box(g, lacquer, w, 1.0, d, 0, 0.18)
      box(g, mirrorGlass, w - 0.08, 0.92, 0.006, 0, 0.22, d / 2)
    },
    toilet: (g, w, d) => {
      box(g, ceramic, w, 0.36, 0.17, 0, 0.38, -d / 2 + 0.085)
      box(g, ceramic, w + 0.02, 0.025, 0.19, 0, 0.74, -d / 2 + 0.085)
      box(g, steel, 0.05, 0.006, 0.03, 0, 0.765, -d / 2 + 0.085)
      const bowl = (d - 0.17) / 2, z = d / 2 - bowl
      put(g, ceramic, new THREE.CylinderGeometry(1, 0.62, 0.38, 32).scale(w / 2, 1, bowl), 0, 0.19, z)
      put(g, ceramic, new THREE.CylinderGeometry(1, 1, 0.03, 32).scale(w / 2 + 0.005, 1, bowl + 0.005), 0, 0.4, z)
      put(g, seam, new THREE.TorusGeometry(1, 0.012, 6, 40).rotateX(Math.PI / 2).scale(w / 2 - 0.005, 0.4, bowl - 0.005), 0, 0.384, z)
    },
    // Built into the wall beside it, so it is cut with the walls
    fridge: (g, w, d) => {
      const h = WALL_HEIGHT - 0.03, split = h * 0.6, z = d / 2
      box(g, shadowGap, w, WALL_HEIGHT - 0.012, d - 0.03, 0, 0, -0.015)
      box(g, blackSteel, w - 0.06, split - 0.03, 0.04, 0, 0.03, z - 0.02)
      box(g, blackSteel, w - 0.06, h - split - 0.01, 0.04, 0, split + 0.01, z - 0.02)
      // Water dispenser
      box(g, blackGlass, 0.13, 0.2, 0.004, 0.08, split - 0.27, z)
      box(g, steel, 0.02, 0.16, 0.006, 0.13, split - 0.25, z + 0.001)
    },
    // Tall white unit with a built-in oven, and the pilaster that parts it from the fridge
    oven: (g, w, d) => {
      const h = WALL_HEIGHT - 0.012, z = d / 2, pilaster = 0.1, x = pilaster / 2, uw = w - pilaster
      box(g, lacquer, w, h, d)
      box(g, seam, w - 0.03, 0.004, d - 0.03, 0, h - 0.001)
      box(g, shadowGap, 0.006, h - 0.1, 0.004, -w / 2 + pilaster, 0.08, z)
      box(g, steel, uw - 0.02, 0.02, 0.012, x, 0.57, z + 0.004)
      box(g, blackGlass, uw - 0.06, 0.4, 0.016, x, 0.68, z + 0.004)
      box(g, steel, uw - 0.06, 0.1, 0.02, x, 1.08, z + 0.004)
      box(g, steel, uw - 0.12, 0.016, 0.02, x, 1.02, z + 0.035)
      for (const sx of [-1, 1]) put(g, dark, new THREE.CylinderGeometry(0.018, 0.018, 0.02, 20).rotateX(Math.PI / 2), x + sx * 0.17, 1.13, z + 0.022)
      box(g, blackGlass, 0.1, 0.035, 0.004, x, 1.112, z + 0.014)
    },
    // Upper kitchen cabinets: the hood at -x, then a niche, two doors and the open shelves at +x.
    // They are lower than in reality, so they stay close to the cut of the walls
    wallUnits: (g, w, d) => {
      const y = 1, h = 0.36, back = -d / 2, z = d / 2, t = 0.02
      const hood = -w / 2 + 0.64, niche = hood + 0.6, doors = niche + 1.0
      // Hood: its front leans out towards the bottom
      const hw = hood + w / 2
      const hoodGeo = new THREE.BoxGeometry(hw, h, d + 0.12)
      boxUVsInMetres(hoodGeo, hw, h, d + 0.12)
      const pos = hoodGeo.attributes.position
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0 && pos.getZ(i) > 0) pos.setZ(i, pos.getZ(i) - 0.22)
      hoodGeo.computeVertexNormals()
      put(g, redWood, hoodGeo, (hood - w / 2) / 2, y + h / 2, 0.06)
      box(g, steel, hw, 0.02, 0.012, (hood - w / 2) / 2, y, z + 0.12)
      // Open niche with the microwave, a flap above
      const nx = (hood + niche) / 2, nw = niche - hood
      box(g, redWood, nw, t, d, nx, y)
      box(g, shadowGap, nw, 0.23, t, nx, y + t, back + t / 2)
      for (const x of [hood + t / 2, niche - t / 2]) box(g, redWood, t, h, d, x, y)
      box(g, redWood, nw, h - 0.25, d, nx, y + 0.25)
      box(g, steel, nw - 0.02, 0.014, 0.012, nx, y + 0.25, z + 0.004)
      box(g, ceramic, 0.44, 0.2, d - 0.06, nx, y + t, 0)
      box(g, blackGlass, 0.28, 0.15, 0.004, nx - 0.06, y + t + 0.025, z - 0.03)
      // Two large doors
      const dx = (niche + doors) / 2, dw = doors - niche
      box(g, redWood, dw, h, d, dx, y)
      box(g, shadowGap, 0.006, h - 0.02, 0.004, dx, y + 0.01, z)
      box(g, steel, dw - 0.01, 0.018, 0.014, dx, y, z + 0.004)
      // Open shelves with a speaker, a bottle and jars
      const sx = (doors + w / 2) / 2, sw = w / 2 - doors, sd = d * 0.8, sz = back + sd / 2
      for (const sy of [y, y + h - 0.035]) box(g, redWood, sw, 0.035, sd, sx, sy, sz)
      box(g, dark, 0.3, 0.12, 0.11, sx - 0.18, y + 0.035, sz + 0.04)
      box(g, dark, 0.11, 0.2, 0.1, sx + 0.07, y + 0.035, sz)
      rod(g, showerGlass, 0.035, 0.13, sx + 0.2, y + 0.035, sz)
      rod(g, brass, 0.014, 0.05, sx + 0.2, y + 0.165, sz)
      for (const x of [-0.22, -0.02]) {
        box(g, ceramic, 0.13, 0.1, 0.12, sx + x, y + h, sz)
        box(g, wood, 0.14, 0.02, 0.13, sx + x, y + h + 0.1, sz)
      }
    },
    // Wooden top of a half wall
    bar: (g, w, d) => box(g, redWood, w, 0.045, d, 0, BAR_H),
    // Pedal bin
    bin: (g, w, d) => {
      const r = w / 2
      put(g, dark, new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.03, 32), 0, 0.015, 0)
      put(g, lacquer, new THREE.CylinderGeometry(r, r * 0.94, 0.4, 32), 0, 0.23, 0)
      put(g, shadowGap, new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.012, 32), 0, 0.434, 0)
      put(g, lacquer, new THREE.CylinderGeometry(r * 0.9, r * 1.02, 0.04, 32), 0, 0.458, 0)
      box(g, steel, 0.09, 0.015, 0.05, 0, 0.02, d / 2 + 0.01)
    },
    // Tablet hung on the wall
    tablet: (g, w, d) => {
      box(g, dark, w, 0.18, d, 0, 0.88)
      box(g, blackGlass, w - 0.014, 0.166, 0.002, 0, 0.887, d / 2)
    },
    bidet: (g, w, d) => {
      put(g, ceramic, new THREE.CylinderGeometry(1, 0.62, 0.38, 32).scale(w / 2, 1, d / 2), 0, 0.19, 0)
      put(g, seam, new THREE.CylinderGeometry(1, 1, 0.004, 32).scale(w * 0.37, 1, d * 0.34), 0, 0.381, 0.04)
      put(g, ceramic, new THREE.CylinderGeometry(1, 1, 0.004, 32).scale(w * 0.33, 1, d * 0.31), 0, 0.383, 0.04)
      rod(g, steel, 0.015, 0.006, 0, 0.383, 0.04)
      // Three chrome taps on the back
      for (const x of [-0.09, 0, 0.09]) {
        rod(g, steel, 0.016, 0.05, x, 0.38, -d / 2 + 0.07)
        rod(g, steel, 0.02, 0.012, x, 0.43, -d / 2 + 0.07)
      }
    },
    // Floor to ceiling, so it is cut at the same height as the walls
    closet: (g, w, d, _fixtures, wooden) => {
      const h = WALL_HEIGHT - 0.012
      box(g, wooden ? espresso : lacquer, w, h, d)
      box(g, wooden ? espresso : seam, w - 0.03, 0.004, d - 0.03, 0, h - 0.001)
      box(g, shadowGap, w - 0.02, 0.006, 0.004, 0, 0.07, d / 2)
      box(g, steel, 0.014, 0.4, 0.025, w / 2 - 0.05, 0.62, d / 2 + 0.012)
    },
    // Front of a closet built into a wall: sliding doors up to the ceiling
    closetDoors: (g, w, d) => {
      const h = WALL_HEIGHT - 0.03, doors = Math.max(2, Math.round(w / 0.8)), dw = w / doors
      box(g, shadowGap, w, h, d * 0.4, 0, 0, -d * 0.3)
      for (let i = 0; i < doors; i++) {
        const x = -w / 2 + dw * (i + 0.5)
        box(g, lacquer, dw - 0.008, h - 0.03, d * 0.5, x, 0.015, i % 2 ? d * 0.25 : 0)
        box(g, steel, 0.014, 0.25, 0.008, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), 0.55, d / 2)
      }
    },
    // Washbasin on a wooden cabinet
    vanity: (g, w, d) => {
      // Hung wooden cabinet with two drawers
      const top = 0.68
      box(g, espresso, w, 0.5, d - 0.02, 0, top - 0.5, -0.01)
      box(g, shadowGap, w - 0.02, 0.006, 0.004, 0, 0.43, d / 2 - 0.02)
      for (const y of [0.3, 0.55]) box(g, steel, 0.16, 0.012, 0.025, 0, y, d / 2 - 0.01)
      // Square ceramic basin on top, towards -x; its tap stands on the back rim
      const bw = Math.min(0.5, w), bx = -w / 2 + bw / 2, bh = 0.13, rim = 0.03, back = 0.11
      const bowlD = d - back - rim, bowlZ = (back - rim) / 2
      box(g, ceramic, bw, 0.05, d, bx, top)
      for (const sx of [-1, 1]) box(g, ceramic, rim, bh, d, bx + sx * (bw - rim) / 2, top)
      box(g, ceramic, bw, bh, rim, bx, top, (d - rim) / 2)
      box(g, ceramic, bw, bh, back, bx, top, (back - d) / 2)
      rod(g, steel, 0.024, 0.006, bx, top + 0.05, bowlZ + bowlD * 0.1)
      rod(g, steel, 0.02, 0.1, bx, top + bh, -d / 2 + 0.055)
      beam(g, steel, [bx, top + bh + 0.06, -d / 2 + 0.055], [bx, top + bh + 0.045, -d / 2 + 0.17], 0.022)
      beam(g, steel, [bx, top + bh + 0.105, -d / 2 + 0.05], [bx, top + bh + 0.12, -d / 2 + 0.12], 0.016)
      // Basket with toiletries beside it
      const free = w - bw
      if (free > 0.15) {
        const x = w / 2 - free / 2
        box(g, dark, free - 0.05, 0.1, 0.24, x, top, 0.02)
        rod(g, ceramic, 0.022, 0.15, x - 0.03, top + 0.04, -0.02)
        rod(g, lightLine, 0.026, 0.13, x + 0.035, top + 0.04, 0.07)
        box(g, toothpaste, 0.035, 0.12, 0.03, x + 0.03, top + 0.06, -0.05)
      }
      // Mirror, hung lower than in reality to stay under the cut of the walls
      box(g, shadowGap, w, 0.27, 0.012, 0, 0.96, -d / 2 + 0.03)
      box(g, mirrorGlass, w - 0.01, 0.26, 0.006, 0, 0.965, -d / 2 + 0.038)
    },
    // Tray with a glass screen at the front
    // Walk-in shower, level with the floor. As seen from the front: the glass door hangs from -x (ajar, opening inwards),
    // a fixed pane closes the +x side, where the shower head is; the shelf is on the back wall
    shower: (g, w, d) => {
      const glassH = 1.14, front = d / 2 - 0.01, pane = w * 0.45, door = w - pane - 0.01
      box(g, showerGlass, pane, glassH, 0.008, w / 2 - pane / 2, 0.01, front)
      box(g, steel, 0.018, glassH, 0.022, w / 2 - pane, 0.01, front)
      box(g, steel, 0.012, glassH, 0.02, w / 2 - 0.006, 0.01, front)
      const leaf = new THREE.Group()
      leaf.position.set(-w / 2 + 0.01, 0, front)
      leaf.rotation.y = 1.15
      box(leaf, showerGlass, door, glassH, 0.008, door / 2, 0.012)
      for (const y of [0.14, 0.95]) box(leaf, steel, 0.06, 0.07, 0.024, 0.03, y)
      rod(leaf, steel, 0.012, 0.05, door - 0.05, 0.6, 0)
      g.add(leaf)
      // Drain
      box(g, seam, 0.11, 0.004, 0.11, 0.05, 0.006, 0)
      box(g, steel, 0.09, 0.004, 0.09, 0.05, 0.008, 0)
      // Shelf with bottles
      const sx = -w * 0.12, sz = -d / 2 + 0.085
      for (const y of [0.72, 0.98]) {
        box(g, showerGlass, 0.36, 0.008, 0.12, sx, y, sz)
        box(g, steel, 0.38, 0.012, 0.01, sx, y, sz + 0.065)
      }
      for (const x of [-0.18, 0.18]) box(g, steel, 0.012, 0.34, 0.012, sx + x, 0.7, sz + 0.06)
      for (const x of [-0.11, 0, 0.11]) {
        rod(g, dark, 0.032, 0.14, sx + x, 0.99, sz)
        rod(g, dark, 0.008, 0.04, sx + x, 1.13, sz)
        box(g, dark, 0.02, 0.01, 0.045, sx + x, 1.165, sz + 0.012)
      }
      rod(g, dark, 0.028, 0.13, sx - 0.03, 0.73, sz)
      rod(g, lacquer, 0.028, 0.15, sx + 0.09, 0.73, sz)
      // Mixer, hose and head on the +x wall
      const wx = w / 2
      box(g, steel, 0.05, 0.045, 0.2, wx - 0.045, 0.55, 0)
      rod(g, steel, 0.008, 0.5, wx - 0.05, 0.6, 0.02)
      beam(g, steel, [wx - 0.03, 1.04, 0], [wx - 0.15, 1.16, 0], 0.018)
      const head = put(g, steel, new THREE.CylinderGeometry(0.035, 0.05, 0.035, 24), wx - 0.17, 1.165, 0)
      head.rotation.z = -0.6
    },
    // Tiles over a stretch of wall
    wallTiles: (g, w, d, _fixtures, _wood, dark) => {
      const h = WALL_HEIGHT - 0.003
      const geo = new THREE.BoxGeometry(w, h, d)
      boxUVsInMetres(geo, w, h, d)
      put(g, dark ? darkTiles : lightTiles, geo, 0, h / 2, 0)
    },
    // Two towels on a rail
    towel: (g, w, d) => {
      box(g, steel, w + 0.06, 0.014, 0.014, 0, 1.19, 0)
      for (const x of [-1, 1]) box(g, steel, 0.014, 0.014, d / 2, x * (w / 2 + 0.02), 1.19, -d / 4)
      box(g, pinkTowel, w * 0.62, 0.52, 0.05, -w * 0.19, 0.69, 0.01)
      box(g, pinkTowel, w * 0.5, 0.4, 0.055, w * 0.24, 0.81, 0.015)
    },
    bathMat: (g, w, d) => box(g, greyPile, w, 0.016, d),
    // Potted plant: arched leaves around the stem
    plant: (g, w) => {
      const r = w / 2, h = w * 0.8
      rod(g, pot, r * 0.7, h, 0, 0, 0, r * 0.52)
      rod(g, soil, r * 0.63, 0.004, 0, h, 0)
      for (let i = 0; i < 22; i++) {
        const a = i * 2.4, reach = r * (0.75 + 0.5 * ((i * 0.618) % 1)), rise = w * (0.75 + 0.9 * (1 - i / 22))
        const geo = gridGeometry(0.1, reach, 2, 8, (u, v) => {
          const k = (v + 1) / 2   // 0 at the stem, 1 at the tip
          const half = 0.055 * Math.sin(Math.PI * Math.min(1, k * 0.93 + 0.07)) * (w / 0.45)
          return [u * half, rise * Math.sin(k * 1.9) + Math.abs(u) * 0.012, k * reach]
        })
        put(g, leaf, geo, 0, h, 0).rotation.y = a
      }
    },
    // Stone top only, for an appliance standing underneath
    worktop: (g, w, d, fixtures) => {
      box(g, stone, w, 0.04, d, 0, COUNTER_H - 0.04)
      addFixtures(g, d, fixtures)
    },
  }

  const DEFAULT_SIZE: Record<Furniture['kind'], [number, number]> = {
    bed: [1.6, 2], nightstand: [0.45, 0.4], table: [1.155, 0.895], chair: [0.52, 0.48],
    desk: [1.53, 0.77], officeChair: [0.48, 0.46], sofa: [2, 0.9], counter: [2, 0.6],
    worktop: [0.6, 0.6], rug: [2, 1.4], coffeeTable: [0.8, 0.8], mirror: [0.75, 0.03],
    toilet: [0.36, 0.64], bidet: [0.36, 0.54], wallUnits: [3.1, 0.32], fridge: [0.8, 0.6], oven: [0.7, 0.6], bar: [0.6, 0.36], bin: [0.28, 0.28], tablet: [0.27, 0.015], closet: [0.3, 0.6], closetDoors: [1.6, 0.05], vanity: [0.7, 0.45], shower: [1.1, 0.75], wallTiles: [1, 0.02], towel: [0.4, 0.08], bathMat: [0.65, 0.42], plant: [0.45, 0.45],
  }

  return (f) => {
    const piece = new THREE.Group()
    const [w, d] = f.size ?? DEFAULT_SIZE[f.kind]
    builders[f.kind](piece, w, d, f.fixtures ?? [], !!f.wood, !!f.dark)
    const g = mergeByMaterial(piece)
    g.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.material !== showerGlass; o.receiveShadow = true } })
    return g
  }
}
