import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { AVATARS, CITY_LANDMARKS, DURATION, insideLakeWater, MAPS, WORLD } from './config'
import type { CityLandmarkConfig } from './config'
import { createEnvironment, createFountainWaterEffects, createGlobe, createHome, homeColliders, homeFloorHeight, INTERACTION_POINTS, isInsideHome, makeNamePlate, material, mesh } from './procedural'
import { createCityArchitecture } from './architecture'
import { createCalendarWallSticker } from './calendarWall'
import type { Collider, EnvironmentResult, NatureAssetSet } from './procedural'
import type { AvatarId, InteractionState, MapId, QualityId, ViewMode, WorldCallbacks, WorldMode, WorldSettings } from './types'
import type { WorldAudio } from './audio'
import { mulberry32 } from './prng'

interface ProbeWindow extends Window {
  __SCENE_READY__?: boolean
  __GAME_READY__?: boolean
  __seek?: (time: number) => void
  __worldProbe?: () => unknown
  __worldTeleport?: (x: number, z: number, yaw?: number, floorY?: number) => void
}

interface AvatarWalkUniforms {
  uTime: { value: number }
  uWalkPhase: { value: number }
  uWalkBlend: { value: number }
  uQuadruped: { value: number }
  uLongEars: { value: number }
  uAvatarBounds: { value: THREE.Vector4 }
  uAvatarFootprint: { value: THREE.Vector2 }
}

const FisheyeShader = {
  uniforms: {
    tDiffuse: { value: null },
    strength: { value: 0.055 },
    aspect: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float strength;
    uniform float aspect;
    varying vec2 vUv;
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      vec2 lens = vec2(p.x * aspect, p.y);
      float r2 = dot(lens, lens);
      float distortion = 1.0 + strength * r2 / (1.0 + 0.35 * r2);
      vec2 uv = clamp(p * distortion * 0.5 + 0.5, vec2(0.001), vec2(0.999));
      float fringe = 0.00045 * smoothstep(0.0, 2.5, r2);
      float red = texture2D(tDiffuse, clamp(uv + vec2(fringe, 0.0), vec2(0.001), vec2(0.999))).r;
      float green = texture2D(tDiffuse, uv).g;
      float blue = texture2D(tDiffuse, clamp(uv - vec2(fringe, 0.0), vec2(0.001), vec2(0.999))).b;
      float vignette = smoothstep(3.2, 0.25, r2);
      gl_FragColor = vec4(vec3(red, green, blue) * mix(0.92, 1.0, vignette), 1.0);
    }
  `,
}

const tempVector = new THREE.Vector3()
const tempVectorB = new THREE.Vector3()
const tempBox = new THREE.Box3()
const tempSize = new THREE.Vector3()
const tempCenter = new THREE.Vector3()
const tempVectorC = new THREE.Vector3()
const tempVectorD = new THREE.Vector3()
const cameraTarget = new THREE.Vector3()
const cameraDirection = new THREE.Vector3()
const cameraLocalOrigin = new THREE.Vector3()
const cameraLocalDirection = new THREE.Vector3()
const cameraCandidate = new THREE.Vector3()
const cameraCandidateResult = new THREE.Vector3()
const cameraBestCandidate = new THREE.Vector3()

const PLAYER_RADIUS = 0.42
const GLOBE_DISPLAY_HEIGHT = 1.65
let CAMERA_PADDING = 0.12
const OVERVIEW_MIN_DISTANCE = 20
const OVERVIEW_MAX_DISTANCE = 100
const OVERVIEW_DEFAULT_DISTANCE = 64
const FOLLOW_WIDE_FOV = 92
const FOLLOW_NARROW_FOV = 52
const FOLLOW_DEFAULT_ZOOM = 50
const ZOOM_DRAG_SPEED = 62
const ORBIT_DRAG_SPEED = 1.65
const CAMERA_MANUAL_HOLD = 1.6

function normalizedPlacement(root: THREE.Object3D, targetHeight: number) {
  root.updateMatrixWorld(true)
  tempBox.setFromObject(root)
  tempBox.getSize(tempSize)
  tempBox.getCenter(tempCenter)
  const scale = targetHeight / Math.max(tempSize.y, 0.001)
  const placement = new THREE.Group()
  const offset = new THREE.Group()
  offset.position.set(-tempCenter.x, -tempBox.min.y, -tempCenter.z)
  offset.add(root)
  placement.add(offset)
  placement.scale.setScalar(scale)
  return placement
}

function normalizedFootprint(root: THREE.Object3D, targetWidth: number, targetHeight?: number) {
  root.updateMatrixWorld(true)
  tempBox.setFromObject(root)
  tempBox.getSize(tempSize)
  tempBox.getCenter(tempCenter)
  const horizontalScale = targetWidth / Math.max(tempSize.x, tempSize.z, 0.001)
  const verticalScale = targetHeight ? targetHeight / Math.max(tempSize.y, 0.001) : horizontalScale
  const placement = new THREE.Group()
  const offset = new THREE.Group()
  offset.position.set(-tempCenter.x, -tempBox.min.y, -tempCenter.z)
  offset.add(root)
  placement.add(offset)
  placement.scale.set(horizontalScale, verticalScale, horizontalScale)
  return placement
}

function normalizedHome(root: THREE.Object3D, targetWidth: number, targetDepth: number, targetHeight: number, floorHeight: number) {
  // The reference residence is authored Z-up. Rotate it so its front (-Y)
  // faces the city's +Z direction, then fit the complete house-and-garden footprint.
  root.rotation.x = -Math.PI / 2
  root.updateMatrixWorld(true)
  tempBox.setFromObject(root)
  tempBox.getSize(tempSize)
  tempBox.getCenter(tempCenter)
  const floor = root.getObjectByName('GroundFloor')
  const floorTop = floor ? new THREE.Box3().setFromObject(floor).max.y : 0
  const placement = new THREE.Group()
  const offset = new THREE.Group()
  offset.position.set(-tempCenter.x, -floorTop, -tempCenter.z)
  offset.add(root)
  placement.add(offset)
  placement.scale.set(
    targetWidth / Math.max(tempSize.x, 0.001),
    (targetHeight - floorHeight) / Math.max(tempBox.max.y - floorTop, 0.001),
    targetDepth / Math.max(tempSize.z, 0.001),
  )
  placement.position.y = floorHeight
  return placement
}

type SourceBox = readonly [number, number, number, number, number, number]

function replaceSourceBox(root: THREE.Object3D, name: string, boxes: readonly SourceBox[]) {
  const source = root.getObjectByName(name)
  if (!(source instanceof THREE.Mesh) || !source.parent) return
  const sourceColors = source.geometry.getAttribute('color')
  const parent = source.parent
  boxes.forEach(([minX, maxX, minY, maxY, minZ, maxZ], index) => {
    const geometry = new THREE.BoxGeometry(maxX - minX, maxY - minY, maxZ - minZ)
    const colors = new Float32Array(geometry.getAttribute('position').count * 3)
    const red = sourceColors?.getX(0) ?? 1
    const green = sourceColors?.getY(0) ?? 1
    const blue = sourceColors?.getZ(0) ?? 1
    for (let vertex = 0; vertex < colors.length; vertex += 3) {
      colors[vertex] = red
      colors[vertex + 1] = green
      colors[vertex + 2] = blue
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const section = new THREE.Mesh(geometry, source.material)
    section.name = `${name}_Section_${index}`
    section.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
    parent.add(section)
  })
  parent.remove(source)
  source.geometry.dispose()
}

function batchStaticAsset(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const batches = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; matrices: THREE.Matrix4[] }>()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    const key = `${object.geometry.uuid}:${materials.map((item) => item.uuid).join(',')}`
    if (!batches.has(key)) batches.set(key, { geometry: object.geometry, material: object.material, matrices: [] })
    batches.get(key)!.matrices.push(object.matrixWorld.clone())
  })
  const wrapper = new THREE.Group()
  const instances = new THREE.Group()
  batches.forEach((batch) => {
    const instanced = new THREE.InstancedMesh(batch.geometry, batch.material, batch.matrices.length)
    batch.matrices.forEach((matrix, index) => instanced.setMatrixAt(index, matrix))
    instanced.instanceMatrix.needsUpdate = true
    instanced.computeBoundingBox()
    instanced.computeBoundingSphere()
    instanced.castShadow = false
    instanced.receiveShadow = true
    instances.add(instanced)
  })
  root.visible = false
  wrapper.add(root, instances)
  return wrapper
}

function overviewMaterialKey(material: THREE.Material) {
  if (!(material instanceof THREE.MeshStandardMaterial)) return material.uuid
  return [
    material.type,
    material.color.getHex(),
    material.roughness,
    material.metalness,
    material.emissive.getHex(),
    material.emissiveIntensity,
    material.side,
    material.transparent,
    material.opacity,
    material.alphaTest,
    material.depthTest,
    material.depthWrite,
    material.vertexColors,
    material.flatShading,
    material.wireframe,
    material.map?.uuid ?? '',
  ].join(':')
}

function createOverviewStatic(root: THREE.Object3D) {
  const result = new THREE.Group()
  result.name = 'overview-static'
  result.visible = false
  root.updateMatrixWorld(true)
  const rootInverse = root.matrixWorld.clone().invert()
  const batches = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[] }>()
  const addClone = (object: THREE.Object3D, matrix: THREE.Matrix4) => {
    const clone = object.clone(false)
    matrix.decompose(clone.position, clone.quaternion, clone.scale)
    clone.visible = true
    result.add(clone)
  }
  root.traverse((object) => {
    const matrix = rootInverse.clone().multiply(object.matrixWorld)
    if (object instanceof THREE.Sprite) {
      addClone(object, matrix)
      return
    }
    if (!(object instanceof THREE.Mesh)) return
    if (object instanceof THREE.InstancedMesh || Array.isArray(object.material)) {
      addClone(object, matrix)
      return
    }
    const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone()
    geometry.applyMatrix4(matrix)
    const attributes = (Object.values(geometry.attributes) as THREE.BufferAttribute[])
      .map((attribute) => `${attribute.name}:${attribute.itemSize}:${attribute.normalized}`)
      .sort()
      .join(',')
    const key = `${overviewMaterialKey(object.material)}:${attributes}`
    const batch: { material: THREE.Material; geometries: THREE.BufferGeometry[] } = batches.get(key) ?? { material: object.material, geometries: [] }
    batch.geometries.push(geometry)
    batches.set(key, batch)
  })
  batches.forEach((batch) => {
    const geometry = mergeGeometries(batch.geometries, false)
    if (geometry) {
      geometry.computeBoundingSphere()
      const merged = new THREE.Mesh(geometry, batch.material)
      merged.castShadow = false
      merged.receiveShadow = true
      result.add(merged)
      batch.geometries.forEach((source) => source.dispose())
    } else {
      batch.geometries.forEach((source) => {
        const fallback = new THREE.Mesh(source, batch.material)
        fallback.receiveShadow = true
        result.add(fallback)
      })
    }
  })
  result.position.copy(root.position)
  result.quaternion.copy(root.quaternion)
  result.scale.copy(root.scale)
  return result
}

export class RoamWorld {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private composer: EffectComposer
  private fisheye: ShaderPass
  private settings: WorldSettings
  private callbacks: WorldCallbacks
  private audio: WorldAudio
  private mode: WorldMode = 'intro'
  private frameId = 0
  private lastTime = 0
  private elapsed = 0
  private introTime = 0
  private snapshotTime = 0
  private fpsTime = 0
  private fpsFrames = 0
  private fps = 60
  private ready = false
  private disposed = false
  private inputEnabled = true
  private suspended = false
  private dragging = false
  private dragPointer = -1
  private dragX = 0
  private dragY = 0
  private keys = new Set<string>()
  private joystick = { x: 0, y: 0 }
  private player = new THREE.Vector3(WORLD.homeSpawn.x, 0, WORLD.homeSpawn.z)
  private yaw = WORLD.homeSpawn.yaw
  private movementYaw = WORLD.homeSpawn.yaw
  private movementInputActive = false
  private avatarYaw = WORLD.homeSpawn.yaw
  private walkPhase = 0
  private walkBlend = 0
  private avatarWalkUniforms: AvatarWalkUniforms | null = null
  private pitch = -0.04
  private view: ViewMode
  private followView: 'first' | 'third' = 'third'
  private indoorDetail = false
  private overviewDistance = OVERVIEW_DEFAULT_DISTANCE
  private followZoom = FOLLOW_DEFAULT_ZOOM
  private orbitJoystick = 0
  private zoomJoystick = 0
  private manualCameraHold = 0
  private overviewPointers = new Map<number, { x: number; y: number }>()
  private pinchDistance = 0
  private environment: EnvironmentResult | null = null
  private environmentColliders: Collider[] = []
  private assetColliders: Collider[] = [
    {
      x: WORLD.mirrorPosition.x, z: WORLD.mirrorPosition.z,
      halfX: 0.9 * WORLD.mirrorScale, halfZ: 0.38 * WORLD.mirrorScale,
      minY: WORLD.mirrorPosition.y, maxY: WORLD.mirrorPosition.y + 2.55 * WORLD.mirrorScale,
      cameraHalfX: 1.02 * WORLD.mirrorScale, cameraHalfZ: 0.5 * WORLD.mirrorScale,
      rotation: WORLD.mirrorRotation,
    },
    { x: WORLD.globePosition.x, z: WORLD.globePosition.z, halfX: 0.55, halfZ: 0.55, maxY: 1.85, cameraHalfX: 0.65, cameraHalfZ: 0.65 },
  ]
  private landmarkColliders: Collider[] = []
  private collisionGrid = new Map<string, Collider[]>()
  private collisionCandidateCount = 0
  private collisionRecoveryCount = 0
  private landmarkAsset: THREE.Object3D | null = null
  private cityLandmarkAssets = new Map<string, THREE.Object3D>()
  private cityLandmarkPrototypes = new Map<string, THREE.Group>()
  private landmarkPrototypes = new Map<MapId, THREE.Group>()
  private landmarkPromise: Promise<void> = Promise.resolve()
  private landmarkLoadId = 0
  private readonly houseColliders = homeColliders()
  private home = createHome()
  private homeOverview: THREE.Group | null = null
  private generatedFountain: THREE.Group | null = null
  private globe = createGlobe()
  private globeGenerated = false
  private mirrorSurfaces: Reflector[] = []
  private cloudGroup = new THREE.Group()
  private hemisphere: THREE.HemisphereLight
  private sunlight: THREE.DirectionalLight
  private fillLight: THREE.DirectionalLight
  private skyMaterial: THREE.ShaderMaterial
  private avatarPrototypes = new Map<AvatarId, THREE.Group>()
  private naturePrototypes = new Map<keyof NatureAssetSet, THREE.Group>()
  private playerAvatar: THREE.Group | null = null
  private firstPersonPaws = new THREE.Group()
  private npcs: THREE.Group[] = []
  private libraryRoots: THREE.Object3D[] = []
  private cabinAsset: THREE.Object3D | null = null
  private snow: THREE.Points | null = null
  private navigationRoute = new THREE.Group()
  private navigationPointCount = 0
  private interaction: InteractionState[] = []
  private moving = false
  private running = false
  private reducedMotionMedia = window.matchMedia('(prefers-reduced-motion: reduce)')
  private speedMultiplier = 1
  private canvas: HTMLCanvasElement

  constructor(
    canvas: HTMLCanvasElement,
    settings: WorldSettings,
    callbacks: WorldCallbacks,
    audio: WorldAudio,
  ) {
    this.canvas = canvas
    this.settings = { ...settings }
    this.speedMultiplier = settings.speedMultiplier
    this.view = settings.view === 'overview' ? 'overview' : settings.view === 'first' ? 'first' : 'third'
    this.followView = this.view === 'first' ? 'first' : 'third'
    this.callbacks = callbacks
    this.audio = audio
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06
    this.renderer.info.autoReset = false
    this.renderer.shadowMap.enabled = settings.quality !== 'low'
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.setPixelRatio(this.pixelRatio())
    const environment = new RoomEnvironment()
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(environment, 0.04).texture
    this.scene.environmentIntensity = 0.28
    environment.dispose()
    pmrem.dispose()
    this.camera = new THREE.PerspectiveCamera(86, 1, 0.08, 420)
    this.scene.add(this.camera)
    this.firstPersonPaws.name = 'first-person-corgi-paws'
    const pawFur = new THREE.MeshStandardMaterial({ color: 0xe8a760, roughness: 0.96, depthTest: false })
    const pawCream = new THREE.MeshStandardMaterial({ color: 0xf4e5c9, roughness: 1, depthTest: false })
    for (const side of [-1, 1]) {
      const paw = new THREE.Group()
      const wrist = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.18, 4, 10), pawFur)
      wrist.rotation.x = -0.5
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), pawCream)
      palm.position.set(0, -0.12, -0.07)
      palm.scale.set(1.12, 0.72, 1.28)
      paw.add(wrist, palm)
      paw.position.set(side * 0.31, -0.32, -0.66)
      paw.rotation.z = side * -0.16
      paw.traverse((object) => { object.renderOrder = 20 })
      this.firstPersonPaws.add(paw)
    }
    this.firstPersonPaws.visible = false
    this.camera.add(this.firstPersonPaws)
    this.scene.fog = new THREE.Fog(MAPS[settings.map].fog, 55, 175)

    this.hemisphere = new THREE.HemisphereLight(0xe3f1f2, 0xa6aa92, 2.15)
    this.scene.add(this.hemisphere)
    this.sunlight = new THREE.DirectionalLight(0xffedcf, 2.35)
    this.sunlight.position.set(-32, 48, 20)
    this.sunlight.castShadow = settings.quality !== 'low'
    this.sunlight.shadow.mapSize.set(settings.quality === 'high' ? 1024 : 512, settings.quality === 'high' ? 1024 : 512)
    this.sunlight.shadow.camera.left = -30
    this.sunlight.shadow.camera.right = 30
    this.sunlight.shadow.camera.top = 32
    this.sunlight.shadow.camera.bottom = -30
    this.sunlight.shadow.camera.near = 1
    this.sunlight.shadow.camera.far = 105
    this.sunlight.shadow.normalBias = 0.035
    this.scene.add(this.sunlight)
    this.scene.add(this.sunlight.target)
    this.fillLight = new THREE.DirectionalLight(0xc3dce5, 0.85)
    this.fillLight.position.set(35, 18, -25)
    this.scene.add(this.fillLight)

    this.skyMaterial = this.createSky()
    this.createClouds()
    this.scene.add(this.home)
    this.scene.add(createCalendarWallSticker())
    this.globe.position.set(WORLD.globePosition.x, 0, WORLD.globePosition.z)
    this.globe.scale.setScalar(GLOBE_DISPLAY_HEIGHT / 2.85)
    this.scene.add(this.globe)
    const globeLabel = makeNamePlate('地球仪', '#52767a', 1.1)
    globeLabel.position.set(WORLD.globePosition.x, GLOBE_DISPLAY_HEIGHT + 0.3, WORLD.globePosition.z)
    this.scene.add(globeLabel)
    const roomMarkers: Array<[string, string, number, number, number, string, number]> = [
      ['travel', '书桌', WORLD.travelDeskPosition.x, WORLD.travelDeskPosition.y + 1.55, WORLD.travelDeskPosition.z, '#63816d', 0],
      ['calendar', '日历', WORLD.calendarPosition.x, 2.42, WORLD.calendarPosition.z, '#a57954', Math.PI],
      ['weather', '天气', WORLD.weatherPosition.x, 1.9, WORLD.weatherPosition.z, '#5f8790', 0],
      ['favorites', '收藏', WORLD.favoritesPosition.x, WORLD.favoritesPosition.y + 2.25, WORLD.favoritesPosition.z, '#887155', 0],
    ]
    for (const [id, text, x, y, z, color, rotation] of roomMarkers) {
      const marker = makeNamePlate(text, color, 1.05)
      marker.name = `room-marker-${id}`
      marker.position.set(x, y, z)
      marker.rotation.y = rotation
      this.scene.add(marker)
    }

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.fisheye = new ShaderPass(FisheyeShader)
    this.composer.addPass(this.fisheye)
    this.resize()
    this.bindEvents()
  }

  async initialize() {
    this.callbacks.onProgress?.(8, '正在准备镜面与房间…')
    this.createMirrorFallback()
    this.callbacks.onProgress?.(16, '正在载入动物与自然模型…')
    await Promise.all([this.loadCharacters(), this.loadNatureAssets(), this.loadLibraryAssets()])
    if (this.disposed) return
    this.callbacks.onProgress?.(58, '正在搭建小屋与城市…')
    this.homeOverview = createOverviewStatic(this.home)
    this.homeOverview.name = 'overview-home'
    this.scene.add(this.homeOverview)
    this.buildEnvironment(this.settings.map)
    this.callbacks.onProgress?.(72, '正在安放城市地标…')
    await this.landmarkPromise
    if (this.disposed) return
    this.callbacks.onProgress?.(90, '正在让动物伙伴回家…')
    this.setAvatar(this.settings.avatar)
    this.createNpcs()
    this.callbacks.onProgress?.(96, '正在完成最后的检查…')
    this.ready = true
    const probeWindow = window as ProbeWindow
    probeWindow.__SCENE_READY__ = true
    probeWindow.__GAME_READY__ = true
    probeWindow.__seek = (time: number) => {
      this.introTime = time
      this.renderFrame(0)
    }
    probeWindow.__worldProbe = () => ({
      mode: this.mode,
      x: this.player.x,
      y: this.player.y,
      z: this.player.z,
      floorY: homeFloorHeight(this.player.x, this.player.z, this.player.y),
      yaw: this.yaw,
      movementYaw: this.movementYaw,
      movementInputActive: this.movementInputActive,
      walkSpeed: WORLD.walkSpeed,
      runSpeed: WORLD.runSpeed,
      avatarTurnSpeed: WORLD.avatarTurnSpeed,
      avatarYaw: this.avatarYaw,
      moving: this.moving,
      walkPhase: this.walkPhase,
      walkBlend: this.walkBlend,
      gaitModel: 'continuous-v2',
      playerClear: !this.collides(this.player.x, this.player.z),
      cameraClear: this.cameraPositionIsClear(this.camera.position),
      inLakeWater: insideLakeWater(this.settings.map, this.player.x, this.player.z),
      colliderCounts: {
        house: this.houseColliders.length,
        environment: this.environmentColliders.length,
        assets: this.assetColliders.length,
        landmarks: this.landmarkColliders.length,
      },
      collisionGridCells: this.collisionGrid.size,
      collisionCandidates: this.collisionCandidateCount,
      collisionRecoveries: this.collisionRecoveryCount,
      view: this.view,
      zoom: this.currentZoom(),
      followZoom: this.followZoom,
      orbitJoystick: this.orbitJoystick,
      zoomJoystick: this.zoomJoystick,
      manualCameraHold: this.manualCameraHold,
      pitch: this.pitch,
      fov: this.camera.fov,
      indoorDetail: this.indoorDetail,
      overviewZoom: this.overviewZoom(),
      overviewDistance: this.overviewDistance,
      overviewStaticChildren: this.environment?.group.getObjectByName('overview-static')?.children.length ?? 0,
      overviewStaticVisible: this.environment?.group.getObjectByName('overview-static')?.visible ?? false,
      detailedStaticVisible: this.environment?.group.getObjectByName('detailed-static')?.visible ?? false,
      detailedLandmarksVisible: [...this.cityLandmarkAssets.values()].filter((asset) => asset.visible).length + (this.landmarkAsset?.visible ? 1 : 0),
      landmarkFallbacksVisible: this.environment?.group.children.filter((child) => child.name.includes('landmark-fallback') && child.visible).length ?? 0,
      shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
      overviewHomeChildren: this.homeOverview?.children.length ?? 0,
      overviewHomeVisible: this.homeOverview?.visible ?? false,
      detailedHomeVisible: this.home.visible,
      avatarVisible: Boolean(this.playerAvatar?.visible),
      realMirror: this.mirrorSurfaces.length === 2 && this.mirrorSurfaces.every((surface) => surface.visible),
      mirrorFaces: this.mirrorSurfaces.filter((surface) => surface.visible).length,
      mirrorResolution: this.mirrorSurfaces[0]?.getRenderTarget().width ?? 0,
      globeGenerated: this.globeGenerated,
      generatedHome: Boolean(this.home.getObjectByName('nemo-generated-home')),
      generatedFountain: Boolean(this.generatedFountain),
      calendarWallSticker: Boolean(this.scene.getObjectByName('calendar-wall-paper')),
      navigationPoints: this.navigationPointCount,
      navigationLine: Boolean(this.navigationRoute.getObjectByName('journey-navigation-line')),
      navigationCompleted: this.navigationRoute.children.filter((child) => child.name.startsWith('journey-navigation-stop-') && child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial && child.material.color.getHex() === 0x77c58a).length,
      camera: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      map: this.settings.map,
      avatar: this.settings.avatar,
      landmarkReady: CITY_LANDMARKS[this.settings.map]
        ? this.cityLandmarkAssets.size === CITY_LANDMARKS[this.settings.map]!.length
        : Boolean(this.landmarkAsset),
      cityLandmarksReady: this.cityLandmarkAssets.size,
      beijingLandmarksReady: this.settings.map === 'beijing' ? this.cityLandmarkAssets.size : 0,
      natureAssetsReady: this.naturePrototypes.size,
      detailedNature: {
        trees: Boolean(this.environment?.group.getObjectByName('detailed-forest')),
        grass: Boolean(this.environment?.group.getObjectByName('detailed-grass')),
        plants: Boolean(this.environment?.group.getObjectByName('detailed-plants')),
        lakeShore: Boolean(this.environment?.group.getObjectByName('detailed-lake-shore')),
        grandLakeShore: Boolean(this.environment?.group.getObjectByName('detailed-grand-lake-shore')),
        continuousGround: Boolean(this.environment?.group.getObjectByName('continuous-meadow-terrain')),
        continuousRoads: this.environment?.group.getObjectByName('continuous-road-network')?.children.filter((road) => road.userData.continuous).length ?? 0,
      },
      lake: this.environment?.group.getObjectByName('lake')?.position.toArray(),
      brokenBridge: this.cityLandmarkAssets.get('broken-bridge')?.position.toArray(),
      interaction: this.interaction,
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      fps: this.fps,
    })
    probeWindow.__worldTeleport = (x: number, z: number, yaw?: number, floorY?: number) => this.teleport(x, z, yaw, floorY)
    this.callbacks.onReady()
    this.lastTime = performance.now()
    this.frameId = requestAnimationFrame(this.animate)
  }

  private pixelRatio() {
    const cap = this.settings.quality === 'high' ? 1.5 : this.settings.quality === 'balanced' ? 1.2 : 1
    return Math.min(window.devicePixelRatio || 1, cap)
  }

  private createSky() {
    const skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x73b7d2) },
        horizonColor: { value: new THREE.Color(MAPS[this.settings.map].sky) },
        groundColor: { value: new THREE.Color(MAPS[this.settings.map].fog) },
        sunDirection: { value: new THREE.Vector3(-0.45, 0.65, 0.35).normalize() },
      },
      vertexShader: `varying vec3 vDirection; void main(){ vDirection = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor; uniform vec3 sunDirection;
        varying vec3 vDirection;
        void main(){
          float h = normalize(vDirection).y;
          vec3 color = h > 0.0 ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.62)) : mix(horizonColor, groundColor, clamp(-h * 4.0, 0.0, 1.0));
          float sun = dot(normalize(vDirection), sunDirection);
          color += vec3(1.0, 0.79, 0.48) * pow(max(sun, 0.0), 420.0) * 2.0;
          color += vec3(1.0, 0.76, 0.48) * pow(max(sun, 0.0), 18.0) * 0.18;
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 20), skyMaterial)
    sky.frustumCulled = false
    this.scene.add(sky)
    return skyMaterial
  }

  private createClouds() {
    const random = mulberry32(701)
    const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xf4f1df, transparent: true, opacity: 0.72, depthWrite: false })
    const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMaterial, 42)
    const dummy = new THREE.Object3D()
    for (let index = 0; index < 42; index += 1) {
      const cluster = Math.floor(index / 3)
      const angle = (cluster / 14) * Math.PI * 2
      const radius = 85 + (cluster % 4) * 13
      dummy.position.set(Math.cos(angle) * radius + (index % 3) * 3.2, 25 + (cluster % 5) * 4 + (index % 2), Math.sin(angle) * radius)
      dummy.scale.set(5 + random() * 4, 1.6 + random() * 1.4, 3 + random() * 2)
      dummy.rotation.y = random() * Math.PI
      dummy.updateMatrix()
      clouds.setMatrixAt(index, dummy.matrix)
    }
    this.cloudGroup.add(clouds)
    this.scene.add(this.cloudGroup)
  }

  private createMirrorFallback() {
    const frame = new THREE.Group()
    frame.name = 'mirror-frame'
    frame.position.set(WORLD.mirrorPosition.x, WORLD.mirrorPosition.y, WORLD.mirrorPosition.z)
    frame.rotation.y = WORLD.mirrorRotation
    frame.scale.setScalar(WORLD.mirrorScale)
    const wood = material(0x806148)
    frame.add(mesh(new THREE.TorusGeometry(0.82, 0.1, 12, 48), wood, [0, 1.35, 0]))
    frame.children[0].scale.y = 1.35
    frame.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.65, 10), wood, [0, 0.34, 0]))
    frame.add(boxBase())
    this.scene.add(frame)

    // Two independent planar surfaces provide a real reflection from either side.
    // Each surface hides its counterpart while rendering to prevent recursive
    // mirror passes and coplanar occlusion of the animal being reflected.
    const mirrorShape = new THREE.Shape()
    mirrorShape.absellipse(0, 0, 0.735, 0.992, 0, Math.PI * 2, false, 0)
    const mirrorGeometry = new THREE.ShapeGeometry(mirrorShape, 48)
    const mirrorResolution = this.settings.quality === 'high' ? 768 : this.settings.quality === 'balanced' ? 512 : 256
    const createSurface = (name: string, rotationY: number) => {
      const surface = new Reflector(mirrorGeometry, {
        clipBias: 0.01,
        textureWidth: mirrorResolution,
        textureHeight: mirrorResolution,
        color: 0xdce7e3,
        multisample: 0,
      })
      surface.name = name
      surface.position.set(
        WORLD.mirrorPosition.x + Math.sin(rotationY) * 0.018 * WORLD.mirrorScale,
        WORLD.mirrorPosition.y + 1.35 * WORLD.mirrorScale,
        WORLD.mirrorPosition.z + Math.cos(rotationY) * 0.018 * WORLD.mirrorScale,
      )
      surface.rotation.y = rotationY
      surface.scale.setScalar(WORLD.mirrorScale)
      this.scene.add(surface)
      return surface
    }
    const front = createSurface('true-reflection-mirror-front', WORLD.mirrorRotation)
    const back = createSurface('true-reflection-mirror-back', WORLD.mirrorRotation + Math.PI)
    this.mirrorSurfaces = [front, back]
    this.mirrorSurfaces.forEach((surface, index) => {
      const counterpart = this.mirrorSurfaces[1 - index]
      const renderReflection = surface.onBeforeRender.bind(surface)
      surface.onBeforeRender = (...args) => {
        const counterpartVisible = counterpart.visible
        counterpart.visible = false
        try {
          renderReflection(...args)
        } finally {
          counterpart.visible = counterpartVisible
        }
      }
    })

    const label = makeNamePlate('镜子', '#6f7054', 1.2 * WORLD.mirrorScale)
    label.position.set(WORLD.mirrorPosition.x, WORLD.mirrorPosition.y + 2.95 * WORLD.mirrorScale, WORLD.mirrorPosition.z)
    label.rotation.y = WORLD.mirrorRotation
    this.scene.add(label)
  }

  private async loadLibraryAssets() {
    const base = import.meta.env.BASE_URL
    const load = async (path: string, targetHeight: number) => {
      const url = new URL(`${base}assets/${path}/asset.mjs`, window.location.href).href
      const module = await import(/* @vite-ignore */ url) as { createAsset: (three: typeof THREE, options: object) => Promise<THREE.Object3D> }
      const root = await module.createAsset(THREE, { states: 'lazy', sharedResources: true })
      this.libraryRoots.push(root)
      return normalizedPlacement(path === 'cabin' ? batchStaticAsset(root) : root, targetHeight)
    }
    try {
      const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/furniture/world-globe.glb`)
      if (this.disposed) return
      const generatedGlobe = normalizedPlacement(gltf.scene, GLOBE_DISPLAY_HEIGHT)
      generatedGlobe.name = 'globe-sphere'
      generatedGlobe.position.set(WORLD.globePosition.x, 0, WORLD.globePosition.z)
      generatedGlobe.rotation.y = -0.28
      generatedGlobe.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = this.settings.quality !== 'low'
          object.receiveShadow = true
        }
      })
      this.scene.remove(this.globe)
      this.disposeObject(this.globe)
      this.globe = generatedGlobe
      this.globeGenerated = true
      this.scene.add(this.globe)
    } catch (error) {
      console.warn('Generated globe could not be loaded; using the local stylized globe.', error)
    }
    try {
      const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/furniture/nobita-residence.glb`)
      if (this.disposed) return
      gltf.scene.updateMatrixWorld(true)
      const gateParts = gltf.scene.children[0]?.children.filter((object) => object.name.startsWith('GardenGate_')) ?? []
      if (gateParts.length) {
        const gatePivot = new THREE.Group()
        gatePivot.name = 'garden-gate-open'
        gatePivot.position.set(26, -92.3, 0)
        gltf.scene.add(gatePivot)
        gateParts.forEach((part) => gatePivot.attach(part))
        gatePivot.rotation.z = Math.PI / 2
      }
      // Leave a real opening above the stairs instead of letting the upper
      // floor slab cut through the avatar at the top of the climb.
      replaceSourceBox(gltf.scene, 'UpperFloor', [
        [-60, 38.4, -34, 37, 79, 81.5],
        [58.1, 60, -34, 37, 79, 81.5],
        [38.4, 58.1, -34, -25, 79, 81.5],
        [38.4, 58.1, 25, 37, 79, 81.5],
      ])
      replaceSourceBox(gltf.scene, 'Stair_TopLanding', [
        [38.4, 58.1, 21, 25, 79, 81.5],
      ])
      const generatedHome = normalizedHome(gltf.scene, WORLD.homeWidth, WORLD.homeDepth, WORLD.homeHeight, 0.06)
      generatedHome.name = 'nemo-generated-home'
      generatedHome.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = this.settings.quality !== 'low'
          object.receiveShadow = true
        }
      })
      // Replace the complete fallback assembly, not just its shell: the
      // reference GLB already contains its own furniture and courtyard.
      this.scene.remove(this.home)
      this.disposeObject(this.home)
      this.home = generatedHome
      this.scene.add(this.home)
    } catch (error) {
      console.warn('Reference residence could not be loaded; using the local open cottage.', error)
    }
    try {
      const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/furniture/central-fountain.glb`)
      if (this.disposed) return
      const assembly = new THREE.Group()
      assembly.name = 'central-generated-fountain'
      const model = normalizedFootprint(gltf.scene, 7, 4.4)
      model.name = 'central-generated-fountain-model'
      model.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = false
          object.receiveShadow = true
        }
      })
      assembly.add(model, createFountainWaterEffects())
      assembly.position.set(0, 0.08, 28)
      this.generatedFountain = assembly
      this.scene.add(assembly)
    } catch (error) {
      console.warn('Generated fountain could not be loaded; using the local tiered fountain.', error)
    }
    try {
      const cabin = await load('cabin', 5.2)
      cabin.position.set(14, 0, -8)
      cabin.rotation.y = Math.PI
      cabin.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = false
          object.receiveShadow = true
        }
      })
      this.cabinAsset = cabin
      this.scene.add(cabin)
      this.assetColliders.push({ x: 14, z: -8, halfX: 4, halfZ: 3.5, maxY: 5.4, rotation: Math.PI })
    } catch (error) {
      console.warn('Cabin asset could not be loaded; the procedural neighborhood remains available.', error)
    }
  }

  private async loadNatureAssets() {
    const specs: Array<{ id: keyof NatureAssetSet; file: string; size: number; footprint?: boolean; height?: number }> = [
      { id: 'tree', file: 'broadleaf-tree.glb', size: 5.8 },
      { id: 'grass', file: 'meadow-grass.glb', size: 0.52 },
      { id: 'plants', file: 'garden-plants.glb', size: 0.95 },
      { id: 'lakeShore', file: 'lake-shore.glb', size: 31, footprint: true, height: 1.55 },
      { id: 'grandLakeShore', file: 'grand-lake-shore.glb', size: 58, footprint: true, height: 1.75 },
    ]
    await Promise.all(specs.map(async (spec) => {
      try {
        const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/nature/${spec.file}`)
        const prototype = spec.footprint
          ? normalizedFootprint(gltf.scene, spec.size, spec.height)
          : normalizedPlacement(gltf.scene, spec.size)
        prototype.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = false
            object.receiveShadow = true
          }
        })
        this.naturePrototypes.set(spec.id, prototype)
      } catch (error) {
        console.warn(`Nature asset ${spec.id} could not be loaded; using its procedural fallback.`, error)
      }
    }))
  }

  private natureAssets(): NatureAssetSet {
    return {
      tree: this.naturePrototypes.get('tree'),
      grass: this.naturePrototypes.get('grass'),
      plants: this.naturePrototypes.get('plants'),
      lakeShore: this.naturePrototypes.get('lakeShore'),
      grandLakeShore: this.naturePrototypes.get('grandLakeShore'),
    }
  }

  private async loadCharacters() {
    const loader = new GLTFLoader()
    await Promise.all((Object.keys(AVATARS) as AvatarId[]).map(async (id) => {
      const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${AVATARS[id].file}`)
      const placement = normalizedPlacement(gltf.scene, 1.62)
      placement.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = true
          object.receiveShadow = true
        }
      })
      this.avatarPrototypes.set(id, placement)
    }))
  }

  private createNpcs() {
    const placements: Array<{ id: AvatarId; x: number; z: number; yaw: number }> = [
      { id: 'dino', x: -4.5, z: 22.5, yaw: -0.35 },
      { id: 'bunny', x: 8.5, z: 32, yaw: 2.4 },
      { id: 'corgi', x: -11, z: 37, yaw: 1.1 },
    ]
    placements.forEach((placement, index) => {
      const prototype = this.avatarPrototypes.get(placement.id)
      if (!prototype) return
      const npc = prototype.clone(true)
      npc.position.set(placement.x, 0, placement.z)
      npc.rotation.y = placement.yaw
      npc.userData.baseY = 0
      npc.userData.phase = index * 1.9
      this.scene.add(npc)
      this.npcs.push(npc)
    })
  }

  setAvatar(id: AvatarId) {
    this.settings.avatar = id
    if (this.playerAvatar) {
      this.scene.remove(this.playerAvatar)
      this.playerAvatar.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        materials.forEach((material) => material.dispose())
      })
    }
    this.avatarWalkUniforms = null
    this.playerAvatar = null
    const prototype = this.avatarPrototypes.get(id)
    if (!prototype) return
    this.playerAvatar = prototype.clone(true)
    this.playerAvatar.rotation.order = 'YXZ'
    this.playerAvatar.rotation.y = this.avatarYaw + Math.PI / 2
    this.playerAvatar.userData.baseScale = this.playerAvatar.scale.x
    this.playerAvatar.visible = this.mode === 'roam'
    this.configureAvatarWalk(this.playerAvatar, id)
    this.scene.add(this.playerAvatar)
  }

  private configureAvatarWalk(root: THREE.Group, id: AvatarId) {
    const uniforms: AvatarWalkUniforms = {
      uTime: { value: this.elapsed },
      uWalkPhase: { value: this.walkPhase },
      uWalkBlend: { value: 0 },
      uQuadruped: { value: id === 'corgi' ? 1 : 0 },
      uLongEars: { value: id === 'bunny' ? 1 : 0 },
      uAvatarBounds: { value: new THREE.Vector4(-0.5, 0.5, 0, 0) },
      uAvatarFootprint: { value: new THREE.Vector2(0.5, 0.5) },
    }
    let boundsFound = false
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.geometry.computeBoundingBox()
      if (!boundsFound && object.geometry.boundingBox) {
        const bounds = object.geometry.boundingBox
        uniforms.uAvatarBounds.value.set(
          bounds.min.y,
          bounds.max.y,
          (bounds.min.x + bounds.max.x) * 0.5,
          (bounds.min.z + bounds.max.z) * 0.5,
        )
        uniforms.uAvatarFootprint.value.set(
          Math.max((bounds.max.x - bounds.min.x) * 0.5, 0.001),
          Math.max((bounds.max.z - bounds.min.z) * 0.5, 0.001),
        )
        boundsFound = true
      }
      const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material]
      const materials = sourceMaterials.map((source) => source.clone())
      object.material = Array.isArray(object.material) ? materials : materials[0]
      materials.forEach((material) => {
        material.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
          Object.assign(shader.uniforms, uniforms)
          shader.vertexShader = `
            uniform float uTime;
            uniform float uWalkPhase;
            uniform float uWalkBlend;
            uniform float uQuadruped;
            uniform float uLongEars;
            uniform vec4 uAvatarBounds;
            uniform vec2 uAvatarFootprint;
          ` + shader.vertexShader
          shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            float avatarHeight = clamp((position.y - uAvatarBounds.x) / max(uAvatarBounds.y - uAvatarBounds.x, 0.001), 0.0, 1.0);
            vec2 horizontal = (position.xz - uAvatarBounds.zw) / max(uAvatarFootprint, vec2(0.001));
            float sideWeight = smoothstep(-0.32, 0.32, horizontal.y);
            float frontWeight = smoothstep(-0.38, 0.38, horizontal.x);
            float leftLift = max(0.0, cos(uWalkPhase));
            float rightLift = max(0.0, -cos(uWalkPhase));
            float diagonalA = frontWeight * (1.0 - sideWeight) + (1.0 - frontWeight) * sideWeight;
            float diagonalB = frontWeight * sideWeight + (1.0 - frontWeight) * (1.0 - sideWeight);
            float bipedStride = sin(uWalkPhase) * (1.0 - 2.0 * sideWeight);
            float quadrupedStride = sin(uWalkPhase) * (diagonalA - diagonalB);
            float stride = mix(bipedStride, quadrupedStride, uQuadruped);
            float bipedLift = leftLift * (1.0 - sideWeight) + rightLift * sideWeight;
            float quadrupedLift = leftLift * diagonalA + rightLift * diagonalB;
            float footLift = mix(bipedLift, quadrupedLift, uQuadruped);
            float legMask = 1.0 - smoothstep(0.18, 0.40, avatarHeight);
            transformed.x += stride * 0.058 * legMask * uWalkBlend;
            transformed.y += footLift * 0.018 * legMask * uWalkBlend;
            float sideMask = smoothstep(0.22, 0.72, abs(horizontal.y));
            float armMask = smoothstep(0.34, 0.48, avatarHeight) * (1.0 - smoothstep(0.62, 0.78, avatarHeight)) * sideMask;
            transformed.x -= stride * 0.024 * armMask * uWalkBlend * (1.0 - uQuadruped * 0.55);
            float earMask = smoothstep(0.72, 0.94, avatarHeight) * uLongEars;
            transformed.x += sin(uTime * 2.2 + position.y * 3.0) * 0.011 * earMask * (0.35 + uWalkBlend * 0.65);
          `)
        }
        material.customProgramCacheKey = () => `paws-avatar-walk-v2-${id}`
        material.needsUpdate = true
      })
    })
    this.avatarWalkUniforms = uniforms
  }

  private prepareEnvironmentStaticDetail() {
    const environment = this.environment
    if (!environment) return
    const root = environment.group
    const detailed = new THREE.Group()
    detailed.name = 'detailed-static'
    for (const child of [...root.children]) {
      if (child.getObjectByName('detailed-forest') || child.name === 'detailed-ground-cover') continue
      if (environment.animated.some((object) => child.getObjectById(object.id))) continue
      if (child.name.startsWith('城市建筑-')) {
        for (const fallback of [...child.children]) {
          if (!fallback.name.includes('landmark-fallback')) continue
          child.remove(fallback)
          root.add(fallback)
        }
      }
      root.remove(child)
      detailed.add(child)
    }
    root.add(detailed)
    root.add(createOverviewStatic(detailed))
  }

  private applyViewDetail() {
    const overview = this.mode === 'roam' && this.view === 'overview'
    const indoor = this.mode === 'roam'
      && !overview
      && isInsideHome(this.player.x, this.player.z, this.player.y)
    this.indoorDetail = indoor
    const exteriorOverview = overview || indoor
    // Reuse the last valid shadow map while the aerial camera is moving. Keep
    // shadow sampling enabled so materials do not recompile on every G toggle.
    this.renderer.shadowMap.autoUpdate = !overview
    if (!overview) this.renderer.shadowMap.needsUpdate = true
    this.home.visible = !overview
    if (this.homeOverview) this.homeOverview.visible = overview
    // Skip both live reflection passes when the mirror cannot be seen.
    const mirrorsVisible = !overview && this.player.y < WORLD.upperFloorY * 0.8
    this.mirrorSurfaces.forEach((surface) => { surface.visible = mirrorsVisible })
    this.npcs.forEach((npc) => { npc.visible = !indoor })
    if (this.generatedFountain) this.generatedFountain.visible = !indoor
    const group = this.environment?.group
    if (!group) return
    // Keep the lightweight skyline visible through the windows, but do not
    // render high-detail vegetation, buildings and landmarks from indoors.
    const visibility: Array<[string, boolean]> = [
      ['detailed-static', !exteriorOverview],
      ['overview-static', exteriorOverview],
      ['detailed-forest', !exteriorOverview],
      ['overview-forest', exteriorOverview],
      ['detailed-grass', !exteriorOverview],
      ['detailed-plants', !exteriorOverview],
      ['overview-grass', exteriorOverview],
      ['overview-plants', exteriorOverview],
    ]
    for (const [name, visible] of visibility) {
      const object = group.getObjectByName(name)
      if (object) object.visible = visible
    }
    const cityLandmarks = CITY_LANDMARKS[this.settings.map]
    if (cityLandmarks) {
      for (const config of cityLandmarks) {
        const asset = this.cityLandmarkAssets.get(config.id)
        if (asset) asset.visible = !exteriorOverview
        const fallback = group.getObjectByName(`${this.settings.map}-landmark-fallback-${config.id}`)
        if (fallback) fallback.visible = exteriorOverview || !asset
      }
    } else {
      if (this.landmarkAsset) this.landmarkAsset.visible = !exteriorOverview
      const fallback = group.getObjectByName('city-landmark-fallback')
      if (fallback) fallback.visible = exteriorOverview || !this.landmarkAsset
    }
  }

  private buildEnvironment(map: MapId) {
    this.landmarkLoadId += 1
    const loadId = this.landmarkLoadId
    if (this.landmarkAsset) {
      this.scene.remove(this.landmarkAsset)
      this.landmarkAsset = null
    }
    this.cityLandmarkAssets.forEach((asset) => this.scene.remove(asset))
    this.cityLandmarkAssets.clear()
    if (this.environment) {
      this.scene.remove(this.environment.group)
      this.disposeObject(this.environment.group)
    }
    this.environment = createEnvironment(map, this.settings.quality, this.natureAssets(), Boolean(this.generatedFountain))
    const architecture = createCityArchitecture(map, this.settings.quality)
    this.environment.group.add(architecture.group)
    this.prepareEnvironmentStaticDetail()
    this.applyViewDetail()
    this.environmentColliders = [...this.environment.colliders, ...architecture.colliders]
    const config = MAPS[map]
    const cityLandmarks = CITY_LANDMARKS[map]
    this.landmarkColliders = cityLandmarks
      ? cityLandmarks.map((landmark) => ({
        x: landmark.position.x,
        z: landmark.position.z,
        halfX: landmark.width * 0.44,
        halfZ: landmark.depth * 0.44,
        minY: landmark.baseY ?? 0,
        maxY: (landmark.baseY ?? 0.22) + landmark.height,
        rotation: landmark.rotation ?? Math.PI,
      }))
      : [{
        x: WORLD.landmarkPosition.x,
        z: WORLD.landmarkPosition.z,
        halfX: config.landmarkWidth * 0.44,
        halfZ: config.landmarkDepth * 0.44,
        maxY: config.landmarkHeight + 0.22,
        rotation: Math.PI,
      }]
    this.rebuildCollisionGrid()
    this.scene.add(this.environment.group)
    this.scene.fog = new THREE.Fog(config.fog, config.climate === 'mist' ? 38 : 58, config.climate === 'mist' ? 135 : 180)
    this.skyMaterial.uniforms.horizonColor.value.set(config.sky)
    this.skyMaterial.uniforms.groundColor.value.set(config.fog)
    this.hemisphere.color.set(config.climate === 'snow' ? 0xd6e3ee : 0xd9eff2)
    this.hemisphere.groundColor.set(config.climate === 'snow' ? 0x929da4 : 0x7d8065)
    this.sunlight.color.set(config.climate === 'snow' ? 0xe6edff : config.climate === 'mist' ? 0xffe3bd : 0xffe4b5)
    this.sunlight.intensity = config.climate === 'mist' ? 2.2 : 3.1
    this.createSnow(map)
    this.landmarkPromise = cityLandmarks
      ? this.loadCityLandmarks(map, cityLandmarks, loadId)
      : this.loadLandmark(map, loadId)
  }

  private async loadCityLandmarks(map: MapId, configs: readonly CityLandmarkConfig[], loadId: number) {
    await Promise.all(configs.map(async (config) => {
      try {
        const key = `${map}:${config.id}`
        let prototype = this.cityLandmarkPrototypes.get(key)
        if (!prototype) {
          const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/landmarks/${map}/${config.file}`)
          prototype = normalizedPlacement(gltf.scene, config.height)
          this.cityLandmarkPrototypes.set(key, prototype)
        }
        if (loadId !== this.landmarkLoadId || this.disposed) return
        const landmark = prototype.clone(true)
        landmark.position.set(config.position.x, config.baseY ?? 0.22, config.position.z)
        landmark.rotation.y = config.rotation ?? Math.PI
        landmark.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = this.settings.quality !== 'low'
            object.receiveShadow = true
          }
        })
        this.cityLandmarkAssets.set(config.id, landmark)
        this.scene.add(landmark)
        const fallback = this.environment?.group.getObjectByName(`${map}-landmark-fallback-${config.id}`)
        if (fallback) fallback.visible = false
        this.applyViewDetail()
      } catch (error) {
        console.warn(`${MAPS[map].name} landmark ${config.id} could not be loaded; using its local architectural fallback.`, error)
      }
    }))
  }

  private async loadLandmark(map: MapId, loadId: number) {
    if (CITY_LANDMARKS[map]) return
    try {
      let prototype = this.landmarkPrototypes.get(map)
      if (!prototype) {
        const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/landmarks/${map}.glb`)
        prototype = normalizedPlacement(gltf.scene, MAPS[map].landmarkHeight)
        this.landmarkPrototypes.set(map, prototype)
      }
      if (loadId !== this.landmarkLoadId || this.disposed) return
      const landmark = prototype.clone(true)
      landmark.position.set(WORLD.landmarkPosition.x, 0.22, WORLD.landmarkPosition.z)
      landmark.rotation.y = Math.PI
      landmark.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = this.settings.quality !== 'low'
          object.receiveShadow = true
        }
      })
      this.landmarkAsset = landmark
      this.scene.add(landmark)
      const fallback = this.environment?.group.getObjectByName('city-landmark-fallback')
      if (fallback) fallback.visible = false
      this.applyViewDetail()
    } catch (error) {
      console.warn(`Landmark model for ${map} could not be loaded; using the local architectural fallback.`, error)
    }
  }

  private createSnow(map: MapId) {
    if (this.snow) {
      this.scene.remove(this.snow)
      this.snow.geometry.dispose()
        ; (this.snow.material as THREE.Material).dispose()
      this.snow = null
    }
    if (MAPS[map].climate !== 'snow') return
    const random = mulberry32(811)
    const count = this.settings.quality === 'low' ? 180 : 420
    const positions = new Float32Array(count * 3)
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (random() - 0.5) * 100
      positions[index * 3 + 1] = random() * 24
      positions[index * 3 + 2] = (random() - 0.5) * 100
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.snow = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xf4f5ef, size: 0.16, transparent: true, opacity: 0.82, depthWrite: false }))
    this.scene.add(this.snow)
  }

  setMode(mode: WorldMode) {
    this.mode = mode
    this.fisheye.enabled = mode === 'intro'
    this.applyViewDetail()
    this.applyCameraLens()
    this.keys.clear()
    this.joystick.x = 0
    this.joystick.y = 0
    this.zoomJoystick = 0
    this.orbitJoystick = 0
    if (mode === 'roam') this.teleport(WORLD.homeSpawn.x, WORLD.homeSpawn.z, WORLD.homeSpawn.yaw)
    if (this.playerAvatar) this.playerAvatar.visible = mode === 'roam' && this.view !== 'first'
    this.firstPersonPaws.visible = mode === 'roam' && this.view === 'first'
  }

  setMap(map: MapId) {
    this.settings.map = map
    this.buildEnvironment(map)
    this.teleport(0, 19.5, Math.PI)
  }

  setNavigationRoute(points: Array<{ x: number; z: number; completed: boolean }>) {
    this.scene.remove(this.navigationRoute)
    this.disposeObject(this.navigationRoute)
    this.navigationRoute.clear()
    this.navigationPointCount = points.length
    if (points.length === 0) return

    this.navigationRoute.name = 'journey-navigation-route'
    if (points.length > 1) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(point.x, 0.34, point.z)))
      const line = new THREE.Line(geometry, new THREE.LineDashedMaterial({
        color: 0xffe19a, dashSize: 1.35, gapSize: 0.72, transparent: true, opacity: 0.92, depthWrite: false,
      }))
      line.name = 'journey-navigation-line'
      line.computeLineDistances()
      line.renderOrder = 3
      this.navigationRoute.add(line)
    }
    points.forEach((point, index) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.72, 1.02, 32),
        new THREE.MeshBasicMaterial({
          color: point.completed ? 0x77c58a : 0xffd875,
          side: THREE.DoubleSide, transparent: true, opacity: 0.94, depthWrite: false,
        }),
      )
      ring.name = `journey-navigation-stop-${index + 1}`
      ring.rotation.x = -Math.PI / 2
      ring.position.set(point.x, 0.36, point.z)
      ring.renderOrder = 4
      this.navigationRoute.add(ring)
    })
    this.scene.add(this.navigationRoute)
  }

  setQuality(quality: QualityId) {
    this.settings.quality = quality
    this.renderer.setPixelRatio(this.pixelRatio())
    this.renderer.shadowMap.enabled = quality !== 'low'
    this.sunlight.castShadow = quality !== 'low'
    const mirrorResolution = quality === 'high' ? 768 : quality === 'balanced' ? 512 : 256
    this.mirrorSurfaces.forEach((surface) => surface.getRenderTarget().setSize(mirrorResolution, mirrorResolution))
    const shadowSize = quality === 'high' ? 1024 : 512
    if (this.sunlight.shadow.mapSize.x !== shadowSize) {
      this.sunlight.shadow.mapSize.set(shadowSize, shadowSize)
      this.sunlight.shadow.map?.dispose()
      this.sunlight.shadow.map = null
    }
    this.buildEnvironment(this.settings.map)
    this.resize()
  }

  setSensitivity(value: number) { this.settings.sensitivity = value }
  setSpeedMultiplier(value: number) {
    const clamped = Math.min(2, Math.max(0.4, value))
    this.settings.speedMultiplier = clamped
    this.speedMultiplier = clamped
  }
  setReducedMotion(value: boolean) { this.settings.reducedMotion = value }
  setInputEnabled(value: boolean) {
    this.inputEnabled = value
    if (!value) {
      this.movementInputActive = false
      this.keys.clear()
      this.joystick.x = 0
      this.joystick.y = 0
      this.zoomJoystick = 0
      this.orbitJoystick = 0
      this.dragging = false
      this.dragPointer = -1
      this.overviewPointers.clear()
      this.pinchDistance = 0
      this.canvas.classList.remove('is-dragging')
    }
  }

  setSuspended(value: boolean) {
    this.suspended = value
    if (!value) {
      this.lastTime = performance.now()
      this.emitSnapshot()
    }
  }

  setJoystick(x: number, y: number) {
    this.joystick.x = THREE.MathUtils.clamp(x, -1, 1)
    this.joystick.y = THREE.MathUtils.clamp(y, -1, 1)
  }

  setCameraJoystick(x: number, y: number) {
    const nextX = THREE.MathUtils.clamp(x, -1, 1)
    const nextY = THREE.MathUtils.clamp(y, -1, 1)
    const changed = Math.abs(nextX - this.orbitJoystick) > 0.001 || Math.abs(nextY - this.zoomJoystick) > 0.001
    this.orbitJoystick = nextX
    this.zoomJoystick = nextY
    if (Math.abs(nextX) > 0.02) this.manualCameraHold = CAMERA_MANUAL_HOLD
    // Respond on the pointer event too, keeping both axes responsive on slower devices.
    if (changed && (Math.abs(nextX) > 0.001 || Math.abs(nextY) > 0.001)) {
      this.updateCameraInput(0.04)
      this.updateZoom(0.04)
      this.updateCamera(0.04)
      this.emitSnapshot()
    }
  }

  private applyManualYaw(amount: number) {
    this.yaw = Math.atan2(Math.sin(this.yaw + amount), Math.cos(this.yaw + amount))
    // movementYaw is synchronised with yaw at the top of every updateMovement
    // frame, so no need to touch it here — but a quick nudge keeps the gesture
    // feeling immediate instead of waiting one frame.
    this.movementYaw = this.yaw
  }

  lookBy(deltaX: number, deltaY: number) {
    if (!this.inputEnabled || this.mode !== 'roam') return
    this.applyManualYaw(-deltaX * 0.0024 * this.settings.sensitivity)
    this.pitch = THREE.MathUtils.clamp(this.pitch - deltaY * 0.0022 * this.settings.sensitivity, -1.05, 1.05)
    this.manualCameraHold = CAMERA_MANUAL_HOLD
  }

  private currentZoom() {
    return this.view === 'overview' ? this.overviewZoom() : Math.round(this.followZoom)
  }

  private applyCameraLens() {
    const fov = this.mode === 'intro'
      ? 86
      : this.view === 'overview'
        ? 55
        : this.view === 'first'
          ? 74
          : THREE.MathUtils.lerp(FOLLOW_WIDE_FOV, FOLLOW_NARROW_FOV, this.followZoom / 100)
    if (this.camera.fov === fov) return
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  private alignAvatarToCamera() {
    this.camera.getWorldDirection(tempVector)
    tempVector.y = 0
    if (tempVector.lengthSq() < 0.000001) return
    tempVector.normalize()
    this.avatarYaw = Math.atan2(-tempVector.x, -tempVector.z)
    this.movementYaw = this.avatarYaw
    if (this.playerAvatar) this.playerAvatar.rotation.y = this.avatarYaw + Math.PI / 2
  }

  setView(view: ViewMode) {
    if (view === this.view) return
    this.view = view
    this.settings.view = view
    this.applyViewDetail()
    this.zoomJoystick = 0
    this.orbitJoystick = 0
    this.applyCameraLens()
    if (view !== 'overview') this.followView = view
    if (this.playerAvatar) this.playerAvatar.visible = this.mode === 'roam' && view !== 'first'
    this.firstPersonPaws.visible = this.mode === 'roam' && view === 'first'
    this.updateCamera(1)
    if (view === 'third') this.alignAvatarToCamera()
    this.callbacks.onViewChange(view)
    this.emitSnapshot()
  }

  toggleOverview() {
    this.setView(this.view === 'overview' ? this.followView : 'overview')
  }

  toggleFirstPerson() {
    this.setView(this.view === 'first' ? 'third' : 'first')
  }

  zoomBy(direction: number) {
    if (!this.inputEnabled || this.mode !== 'roam' || direction === 0) return
    const amount = Math.sign(direction) * 8
    if (this.view === 'overview') {
      this.overviewDistance = THREE.MathUtils.clamp(this.overviewDistance - amount, OVERVIEW_MIN_DISTANCE, OVERVIEW_MAX_DISTANCE)
    } else {
      this.followZoom = THREE.MathUtils.clamp(this.followZoom + amount, 0, 100)
      this.applyCameraLens()
    }
    this.updateCamera(1)
    this.emitSnapshot()
  }

  zoomOverview(direction: number) {
    if (this.view !== 'overview') return
    this.zoomBy(direction)
  }

  private updateCameraInput(delta: number) {
    if (!this.inputEnabled || this.mode !== 'roam' || delta <= 0) return
    this.manualCameraHold = Math.max(0, this.manualCameraHold - delta)
    if (Math.abs(this.orbitJoystick) < 0.02) return
    this.applyManualYaw(-this.orbitJoystick * delta * ORBIT_DRAG_SPEED * this.settings.sensitivity)
    this.manualCameraHold = CAMERA_MANUAL_HOLD
  }

  private updateZoom(delta: number) {
    if (!this.inputEnabled || this.mode !== 'roam' || Math.abs(this.zoomJoystick) < 0.02 || delta <= 0) return
    const amount = -this.zoomJoystick * delta * ZOOM_DRAG_SPEED
    if (this.view === 'overview') {
      this.overviewDistance = THREE.MathUtils.clamp(this.overviewDistance - amount, OVERVIEW_MIN_DISTANCE, OVERVIEW_MAX_DISTANCE)
    } else {
      this.followZoom = THREE.MathUtils.clamp(this.followZoom + amount, 0, 100)
      this.applyCameraLens()
    }
  }

  private overviewZoom() {
    return Math.round((OVERVIEW_MAX_DISTANCE - this.overviewDistance) / (OVERVIEW_MAX_DISTANCE - OVERVIEW_MIN_DISTANCE) * 100)
  }

  teleport(x: number, z: number, yaw = this.yaw, floorY?: number) {
    this.player.set(x, floorY ?? homeFloorHeight(x, z, floorY ?? 0), z)
    this.yaw = yaw
    this.movementYaw = yaw
    this.movementInputActive = false
    this.avatarYaw = yaw
    this.pitch = -0.04
    this.zoomJoystick = 0
    this.orbitJoystick = 0
    this.manualCameraHold = 0
    this.recoverUpperPlayer()
    this.updateCamera(1)
    // A constrained indoor camera may settle to the side of its requested
    // orbit. Present the avatar's back to the rendered view on arrival.
    this.alignAvatarToCamera()
    this.updateInteraction()
    this.emitSnapshot()
  }

  interact(forceId?: NonNullable<InteractionState['id']>) {
    if (this.mode !== 'roam') return
    const available = this.interaction
    if (forceId) {
      if (!available.some((i) => i.id === forceId)) return
    } else {
      if (!available.length || !available[0].id) return
    }
    const id = forceId ?? available[0].id!
    if (id === 'door') {
      const door = WORLD.doorPosition
      const inside = this.player.z < door.z
      this.teleport(door.x, inside ? door.z + 1.875 : door.z - 1.525, 0)
    } else if (id === 'stairs') {
      const onUpperFloor = this.player.y > WORLD.upperFloorY * 0.7
      if (onUpperFloor) {
        const lower = WORLD.stairsPosition
        this.teleport(lower.x, lower.z, Math.PI, 0.06)
      } else {
        const upper = WORLD.stairsUpperPosition
        this.teleport(upper.x, upper.z, upper.yaw, WORLD.upperFloorY)
      }
    }
    this.callbacks.onInteract(id)
  }

  private bindEvents() {
    window.addEventListener('resize', this.resize)
    window.addEventListener('keydown', this.onKeyDown, { passive: false })
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    this.canvas.addEventListener('pointermove', this.onPointerMove)
    this.canvas.addEventListener('pointerup', this.onPointerUp)
    this.canvas.addEventListener('pointercancel', this.onPointerUp)
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false })
    this.canvas.addEventListener('contextmenu', this.preventContext)
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (!this.inputEnabled || this.mode !== 'roam') return
    const key = event.key.toLowerCase()
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'e', 'g', '+', '=', '-'].includes(key)) event.preventDefault()
    if (key === 'e' && !event.repeat) {
      this.interact()
      return
    }
    if (key === 'g' && !event.repeat) {
      this.toggleOverview()
      return
    }
    if ((key === '+' || key === '=') && !event.repeat) {
      this.zoomBy(1)
      return
    }
    if (key === '-' && !event.repeat) {
      this.zoomBy(-1)
      return
    }
    this.keys.add(key)
  }

  private onKeyUp = (event: KeyboardEvent) => { this.keys.delete(event.key.toLowerCase()) }
  private onBlur = () => {
    this.movementInputActive = false
    this.keys.clear()
    this.joystick.x = 0
    this.joystick.y = 0
    this.zoomJoystick = 0
    this.orbitJoystick = 0
    this.dragging = false
    this.dragPointer = -1
    this.overviewPointers.clear()
    this.pinchDistance = 0
    this.canvas.classList.remove('is-dragging')
  }
  private onVisibilityChange = () => {
    this.onBlur()
    this.lastTime = performance.now()
    this.fpsFrames = 0
    this.fpsTime = 0
  }
  private preventContext = (event: Event) => event.preventDefault()
  private onWheel = (event: WheelEvent) => {
    if (!this.inputEnabled || this.mode !== 'roam') return
    event.preventDefault()
    this.zoomBy(event.deltaY > 0 ? -1 : 1)
  }

  private currentPinchDistance() {
    const points = [...this.overviewPointers.values()]
    if (points.length < 2) return 0
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
  }

  private onPointerDown = (event: PointerEvent) => {
    if (!this.inputEnabled || this.mode !== 'roam' || event.button !== 0) return
    if (this.view === 'overview' && event.pointerType === 'touch') {
      this.overviewPointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.overviewPointers.size >= 2) {
        this.dragging = false
        this.dragPointer = -1
        this.pinchDistance = this.currentPinchDistance()
        this.canvas.classList.remove('is-dragging')
        this.canvas.setPointerCapture(event.pointerId)
        return
      }
    }
    this.dragging = true
    this.dragPointer = event.pointerId
    this.dragX = event.clientX
    this.dragY = event.clientY
    this.canvas.setPointerCapture(event.pointerId)
    this.canvas.classList.add('is-dragging')
  }

  private onPointerMove = (event: PointerEvent) => {
    if (this.view === 'overview' && this.overviewPointers.has(event.pointerId)) {
      this.overviewPointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.overviewPointers.size >= 2) {
        const distance = this.currentPinchDistance()
        if (this.pinchDistance > 0 && distance > 0) {
          const previousDistance = this.overviewDistance
          this.overviewDistance = THREE.MathUtils.clamp(
            this.overviewDistance * this.pinchDistance / distance,
            OVERVIEW_MIN_DISTANCE,
            OVERVIEW_MAX_DISTANCE,
          )
          if (previousDistance !== this.overviewDistance) {
            this.updateCamera(1)
            this.emitSnapshot()
          }
        }
        this.pinchDistance = distance
        return
      }
    }
    if (!this.dragging || event.pointerId !== this.dragPointer) return
    const deltaX = event.clientX - this.dragX
    const deltaY = event.clientY - this.dragY
    this.dragX = event.clientX
    this.dragY = event.clientY
    this.lookBy(deltaX, deltaY)
  }

  private onPointerUp = (event: PointerEvent) => {
    if (this.overviewPointers.delete(event.pointerId)) {
      this.pinchDistance = 0
      if (this.overviewPointers.size === 1) {
        const [pointerId, point] = [...this.overviewPointers.entries()][0]
        this.dragging = true
        this.dragPointer = pointerId
        this.dragX = point.x
        this.dragY = point.y
        this.canvas.classList.add('is-dragging')
        return
      }
    }
    if (event.pointerId !== this.dragPointer) return
    this.dragging = false
    this.dragPointer = -1
    this.canvas.classList.remove('is-dragging')
  }

  private resize = () => {
    const width = Math.max(this.canvas.clientWidth, 1)
    const height = Math.max(this.canvas.clientHeight, 1)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
    this.composer.setSize(width, height)
    this.fisheye.uniforms.aspect.value = width / height
  }

  private animate = (now: number) => {
    if (this.disposed) return
    if (document.hidden) {
      this.lastTime = now
      this.frameId = requestAnimationFrame(this.animate)
      return
    }
    const rawDelta = Math.max((now - this.lastTime) / 1000, 0)
    const delta = Math.min(rawDelta, 0.05)
    this.lastTime = now
    this.elapsed += delta
    this.introTime += delta
    this.fpsFrames += 1
    this.fpsTime += Math.min(rawDelta, 1)
    if (this.fpsTime >= 0.75) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime)
      this.fpsFrames = 0
      this.fpsTime = 0
    }
    this.renderFrame(delta)
    this.frameId = requestAnimationFrame(this.animate)
  }

  private renderFrame(delta: number) {
    if (this.suspended) return
    if (this.mode === 'intro') this.updateIntroCamera()
    else {
      this.updateCameraInput(delta)
      this.updateZoom(delta)
      this.updateMovement(delta)
      const indoor = this.mode === 'roam'
        && this.view !== 'overview'
        && isInsideHome(this.player.x, this.player.z, this.player.y)
      if (indoor !== this.indoorDetail) this.applyViewDetail()
      const mirrorsVisible = this.view !== 'overview' && this.player.y < WORLD.upperFloorY * 0.8
      this.mirrorSurfaces.forEach((surface) => { surface.visible = mirrorsVisible })
      this.updateCamera(delta)
      this.updateInteraction()
    }
    this.updateAmbientAnimation(delta)
    const focusX = this.mode === 'intro' ? this.camera.position.x : this.player.x
    const focusZ = this.mode === 'intro' ? this.camera.position.z : this.player.z
    if (this.mode === 'intro' || this.view === 'third') {
      this.sunlight.position.set(focusX - 32, 48, focusZ + 20)
      this.sunlight.target.position.set(focusX, 0, focusZ)
      this.sunlight.target.updateMatrixWorld()
    }
    if (this.cabinAsset) {
      this.cabinAsset.visible = !this.indoorDetail && Math.hypot(focusX - 14, focusZ + 8) < 38
    }
    this.renderer.info.reset()
    this.composer.render()
    this.snapshotTime += delta
    if (this.snapshotTime > 0.3) this.emitSnapshot()
  }

  private emitSnapshot() {
    if (!this.ready) return
    this.snapshotTime = 0
    this.callbacks.onSnapshot({
      ready: this.ready,
      position: { x: this.player.x, z: this.player.z },
      interaction: this.interaction,
      fps: this.fps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      view: this.view,
      zoom: this.currentZoom(),
      overviewZoom: this.overviewZoom(),
    })
  }

  private updateIntroCamera() {
    const duration = DURATION
    const phase = ((this.introTime % duration) / duration) * Math.PI * 2
    const motion = this.settings.reducedMotion || this.reducedMotionMedia.matches ? 0.22 : 1
    const angle = phase * motion - Math.PI / 2
    this.camera.position.set(Math.sin(angle) * 3.2, 1.95 + Math.sin(angle * 2) * 0.16, 31 + Math.cos(angle) * 23)
    tempVector.set(Math.sin(angle + 0.11) * 3.2, 1.72 + Math.sin(angle * 2) * 0.08, 31 + Math.cos(angle + 0.11) * 23)
    this.camera.lookAt(tempVector)
  }

  private updateMovement(delta: number) {
    if (!this.inputEnabled || delta <= 0) {
      this.moving = false
      return
    }
    let forwardInput = 0
    let rightInput = 0
    if (this.keys.has('w') || this.keys.has('arrowup')) forwardInput += 1
    if (this.keys.has('s') || this.keys.has('arrowdown')) forwardInput -= 1
    if (this.keys.has('d') || this.keys.has('arrowright')) rightInput += 1
    if (this.keys.has('a') || this.keys.has('arrowleft')) rightInput -= 1
    forwardInput += -this.joystick.y
    rightInput += this.joystick.x
    const length = Math.hypot(forwardInput, rightInput)
    const hasDirectionInput = length > 0.08
    // Use the camera that is actually rendered, not the unconstrained orbit
    // yaw. Indoor collision avoidance can swing the boom sideways; resolving
    // input against the old yaw would then move the animal across the screen.
    this.camera.getWorldDirection(tempVector)
    tempVector.y = 0
    if (tempVector.lengthSq() < 0.000001) {
      tempVector.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
    } else {
      tempVector.normalize()
    }
    const forwardX = tempVector.x
    const forwardZ = tempVector.z
    this.movementYaw = Math.atan2(-forwardX, -forwardZ)
    this.movementInputActive = hasDirectionInput
    this.moving = hasDirectionInput
    this.running = this.keys.has('shift') || length > 1.15
    this.recoverUpperPlayer()
    if (!this.moving) return
    forwardInput /= Math.max(length, 1)
    rightInput /= Math.max(length, 1)
    const speed = (this.running ? WORLD.runSpeed : WORLD.walkSpeed) * this.speedMultiplier
    // Camera right is forward × up projected onto the ground plane.
    const rightX = -forwardZ
    const rightZ = forwardX
    const dx = (forwardX * forwardInput + rightX * rightInput) * speed * delta
    const dz = (forwardZ * forwardInput + rightZ * rightInput) * speed * delta
    const targetAvatarYaw = Math.atan2(-dx, -dz)
    const turnDelta = Math.atan2(Math.sin(targetAvatarYaw - this.avatarYaw), Math.cos(targetAvatarYaw - this.avatarYaw))
    const turnSmoothing = 1 - Math.exp(-delta * WORLD.avatarTurnSmoothing)
    const maxTurnStep = WORLD.avatarTurnSpeed * delta
    this.avatarYaw += THREE.MathUtils.clamp(turnDelta * turnSmoothing, -maxTurnStep, maxTurnStep)
    this.avatarYaw = Math.atan2(Math.sin(this.avatarYaw), Math.cos(this.avatarYaw))
    const previousX = this.player.x
    const previousZ = this.player.z
    this.movePlayer(dx, dz)
    this.player.y = homeFloorHeight(this.player.x, this.player.z, this.player.y)
    this.moving = Math.hypot(this.player.x - previousX, this.player.z - previousZ) > 0.0001
    if (this.moving) this.audio.footstep(this.elapsed, this.running)
  }

  private movePlayer(dx: number, dz: number) {
    // Short swept steps prevent tunnelling through thin furniture. Trying the
    // combined move first and then each axis preserves natural wall sliding.
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (PLAYER_RADIUS * 0.45)))
    const stepX = dx / steps
    const stepZ = dz / steps
    for (let step = 0; step < steps; step += 1) {
      const startX = this.player.x
      const startZ = this.player.z
      if (!this.collides(startX + stepX, startZ + stepZ)) {
        this.player.x = startX + stepX
        this.player.z = startZ + stepZ
        continue
      }
      if (Math.abs(stepX) >= Math.abs(stepZ)) {
        if (!this.collides(startX + stepX, startZ)) this.player.x = startX + stepX
        if (!this.collides(this.player.x, startZ + stepZ)) this.player.z = startZ + stepZ
      } else {
        if (!this.collides(startX, startZ + stepZ)) this.player.z = startZ + stepZ
        if (!this.collides(startX + stepX, this.player.z)) this.player.x = startX + stepX
      }
    }
  }

  private rebuildCollisionGrid() {
    this.collisionGrid.clear()
    const cellSize = 8
    const colliders = [...this.houseColliders, ...this.environmentColliders, ...this.assetColliders, ...this.landmarkColliders]
    for (const collider of colliders) {
      if (collider.cameraOnly) continue
      const rotation = collider.rotation ?? 0
      const extentX = Math.abs(Math.cos(rotation)) * collider.halfX + Math.abs(Math.sin(rotation)) * collider.halfZ + PLAYER_RADIUS
      const extentZ = Math.abs(Math.sin(rotation)) * collider.halfX + Math.abs(Math.cos(rotation)) * collider.halfZ + PLAYER_RADIUS
      const minCellX = Math.floor((collider.x - extentX) / cellSize)
      const maxCellX = Math.floor((collider.x + extentX) / cellSize)
      const minCellZ = Math.floor((collider.z - extentZ) / cellSize)
      const maxCellZ = Math.floor((collider.z + extentZ) / cellSize)
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
          const key = `${cellX},${cellZ}`
          const cell = this.collisionGrid.get(key)
          if (cell) cell.push(collider)
          else this.collisionGrid.set(key, [collider])
        }
      }
    }
  }

  private recoverUpperPlayer() {
    if (!this.collides(this.player.x, this.player.z)) return
    const originX = this.player.x
    const originY = this.player.y
    const originZ = this.player.z
    // A map switch, floor transition or furniture adjustment can leave the
    // avatar inside a solid. Find the nearest safe point on the same level so
    // every later move starts outside the collider instead of staying trapped.
    for (let ring = 1; ring <= 32; ring += 1) {
      const radius = ring * 0.1
      for (let index = 0; index < 24; index += 1) {
        const angle = index / 24 * Math.PI * 2
        const x = originX + Math.cos(angle) * radius
        const z = originZ + Math.sin(angle) * radius
        const floorY = homeFloorHeight(x, z, originY)
        if (Math.abs(floorY - originY) > 0.65 || this.collides(x, z)) continue
        this.player.set(x, floorY, z)
        this.collisionRecoveryCount += 1
        return
      }
    }
  }

  private circleHitsCollider(x: number, z: number, collider: Collider) {
    if (collider.cameraOnly) return false
    const minY = collider.minY ?? 0
    const maxY = collider.maxY ?? 100
    // Skip colliders whose height band does not overlap the player's body.
    if (maxY < this.player.y + 0.04 || minY > this.player.y + WORLD.playerHeight) return false
    // Low furniture (height ≤ 0.40 from floor), such as cushions, footstools
    // and low shelves, acts as a step platform — do not block horizontal
    // movement. The player snaps up onto it via homeFloorHeight on the next
    // frame, creating the "walk / jump onto furniture" feel.
    const bandHeight = maxY - minY
    const playerFloor = Math.max(0, this.player.y - 0.04)
    if (bandHeight <= 0.4 && maxY > playerFloor && maxY - playerFloor <= 0.45) return false
    const dx = x - collider.x
    const dz = z - collider.z
    const rotation = collider.rotation ?? 0
    const cos = Math.cos(rotation)
    const sin = Math.sin(rotation)
    const localX = cos * dx - sin * dz
    const localZ = sin * dx + cos * dz
    if (collider.shape === 'ellipse') {
      const radiusX = collider.halfX + PLAYER_RADIUS
      const radiusZ = collider.halfZ + PLAYER_RADIUS
      return (localX * localX) / (radiusX * radiusX) + (localZ * localZ) / (radiusZ * radiusZ) < 1
    }
    const closestX = THREE.MathUtils.clamp(localX, -collider.halfX, collider.halfX)
    const closestZ = THREE.MathUtils.clamp(localZ, -collider.halfZ, collider.halfZ)
    const offsetX = localX - closestX
    const offsetZ = localZ - closestZ
    return offsetX * offsetX + offsetZ * offsetZ < PLAYER_RADIUS * PLAYER_RADIUS
  }

  private collides(x: number, z: number) {
    this.collisionCandidateCount = 0
    if (Math.abs(x) > WORLD.bounds) return true
    if (z > WORLD.bounds || z < -WORLD.bounds) return true
    if (insideLakeWater(this.settings.map, x, z, PLAYER_RADIUS + 0.18)) return true
    const key = `${Math.floor(x / 8)},${Math.floor(z / 8)}`
    const candidates = this.collisionGrid.get(key) ?? []
    this.collisionCandidateCount = candidates.length
    for (const collider of candidates) if (this.circleHitsCollider(x, z, collider)) return true
    return false
  }

  private cameraRayDistance(collider: Collider, maxDistance: number) {
    const dx = cameraTarget.x - collider.x
    const dz = cameraTarget.z - collider.z
    const rotation = collider.rotation ?? 0
    const cos = Math.cos(rotation)
    const sin = Math.sin(rotation)
    cameraLocalOrigin.set(
      cos * dx - sin * dz,
      cameraTarget.y,
      sin * dx + cos * dz,
    )
    cameraLocalDirection.set(
      cos * cameraDirection.x - sin * cameraDirection.z,
      cameraDirection.y,
      sin * cameraDirection.x + cos * cameraDirection.z,
    )
    const halfX = (collider.cameraHalfX ?? collider.halfX) + CAMERA_PADDING
    const halfZ = (collider.cameraHalfZ ?? collider.halfZ) + CAMERA_PADDING
    const minY = (collider.cameraMinY ?? collider.minY ?? 0) - CAMERA_PADDING
    const maxY = (collider.maxY ?? 100) + CAMERA_PADDING
    // The avatar can legitimately stand inside the camera's padded envelope while
    // remaining outside the visible wall. Do not confuse that padded target with
    // a camera embedded in solid geometry and collapse the boom to the avatar.
    const originInsideCameraHeight = cameraLocalOrigin.y > minY && cameraLocalOrigin.y < maxY
    const originInsideCameraFootprint = collider.shape === 'ellipse'
      ? (cameraLocalOrigin.x * cameraLocalOrigin.x) / (halfX * halfX)
      + (cameraLocalOrigin.z * cameraLocalOrigin.z) / (halfZ * halfZ) < 1
      : Math.abs(cameraLocalOrigin.x) < halfX && Math.abs(cameraLocalOrigin.z) < halfZ
    if (originInsideCameraHeight && originInsideCameraFootprint) {
      const solidMinY = collider.cameraMinY ?? collider.minY ?? 0
      const solidMaxY = collider.maxY ?? 100
      const originInsideSolid = cameraLocalOrigin.y > solidMinY && cameraLocalOrigin.y < solidMaxY
        && (collider.shape === 'ellipse'
          ? (cameraLocalOrigin.x * cameraLocalOrigin.x) / (collider.halfX * collider.halfX)
          + (cameraLocalOrigin.z * cameraLocalOrigin.z) / (collider.halfZ * collider.halfZ) < 1
          : Math.abs(cameraLocalOrigin.x) < collider.halfX && Math.abs(cameraLocalOrigin.z) < collider.halfZ)
      if (!originInsideSolid) return Infinity
    }
    if (collider.shape === 'ellipse') {
      let yNear = 0
      let yFar = maxDistance
      if (Math.abs(cameraLocalDirection.y) < 0.000001) {
        if (cameraLocalOrigin.y < minY || cameraLocalOrigin.y > maxY) return Infinity
      } else {
        let tY1 = (minY - cameraLocalOrigin.y) / cameraLocalDirection.y
        let tY2 = (maxY - cameraLocalOrigin.y) / cameraLocalDirection.y
        if (tY1 > tY2) { const swap = tY1; tY1 = tY2; tY2 = swap }
        yNear = Math.max(yNear, tY1)
        yFar = Math.min(yFar, tY2)
      }
      const radiusXSq = halfX * halfX
      const radiusZSq = halfZ * halfZ
      const a = (cameraLocalDirection.x * cameraLocalDirection.x) / radiusXSq
        + (cameraLocalDirection.z * cameraLocalDirection.z) / radiusZSq
      const b = 2 * ((cameraLocalOrigin.x * cameraLocalDirection.x) / radiusXSq
        + (cameraLocalOrigin.z * cameraLocalDirection.z) / radiusZSq)
      const c = (cameraLocalOrigin.x * cameraLocalOrigin.x) / radiusXSq
        + (cameraLocalOrigin.z * cameraLocalOrigin.z) / radiusZSq - 1
      let radialNear = 0
      let radialFar = maxDistance
      if (a < 0.000001) {
        if (c > 0) return Infinity
      } else {
        const discriminant = b * b - 4 * a * c
        if (discriminant < 0) return Infinity
        const root = Math.sqrt(discriminant)
        radialNear = (-b - root) / (2 * a)
        radialFar = (-b + root) / (2 * a)
      }
      const near = Math.max(yNear, radialNear, 0)
      const far = Math.min(yFar, radialFar, maxDistance)
      return near <= far ? near : Infinity
    }
    let near = 0
    let far = maxDistance
    let t1 = 0
    let t2 = 0

    if (Math.abs(cameraLocalDirection.x) < 0.000001) {
      if (cameraLocalOrigin.x < -halfX || cameraLocalOrigin.x > halfX) return Infinity
    } else {
      t1 = (-halfX - cameraLocalOrigin.x) / cameraLocalDirection.x
      t2 = (halfX - cameraLocalOrigin.x) / cameraLocalDirection.x
      if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap }
      near = Math.max(near, t1)
      far = Math.min(far, t2)
      if (near > far) return Infinity
    }
    if (Math.abs(cameraLocalDirection.y) < 0.000001) {
      if (cameraLocalOrigin.y < minY || cameraLocalOrigin.y > maxY) return Infinity
    } else {
      t1 = (minY - cameraLocalOrigin.y) / cameraLocalDirection.y
      t2 = (maxY - cameraLocalOrigin.y) / cameraLocalDirection.y
      if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap }
      near = Math.max(near, t1)
      far = Math.min(far, t2)
      if (near > far) return Infinity
    }
    if (Math.abs(cameraLocalDirection.z) < 0.000001) {
      if (cameraLocalOrigin.z < -halfZ || cameraLocalOrigin.z > halfZ) return Infinity
    } else {
      t1 = (-halfZ - cameraLocalOrigin.z) / cameraLocalDirection.z
      t2 = (halfZ - cameraLocalOrigin.z) / cameraLocalDirection.z
      if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap }
      near = Math.max(near, t1)
      far = Math.min(far, t2)
      if (near > far) return Infinity
    }
    return near <= maxDistance && far >= 0 ? Math.max(0, near) : Infinity
  }

  private constrainCameraRay(target: THREE.Vector3, desired: THREE.Vector3, output: THREE.Vector3) {
    cameraTarget.copy(target)
    cameraDirection.copy(desired).sub(cameraTarget)
    const distance = cameraDirection.length()
    if (distance < 0.0001) {
      output.copy(cameraTarget)
      return
    }
    cameraDirection.multiplyScalar(1 / distance)
    let nearest = distance
    for (const collider of this.houseColliders) nearest = Math.min(nearest, this.cameraRayDistance(collider, distance))
    for (const collider of this.environmentColliders) nearest = Math.min(nearest, this.cameraRayDistance(collider, distance))
    for (const collider of this.assetColliders) nearest = Math.min(nearest, this.cameraRayDistance(collider, distance))
    for (const collider of this.landmarkColliders) nearest = Math.min(nearest, this.cameraRayDistance(collider, distance))
    const allowed = nearest < distance ? Math.max(0, nearest - CAMERA_PADDING) : distance
    output.copy(cameraTarget).addScaledVector(cameraDirection, allowed)
  }

  private constrainCamera(target: THREE.Vector3, desired: THREE.Vector3, output: THREE.Vector3, insideHome = false) {
    this.constrainCameraRay(target, desired, output)
    if (this.view !== 'third') return
    const baseDistance = output.distanceTo(target)
    const baseStaysInside = !insideHome || isInsideHome(output.x, output.z, this.player.y)
    if (baseDistance >= 3.35 && baseStaysInside && this.cameraPositionIsClear(output)) return

    // Prefer a clear side boom over a steep overhead shot or a close-up of the avatar.
    // Indoor candidates must remain inside the same floor: changing sides must
    // never put the camera beyond an exterior wall or the closed front door.
    const offsetX = desired.x - target.x
    const offsetZ = desired.z - target.z
    const horizontalDistance = Math.hypot(offsetX, offsetZ)
    if (horizontalDistance < 0.001) return
    const baseAngle = Math.atan2(offsetX, offsetZ)
    const currentAngle = Math.atan2(this.camera.position.x - target.x, this.camera.position.z - target.z)
    let bestScore = -Infinity
    let found = false
    for (const angleOffset of [0, 0.5, -0.5, 1, -1, 1.57, -1.57, Math.PI]) {
      const angle = baseAngle + angleOffset
      for (const lift of [0, 0.9, 1.8]) {
        cameraCandidate.set(
          target.x + Math.sin(angle) * horizontalDistance,
          desired.y + lift,
          target.z + Math.cos(angle) * horizontalDistance,
        )
        this.constrainCameraRay(target, cameraCandidate, cameraCandidateResult)
        const candidateDistance = cameraCandidateResult.distanceTo(target)
        const candidateStaysInside = !insideHome || isInsideHome(cameraCandidateResult.x, cameraCandidateResult.z, this.player.y)
        if (candidateDistance < 2.65 || !candidateStaysInside || !this.cameraPositionIsClear(cameraCandidateResult)) continue
        const candidateHorizontal = Math.hypot(cameraCandidateResult.x - target.x, cameraCandidateResult.z - target.z)
        const elevation = Math.atan2(cameraCandidateResult.y - target.y, Math.max(candidateHorizontal, 0.001))
        const elevationPenalty = Math.max(0, elevation - 0.34) * 1.8
        const continuityDelta = Math.atan2(Math.sin(angle - currentAngle), Math.cos(angle - currentAngle))
        // Capping distance avoids choosing a far but awkward angle; continuity prevents side-to-side jumps.
        const score = Math.min(candidateDistance, 4.8) - Math.abs(angleOffset) * 0.85 - lift * 0.35 - elevationPenalty - Math.abs(continuityDelta) * 0.22
        if (score > bestScore) {
          bestScore = score
          cameraBestCandidate.copy(cameraCandidateResult)
          found = true
        }
      }
    }
    if (found) output.copy(cameraBestCandidate)
    // Never collapse the boom into the avatar. A high, short boom keeps the
    // whole character visible in tight corners where no side candidate fits.
    const outputOutside = insideHome && !isInsideHome(output.x, output.z, this.player.y)
    if (insideHome && (outputOutside || output.distanceTo(target) < 2)) {
      cameraCandidate.set(target.x, target.y + 2.8, target.z)
      this.constrainCameraRay(target, cameraCandidate, cameraCandidateResult)
      if (cameraCandidateResult.distanceTo(target) >= 1.6 && this.cameraPositionIsClear(cameraCandidateResult)) {
        output.copy(cameraCandidateResult)
      }
    }
  }

  private pointHitsCameraCollider(point: THREE.Vector3, collider: Collider) {
    const dx = point.x - collider.x
    const dz = point.z - collider.z
    const rotation = collider.rotation ?? 0
    const cos = Math.cos(rotation)
    const sin = Math.sin(rotation)
    const localX = cos * dx - sin * dz
    const localZ = sin * dx + cos * dz
    const minY = (collider.cameraMinY ?? collider.minY ?? 0) - CAMERA_PADDING
    const maxY = (collider.maxY ?? 100) + CAMERA_PADDING
    const halfX = (collider.cameraHalfX ?? collider.halfX) + CAMERA_PADDING
    const halfZ = (collider.cameraHalfZ ?? collider.halfZ) + CAMERA_PADDING
    if (collider.shape === 'ellipse') {
      return (localX * localX) / (halfX * halfX) + (localZ * localZ) / (halfZ * halfZ) < 1
        && point.y > minY
        && point.y < maxY
    }
    return localX > -halfX
      && localX < halfX
      && localZ > -halfZ
      && localZ < halfZ
      && point.y > minY
      && point.y < maxY
  }

  private cameraPositionIsClear(point: THREE.Vector3) {
    for (const collider of this.houseColliders) if (this.pointHitsCameraCollider(point, collider)) return false
    for (const collider of this.environmentColliders) if (this.pointHitsCameraCollider(point, collider)) return false
    for (const collider of this.assetColliders) if (this.pointHitsCameraCollider(point, collider)) return false
    for (const collider of this.landmarkColliders) if (this.pointHitsCameraCollider(point, collider)) return false
    return true
  }

  private updateCamera(delta: number) {
    if (this.playerAvatar) {
      this.playerAvatar.position.copy(this.player)
      this.playerAvatar.rotation.y = this.avatarYaw + Math.PI / 2
    }
    CAMERA_PADDING = 0.08
    if (this.view === 'first') {
      tempVectorB.set(this.player.x, this.player.y + 1.48, this.player.z)
      const lookDistance = 3
      tempVector.set(
        tempVectorB.x - Math.sin(this.yaw) * Math.cos(this.pitch) * lookDistance,
        tempVectorB.y + Math.sin(this.pitch) * lookDistance,
        tempVectorB.z - Math.cos(this.yaw) * Math.cos(this.pitch) * lookDistance,
      )
      const smoothing = delta >= 1 ? 1 : 1 - Math.exp(-delta * 20)
      this.camera.position.lerp(tempVectorB, smoothing)
      this.camera.lookAt(tempVector)
    } else if (this.view === 'third') {
      const insideHome = isInsideHome(this.player.x, this.player.z, this.player.y)
      CAMERA_PADDING = insideHome ? 0.16 : 0.08
      const distance = insideHome ? 4.1 : 4.8
      tempVectorB.set(this.player.x, this.player.y + 1.08, this.player.z)
      const elevation = THREE.MathUtils.clamp(0.055 - this.pitch * 0.34, -0.08, 0.72)
      const horizontalDistance = Math.cos(elevation) * distance
      tempVector.set(
        this.player.x + Math.sin(this.yaw) * horizontalDistance,
        this.player.y + 1.02 + Math.sin(elevation) * distance,
        this.player.z + Math.cos(this.yaw) * horizontalDistance,
      )
      this.constrainCamera(tempVectorB, tempVector, tempVectorC, insideHome)
      const smoothing = delta >= 1 ? 1 : 1 - Math.exp(-delta * 12)
      tempVectorD.copy(this.camera.position).lerp(tempVectorC, smoothing)
      // Clamp collisions, floor transitions and any interpolated close-up. If
      // the clamp still gets too close, use the already validated safe target.
      const smoothedOutside = insideHome && !isInsideHome(tempVectorD.x, tempVectorD.z, this.player.y)
      const smoothedTooClose = insideHome && tempVectorD.distanceTo(tempVectorB) < 1.6
      if (smoothedOutside || smoothedTooClose || !this.cameraPositionIsClear(tempVectorD)) {
        this.constrainCameraRay(tempVectorB, tempVectorD, this.camera.position)
        const unsafeIndoorPosition = insideHome && (!isInsideHome(this.camera.position.x, this.camera.position.z, this.player.y)
          || this.camera.position.distanceTo(tempVectorB) < 1.6 || !this.cameraPositionIsClear(this.camera.position))
        if (unsafeIndoorPosition) this.camera.position.copy(tempVectorC)
      } else {
        this.camera.position.copy(tempVectorD)
      }
      this.camera.lookAt(tempVectorB)
    } else {
      const elevation = THREE.MathUtils.clamp(0.92 - this.pitch * 0.25, 0.62, 1.15)
      const horizontalDistance = Math.cos(elevation) * this.overviewDistance
      tempVectorB.set(this.player.x, this.player.y + 0.9, this.player.z)
      tempVector.set(
        this.player.x + Math.sin(this.yaw) * horizontalDistance,
        tempVectorB.y + Math.sin(elevation) * this.overviewDistance,
        this.player.z + Math.cos(this.yaw) * horizontalDistance,
      )
      // Overview is an aerial view, including when entered from the stairwell.
      // Interior boom constraints would otherwise collapse it into the avatar.
      const smoothing = delta >= 1 ? 1 : 1 - Math.exp(-delta * 5)
      tempVectorD.copy(this.camera.position).lerp(tempVector, smoothing)
      this.camera.position.copy(tempVectorD)
      this.camera.lookAt(tempVectorB)
    }
    if (this.playerAvatar) this.playerAvatar.visible = this.mode === 'roam' && this.view !== 'first'
    this.firstPersonPaws.visible = this.mode === 'roam' && this.view === 'first'
    this.firstPersonPaws.position.y = this.moving ? Math.sin(this.walkPhase * 2) * 0.012 : 0
  }

  private updateInteraction() {
    const all: InteractionState[] = []
    const seen = new Set<InteractionState['id']>()
    const check = (id: NonNullable<InteractionState['id']>, point: THREE.Vector3, label: string, maxDistance: number) => {
      const distance = Math.hypot(this.player.x - point.x, this.player.z - point.z)
      const sameLevel = Math.abs(this.player.y - point.y) < 1.2
      if (sameLevel && distance < maxDistance) {
        // When two markers share the same id (stairs has one on each floor),
        // keep only the closest one so the label matches the player's floor.
        if (seen.has(id)) {
          const existing = all.find((a) => a.id === id)!
          if (distance < existing.distance) {
            existing.label = label
            existing.distance = distance
          }
          return
        }
        seen.add(id)
        all.push({ id, label, distance })
      }
    }
    check('travel', INTERACTION_POINTS.travel, '打开行程规划中心', 1.75)
    check('favorites', INTERACTION_POINTS.favorites, '打开展示柜，查看我的收藏', 1.75)
    check('calendar', INTERACTION_POINTS.calendar, '查看日历日程', 1.55)
    check('weather', INTERACTION_POINTS.weather, '在窗边查询目的地天气', 1.55)
    check('mirror', INTERACTION_POINTS.mirror, '照照镜子，换个形象', 2.25)
    check('globe', INTERACTION_POINTS.globe, '转动地球仪，前往新世界', 2.35)
    check('door', INTERACTION_POINTS.door, this.player.z < WORLD.doorPosition.z ? '出门选择城市，开始漫游' : '回到我的小家', 2.0625)
    check('plaza', INTERACTION_POINTS.plaza, '看看中央广场的地图', 2.0)
    check('stairs', new THREE.Vector3(WORLD.stairsPosition.x, 0, WORLD.stairsPosition.z), '上楼看看我的小房间', 1.9)
    check('stairs', new THREE.Vector3(WORLD.stairsUpperPosition.x, WORLD.upperFloorY, WORLD.stairsUpperPosition.z), '从这里下楼', 1.9)
    all.sort((a, b) => a.distance - b.distance)
    this.interaction = all
  }

  private updatePlayerAnimation(delta: number, motion: number) {
    if (!this.playerAvatar) return
    const blendSmoothing = delta >= 1 ? 1 : 1 - Math.exp(-delta * 10)
    this.walkBlend += ((this.moving ? 1 : 0) - this.walkBlend) * blendSmoothing
    if (this.moving) this.walkPhase += delta * (this.running ? WORLD.runGaitSpeed : WORLD.walkGaitSpeed) * Math.max(motion, 0.15)
    if (this.avatarWalkUniforms) {
      this.avatarWalkUniforms.uTime.value = this.elapsed
      this.avatarWalkUniforms.uWalkPhase.value = this.walkPhase
      this.avatarWalkUniforms.uWalkBlend.value = this.walkBlend * motion
      this.avatarWalkUniforms.uLongEars.value = this.settings.avatar === 'bunny' ? motion : 0
    }
    const walkMotion = this.walkBlend * motion
    const idleMotion = (1 - this.walkBlend) * motion
    this.playerAvatar.position.y = this.player.y + Math.abs(Math.sin(this.walkPhase)) * 0.018 * walkMotion
      + Math.sin(this.elapsed * 1.8) * 0.008 * idleMotion
    this.playerAvatar.rotation.x = -0.012 * walkMotion
    this.playerAvatar.rotation.z = Math.sin(this.walkPhase) * 0.008 * walkMotion
    const baseScale = this.playerAvatar.userData.baseScale as number
    const breath = Math.sin(this.elapsed * 2.1) * 0.0025 * idleMotion
    this.playerAvatar.scale.set(baseScale * (1 - breath * 0.25), baseScale * (1 + breath), baseScale * (1 - breath * 0.25))
  }

  private updateAmbientAnimation(delta: number) {
    const motion = this.settings.reducedMotion || this.reducedMotionMedia.matches ? 0.15 : 1
    const globeSphere = this.globe.getObjectByName('globe-sphere')
    if (globeSphere) globeSphere.rotation.y += delta * 0.18 * motion
    this.cloudGroup.rotation.y += delta * 0.0018 * motion
    this.npcs.forEach((npc) => {
      npc.position.y = npc.userData.baseY + Math.sin(this.elapsed * 1.7 + npc.userData.phase) * 0.025 * motion
    })
    this.updatePlayerAnimation(delta, motion)
    const generatedFountainWater = this.generatedFountain?.getObjectByName('fountain-water')
    const fountainMaterials = generatedFountainWater?.userData.waterMaterials as THREE.ShaderMaterial[] | undefined
    fountainMaterials?.forEach((waterMaterial) => {
      waterMaterial.uniforms.uTime.value = this.elapsed
      waterMaterial.uniforms.uMotion.value = motion
    })
    this.environment?.animated.forEach((object, index) => {
      if (object.name === 'fountain-water') {
        object.scale.y = 0.94 + Math.sin(this.elapsed * 3 + index) * 0.06 * motion
      } else if (object.name === 'lake') {
        object.position.y = (object.userData.baseY as number) + Math.sin(this.elapsed * 0.7) * 0.012 * motion
        const waterMaterial = object instanceof THREE.Mesh && !Array.isArray(object.material) ? object.material : null
        if (waterMaterial instanceof THREE.ShaderMaterial) {
          waterMaterial.uniforms.uTime.value = this.elapsed
          waterMaterial.uniforms.uMotion.value = motion
        }
      }
    })
    if (this.snow) {
      const positions = this.snow.geometry.attributes.position as THREE.BufferAttribute
      for (let index = 0; index < positions.count; index += 1) {
        let y = positions.getY(index) - delta * (0.65 + (index % 7) * 0.08) * motion
        if (y < 0) y = 24
        positions.setY(index, y)
      }
      positions.needsUpdate = true
    }
  }

  private disposeObject(root: THREE.Object3D) {
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    root.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
        geometries.add(object.geometry)
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
        objectMaterials.forEach((item) => materials.add(item))
      }
    })
    geometries.forEach((geometry) => geometry.dispose())
    materials.forEach((item) => item.dispose())
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.frameId)
    window.removeEventListener('resize', this.resize)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.canvas.removeEventListener('wheel', this.onWheel)
    this.canvas.removeEventListener('contextmenu', this.preventContext)
    this.libraryRoots.forEach((root) => { void root.dispose?.() })
    this.cityLandmarkPrototypes.forEach((root) => this.disposeObject(root))
    this.landmarkPrototypes.forEach((root) => this.disposeObject(root))
    this.naturePrototypes.forEach((root) => this.disposeObject(root))
    this.scene.environment?.dispose()
    this.mirrorSurfaces.forEach((surface) => surface.dispose())
    this.disposeObject(this.scene)
    this.composer.dispose()
    this.renderer.dispose()
    const probeWindow = window as ProbeWindow
    probeWindow.__SCENE_READY__ = false
    probeWindow.__GAME_READY__ = false
  }
}

function boxBase() {
  const base = mesh(new THREE.CylinderGeometry(0.52, 0.62, 0.12, 24), material(0x806148), [0, 0.06, 0])
  return base
}
