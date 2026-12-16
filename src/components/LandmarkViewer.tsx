import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, ChevronRight, LoaderCircle, Moon, MousePointer2, Pause, Play, RotateCcw, Sun, Sunset, X, ZoomIn, ZoomOut } from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type LightingId = 'day' | 'sunset' | 'night'
type ViewId = 'front' | 'side' | 'back' | 'top'

export interface LandmarkViewerTarget {
  id: string
  name: string
  detail: string
  modelUrl: string
}

interface ViewerController {
  setLighting: (id: LightingId) => void
  setAutoRotate: (value: boolean) => void
  setView: (id: ViewId) => void
  zoom: (direction: number) => void
  reset: () => void
}

const lightOptions: Array<{ id: LightingId; label: string; icon: typeof Sun }> = [
  { id: 'day', label: '日间', icon: Sun },
  { id: 'sunset', label: '夕照', icon: Sunset },
  { id: 'night', label: '夜色', icon: Moon },
]

const viewOptions: Array<{ id: ViewId; label: string }> = [
  { id: 'front', label: '正面' },
  { id: 'side', label: '侧面' },
  { id: 'back', label: '背面' },
  { id: 'top', label: '俯视' },
]

export default function LandmarkViewer({ target, reducedMotion, onClose }: {
  target: LandmarkViewerTarget
  reducedMotion: boolean
  onClose: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const controllerRef = useRef<ViewerController | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [lighting, setLighting] = useState<LightingId>('day')
  const [autoRotate, setAutoRotate] = useState(!reducedMotion)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    controllerRef.current?.setLighting(lighting)
  }, [lighting])

  useEffect(() => {
    controllerRef.current?.setAutoRotate(autoRotate)
  }, [autoRotate])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let frameId = 0
    let model: THREE.Group | null = null
    setReady(false)
    setError('')
    setLighting('day')
    setAutoRotate(!reducedMotion)

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.setClearColor(0x000000, 0)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 1000)
    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.065
    controls.enablePan = false
    controls.rotateSpeed = 0.72
    controls.zoomSpeed = 0.8
    controls.minPolarAngle = 0.04
    controls.maxPolarAngle = Math.PI - 0.04
    controls.autoRotateSpeed = 0.65

    const environment = new RoomEnvironment()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const environmentMap = pmrem.fromScene(environment, 0.04).texture
    scene.environment = environmentMap
    scene.environmentIntensity = 0.55
    environment.dispose()
    pmrem.dispose()

    const hemisphere = new THREE.HemisphereLight()
    const keyLight = new THREE.DirectionalLight()
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.normalBias = 0.035
    const fillLight = new THREE.DirectionalLight()
    const rimLight = new THREE.DirectionalLight()
    scene.add(hemisphere, keyLight, keyLight.target, fillLight, rimLight)

    const groundMaterial = new THREE.MeshStandardMaterial({ color: 0xb9c5ae, roughness: 0.96, metalness: 0 })
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 96), groundMaterial)
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)

    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xf3dfae, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 96), ringMaterial)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.012
    scene.add(ring)

    let frameDistance = 10
    const targetPoint = new THREE.Vector3()
    const offset = new THREE.Vector3()

    const applyLighting = (id: LightingId) => {
      if (id === 'sunset') {
        hemisphere.color.set(0xf4c9aa)
        hemisphere.groundColor.set(0x786f68)
        hemisphere.intensity = 1.55
        keyLight.color.set(0xffad68)
        keyLight.intensity = 4.1
        keyLight.position.set(-8, 5, 5)
        fillLight.color.set(0x9badd1)
        fillLight.intensity = 0.85
        rimLight.color.set(0xffd49a)
        rimLight.intensity = 2.1
        groundMaterial.color.set(0xa89a85)
        ringMaterial.color.set(0xf1ba78)
        scene.environmentIntensity = 0.38
        renderer.toneMappingExposure = 1.02
      } else if (id === 'night') {
        hemisphere.color.set(0x7288b7)
        hemisphere.groundColor.set(0x263b3c)
        hemisphere.intensity = 0.85
        keyLight.color.set(0x9eb9e8)
        keyLight.intensity = 1.65
        keyLight.position.set(-5, 9, 4)
        fillLight.color.set(0x6c83bb)
        fillLight.intensity = 1.1
        rimLight.color.set(0xffc477)
        rimLight.intensity = 3.2
        groundMaterial.color.set(0x334a4b)
        ringMaterial.color.set(0xe8b96f)
        scene.environmentIntensity = 0.2
        renderer.toneMappingExposure = 0.88
      } else {
        hemisphere.color.set(0xe4f1f3)
        hemisphere.groundColor.set(0x899778)
        hemisphere.intensity = 2.15
        keyLight.color.set(0xffedcf)
        keyLight.intensity = 3.35
        keyLight.position.set(-7, 11, 7)
        fillLight.color.set(0xc3dce5)
        fillLight.intensity = 1.15
        rimLight.color.set(0xf8e4b8)
        rimLight.intensity = 1.25
        groundMaterial.color.set(0xb9c5ae)
        ringMaterial.color.set(0xf3dfae)
        scene.environmentIntensity = 0.55
        renderer.toneMappingExposure = 1.05
      }
      fillLight.position.set(7, 5, -4)
      rimLight.position.set(2, 7, -8)
    }

    const setView = (id: ViewId) => {
      const spherical = new THREE.Spherical(frameDistance, Math.PI / 2.65, 0)
      if (id === 'side') spherical.theta = Math.PI / 2
      if (id === 'back') spherical.theta = Math.PI
      if (id === 'top') spherical.phi = 0.12
      camera.position.copy(targetPoint).add(new THREE.Vector3().setFromSpherical(spherical))
      controls.target.copy(targetPoint)
      controls.update()
      setAutoRotate(false)
    }

    const zoom = (direction: number) => {
      offset.copy(camera.position).sub(controls.target)
      const nextDistance = THREE.MathUtils.clamp(offset.length() * (direction > 0 ? 0.82 : 1.22), controls.minDistance, controls.maxDistance)
      offset.setLength(nextDistance)
      camera.position.copy(controls.target).add(offset)
      controls.update()
    }

    const reset = () => {
      setView('front')
      setAutoRotate(!reducedMotion)
    }

    controls.minDistance = 2
    controls.maxDistance = 40
    controllerRef.current = { setLighting: applyLighting, setAutoRotate: (value) => { controls.autoRotate = value }, setView, zoom, reset }
    applyLighting('day')
    controls.autoRotate = !reducedMotion

    const stopAutoRotate = () => setAutoRotate(false)
    controls.addEventListener('start', stopAutoRotate)

    const resize = () => {
      const width = Math.max(canvas.clientWidth, 1)
      const height = Math.max(canvas.clientHeight, 1)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)
    resize()

    const onCanvasKeyDown = (event: KeyboardEvent) => {
      if (!ready && !model) return
      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        zoom(1)
      } else if (event.key === '-') {
        event.preventDefault()
        zoom(-1)
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        offset.copy(camera.position).sub(controls.target)
        const spherical = new THREE.Spherical().setFromVector3(offset)
        spherical.theta += event.key === 'ArrowLeft' ? -0.16 : 0.16
        camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical))
        controls.update()
        setAutoRotate(false)
      }
    }
    canvas.addEventListener('keydown', onCanvasKeyDown)

    const loader = new GLTFLoader()
    loader.loadAsync(target.modelUrl).then((gltf) => {
      if (cancelled) {
        gltf.scene.traverse((object) => {
          if (object instanceof THREE.Mesh) object.geometry.dispose()
        })
        return
      }
      model = gltf.scene
      model.rotation.y = Math.PI
      model.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = true
          object.receiveShadow = true
        }
      })
      model.updateMatrixWorld(true)
      const initialBounds = new THREE.Box3().setFromObject(model)
      const initialCenter = initialBounds.getCenter(new THREE.Vector3())
      model.position.sub(new THREE.Vector3(initialCenter.x, initialBounds.min.y, initialCenter.z))
      model.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(model)
      const size = bounds.getSize(new THREE.Vector3())
      const horizontalSize = Math.max(size.x, size.z, 0.1)
      const verticalSize = Math.max(size.y, 0.1)
      const radius = Math.max(horizontalSize * 0.62, verticalSize * 0.58, 1)
      ground.scale.setScalar(radius * 1.18)
      ring.scale.setScalar(radius * 1.18)
      targetPoint.set(0, verticalSize * 0.46, 0)
      const verticalFov = THREE.MathUtils.degToRad(camera.fov)
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect)
      const fitVertical = verticalSize / (2 * Math.tan(verticalFov / 2))
      const fitHorizontal = horizontalSize / (2 * Math.tan(horizontalFov / 2))
      const framePadding = camera.aspect > 1 ? 2.1 : 1.32
      frameDistance = Math.max(fitVertical, fitHorizontal) * framePadding
      controls.minDistance = Math.max(frameDistance * 0.42, 0.2)
      controls.maxDistance = frameDistance * 2.5
      camera.near = Math.max(frameDistance / 500, 0.02)
      camera.far = frameDistance * 20
      camera.updateProjectionMatrix()
      keyLight.shadow.camera.left = -radius * 1.5
      keyLight.shadow.camera.right = radius * 1.5
      keyLight.shadow.camera.top = radius * 1.5
      keyLight.shadow.camera.bottom = -radius * 1.5
      keyLight.shadow.camera.far = radius * 8
      keyLight.shadow.camera.updateProjectionMatrix()
      scene.add(model)
      setView('front')
      setAutoRotate(!reducedMotion)
      setReady(true)
    }).catch((loadError: unknown) => {
      if (cancelled) return
      console.warn('Landmark detail model could not be loaded.', loadError)
      setError('这座景点的详观模型暂时未能载入，请重试。')
    })

    const animate = () => {
      if (cancelled) return
      if (!document.hidden) {
        controls.update()
        renderer.render(scene, camera)
      }
      frameId = requestAnimationFrame(animate)
    }
    animate()

    return () => {
      cancelled = true
      cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      controls.removeEventListener('start', stopAutoRotate)
      controls.dispose()
      canvas.removeEventListener('keydown', onCanvasKeyDown)
      controllerRef.current = null
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        geometries.add(object.geometry)
        const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
        objectMaterials.forEach((material) => materials.add(material))
      })
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      environmentMap.dispose()
      renderer.dispose()
    }
    // The scene is rebuilt only for a new model or an explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.modelUrl, retry])

  const chooseLighting = useCallback((id: LightingId) => {
    setLighting(id)
    controllerRef.current?.setLighting(id)
  }, [])

  return (
    <section className={`landmark-viewer-shell light-${lighting}`} role="dialog" aria-modal="true" aria-label={`详观${target.name}`}>
      <canvas ref={canvasRef} className="landmark-viewer-canvas" tabIndex={0} aria-label={`${target.name}三维模型。拖动旋转，滚轮缩放，也可使用左右方向键旋转、加减键缩放。`} />
      <header className="landmark-viewer-header">
        <div className="landmark-viewer-title"><span><Box /> LANDMARK · 景点详观</span><h2>{target.name}</h2><p>{target.detail}</p></div>
        <button ref={closeRef} className="landmark-viewer-close" onClick={onClose} aria-label="关闭详观并返回漫游"><X /></button>
      </header>

      <div className="landmark-light-controls" role="group" aria-label="光线情况">
        <span>光线</span>
        <div>{lightOptions.map((option) => <button key={option.id} className={lighting === option.id ? 'selected' : ''} aria-pressed={lighting === option.id} onClick={() => chooseLighting(option.id)}><option.icon /><span>{option.label}</span></button>)}</div>
      </div>

      <div className="landmark-view-controls" role="group" aria-label="预设观察角度">
        {viewOptions.map((option) => <button key={option.id} disabled={!ready} onClick={() => controllerRef.current?.setView(option.id)}>{option.label}</button>)}
      </div>

      <div className="landmark-viewer-toolbar">
        <div className="landmark-gesture-hint"><MousePointer2 /><span>拖动 360° 环绕<small>滚轮 / 双指缩放 · 方向键也可旋转</small></span></div>
        <div className="landmark-toolbar-actions">
          <button disabled={!ready} onClick={() => controllerRef.current?.zoom(-1)} aria-label="缩小模型" title="缩小"><ZoomOut /></button>
          <button disabled={!ready} onClick={() => controllerRef.current?.zoom(1)} aria-label="放大模型" title="放大"><ZoomIn /></button>
          <button disabled={!ready} className={autoRotate ? 'active' : ''} onClick={() => setAutoRotate((value) => !value)} aria-label={autoRotate ? '暂停自动环绕' : '开启自动环绕'}>{autoRotate ? <Pause /> : <Play />}<span>{autoRotate ? '暂停环绕' : '自动环绕'}</span></button>
          <button disabled={!ready} onClick={() => controllerRef.current?.reset()} aria-label="重置观察角度"><RotateCcw /><span>重置</span></button>
        </div>
      </div>

      {!ready && !error && <div className="landmark-viewer-status" role="status"><LoaderCircle className="spinning" /><strong>正在布置观景点</strong><span>模型与光线准备中…</span></div>}
      {error && <div className="landmark-viewer-status" role="alert"><Box /><strong>暂时无法详观</strong><span>{error}</span><button onClick={() => setRetry((value) => value + 1)}>重新载入 <ChevronRight /></button></div>}
    </section>
  )
}
