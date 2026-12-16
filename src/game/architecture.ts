import * as THREE from 'three'
import { CITY_LANDMARKS, insideLakeFootprint, MAPS, WORLD } from './config'
import type { CityLandmarkConfig } from './config'
import { box, createContinuousRoad, makeWoodenSign, material, mesh } from './procedural'
import type { Collider } from './procedural'
import { mulberry32, pick, range } from './prng'
import type { MapId, QualityId } from './types'

export interface ArchitectureResult {
  group: THREE.Group
  colliders: Collider[]
}

type StreetStyle = 'modern' | 'shikumen' | 'qilou' | 'jiangnan' | 'courtyard' | 'traditional'
type BuildingSize = { width: number; depth: number; height: number }

function addWindow(group: THREE.Group, x: number, y: number, z: number, width: number, height: number, frame: THREE.Material, glass: THREE.Material, lattice = true) {
  group.add(box(width + 0.2, height + 0.2, 0.12, frame, [x, y, z]))
  group.add(box(width, height, 0.14, glass, [x, y, z + 0.025]))
  if (lattice) {
    group.add(box(width + 0.02, 0.065, 0.17, frame, [x, y, z + 0.04]))
    group.add(box(0.065, height + 0.02, 0.17, frame, [x, y, z + 0.04]))
  }
}

function addLantern(group: THREE.Group, x: number, y: number, z: number, scale = 1) {
  const red = material(0xc65f4b, 0.72)
  const gold = material(0xd8ae5d, 0.42, 0.18)
  const lantern = mesh(new THREE.SphereGeometry(0.28 * scale, 12, 8), red, [x, y, z])
  lantern.scale.y = 1.25
  group.add(lantern)
  group.add(mesh(new THREE.CylinderGeometry(0.16 * scale, 0.16 * scale, 0.08 * scale, 12), gold, [x, y + 0.34 * scale, z]))
  group.add(mesh(new THREE.CylinderGeometry(0.025 * scale, 0.025 * scale, 0.38 * scale, 6), gold, [x, y - 0.48 * scale, z]))
}

function addRoof(group: THREE.Group, size: BuildingSize, color: number, detailed: boolean, doubleEave = false) {
  const { width, depth, height } = size
  const roofMaterial = material(color, 0.76)
  const trim = material(0x655044, 0.8)
  const levels = doubleEave ? 2 : 1
  // ConeGeometry 高度常量；屋顶底部应当正好贴合墙顶 y = height.
  const CONE_H = 2.05
  const TRIM_H = 0.16
  const GAP = 0.35 // 双层屋顶之间的间隙
  const topY = height
  for (let level = 0; level < levels; level += 1) {
    const levelScale = level === 0 ? 1 : 0.72
    // 每层屋顶底部从墙顶 + 前面层累积算起
    const roofBottom = topY + level * (CONE_H + GAP)
    const roofY = roofBottom + CONE_H / 2
    const trimY = roofBottom - TRIM_H / 2 // 屋檐贴在屋顶最下沿
    const roof = mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.76 * levelScale, CONE_H, 4), roofMaterial, [0, roofY, 0])
    roof.rotation.y = Math.PI / 4
    roof.scale.z = depth / width
    group.add(roof)
    const trimZ = depth * levelScale / 2 + 0.15
    group.add(box(width * levelScale + 0.55, TRIM_H, 0.22, trim, [0, trimY, trimZ]))
    group.add(box(width * levelScale + 0.55, TRIM_H, 0.22, trim, [0, trimY, -trimZ]))
    const ribCount = detailed ? 7 : 3
    for (let index = 0; index < ribCount; index += 1) {
      const t = index / (ribCount - 1)
      const x = (t - 0.5) * width * levelScale * 0.82
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(x * 0.18, roofY + CONE_H / 2 - 0.22, 0),
        new THREE.Vector3(x * 0.68, roofY - 0.15, depth * levelScale * 0.24),
        new THREE.Vector3(x, trimY + TRIM_H / 2, trimZ),
      )
      group.add(mesh(new THREE.TubeGeometry(curve, 6, 0.055, 5, false), roofMaterial))
    }
  }
  const ridgeY = levels === 2 ? topY + 2 * (CONE_H + GAP) + 0.12 : topY + CONE_H + 0.12
  const ridge = mesh(new THREE.CylinderGeometry(0.1, 0.1, width * (doubleEave ? 0.58 : 0.82), 8), trim, [0, ridgeY, 0])
  ridge.rotation.z = Math.PI / 2
  group.add(ridge)
}

function createModernBuilding(random: () => number): THREE.Group {
  const group = new THREE.Group()
  const width = range(random, 6.4, 8.6)
  const depth = range(random, 5.8, 7.4)
  const height = range(random, 10, 17)
  const glass = new THREE.MeshStandardMaterial({ color: pick(random, [0x759da8, 0x82acb3, 0x6f929f]), roughness: 0.28, metalness: 0.22 })
  const frame = material(0xd5d5c7, 0.48, 0.12)
  const dark = material(0x49636a, 0.45, 0.15)
  group.add(box(width, height, depth, glass, [0, height / 2, 0]))
  group.add(box(width + 0.5, 1.15, depth + 0.5, dark, [0, 0.58, 0]))
  const columns = Math.max(4, Math.floor(width / 1.15))
  const rows = Math.max(6, Math.floor(height / 1.3))
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.72, 0.075), new THREE.MeshStandardMaterial({ color: 0xb8d8d8, roughness: 0.2, metalness: 0.12, emissive: 0x729a9c, emissiveIntensity: 0.12 }), columns * rows)
  const dummy = new THREE.Object3D()
  let index = 0
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      dummy.position.set((column - (columns - 1) / 2) * (width / columns), 1.45 + row * ((height - 2) / rows), depth / 2 + 0.05)
      dummy.updateMatrix()
      windows.setMatrixAt(index, dummy.matrix)
      index += 1
    }
  }
  windows.instanceMatrix.needsUpdate = true
  group.add(windows)
  for (let fin = 0; fin < 4; fin += 1) {
    group.add(box(0.12, height + 0.3, 0.25, frame, [(fin - 1.5) * width / 4, height / 2, depth / 2 + 0.12]))
  }
  group.add(box(width * 0.68, 1.3, depth * 0.68, frame, [0, height + 0.65, 0]))
  group.add(mesh(new THREE.CylinderGeometry(0.07, 0.11, 2.4, 8), dark, [0, height + 2.35, 0]))
  group.userData.size = { width, depth, height } satisfies BuildingSize
  return group
}

function createStreetBuilding(random: () => number, style: Exclude<StreetStyle, 'modern'>, quality: QualityId): THREE.Group {
  const group = new THREE.Group()
  const width = range(random, 6.2, 8.4)
  const depth = range(random, 5.5, 7.2)
  const height = range(random, 4.6, 7.2)
  const palette = style === 'jiangnan' ? [0xe1dfcf, 0xd8d9ca, 0xeee7d7]
    : style === 'shikumen' ? [0xa66d5b, 0xb47b64, 0x956556]
      : style === 'courtyard' ? [0x9b9b88, 0xb1aa94, 0x8f9687]
        : [0xd6b795, 0xc9c49e, 0xd6a88e, 0xc4b6a3]
  const wall = material(pick(random, palette))
  const timber = material(style === 'jiangnan' ? 0x4f5149 : 0x695044)
  const stone = material(style === 'shikumen' ? 0xb9b2a1 : 0xbcb8a6)
  const glass = new THREE.MeshStandardMaterial({ color: 0x91b5b4, roughness: 0.3, emissive: 0x688c89, emissiveIntensity: 0.12 })
  group.add(box(width, height, depth, wall, [0, height / 2, 0]))
  group.add(box(width + 0.22, 0.32, depth + 0.22, stone, [0, 0.18, 0]))
  const front = depth / 2 + 0.07
  const roofColor = style === 'traditional' ? pick(random, [0x9e654e, 0x6f7c68, 0xb08a55]) : 0x59615d
  addRoof(group, { width, depth, height }, roofColor, quality !== 'low', false)

  if (style === 'qilou') {
    group.add(box(width + 0.4, 0.28, 1.75, wall, [0, 3.05, depth / 2 + 0.65]))
    for (const x of [-width * 0.38, 0, width * 0.38]) {
      group.add(mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.05, 10), stone, [x, 1.53, depth / 2 + 1.15]))
    }
    group.add(box(width * 0.9, 0.12, 0.12, timber, [0, 3.85, depth / 2 + 1.15]))
    for (let rail = 0; rail < 9; rail += 1) {
      group.add(box(0.07, 0.78, 0.08, timber, [(rail - 4) * width / 10, 3.45, depth / 2 + 1.15]))
    }
  }

  if (style === 'traditional') {
    for (const x of [-width * 0.38, width * 0.38]) {
      group.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 3.3, 10), material(0xa55445), [x, 1.65, front + 0.25]))
      group.add(box(0.65, 0.18, 0.65, timber, [x, 3.15, front + 0.25]))
      group.add(box(0.42, 0.16, 0.42, timber, [x, 3.38, front + 0.25]))
      addLantern(group, x, 2.8, front + 0.65, 0.85)
    }
  }

  group.add(box(1.25, 2.25, 0.18, timber, [0, 1.18, front + 0.03]))
  if (style === 'shikumen') {
    const arch = mesh(new THREE.TorusGeometry(0.76, 0.13, 8, 24, Math.PI), stone, [0, 1.78, front + 0.13])
    group.add(arch)
    for (let row = 0; row < 6; row += 1) {
      group.add(box(width * 0.94, 0.035, 0.04, material(0xc08a70), [0, 0.65 + row * 0.62, front + 0.04]))
    }
  }
  addWindow(group, -width * 0.28, height * 0.58, front + 0.03, 1.05, 1.25, timber, glass, true)
  addWindow(group, width * 0.28, height * 0.58, front + 0.03, 1.05, 1.25, timber, glass, true)
  if (height > 5.4) addWindow(group, 0, height - 0.9, front + 0.03, 0.85, 0.9, timber, glass, true)
  group.userData.size = { width, depth: depth + (style === 'qilou' ? 1.4 : 0), height } satisfies BuildingSize
  return group
}

function streetStyle(map: MapId, index: number): StreetStyle {
  if (map === 'shenzhen') return 'modern'
  if (map === 'shanghai') return index % 3 === 0 ? 'modern' : 'shikumen'
  if (map === 'guangzhou') return index % 3 === 0 ? 'modern' : 'qilou'
  if (map === 'hangzhou' || map === 'nanjing') return 'jiangnan'
  if (map === 'chengdu') return 'courtyard'
  return 'traditional'
}

function createPlanter(scale = 1) {
  const group = new THREE.Group()
  group.add(mesh(new THREE.CylinderGeometry(0.65 * scale, 0.52 * scale, 0.65 * scale, 16), material(0xb98262), [0, 0.32 * scale, 0]))
  for (let index = 0; index < 5; index += 1) {
    const angle = index / 5 * Math.PI * 2
    const foliage = mesh(new THREE.IcosahedronGeometry(0.48 * scale, 1), material(index % 2 ? 0x6f8f62 : 0x809e6b), [Math.cos(angle) * 0.36 * scale, 0.92 * scale + (index % 2) * 0.2, Math.sin(angle) * 0.36 * scale])
    foliage.scale.y = 1.25
    group.add(foliage)
  }
  return group
}

function addPlanterCollider(colliders: Collider[], planter: THREE.Group, scale: number) {
  colliders.push({
    x: planter.position.x,
    z: planter.position.z,
    halfX: 0.58 * scale,
    halfZ: 0.58 * scale,
    maxY: 1.65 * scale,
  })
}

function addLandmarkGround(group: THREE.Group, map: MapId, quality: QualityId, colliders: Collider[]) {
  const config = MAPS[map]
  const radius = Math.max(10, Math.max(config.landmarkWidth, config.landmarkDepth) * 0.76)
  const plaza = mesh(new THREE.CylinderGeometry(radius, radius + 0.35, 0.24, 64), material(0xc8c0aa), [WORLD.landmarkPosition.x, 0.06, WORLD.landmarkPosition.z], false)
  group.add(plaza)
  const inner = mesh(new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 0.06, 64), material(config.path), [WORLD.landmarkPosition.x, 0.2, WORLD.landmarkPosition.z], false)
  group.add(inner)
  const planterCount = quality === 'low' ? 4 : 8
  for (let index = 0; index < planterCount; index += 1) {
    const angle = index / planterCount * Math.PI * 2
    if (Math.sin(angle) < -0.55) continue
    const planter = createPlanter(0.9)
    planter.position.set(Math.cos(angle) * radius * 0.82, 0.2, WORLD.landmarkPosition.z + Math.sin(angle) * radius * 0.82)
    group.add(planter)
    addPlanterCollider(colliders, planter, 0.9)
  }
  const labelX = -radius * 0.68
  const labelZ = WORLD.landmarkPosition.z - radius * 0.42
  const shortNames: Partial<Record<MapId, string>> = { beijing: '故宫', shenzhen: '平安中心', xian: '钟楼' }
  const sign = makeWoodenSign(shortNames[map] ?? config.landmarkName)
  sign.position.set(labelX, 0, labelZ)
  sign.rotation.y = Math.PI
  group.add(sign)
  colliders.push({ x: labelX, z: labelZ, halfX: 1.45, halfZ: 0.16, maxY: 2.5 })
}

function addCityPath(group: THREE.Group, map: MapId, width: number, depth: number, x: number, z: number) {
  const path = createContinuousRoad({
    name: `road-${map}-landmark-${x.toFixed(1)}-${z.toFixed(1)}`,
    width,
    depth,
    x,
    z,
    y: -0.039,
    color: MAPS[map].path,
  })
  group.add(path)
}

function addCityLandmarkPlot(group: THREE.Group, map: MapId, config: CityLandmarkConfig, quality: QualityId, colliders: Collider[]) {
  const { x, z } = config.position
  const plaza = mesh(new THREE.CylinderGeometry(config.radius, config.radius + 0.35, 0.24, 64), material(0xc8c0aa), [x, 0.06, z], false)
  group.add(plaza)
  const inner = mesh(new THREE.CylinderGeometry(config.radius * 0.72, config.radius * 0.72, 0.06, 64), material(MAPS[map].path), [x, 0.2, z], false)
  group.add(inner)
  const approachLength = Math.max(0.001, Math.hypot(config.view.x - x, config.view.z - z))
  const approachX = (config.view.x - x) / approachLength
  const approachZ = (config.view.z - z) / approachLength
  const planterCount = quality === 'low' ? 4 : 8
  for (let index = 0; index < planterCount; index += 1) {
    const angle = index / planterCount * Math.PI * 2
    const offsetX = Math.cos(angle)
    const offsetZ = Math.sin(angle)
    if (offsetX * approachX + offsetZ * approachZ > 0.55) continue
    const planter = createPlanter(0.85)
    planter.position.set(x + offsetX * config.radius * 0.84, 0.2, z + offsetZ * config.radius * 0.84)
    group.add(planter)
    addPlanterCollider(colliders, planter, 0.85)
  }
  const sign = makeWoodenSign(config.shortName)
  sign.position.set(
    x + approachX * config.radius * 0.58 + approachZ * config.radius * 0.45,
    0,
    z + approachZ * config.radius * 0.58 - approachX * config.radius * 0.45,
  )
  sign.rotation.y = Math.atan2(approachX, approachZ)
  group.add(sign)
  colliders.push({ x: sign.position.x, z: sign.position.z, halfX: 1.45, halfZ: 0.16, maxY: 2.5, rotation: sign.rotation.y })
}

function createCityLandmarkFallback(map: MapId, config: CityLandmarkConfig) {
  if (config.id === 'forbidden-city') {
    const palace = createPalace()
    palace.name = `${map}-landmark-fallback-${config.id}`
    palace.position.set(config.position.x, 0.22, config.position.z)
    return palace
  }
  const fallback = new THREE.Group()
  fallback.name = `${map}-landmark-fallback-${config.id}`
  const stone = material(0xc9c3b2)
  const red = material(0xa85343)
  const gold = material(0xc69a48)
  if (config.id === 'temple-of-heaven') {
    fallback.add(mesh(new THREE.CylinderGeometry(8, 8.5, 0.8, 32), stone, [0, 0.4, 0]))
    fallback.add(mesh(new THREE.CylinderGeometry(4.3, 4.3, 6.5, 24), red, [0, 4, 0]))
    for (let tier = 0; tier < 3; tier += 1) fallback.add(mesh(new THREE.ConeGeometry(7.2 - tier * 1.5, 2.4, 32), material(0x507e9d), [0, 7.1 + tier * 2.5, 0]))
    fallback.add(mesh(new THREE.SphereGeometry(0.45, 12, 8), gold, [0, 14.6, 0]))
  } else if (config.id === 'summer-palace') {
    fallback.add(mesh(new THREE.ConeGeometry(12, 6, 12), material(0x79906d), [0, 2.8, 0]))
    fallback.add(box(7, 5, 7, red, [0, 7, 0]))
    addRoof(fallback, { width: 10, depth: 10, height: 9.5 }, 0xc69a48, true, true)
  } else if (config.id === 'birds-nest') {
    const ring = mesh(new THREE.TorusGeometry(8, 1.15, 10, 48), material(0x8e9995, 0.55, 0.25), [0, 3.4, 0])
    ring.rotation.x = Math.PI / 2
    ring.scale.y = 0.8
    fallback.add(ring)
    fallback.add(mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.35, 40), material(0xa56c59), [0, 0.35, 0]))
  } else if (map === 'shanghai' || map === 'shenzhen') {
    fallback.add(mesh(new THREE.CylinderGeometry(config.width * 0.16, config.width * 0.3, config.height * 0.72, 16), material(0x8eabb0), [0, config.height * 0.36, 0]))
    fallback.add(mesh(new THREE.SphereGeometry(config.width * 0.24, 16, 12), material(MAPS[map].accent), [0, config.height * 0.62, 0]))
  } else {
    fallback.add(box(config.width * 0.65, config.height * 0.48, config.depth * 0.65, red, [0, config.height * 0.24, 0]))
    addRoof(fallback, { width: config.width * 0.8, depth: config.depth * 0.8, height: config.height * 0.45 }, 0x63766a, false, true)
  }
  fallback.position.set(config.position.x, config.baseY ?? 0.22, config.position.z)
  fallback.rotation.y = config.rotation ?? Math.PI
  return fallback
}

function addBrokenBridgeOverlook(group: THREE.Group, map: MapId, config: CityLandmarkConfig, colliders: Collider[]) {
  const { x, z } = config.view
  addCityPath(group, map, 8, 7.5, x, z)
  const overlook = mesh(new THREE.CylinderGeometry(4.25, 4.5, 0.18, 48), material(0xbfb9a6), [x + 0.8, 0.075, z + 0.6], false)
  overlook.name = 'broken-bridge-shore-overlook'
  group.add(overlook)
  for (const offset of [-1, 1]) {
    const planter = createPlanter(0.72)
    planter.position.set(x - 2.7, 0.12, z + offset * 2.35)
    group.add(planter)
    addPlanterCollider(colliders, planter, 0.72)
  }
}

function addCityDistricts(group: THREE.Group, map: MapId, configs: readonly CityLandmarkConfig[], quality: QualityId, colliders: Collider[]) {
  configs.forEach((config) => {
    if (map === 'hangzhou' && config.id === 'broken-bridge') {
      addBrokenBridgeOverlook(group, map, config, colliders)
      group.add(createCityLandmarkFallback(map, config))
      return
    }
    const { x, z } = config.position
    const horizontalApproach = Math.abs(config.view.x - x) > Math.abs(config.view.z - z)
    if (!horizontalApproach && Math.abs(x) > 6) {
      const pathStart = Math.min(25, config.view.z)
      addCityPath(group, map, 5, Math.max(8, z - pathStart), x, (z + pathStart) / 2)
    }
    if (horizontalApproach) {
      if (Math.abs(z - 28) > 5) addCityPath(group, map, 4.5, Math.abs(28 - z) + 4, x, (z + 28) / 2)
      addCityPath(group, map, Math.abs(config.view.x - x) + 6, 5, (config.view.x + x) / 2, z)
    }
    addCityLandmarkPlot(group, map, config, quality, colliders)
    group.add(createCityLandmarkFallback(map, config))
  })
}

function createPalace() {
  const palace = new THREE.Group()
  palace.name = 'city-landmark-fallback'
  const stone = material(0xd2cdbd)
  const red = material(0xa85343)
  const timber = material(0x684a3c)
  const gold = material(0xc99a4d, 0.45, 0.18)
  palace.add(box(22, 0.65, 11, stone, [0, 0.32, 0]))
  palace.add(box(20.8, 0.42, 9.8, stone, [0, 0.83, 0]))
  for (let step = 0; step < 4; step += 1) palace.add(box(5.4 - step * 0.35, 0.18, 1.15, stone, [0, 0.12 + step * 0.18, 6.1 - step * 0.55]))
  for (const z of [-3.25, 3.25]) {
    for (let column = 0; column < 9; column += 1) {
      const x = (column - 4) * 2.05
      palace.add(mesh(new THREE.CylinderGeometry(0.22, 0.27, 5.6, 12), red, [x, 3.85, z]))
      palace.add(box(0.78, 0.2, 0.78, timber, [x, 6.35, z]))
      palace.add(box(0.52, 0.18, 0.52, gold, [x, 6.58, z]))
    }
  }
  palace.add(box(15.8, 4.2, 5.5, material(0xb7654f), [0, 3.15, 0]))
  for (const x of [-5.6, -2.8, 0, 2.8, 5.6]) addWindow(palace, x, 3.4, 2.81, 1.65, 2.4, timber, gold, true)
  for (let post = 0; post < 13; post += 1) {
    const x = (post - 6) * 1.55
    if (Math.abs(x) < 2.4) continue
    palace.add(box(0.18, 1.05, 0.18, stone, [x, 1.52, 4.72]))
  }
  for (const x of [-6.8, 6.8]) palace.add(box(5.7, 0.16, 0.2, stone, [x, 1.95, 4.72]))
  addRoof(palace, { width: 22, depth: 11, height: 6.65 }, 0xc69a48, true, true)
  for (const x of [-8.4, 8.4]) {
    const ornament = mesh(new THREE.ConeGeometry(0.28, 0.85, 6), gold, [x, 10.55, 0])
    ornament.rotation.z = x < 0 ? -0.45 : 0.45
    palace.add(ornament)
  }
  palace.position.set(WORLD.landmarkPosition.x, 0.2, WORLD.landmarkPosition.z)
  palace.rotation.y = Math.PI
  return palace
}

function createFallback(map: MapId) {
  const config = MAPS[map]
  const fallback = new THREE.Group()
  fallback.name = 'city-landmark-fallback'
  if (map === 'beijing') return createPalace()
  const modern = map === 'shanghai' || map === 'guangzhou' || map === 'shenzhen'
  if (modern) {
    fallback.add(mesh(new THREE.CylinderGeometry(1.2, 2.8, config.landmarkHeight * 0.72, 12), material(0x8eabb0), [0, config.landmarkHeight * 0.36, 0]))
    fallback.add(mesh(new THREE.SphereGeometry(2.1, 16, 12), material(config.accent), [0, config.landmarkHeight * 0.62, 0]))
  } else {
    fallback.add(box(config.landmarkWidth * 0.65, config.landmarkHeight * 0.48, config.landmarkDepth * 0.65, material(0xb56b52), [0, config.landmarkHeight * 0.24, 0]))
    addRoof(fallback, { width: config.landmarkWidth * 0.8, depth: config.landmarkDepth * 0.8, height: config.landmarkHeight * 0.45 }, 0x63766a, false, true)
  }
  fallback.position.set(WORLD.landmarkPosition.x, 0.22, WORLD.landmarkPosition.z)
  return fallback
}

function addStreetFurniture(group: THREE.Group, map: MapId, random: () => number, quality: QualityId, colliders: Collider[]) {
  const count = quality === 'low' ? 4 : 8
  for (let index = 0; index < count; index += 1) {
    const side = index % 2 ? 1 : -1
    const z = 18 + Math.floor(index / 2) * 11.5
    const planterScale = range(random, 0.65, 0.9)
    const planter = createPlanter(planterScale)
    planter.position.set(side * 8.2, 0, z)
    group.add(planter)
    addPlanterCollider(colliders, planter, planterScale)
    if (index % 2 === 0) {
      const bench = new THREE.Group()
      bench.position.set(-side * 8.4, 0, z + 3.2)
      bench.add(box(2.4, 0.18, 0.65, material(0x9a714f), [0, 0.72, 0]))
      bench.add(box(2.4, 0.7, 0.15, material(0x9a714f), [0, 1.05, -0.28]))
      for (const x of [-0.9, 0.9]) bench.add(box(0.16, 0.72, 0.55, material(0x59665b), [x, 0.36, 0]))
      group.add(bench)
      colliders.push({ x: bench.position.x, z: bench.position.z, halfX: 1.25, halfZ: 0.42, maxY: 1.45 })
    }
  }
  if (map === 'beijing' || map === 'xian' || map === 'nanjing') {
    const wall = new THREE.Group()
    wall.add(box(62, 3.4, 1.5, material(0x9b9b88), [0, 1.7, 78]))
    for (let index = 0; index < 25; index += 1) wall.add(box(1.35, 0.85, 1.65, material(0xa7a692), [(index - 12) * 2.45, 3.75, 78]))
    group.add(wall)
    colliders.push({ x: 0, z: 78, halfX: 31, halfZ: 0.82, maxY: 4.25 })
  }
  if (map === 'shanghai' || map === 'guangzhou' || map === 'shenzhen') {
    const towers = quality === 'low' ? 5 : 10
    for (let index = 0; index < towers; index += 1) {
      const height = range(random, 16, 38)
      const tower = box(range(random, 5, 9), height, range(random, 5, 8), material(pick(random, [0x78969d, 0x87a4a7, 0x6f8992])), [(index - (towers - 1) / 2) * 11, height / 2, 105 + (index % 3) * 9])
      tower.castShadow = false
      group.add(tower)
    }
  }
}

export function createCityArchitecture(map: MapId, quality: QualityId): ArchitectureResult {
  const random = mulberry32(MAPS[map].seed + 907)
  const group = new THREE.Group()
  group.name = `城市建筑-${MAPS[map].name}`
  const colliders: Collider[] = []
  const cityLandmarks = CITY_LANDMARKS[map]
  if (cityLandmarks) {
    addCityDistricts(group, map, cityLandmarks, quality, colliders)
  } else {
    addLandmarkGround(group, map, quality, colliders)
    group.add(createFallback(map))
  }
  let buildingIndex = 0
  for (const z of [14, 43, 57]) {
    for (const side of [-1, 1]) {
      const style = streetStyle(map, buildingIndex)
      const building = style === 'modern'
        ? createModernBuilding(random)
        : createStreetBuilding(random, style, quality)
      const x = side * range(random, 13, 16)
      building.position.set(x, 0, z + range(random, -1.5, 1.5))
      building.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2
      const lakePadding = map === 'hangzhou' && side === 1 ? 13 : 5.5
      if (!insideLakeFootprint(map, x, building.position.z, lakePadding)) {
        group.add(building)
        const size = building.userData.size as BuildingSize
        colliders.push({
          x,
          z: building.position.z,
          halfX: size.width / 2,
          halfZ: size.depth / 2,
          maxY: size.height + (style === 'modern' ? 3 : 4.2),
          cameraHalfX: size.width / 2 + 0.3,
          cameraHalfZ: size.depth / 2 + 0.3,
          rotation: building.rotation.y,
        })
      }
      buildingIndex += 1
    }
  }
  addStreetFurniture(group, map, random, quality, colliders)
  return { group, colliders }
}
