import * as THREE from 'three'
import { CITY_LANDMARKS, getLakeLayout, insideLakeFootprint, MAPS, WORLD } from './config'
import { mulberry32, range } from './prng'
import type { MapId, QualityId } from './types'

export interface Collider {
  x: number
  z: number
  halfX: number
  halfZ: number
  minY?: number
  maxY?: number
  rotation?: number
  cameraHalfX?: number
  cameraHalfZ?: number
  cameraMinY?: number
  cameraOnly?: boolean
  shape?: 'box' | 'ellipse'
}
export interface EnvironmentResult {
  group: THREE.Group
  colliders: Collider[]
  animated: THREE.Object3D[]
}

export interface NatureAssetSet {
  tree?: THREE.Object3D
  grass?: THREE.Object3D
  plants?: THREE.Object3D
  lakeShore?: THREE.Object3D
  grandLakeShore?: THREE.Object3D
}

interface NaturePlacement {
  x: number
  y?: number
  z: number
  scale: number
  rotation: number
}

function createNatureInstances(prototype: THREE.Object3D, placements: NaturePlacement[], castShadow: boolean) {
  const group = new THREE.Group()
  prototype.updateMatrixWorld(true)
  const sources: THREE.Mesh[] = []
  prototype.traverse((object) => { if (object instanceof THREE.Mesh) sources.push(object) })
  const dummy = new THREE.Object3D()
  const matrix = new THREE.Matrix4()
  sources.forEach((source) => {
    const sourceMaterials = Array.isArray(source.material) ? source.material : [source.material]
    const materials = sourceMaterials.map((item) => item.clone())
    const instanced = new THREE.InstancedMesh(source.geometry.clone(), Array.isArray(source.material) ? materials : materials[0], placements.length)
    placements.forEach((placement, index) => {
      dummy.position.set(placement.x, placement.y ?? 0, placement.z)
      dummy.scale.setScalar(placement.scale)
      dummy.rotation.set(0, placement.rotation, 0)
      dummy.updateMatrix()
      matrix.multiplyMatrices(dummy.matrix, source.matrixWorld)
      instanced.setMatrixAt(index, matrix)
    })
    instanced.instanceMatrix.needsUpdate = true
    instanced.computeBoundingBox()
    instanced.computeBoundingSphere()
    instanced.castShadow = castShadow
    instanced.receiveShadow = true
    group.add(instanced)
  })
  return group
}

function createTreeShadows(placements: NaturePlacement[]) {
  const shadows = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1.65, 24),
    new THREE.MeshBasicMaterial({ color: 0x354b37, transparent: true, opacity: 0.15, depthWrite: false }),
    placements.length,
  )
  const dummy = new THREE.Object3D()
  placements.forEach((placement, index) => {
    dummy.position.set(placement.x, 0.028, placement.z)
    dummy.rotation.set(-Math.PI / 2, 0, placement.rotation)
    dummy.scale.set(placement.scale * 1.15, placement.scale * 0.82, 1)
    dummy.updateMatrix()
    shadows.setMatrixAt(index, dummy.matrix)
  })
  shadows.instanceMatrix.needsUpdate = true
  shadows.computeBoundingBox()
  shadows.computeBoundingSphere()
  shadows.renderOrder = 0
  return shadows
}

function naturePositionIsClear(x: number, z: number, map: MapId, padding = 0) {
  const awayFromRoad = !(Math.abs(x) < 8 + padding && z > -8) && !(Math.abs(z - 28) < 6.5 + padding && Math.abs(x) < 54)
  const awayFromHome = !(Math.abs(x) < WORLD.homeWidth * 0.5 + 2 + padding && Math.abs(z) < WORLD.homeDepth * 0.5 + 2.65 + padding)
  const awayFromPlaza = Math.hypot(x, z - 28) > 11.5 + padding
  const awayFromRuins = Math.hypot(x + 17, z - 4) > 5 + padding
  const awayFromLake = !insideLakeFootprint(map, x, z, padding)
  const awayFromLandmarks = (CITY_LANDMARKS[map] ?? []).every((landmark) => {
    const segmentX = landmark.position.x - landmark.view.x
    const segmentZ = landmark.position.z - landmark.view.z
    const segmentLengthSq = segmentX * segmentX + segmentZ * segmentZ
    const t = Math.max(0, Math.min(1, ((x - landmark.view.x) * segmentX + (z - landmark.view.z) * segmentZ) / Math.max(segmentLengthSq, 0.001)))
    const pathDistance = Math.hypot(x - (landmark.view.x + segmentX * t), z - (landmark.view.z + segmentZ * t))
    return Math.hypot(x - landmark.position.x, z - landmark.position.z) > landmark.radius + 3 + padding && pathDistance > 4 + padding
  })
  return awayFromRoad && awayFromHome && awayFromPlaza && awayFromRuins && awayFromLake && awayFromLandmarks
}

function addTreeCollider(colliders: Collider[], x: number, z: number, scale: number, detailed: boolean) {
  const trunkRadius = (detailed ? 0.24 : 0.28) * scale
  const crownRadius = (detailed ? 1.3 : 1.45) * scale
  colliders.push({
    x,
    z,
    halfX: trunkRadius,
    halfZ: trunkRadius,
    maxY: (detailed ? 5.8 : 5.2) * scale,
    cameraHalfX: crownRadius,
    cameraHalfZ: crownRadius,
    cameraMinY: 1.45 * scale,
  })
}

export function material(color: THREE.ColorRepresentation, roughness = 0.82, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}

export function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, position = [0, 0, 0], shadows = true) {
  const object = new THREE.Mesh(geometry, mat)
  object.position.set(position[0], position[1], position[2])
  object.castShadow = shadows
  object.receiveShadow = true
  return object
}

export function box(width: number, height: number, depth: number, mat: THREE.Material, position = [0, 0, 0], radius = 0) {
  const geometry = radius > 0 ? new THREE.BoxGeometry(width, height, depth, 2, 2, 2) : new THREE.BoxGeometry(width, height, depth)
  return mesh(geometry, mat, position)
}

function labelTexture(text: string, background: string, foreground = '#fff8e9') {
  if (Array.from(text).length > 4) throw new Error(`场景名称不能超过 4 个字：${text}`)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const context = canvas.getContext('2d')!
  if (background) {
    context.fillStyle = background
    context.beginPath()
    context.roundRect(8, 8, 496, 176, 34)
    context.fill()
    context.strokeStyle = 'rgba(255,255,255,.35)'
    context.lineWidth = 5
    context.stroke()
  }
  context.fillStyle = foreground
  context.font = '700 76px Nemo Georgia, "Noto Serif SC Variable", "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 256, 100)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function makeNamePlate(text: string, background = '#526e58', width = 1.1) {
  const group = new THREE.Group()
  group.name = `interaction-name-${text}`
  group.userData.label = text
  group.userData.singleSided = true
  const height = width * 0.375
  const backing = box(width + 0.08, height + 0.08, 0.065, material(0x66503e), [0, 0, -0.035])
  backing.name = 'name-plate-backing'
  const face = mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: labelTexture(text, background), transparent: true, side: THREE.FrontSide }),
    [0, 0, 0.003],
    false,
  )
  face.name = 'single-sided-name'
  face.userData.label = text
  group.add(backing, face)
  return group
}

export function makeWoodenSign(text: string, width = 2.7) {
  const group = new THREE.Group()
  group.name = `landmark-wood-sign-${text}`
  group.userData.label = text
  group.userData.singleSided = true
  const wood = material(0x8b603c, 0.9)
  const darkWood = material(0x62432e, 0.94)
  const board = box(width, 0.88, 0.16, wood, [0, 1.95, 0])
  board.name = 'wooden-sign-board'
  group.add(board)
  group.add(box(width + 0.1, 0.09, 0.2, darkWood, [0, 2.37, 0]))
  group.add(box(width + 0.1, 0.09, 0.2, darkWood, [0, 1.53, 0]))
  for (const postX of [-width * 0.34, width * 0.34]) {
    group.add(mesh(new THREE.CylinderGeometry(0.085, 0.12, 1.75, 8), darkWood, [postX, 0.88, -0.025]))
  }
  const face = mesh(
    new THREE.PlaneGeometry(width * 0.86, 0.62),
    new THREE.MeshBasicMaterial({ map: labelTexture(text, '', '#fff0c7'), transparent: true, side: THREE.FrontSide }),
    [0, 1.95, 0.083],
    false,
  )
  face.name = 'wooden-sign-face'
  face.userData.label = text
  group.add(face)
  return group
}

function addWindow(group: THREE.Group, x: number, y: number, z: number, rotationY = 0, scale = 1) {
  const frame = box(1.25 * scale, 1.45 * scale, 0.12, material(0x655444), [x, y, z])
  frame.rotation.y = rotationY
  const glass = box(1.02 * scale, 1.2 * scale, 0.135, new THREE.MeshStandardMaterial({
    color: 0x9ccbd2, roughness: 0.25, metalness: 0.05, emissive: 0x79a6a7, emissiveIntensity: 0.16,
  }), [x, y, z])
  glass.rotation.y = rotationY
  const crossH = box(1.05 * scale, 0.07, 0.15, material(0xf0dfbd), [x, y, z])
  crossH.rotation.y = rotationY
  const crossV = box(0.07, 1.22 * scale, 0.15, material(0xf0dfbd), [x, y, z])
  crossV.rotation.y = rotationY
  group.add(frame, glass, crossH, crossV)
}

export function createHome() {
  const home = new THREE.Group()
  home.name = '我的小家'
  const shell = new THREE.Group()
  shell.name = 'home-fallback-shell'
  home.add(shell)
  const plaster = material(0xe9dcc3)
  const timber = material(0x6e5040)
  const wood = material(0xa97852)
  const cream = material(0xf4e8cf)
  const sage = material(0x738c70)
  const terracotta = material(0xb96f52)

  shell.add(box(14.56, 0.35, 11.76, wood, [0, -0.1, 0]))
  for (let index = 0; index < 12; index += 1) {
    shell.add(box(0.03, 0.017, 11.34, material(0x72543f), [-6.65 + index * 1.2, 0.05, 0], 0))
  }
  shell.add(box(14.28, 4.9, 0.35, plaster, [0, 2.45, -5.67]))
  shell.add(box(0.35, 4.9, 11.48, plaster, [-7.07, 2.45, 0]))
  shell.add(box(0.35, 4.9, 11.48, plaster, [7.07, 2.45, 0]))
  shell.add(box(5.67, 4.9, 0.35, plaster, [-4.27, 2.45, 5.67]))
  shell.add(box(5.67, 4.9, 0.35, plaster, [4.27, 2.45, 5.67]))
  shell.add(box(2.94, 0.91, 0.35, plaster, [0, 4.45, 5.67]))
  shell.add(box(0.22, 3.78, 0.49, timber, [-1.43, 1.89, 5.63]))
  shell.add(box(0.22, 3.78, 0.49, timber, [1.43, 1.89, 5.63]))
  shell.add(box(3.08, 0.22, 0.49, timber, [0, 3.78, 5.63]))

  // 墙体顶部 y = 4.9；让方金字塔屋顶底部正好贴合墙顶。
  // roof.position.y = 4.9 + 3.29/2 = 6.545
  const roof = mesh(new THREE.ConeGeometry(10.29, 3.29, 4), terracotta, [0, 6.545, 0])
  roof.rotation.y = Math.PI / 4
  roof.scale.z = 0.82
  shell.add(roof)
  // 屋檐线脚贴住屋顶最下沿（y = 4.9），并外移到墙体外缘之外。
  // 后墙 z=-5.67，box 半深 0.175 → 后墙边缘 -5.845；后檐 z 中心 ≈ -6.07
  // 前墙 z=5.67，前边缘 5.845 → 前檐 z 中心 ≈ 6.07
  shell.add(box(14.91, 0.25, 0.39, timber, [0, 5.025, 6.07]))
  shell.add(box(14.91, 0.25, 0.39, timber, [0, 5.025, -6.07]))

  addWindow(shell, -3.15, 2.66, -5.45, 0, 1.47)
  addWindow(shell, 3.15, 2.66, -5.45, 0, 1.47)

  const rug = mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.035, 48), material(0xc98467), [0, 0.06, -0.49])
  home.add(rug)
  const rugInner = mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.04, 48), material(0xe8c79d), [0, 0.09, -0.49])
  home.add(rugInner)

  const sofa = new THREE.Group()
  sofa.position.set(-2.24, 0, -3.99)
  sofa.add(box(3.15, 0.58, 1.05, sage, [0, 0.5, 0]))
  sofa.add(box(3.15, 1.05, 0.34, sage, [0, 1.05, -0.45]))
  sofa.add(box(0.32, 0.82, 1.15, sage, [-1.48, 0.62, 0]))
  sofa.add(box(0.32, 0.82, 1.15, sage, [1.48, 0.62, 0]))
  sofa.add(box(1.18, 0.18, 0.84, cream, [-0.65, 0.85, 0.08]))
  sofa.add(box(1.18, 0.18, 0.84, cream, [0.65, 0.85, 0.08]))
  const pillow = box(0.62, 0.62, 0.22, material(0xe2a764), [-0.82, 1.25, -0.18])
  pillow.rotation.z = -0.16
  sofa.add(pillow)
  home.add(sofa)

  const table = new THREE.Group()
  table.position.set(0.35, 0, -0.63)
  table.add(mesh(new THREE.CylinderGeometry(0.88, 0.78, 0.13, 24), wood, [0, 0.65, 0]))
  table.add(mesh(new THREE.CylinderGeometry(0.15, 0.22, 0.62, 12), timber, [0, 0.32, 0]))
  table.add(mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.28, 16), material(0xf1d7a1), [0.25, 0.86, 0.05]))
  const book = box(0.55, 0.07, 0.38, material(0x6f8790), [-0.24, 0.76, 0])
  book.rotation.y = 0.2
  table.add(book)
  home.add(table)

  const shelf = new THREE.Group()
  shelf.position.set(6.23, 0, 0.56)
  shelf.add(box(0.75, 2.6, 2.35, timber, [0, 1.3, 0]))
  shelf.add(box(0.79, 2.32, 2.08, material(0x9a704f), [-0.02, 1.35, 0]))
  for (let level = 0; level < 4; level += 1) {
    shelf.add(box(0.86, 0.09, 2.18, timber, [-0.03, 0.35 + level * 0.62, 0]))
    for (let item = 0; item < 5; item += 1) {
      const colors = [0xc77a5c, 0xe0b369, 0x758c79, 0x7796a1, 0xd7c5a6]
      shelf.add(box(0.16, 0.35 + (item % 2) * 0.09, 0.28, material(colors[(level + item) % colors.length]), [-0.48, 0.58 + level * 0.62, -0.72 + item * 0.34]))
    }
  }
  home.add(shelf)

  const lamp = new THREE.Group()
  lamp.position.set(-5.88, 0, 2.59)
  lamp.add(mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.12, 20), timber, [0, 0.06, 0]))
  lamp.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.25, 10), timber, [0, 1.18, 0]))
  lamp.add(mesh(new THREE.ConeGeometry(0.58, 0.85, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2d6a0, emissive: 0xf1b85f, emissiveIntensity: 0.35, side: THREE.DoubleSide }), [0, 2.05, 0]))
  const glow = new THREE.PointLight(0xffc777, 9, 7, 2)
  glow.position.set(0, 1.85, 0)
  lamp.add(glow)
  home.add(lamp)

  const planter = new THREE.Group()
  planter.position.set(5.95, 0, 4.41)
  planter.add(mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.58, 16), terracotta, [0, 0.29, 0]))
  for (let leaf = 0; leaf < 7; leaf += 1) {
    const angle = (leaf / 7) * Math.PI * 2
    const foliage = mesh(new THREE.SphereGeometry(0.23, 10, 8), sage, [Math.cos(angle) * 0.25, 0.82 + (leaf % 3) * 0.18, Math.sin(angle) * 0.25])
    foliage.scale.set(0.65, 1.8, 0.65)
    foliage.rotation.z = Math.cos(angle) * 0.4
    planter.add(foliage)
  }
  home.add(planter)

  return home
}

function createFallbackForest(random: () => number, map: MapId, quality: QualityId, colliders: Collider[]) {
  const group = new THREE.Group()
  const count = quality === 'low' ? 65 : quality === 'balanced' ? 105 : 155
  const trunkGeometry = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 7)
  const crownGeometry = new THREE.IcosahedronGeometry(1.3, 1)
  const pineGeometry = new THREE.ConeGeometry(1.45, 3.3, 8)
  const trunks = new THREE.InstancedMesh(trunkGeometry, material(0x66513e), count)
  const crowns = new THREE.InstancedMesh(crownGeometry, material(MAPS[map].climate === 'snow' ? 0x6d8580 : 0x63865b), count)
  const pines = new THREE.InstancedMesh(pineGeometry, material(MAPS[map].climate === 'snow' ? 0x476a65 : 0x3f6d50), count)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  let placedCount = 0
  let broadCount = 0
  let pineCount = 0
  for (let index = 0; index < count; index += 1) {
    let x = 0
    let z = 0
    let clear = false
    for (let attempt = 0; attempt < 30; attempt += 1) {
      x = range(random, -72, 72)
      z = range(random, -38, 76)
      if (naturePositionIsClear(x, z, map, 0.2)) {
        clear = true
        break
      }
    }
    if (!clear) continue
    const scale = range(random, 0.75, 1.65)
    dummy.position.set(x, 1.2 * scale, z)
    dummy.scale.set(scale, scale, scale)
    dummy.rotation.y = range(random, 0, Math.PI * 2)
    dummy.updateMatrix()
    trunks.setMatrixAt(placedCount, dummy.matrix)
    addTreeCollider(colliders, x, z, scale, false)
    placedCount += 1
    const pine = random() > 0.48
    if (pine) {
      dummy.position.y = 3.25 * scale
      dummy.updateMatrix()
      pines.setMatrixAt(pineCount, dummy.matrix)
      color.setHSL(range(random, 0.29, 0.39), range(random, 0.22, 0.38), range(random, 0.29, 0.43))
      pines.setColorAt(pineCount, color)
      pineCount += 1
    } else {
      dummy.position.y = 3.15 * scale
      dummy.scale.set(scale * range(random, 0.9, 1.3), scale * range(random, 0.85, 1.25), scale)
      dummy.updateMatrix()
      crowns.setMatrixAt(broadCount, dummy.matrix)
      color.setHSL(range(random, 0.19, 0.34), range(random, 0.22, 0.42), range(random, 0.38, 0.56))
      crowns.setColorAt(broadCount, color)
      broadCount += 1
    }
  }
  trunks.count = placedCount
  crowns.count = broadCount
  pines.count = pineCount
    ;[trunks, crowns, pines].forEach((object) => {
      object.castShadow = true
      object.receiveShadow = true
      object.instanceMatrix.needsUpdate = true
      if (object.instanceColor) object.instanceColor.needsUpdate = true
      group.add(object)
    })
  return group
}

function createOverviewForest(placements: NaturePlacement[], map: MapId) {
  const group = new THREE.Group()
  group.name = 'overview-forest'
  group.visible = false
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 5), material(0x66513e), placements.length)
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.45, 0), material(0xffffff), placements.length)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  placements.forEach((placement, index) => {
    const { x, z, scale, rotation } = placement
    dummy.position.set(x, 1.2 * scale, z)
    dummy.rotation.set(0, rotation, 0)
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    trunks.setMatrixAt(index, dummy.matrix)
    dummy.position.y = 3.45 * scale
    dummy.scale.set(scale * 1.08, scale * 1.2, scale * 1.08)
    dummy.updateMatrix()
    crowns.setMatrixAt(index, dummy.matrix)
    color.setHSL(0.25 + (index % 5) * 0.015, 0.25, 0.4 + (index % 3) * 0.035)
    if (MAPS[map].climate === 'snow') color.lerp(new THREE.Color(0xb8cbc5), 0.45)
    crowns.setColorAt(index, color)
  })
  trunks.instanceMatrix.needsUpdate = true
  crowns.instanceMatrix.needsUpdate = true
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true
  crowns.receiveShadow = true
  group.add(trunks, crowns)
  return group
}

function createForest(random: () => number, map: MapId, quality: QualityId, colliders: Collider[], tree?: THREE.Object3D) {
  if (!tree) return createFallbackForest(random, map, quality, colliders)
  const count = quality === 'low' ? 36 : quality === 'balanced' ? 56 : 80
  const placements: NaturePlacement[] = []
  for (let index = 0; index < count; index += 1) {
    let x = 0
    let z = 0
    let clear = false
    for (let attempt = 0; attempt < 40; attempt += 1) {
      x = range(random, -72, 72)
      z = range(random, -38, 76)
      if (naturePositionIsClear(x, z, map, 0.8)) {
        clear = true
        break
      }
    }
    if (!clear) continue
    const scale = range(random, 0.78, 1.38)
    placements.push({ x, z, scale, rotation: range(random, 0, Math.PI * 2) })
    addTreeCollider(colliders, x, z, scale, true)
  }
  const forest = new THREE.Group()
  const detailed = createNatureInstances(tree, placements, false)
  detailed.name = 'detailed-forest'
  detailed.userData.instanceCount = placements.length
  detailed.add(createTreeShadows(placements))
  forest.add(detailed, createOverviewForest(placements, map))
  return forest
}

function createFallbackGroundDetails(random: () => number, map: MapId, quality: QualityId) {
  const group = new THREE.Group()
  const count = quality === 'low' ? 90 : quality === 'balanced' ? 180 : 320
  const geometry = new THREE.ConeGeometry(0.075, 0.55, 3)
  const grass = new THREE.InstancedMesh(geometry, material(MAPS[map].climate === 'snow' ? 0xc5d2cf : 0x8ca876), count)
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 0), material(0xe6c37d), Math.floor(count * 0.4))
  const dummy = new THREE.Object3D()
  let flowerIndex = 0
  for (let index = 0; index < count; index += 1) {
    const x = range(random, -62, 62)
    const z = range(random, -25, 68)
    dummy.position.set(x, MAPS[map].climate === 'snow' ? 0.09 : 0.25, z)
    dummy.rotation.y = range(random, 0, Math.PI * 2)
    const scale = range(random, 0.6, 1.4)
    dummy.scale.set(scale, scale, scale)
    dummy.updateMatrix()
    grass.setMatrixAt(index, dummy.matrix)
    if (index % 3 === 0 && flowerIndex < flowers.count && MAPS[map].climate !== 'snow') {
      dummy.position.y = 0.35
      dummy.scale.setScalar(range(random, 0.7, 1.4))
      dummy.updateMatrix()
      flowers.setMatrixAt(flowerIndex, dummy.matrix)
      flowerIndex += 1
    }
  }
  flowers.count = flowerIndex
  grass.receiveShadow = true
  group.add(grass, flowers)
  return group
}

function createGroundDetails(random: () => number, map: MapId, quality: QualityId, nature: NatureAssetSet) {
  if (!nature.grass && !nature.plants) return createFallbackGroundDetails(random, map, quality)
  const group = new THREE.Group()
  group.name = 'detailed-ground-cover'
  const addPatches = (prototype: THREE.Object3D, count: number, name: string, minScale: number, maxScale: number) => {
    const placements: NaturePlacement[] = []
    for (let index = 0; index < count; index += 1) {
      let x = 0
      let z = 0
      for (let attempt = 0; attempt < 40; attempt += 1) {
        x = range(random, -62, 62)
        z = range(random, -25, 68)
        if (naturePositionIsClear(x, z, map, name === 'detailed-plants' ? 0.5 : -0.5)) break
      }
      placements.push({ x, y: 0.015, z, scale: range(random, minScale, maxScale), rotation: range(random, 0, Math.PI * 2) })
    }
    const patches = createNatureInstances(prototype, placements, false)
    patches.name = name
    patches.userData.instanceCount = count
    const isGrass = name === 'detailed-grass'
    const overview = new THREE.InstancedMesh(
      isGrass ? new THREE.ConeGeometry(0.09, 0.55, 3) : new THREE.IcosahedronGeometry(0.34, 0),
      material(isGrass ? (MAPS[map].climate === 'snow' ? 0xc5d2cf : 0x8ca876) : 0x78975f),
      count,
    )
    overview.name = isGrass ? 'overview-grass' : 'overview-plants'
    overview.visible = false
    const dummy = new THREE.Object3D()
    placements.forEach((placement, index) => {
      dummy.position.set(placement.x, isGrass ? 0.28 : 0.32, placement.z)
      dummy.rotation.set(0, placement.rotation, 0)
      dummy.scale.setScalar(placement.scale)
      dummy.updateMatrix()
      overview.setMatrixAt(index, dummy.matrix)
    })
    overview.instanceMatrix.needsUpdate = true
    group.add(patches, overview)
  }
  if (nature.grass) addPatches(nature.grass, quality === 'low' ? 60 : quality === 'balanced' ? 100 : 150, 'detailed-grass', 0.7, 1.4)
  if (nature.plants) addPatches(nature.plants, quality === 'low' ? 16 : quality === 'balanced' ? 24 : 34, 'detailed-plants', 0.72, 1.28)
  return group
}

function createMeadowTerrain(map: MapId, quality: QualityId) {
  // One continuous ground sheet for the whole map. Relief stays below foot level so movement remains stable.
  const segments = quality === 'low' ? 32 : quality === 'balanced' ? 48 : 64
  const geometry = new THREE.PlaneGeometry(320, 320, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  const positions = geometry.getAttribute('position')
  const colors = new Float32Array(positions.count * 3)
  const baseColor = new THREE.Color(MAPS[map].grass)
  const vertexColor = new THREE.Color()
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index)
    const z = positions.getZ(index)
    const broadVariation = Math.sin(x * 0.055) * Math.cos(z * 0.047)
    positions.setY(index, -0.058 + broadVariation * 0.006)
    vertexColor.copy(baseColor).offsetHSL(0, 0, broadVariation * 0.012)
    colors[index * 3] = vertexColor.r
    colors[index * 3 + 1] = vertexColor.g
    colors[index * 3 + 2] = vertexColor.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  const terrain = mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), [0, 0, 0], false)
  terrain.name = 'continuous-meadow-terrain'
  terrain.userData.continuous = true
  terrain.userData.instanceCount = 1
  return terrain
}

export interface ContinuousRoadOptions {
  name: string
  width: number
  depth: number
  x: number
  z: number
  y?: number
  rotation?: number
  color: THREE.ColorRepresentation
}

export function createContinuousRoad(options: ContinuousRoadOptions) {
  const { name, width, depth, x, z, y = -0.045, rotation = 0, color } = options
  const halfWidth = width / 2
  const halfDepth = depth / 2
  const radius = Math.min(0.42, halfWidth * 0.45, halfDepth * 0.45)
  const shape = new THREE.Shape()
  shape.moveTo(-halfWidth + radius, -halfDepth)
  shape.lineTo(halfWidth - radius, -halfDepth)
  shape.quadraticCurveTo(halfWidth, -halfDepth, halfWidth, -halfDepth + radius)
  shape.lineTo(halfWidth, halfDepth - radius)
  shape.quadraticCurveTo(halfWidth, halfDepth, halfWidth - radius, halfDepth)
  shape.lineTo(-halfWidth + radius, halfDepth)
  shape.quadraticCurveTo(-halfWidth, halfDepth, -halfWidth, halfDepth - radius)
  shape.lineTo(-halfWidth, -halfDepth + radius)
  shape.quadraticCurveTo(-halfWidth, -halfDepth, -halfWidth + radius, -halfDepth)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.035,
    bevelThickness: 0.008,
    curveSegments: 5,
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.computeVertexNormals()
  const roadColor = new THREE.Color(color).multiplyScalar(0.82)
  const road = mesh(geometry, material(roadColor, 0.96), [x, y, z], false)
  road.rotation.y = rotation
  road.name = name
  road.userData.continuous = true
  road.userData.instanceCount = 1
  return road
}

function createStoneRoads(map: MapId) {
  const roads = new THREE.Group()
  roads.name = 'continuous-road-network'
  roads.add(createContinuousRoad({ name: 'road-main-home-avenue', width: 8.5, depth: 82, x: 0, z: 35, color: MAPS[map].path }))
  const crossRoadRight = MAPS[map].water ? 12 : 52
  roads.add(createContinuousRoad({
    name: 'road-central-cross-street',
    width: crossRoadRight + 52,
    depth: 7.5,
    x: (crossRoadRight - 52) / 2,
    z: 28,
    y: -0.041,
    color: MAPS[map].path,
  }))
  const sidewalkColor = MAPS[map].climate === 'snow' ? 0xe2e7e6 : 0xe5dcc9
  for (const x of [-5.25, 5.25]) {
    roads.add(createContinuousRoad({
      name: `road-main-sidewalk-${x < 0 ? 'west' : 'east'}`,
      width: 1.7,
      depth: 82,
      x,
      z: 35,
      y: -0.037,
      color: sidewalkColor,
    }))
  }
  return roads
}

function createFountain(map: MapId) {
  const fountain = new THREE.Group()
  const stone = material(MAPS[map].climate === 'snow' ? 0xaebdc3 : 0xc4bda7)
  fountain.add(mesh(new THREE.CylinderGeometry(3.25, 3.5, 0.45, 40), stone, [0, 0.23, 0]))
  fountain.add(mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.12, 40), new THREE.MeshStandardMaterial({ color: 0x74b7c0, roughness: 0.18, metalness: 0.08 }), [0, 0.48, 0]))
  fountain.add(mesh(new THREE.CylinderGeometry(0.38, 0.55, 2.3, 18), stone, [0, 1.45, 0]))
  fountain.add(mesh(new THREE.CylinderGeometry(1.4, 1.65, 0.22, 32), stone, [0, 2.15, 0]))
  const water = mesh(new THREE.CylinderGeometry(0.07, 0.12, 1.45, 10), new THREE.MeshBasicMaterial({ color: 0xb9e2df, transparent: true, opacity: 0.68 }), [0, 3, 0], false)
  water.name = 'fountain-water'
  fountain.add(water)
  return fountain
}

export function createFountainWaterEffects() {
  const water = new THREE.Group()
  water.name = 'fountain-water'
  water.userData.generatedEffects = true

  const surfaceMaterial = new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMotion: { value: 1 },
        uDeepColor: { value: new THREE.Color(0x4b9fac) },
        uShallowColor: { value: new THREE.Color(0xa2dcd4) },
        uSkyColor: { value: new THREE.Color(0xe2f5ed) },
        uFoamColor: { value: new THREE.Color(0xf1fbef) },
      },
    ]),
    vertexShader: `
      uniform float uTime;
      uniform float uMotion;
      varying vec2 vUv;
      varying float vWave;
      varying vec3 vWorldPosition;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec2 point = (uv - 0.5) * 2.0;
        float radius = length(point);
        float radialWave = sin(radius * 32.0 - uTime * 2.8 * uMotion);
        float crossWave = sin((point.x * 1.7 + point.y) * 19.0 + uTime * 1.6 * uMotion);
        vWave = radialWave * 0.65 + crossWave * 0.35;
        vec3 transformed = position;
        transformed.z += vWave * 0.012 * uMotion * (1.0 - smoothstep(0.82, 1.0, radius));
        vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
        vWorldPosition = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMotion;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFoamColor;
      varying vec2 vUv;
      varying float vWave;
      varying vec3 vWorldPosition;
      #include <fog_pars_fragment>
      void main() {
        vec2 point = (vUv - 0.5) * 2.0;
        float radius = length(point);
        if (radius > 1.0) discard;
        vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
        float fresnel = pow(1.0 - clamp(abs(viewDirection.y), 0.0, 1.0), 2.0);
        float radialRipple = pow(0.5 + 0.5 * sin(radius * 44.0 - uTime * 3.4 * uMotion), 14.0);
        radialRipple *= smoothstep(0.08, 0.3, radius) * (1.0 - smoothstep(0.84, 0.98, radius));
        float crossing = sin(vWorldPosition.x * 5.2 + uTime * 1.3 * uMotion)
          * sin(vWorldPosition.z * 4.7 - uTime * 1.1 * uMotion);
        float glint = pow(max(crossing, 0.0), 18.0) * (0.5 + 0.5 * max(vWave, 0.0));
        vec3 color = mix(uDeepColor, uShallowColor, 0.38 + radius * 0.4);
        color = mix(color, uSkyColor, 0.14 + fresnel * 0.3 + radialRipple * 0.15);
        color += uFoamColor * glint * 0.42;
        float edgeFoam = smoothstep(0.91, 0.97, radius) * (1.0 - smoothstep(0.97, 1.0, radius));
        color = mix(color, uFoamColor, edgeFoam * 0.25);
        float edgeAlpha = 1.0 - smoothstep(0.975, 1.0, radius);
        gl_FragColor = vec4(color, (0.76 + fresnel * 0.14 + glint * 0.06) * edgeAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })

  const flowMaterial = new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMotion: { value: 1 },
        uWaterColor: { value: new THREE.Color(0x8fd6d5) },
        uHighlightColor: { value: new THREE.Color(0xecfbf4) },
      },
    ]),
    vertexShader: `
      uniform float uTime;
      uniform float uMotion;
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec3 transformed = position;
        float ripple = sin(uv.x * 38.0 - uTime * 5.2 * uMotion + uv.y * 6.28318);
        transformed += normal * ripple * 0.006 * uMotion;
        vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
        vWorldPosition = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMotion;
      uniform vec3 uWaterColor;
      uniform vec3 uHighlightColor;
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      #include <fog_pars_fragment>
      void main() {
        float movingHighlight = pow(0.5 + 0.5 * sin(vUv.x * 58.0 - uTime * 7.2 * uMotion), 12.0);
        vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
        float rim = pow(1.0 - abs(dot(normalize(vWorldNormal), viewDirection)), 2.0);
        vec3 color = mix(uWaterColor, uHighlightColor, movingHighlight * 0.65 + rim * 0.32);
        gl_FragColor = vec4(color, 0.42 + movingHighlight * 0.25 + rim * 0.16);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })

  const curtainMaterial = new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMotion: { value: 1 },
        uWaterColor: { value: new THREE.Color(0x91d8d7) },
        uHighlightColor: { value: new THREE.Color(0xeffcf5) },
      },
    ]),
    vertexShader: `
      uniform float uTime;
      uniform float uMotion;
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec3 transformed = position;
        float wave = sin(uv.x * 6.283185 * 16.0 + uv.y * 12.0 - uTime * 3.0 * uMotion);
        transformed += normal * wave * 0.012 * uMotion;
        vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
        vWorldPosition = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMotion;
      uniform vec3 uWaterColor;
      uniform vec3 uHighlightColor;
      varying vec2 vUv;
      varying vec3 vWorldPosition;
      varying vec3 vWorldNormal;
      #include <fog_pars_fragment>
      void main() {
        float strand = pow(0.5 + 0.5 * sin(vUv.x * 6.283185 * 32.0
          + sin(vUv.y * 8.0 - uTime * 1.8 * uMotion)), 5.0);
        float fallingHighlight = pow(0.5 + 0.5 * sin(vUv.y * 48.0
          + uTime * 7.0 * uMotion + strand * 1.4), 10.0);
        vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
        float rim = pow(1.0 - abs(dot(normalize(vWorldNormal), viewDirection)), 2.0);
        float highlight = clamp(strand * 0.38 + fallingHighlight * 0.42 + rim * 0.2, 0.0, 1.0);
        vec3 color = mix(uWaterColor, uHighlightColor, highlight);
        float alpha = 0.18 + strand * 0.17 + fallingHighlight * 0.14 + rim * 0.1;
        alpha *= 0.72 + 0.28 * smoothstep(0.0, 0.08, vUv.y);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })

  // Closed LatheGeometry forms two complete 360-degree curtains. Six total
  // water draw calls replace the separate streams without leaving angular gaps.
  const surfaceGeometry = new THREE.CircleGeometry(1, 48)
  const addSurface = (radius: number, y: number) => {
    const surface = mesh(surfaceGeometry, surfaceMaterial, [0, y, 0], false)
    surface.rotation.x = -Math.PI / 2
    surface.scale.set(radius, radius, 1)
    surface.renderOrder = 2
    water.add(surface)
  }
  addSurface(3.18, 1.06)
  addSurface(1.43, 2.47)
  addSurface(0.96, 3.54)

  const addCurtain = (name: string, startRadius: number, startY: number, endRadius: number, endY: number) => {
    const profile = [
      new THREE.Vector2(endRadius, endY),
      new THREE.Vector2(endRadius + 0.08, endY + 0.28),
      new THREE.Vector2(startRadius + 0.22, startY - 0.22),
      new THREE.Vector2(startRadius, startY),
    ]
    const curtain = mesh(new THREE.LatheGeometry(profile, 64, 0, Math.PI * 2), curtainMaterial, [0, 0, 0], false)
    curtain.name = name
    curtain.userData.fullCircle = true
    curtain.renderOrder = 3
    water.add(curtain)
  }
  addCurtain('fountain-curtain-upper', 0.96, 3.56, 1.3, 2.47)
  addCurtain('fountain-curtain-lower', 1.5, 2.49, 2.32, 1.07)

  const jetCurve = new THREE.LineCurve3(new THREE.Vector3(0, 4.16, 0), new THREE.Vector3(0, 4.94, 0))
  const jet = mesh(new THREE.TubeGeometry(jetCurve, 12, 0.055, 6, false), flowMaterial, [0, 0, 0], false)
  jet.renderOrder = 3
  water.add(jet)

  water.userData.waterMaterials = [surfaceMaterial, flowMaterial, curtainMaterial]
  return water
}

function createRuins() {
  const ruins = new THREE.Group()
  const stone = material(0xa9ac96)
  const moss = material(0x6f8660)
  for (const side of [-1, 1]) {
    ruins.add(box(1.25, 4.8, 1.25, stone, [side * 2.25, 2.4, 0]))
    ruins.add(box(1.55, 0.35, 1.55, stone, [side * 2.25, 4.75, 0]))
    ruins.add(box(0.45, 0.16, 1.34, moss, [side * 2.25, 3.5, 0]))
  }
  ruins.add(box(5.75, 1.0, 1.25, stone, [0, 5.25, 0]))
  for (let index = 0; index < 5; index += 1) {
    const rock = box(range(mulberry32(index + 9), 0.4, 0.9), 0.35, 0.65, stone, [-3 + index * 1.35, 0.2, 1.3 + (index % 2) * 0.5])
    rock.rotation.y = index * 0.8
    ruins.add(rock)
  }
  return ruins
}

export function createGlobe() {
  const globe = new THREE.Group()
  const gold = material(0xb28a4c, 0.32, 0.55)
  const wood = material(0x665044)
  globe.add(mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.18, 32), wood, [0, 0.09, 0]))
  globe.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.25, 12), gold, [0, 0.76, 0]))
  const sphereGroup = new THREE.Group()
  sphereGroup.name = 'globe-sphere'
  sphereGroup.position.y = 1.85
  sphereGroup.rotation.z = -0.22
  sphereGroup.add(mesh(new THREE.SphereGeometry(0.92, 32, 24), new THREE.MeshStandardMaterial({ color: 0x72aeb5, roughness: 0.38, metalness: 0.08 })))
  const random = mulberry32(92)
  for (let index = 0; index < 18; index += 1) {
    const latitude = range(random, -1.0, 1.0)
    const longitude = range(random, 0, Math.PI * 2)
    const normal = new THREE.Vector3(Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude), Math.cos(latitude) * Math.cos(longitude))
    const land = mesh(new THREE.IcosahedronGeometry(range(random, 0.16, 0.33), 1), material(0x9fb477), [0, 0, 0], false)
    land.position.copy(normal).multiplyScalar(0.9)
    land.scale.set(1.3, 0.35, 1)
    land.lookAt(normal.clone().multiplyScalar(2))
    sphereGroup.add(land)
  }
  const ring = mesh(new THREE.TorusGeometry(1.08, 0.035, 10, 64), gold, [0, 0, 0])
  ring.rotation.x = Math.PI / 2
  sphereGroup.add(ring)
  globe.add(sphereGroup)
  const glow = new THREE.PointLight(0x9ed8c8, 2.5, 4)
  glow.position.set(0, 1.8, 0)
  globe.add(glow)
  return globe
}

function createLakeWater(map: MapId, quality: QualityId) {
  const layout = getLakeLayout(map)!
  const grandLake = map === 'hangzhou'
  const waterMaterial = new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uMotion: { value: 1 },
        uDeepColor: { value: new THREE.Color(grandLake ? 0x286b78 : 0x326f79) },
        uShallowColor: { value: new THREE.Color(grandLake ? 0x78b9ad : 0x82b9ae) },
        uSkyColor: { value: new THREE.Color(0xc8e5df) },
        uFoamColor: { value: new THREE.Color(0xdce7cf) },
      },
    ]),
    vertexShader: `
      uniform float uTime;
      uniform float uMotion;
      varying vec2 vUv;
      varying float vWave;
      varying vec3 vWorldPosition;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec3 transformed = position;
        vec4 baseWorld = modelMatrix * vec4(position, 1.0);
        float waveA = sin(baseWorld.x * 0.38 + baseWorld.z * 0.27 + uTime * 0.72);
        float waveB = sin(baseWorld.x * -0.71 + baseWorld.z * 0.58 + uTime * 0.51);
        float waveC = sin(baseWorld.x * 1.36 + baseWorld.z * -0.82 - uTime * 0.88);
        vWave = waveA * 0.48 + waveB * 0.34 + waveC * 0.18;
        transformed.z += vWave * 0.065 * uMotion;
        vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
        vWorldPosition = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uMotion;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFoamColor;
      varying vec2 vUv;
      varying float vWave;
      varying vec3 vWorldPosition;
      #include <fog_pars_fragment>
      void main() {
        vec2 point = (vUv - 0.5) * 2.0;
        float radius = length(point);
        if (radius > 1.0) discard;
        float shallows = smoothstep(0.36, 1.0, radius);
        vec3 color = mix(uDeepColor, uShallowColor, shallows * 0.82);
        vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
        float fresnel = pow(1.0 - clamp(viewDirection.y, 0.0, 1.0), 2.2);
        float broadRibbon = pow(0.5 + 0.5 * sin(vWorldPosition.x * 0.42 + vWorldPosition.z * 0.31 + uTime * 0.52 * uMotion), 12.0);
        float rippleA = sin(vWorldPosition.x * 1.45 + vWorldPosition.z * 0.72 + uTime * 0.94 * uMotion);
        float rippleB = sin(vWorldPosition.z * 1.82 - vWorldPosition.x * 0.58 - uTime * 0.71 * uMotion);
        float crossing = rippleA * rippleB;
        float rippleLines = pow(0.5 + 0.5 * crossing, 16.0);
        float sparkles = pow(max(crossing, 0.0), 30.0) * (0.35 + 0.65 * max(vWave, 0.0));
        color = mix(color, uSkyColor, 0.09 + fresnel * 0.24 + broadRibbon * 0.055 + rippleLines * 0.07);
        color += uSkyColor * sparkles * 0.48;
        float foamBand = smoothstep(0.865, 0.95, radius) * (1.0 - smoothstep(0.95, 0.995, radius));
        float foamBreakup = smoothstep(-0.2, 0.72, sin(vWorldPosition.x * 1.9 + vWorldPosition.z * 1.35 + uTime * 0.6 * uMotion));
        color = mix(color, uFoamColor, foamBand * (0.15 + foamBreakup * 0.42));
        float edgeAlpha = 1.0 - smoothstep(0.978, 1.0, radius);
        gl_FragColor = vec4(color, (0.93 + fresnel * 0.04) * edgeAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  const segments = quality === 'high' ? 96 : quality === 'balanced' ? 64 : 40
  const lake = mesh(new THREE.PlaneGeometry(layout.waterRadius * 2, layout.waterRadius * 2, segments, segments), waterMaterial, [layout.x, layout.waterY, layout.z], false)
  lake.rotation.x = -Math.PI / 2
  lake.rotation.z = layout.rotation
  lake.scale.set(layout.waterScaleX, layout.waterScaleZ, 1)
  lake.name = 'lake'
  lake.userData.baseY = layout.waterY
  lake.userData.layout = { x: layout.x, z: layout.z, radius: layout.waterRadius }
  lake.renderOrder = 1
  return lake
}

export function createEnvironment(map: MapId, quality: QualityId, nature: NatureAssetSet = {}, hasGeneratedFountain = false): EnvironmentResult {
  const config = MAPS[map]
  const random = mulberry32(config.seed)
  const group = new THREE.Group()
  group.name = `环境-${config.name}`
  const colliders: Collider[] = []
  const animated: THREE.Object3D[] = []
  group.add(createMeadowTerrain(map, quality))
  group.add(createStoneRoads(map))
  const plaza = mesh(new THREE.CylinderGeometry(10.5, 10.5, 0.12, 64), material(MAPS[map].climate === 'snow' ? 0xb9c5c7 : 0xbfb69f), [0, 0.035, 28], false)
  group.add(plaza)
  if (!hasGeneratedFountain) {
    const fountain = createFountain(map)
    fountain.position.set(0, 0.08, 28)
    group.add(fountain)
    animated.push(fountain.getObjectByName('fountain-water')!)
  }
  colliders.push({ x: 0, z: 28, halfX: 3.5, halfZ: 3.5, maxY: 4.6, cameraHalfX: 3.62, cameraHalfZ: 3.62, shape: 'ellipse' })

  const ruins = createRuins()
  ruins.position.set(-17, 0, 4)
  ruins.rotation.y = 0.25
  group.add(ruins)
  colliders.push({ x: -17, z: 4, halfX: 3.3, halfZ: 1.2, maxY: 5.8, rotation: 0.25 })

  if (config.water) {
    const layout = getLakeLayout(map)!
    colliders.push({
      x: layout.x,
      z: layout.z,
      halfX: layout.shoreWidth * 0.5,
      halfZ: layout.shoreWidth * 0.5,
      maxY: layout.shoreHeight + 0.25,
      rotation: layout.rotation,
      shape: 'ellipse',
    })
    const shorePrototype = map === 'hangzhou' ? nature.grandLakeShore : nature.lakeShore
    if (shorePrototype) {
      const shore = createNatureInstances(shorePrototype, [{ x: layout.x, y: 0.015, z: layout.z, scale: 1, rotation: layout.rotation }], false)
      shore.name = map === 'hangzhou' ? 'detailed-grand-lake-shore' : 'detailed-lake-shore'
      group.add(shore)
    }
    const lake = createLakeWater(map, quality)
    if (!shorePrototype) {
      const fallbackY = map === 'hangzhou' ? 0.12 : 0.04
      lake.userData.baseY = fallbackY
      lake.position.y = fallbackY
    }
    group.add(lake)
    animated.push(lake)
    if (!shorePrototype) {
      for (let index = 0; index < 11; index += 1) {
        const angle = (index / 11) * Math.PI * 2
        const stone = mesh(new THREE.DodecahedronGeometry(range(random, 0.45, 1.1), 0), material(0x879183), [layout.x + Math.cos(angle) * layout.waterRadius * layout.waterScaleX, 0.3, layout.z + Math.sin(angle) * layout.waterRadius * layout.waterScaleZ])
        stone.scale.y = 0.55
        group.add(stone)
      }
    }
  }

  group.add(createForest(random, map, quality, colliders, nature.tree))
  group.add(createGroundDetails(random, map, quality, nature))

  for (let index = 0; index < 9; index += 1) {
    const z = 9 + index * 7.2
    for (const side of [-1, 1]) {
      const lamp = new THREE.Group()
      lamp.position.set(side * 6.6, 0, z)
      lamp.add(mesh(new THREE.CylinderGeometry(0.07, 0.11, 3.25, 8), material(0x4c5b51, 0.5, 0.25), [0, 1.62, 0]))
      lamp.add(box(0.65, 0.75, 0.65, new THREE.MeshStandardMaterial({ color: 0xf2d59c, emissive: 0xf2b95f, emissiveIntensity: MAPS[map].climate === 'snow' ? 0.8 : 0.2 }), [0, 3.25, 0]))
      const lampCap = mesh(new THREE.ConeGeometry(0.46, 0.35, 4), material(0x4c5b51), [0, 3.78, 0])
      lampCap.rotation.y = Math.PI / 4
      lamp.add(lampCap)
      group.add(lamp)
      colliders.push({ x: side * 6.6, z, halfX: 0.16, halfZ: 0.16, maxY: 4, cameraHalfX: 0.48, cameraHalfZ: 0.48 })
    }
  }

  for (let index = 0; index < 18; index += 1) {
    const angle = (index / 18) * Math.PI * 2
    const radius = range(random, 105, 145)
    const hill = mesh(new THREE.ConeGeometry(range(random, 12, 28), range(random, 18, 40), 7), material(MAPS[map].climate === 'snow' ? 0xb4c4ca : 0x718875), [Math.cos(angle) * radius, 4, Math.sin(angle) * radius], false)
    hill.rotation.y = random() * Math.PI
    group.add(hill)
  }

  return { group, colliders, animated }
}

const IMPORTED_HOME_SCALE_X = WORLD.homeWidth / 240
const IMPORTED_HOME_SCALE_Z = WORLD.homeDepth / 200
const IMPORTED_HOME_SCALE_Y = (WORLD.homeHeight - 0.06) / (166.414948 - 13)

// Colliders use the source model's Z-up coordinates. The rendered asset rotates
// source (x, y, z) to world (x, z, -y), with its ground-floor top at y = 0.06.
function importedHomeBox(
  minX: number,
  maxX: number,
  minSourceY: number,
  maxSourceY: number,
  minSourceZ: number,
  maxSourceZ: number,
): Collider {
  return {
    x: (minX + maxX) * 0.5 * IMPORTED_HOME_SCALE_X,
    z: -(minSourceY + maxSourceY) * 0.5 * IMPORTED_HOME_SCALE_Z,
    halfX: (maxX - minX) * 0.5 * IMPORTED_HOME_SCALE_X,
    halfZ: (maxSourceY - minSourceY) * 0.5 * IMPORTED_HOME_SCALE_Z,
    minY: 0.06 + (minSourceZ - 13) * IMPORTED_HOME_SCALE_Y,
    maxY: 0.06 + (maxSourceZ - 13) * IMPORTED_HOME_SCALE_Y,
  }
}

export const HOME_UPPER_FLOOR_Y = WORLD.upperFloorY

export function isOnHomeStairs(x: number, z: number) {
  const sourceX = x / IMPORTED_HOME_SCALE_X
  const sourceY = -z / IMPORTED_HOME_SCALE_Z
  return sourceX >= 45.3 && sourceX <= 51.2 && sourceY >= -25 && sourceY <= 25
}

export function homeFloorHeight(x: number, z: number, currentY = 0) {
  const sourceX = x / IMPORTED_HOME_SCALE_X
  const sourceY = -z / IMPORTED_HOME_SCALE_Z
  // Upper floor wins first — if the player is already up there, they stay up
  // there even when their x,z happens to lie above the ground-floor stairwell.
  // Descending is gatekept by the stair interaction, never by walking off an
  // edge or through the stair zone.
  if (currentY > HOME_UPPER_FLOOR_Y * 0.8 && sourceX >= -68 && sourceX <= 68 && sourceY >= -45 && sourceY <= 45) {
    return HOME_UPPER_FLOOR_Y
  }
  // Stairwell is blocked on the ground floor only — cannot be climbed.
  if (isOnHomeStairs(x, z)) return 0.06
  if (sourceX >= -68 && sourceX <= 68 && sourceY >= -45 && sourceY <= 45) return 0.06
  return 0
}

export function isInsideHome(x: number, z: number, currentY = 0) {
  const sourceX = x / IMPORTED_HOME_SCALE_X
  const sourceY = -z / IMPORTED_HOME_SCALE_Z
  // Upper floor and ground floor share the same interior footprint so the
  // camera keeps consistent indoor constraints at every point inside the shell.
  if (currentY > HOME_UPPER_FLOOR_Y * 0.8) {
    return sourceX > -68 && sourceX < 68 && sourceY > -45 && sourceY < 45
  }
  return sourceX > -65.6 && sourceX < 65.6 && sourceY > -40.35 && sourceY < 42.6
}

export function homeColliders(): Collider[] {
  return [
    // Ground-floor shell, including the real off-center doorway.
    importedHomeBox(-68, 68, 42.6, 45, 13, 79),
    importedHomeBox(-68, -65.6, -40.35, 45, 13, 79),
    importedHomeBox(65.6, 68, -40.35, 45, 13, 79),
    importedHomeBox(-68, 14, -43.05, -40.35, 13, 79),
    importedHomeBox(14.25, 26.8, -43, -40.6, 13, 79),
    importedHomeBox(58.7, 68, -43, -40.6, 13, 79),
    importedHomeBox(26.8, 29, -44.2, -42.6, 13, 67.7),
    importedHomeBox(56.5, 58.7, -44.2, -42.6, 13, 67.7),
    importedHomeBox(26.8, 58.7, -44.2, -42.6, 65.5, 67.7),
    // The closed door stops both the avatar and camera; E interaction provides
    // the intentional transition through it.
    importedHomeBox(29, 56.5, -43, -40.6, 13, 79),
    // Upper walls and roof are separate so the second floor remains walkable.
    importedHomeBox(-60, -57.15, -31.35, 37, 81.5, 137.2),
    importedHomeBox(57.15, 60, -31.35, 37, 81.5, 137.2),
    importedHomeBox(-60, 60, 34.6, 37, 81.5, 132),
    importedHomeBox(-60, 60, -34, -31.15, 77.3, 132),
    importedHomeBox(-68, 68, -46.6, 50.6, 130.2, 166.414948),
    // Built-in ground-floor furniture. Low cushions remain walkable so the
    // compact reference interior stays navigable with the animal avatar.
    importedHomeBox(-37, -7, -20, -4, 13, 23.2),
    importedHomeBox(-64.5, -51.8, -3, 20, 13, 42.5),
    importedHomeBox(-33, -14, 31.7, 42, 13, 58),
    importedHomeBox(-10, 29, 29.9, 42.2, 13, 44.58),
    // The stair stringers block movement on both sides; the treads are also
    // solid colliders now so the player cannot climb — only teleport up/down.
    importedHomeBox(37, 38.4, -25, 25, 13, 81.5),
    importedHomeBox(58.1, 59.5, -25, 25, 13, 81.5),
    ...Array.from({ length: 12 }, (_, step) =>
      importedHomeBox(38.4, 58.1, -25 + step * 4, -21 + step * 4, 13, 18.5 + step * 5.5),
    ),
    // Second-floor desk, chair, storage and bedding.
    importedHomeBox(-56, -37, -9, 13, 81.5, 108.6),
    importedHomeBox(-34.5, -22.8, -6, 6, 81.5, 105),
    importedHomeBox(-15.2, 18.2, 29, 34.5, 81.5, 124.5),
    importedHomeBox(20, 34, 29, 34.5, 81.5, 124.5),
    importedHomeBox(36, 55, 29, 34.5, 81.5, 124.5),
    importedHomeBox(17, 34, -24, -12, 81.5, 91.1),
    // Courtyard perimeter; the front gate is deliberately open in the scene.
    importedHomeBox(-112, 20, -94, -90, 10, 33),
    importedHomeBox(66, 112, -94, -90, 10, 33),
    importedHomeBox(-112, -108, -94, 88, 10, 33),
    importedHomeBox(108, 112, -94, 88, 10, 33),
    importedHomeBox(-112, 112, 84, 88, 10, 33),
    importedHomeBox(20, 25, -95.5, -88.5, 10, 37.2),
    importedHomeBox(58, 66, -96, -88.5, 10, 40.7),
  ]
}

export const INTERACTION_POINTS = {
  mirror: new THREE.Vector3(WORLD.mirrorPosition.x, 0, WORLD.mirrorPosition.z),
  globe: new THREE.Vector3(WORLD.globePosition.x, 0, WORLD.globePosition.z),
  door: new THREE.Vector3(WORLD.doorPosition.x, 0, WORLD.doorPosition.z),
  stairs: new THREE.Vector3(WORLD.stairsPosition.x, 0, WORLD.stairsPosition.z),
  travel: new THREE.Vector3(WORLD.travelDeskPosition.x, WORLD.travelDeskPosition.y, WORLD.travelDeskPosition.z),
  calendar: new THREE.Vector3(WORLD.calendarPosition.x, WORLD.calendarPosition.y, WORLD.calendarPosition.z),
  weather: new THREE.Vector3(WORLD.weatherPosition.x, WORLD.weatherPosition.y, WORLD.weatherPosition.z),
  favorites: new THREE.Vector3(WORLD.favoritesPosition.x, WORLD.favoritesPosition.y, WORLD.favoritesPosition.z),
  plaza: new THREE.Vector3(0, 0, 21),
}
