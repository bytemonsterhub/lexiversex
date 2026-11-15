<script setup lang="ts">
/**
 * 星穹场景。
 *
 * 纯 Three.js，不引 OrbitControls：旧版大厅那种「抓住整个星空转」的手感，
 * 用带阻尼的自转 + 限幅俯仰就能实现，代码量更小也更好调。
 *
 * 几点刻意的做法：
 * - 场景**永远深色**，不跟主题切换。星空是深色才成立，浅色主题下强行变白只会难看；
 *   内容页才跟随主题。
 * - 标签不用 CSS2DRenderer，自己把 3D 坐标投影成屏幕坐标后直接改 DOM 的 transform，
 *   绕开 Vue 响应式，60 帧下不会产生无谓的组件更新。
 * - 所有几何体与纹理在卸载时显式 dispose，热更新反复挂载不会漏显存。
 */
import * as THREE from 'three'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { StationId } from '@shared/types'
import { STATIONS } from '@shared/stations'

const emit = defineEmits<{
  select: [StationId]
  hover: [StationId | null]
}>()

const host = ref<HTMLDivElement | null>(null)
const labelHost = ref<HTMLDivElement | null>(null)

/** 每个星港一个标签元素，位置由渲染循环直接写 style */
const labelEls: HTMLElement[] = []
const setLabelRef = (el: Element | null, i: number): void => {
  if (el instanceof HTMLElement) labelEls[i] = el
}

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let world: THREE.Group | null = null
let raf = 0
let disposed = false
let ro: ResizeObserver | null = null

const cores: THREE.Mesh[] = []
const glowSprites: THREE.Sprite[] = []
const disposables: { dispose: () => void }[] = []

/** 拖拽与自转状态 */
let targetRotY = 0
let targetRotX = -0.06
let dragging = false
let lastX = 0
let lastY = 0
let moved = 0
let hovered: StationId | null = null

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()

/** 径向渐变发光贴图，比后处理 bloom 便宜得多 */
function glowTexture(hex: string): THREE.Texture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.Texture()
  const c = new THREE.Color(hex)
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, `rgba(${rgb},0.95)`)
  g.addColorStop(0.16, `rgba(${rgb},0.55)`)
  g.addColorStop(0.42, `rgba(${rgb},0.14)`)
  g.addColorStop(1, `rgba(${rgb},0)`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/** 星点用的圆形贴图。不贴图的话 PointsMaterial 会把每颗星画成方块 */
let dotTex: THREE.Texture | null = null
function dotTexture(): THREE.Texture {
  if (dotTex) return dotTex
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.Texture()
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.42, 'rgba(255,255,255,0.82)')
  g.addColorStop(0.72, 'rgba(255,255,255,0.18)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  dotTex = new THREE.CanvasTexture(canvas)
  dotTex.needsUpdate = true
  return dotTex
}

function buildStars(): THREE.Points {
  const count = 2600
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  const palette = [new THREE.Color('#cfe0ff'), new THREE.Color('#ffffff'), new THREE.Color('#ffd9a8')]
  for (let i = 0; i < count; i += 1) {
    // 球壳分布，比立方体分布更均匀，也不会在角落堆积
    const r = 40 + Math.random() * 55
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(2 * Math.random() - 1)
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
    pos[i * 3 + 1] = r * Math.cos(phi) * 0.72
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    const c = palette[Math.floor(Math.random() * palette.length)]
    const dim = 0.45 + Math.random() * 0.55
    col[i * 3] = c.r * dim
    col[i * 3 + 1] = c.g * dim
    col[i * 3 + 2] = c.b * dim
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const mat = new THREE.PointsMaterial({
    size: 0.55,
    map: dotTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    sizeAttenuation: true,
    depthWrite: false,
    // 没有 map 时 PointsMaterial 会把每颗星画成正方形；有了圆形贴图还要 alphaTest
    // 才不会在叠加处留下方角
    alphaTest: 0.02
  })
  disposables.push(geo, mat)
  return new THREE.Points(geo, mat)
}

function buildOrbits(): THREE.Group {
  const group = new THREE.Group()
  const rings = [
    { rx: 19, rz: 13, rot: 0.16 },
    { rx: 23, rz: 15, rot: -0.42 },
    { rx: 27, rz: 12, rot: 0.55 }
  ]
  for (const r of rings) {
    const curve = new THREE.EllipseCurve(0, 0, r.rx, r.rz, 0, Math.PI * 2)
    const pts = curve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0, p.y))
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    const mat = new THREE.LineBasicMaterial({
      color: 0x9fb4ff,
      transparent: true,
      opacity: 0.07
    })
    const line = new THREE.LineLoop(geo, mat)
    line.rotation.x = r.rot
    disposables.push(geo, mat)
    group.add(line)
  }
  return group
}

function buildSun(): THREE.Group {
  const group = new THREE.Group()

  // 恒星只做视觉锚点，不能抢星港的戏 —— 太小看不出是中心，太大会把周围节点糊掉
  const geo = new THREE.SphereGeometry(1.08, 40, 40)
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe3b8 })
  const core = new THREE.Mesh(geo, mat)
  disposables.push(geo, mat)
  group.add(core)

  const glowTex = glowTexture('#ffd08a')
  const spriteMat = new THREE.SpriteMaterial({
    map: glowTex,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.78
  })
  const sprite = new THREE.Sprite(spriteMat)
  sprite.scale.set(9.4, 9.4, 1)
  disposables.push(glowTex, spriteMat)
  group.add(sprite)

  return group
}

function buildStation(s: (typeof STATIONS)[number], index: number): THREE.Group {
  const group = new THREE.Group()
  group.position.set(s.pos[0], s.pos[1], s.pos[2])

  const geo = new THREE.SphereGeometry(s.radius, 28, 28)
  const mat = new THREE.MeshBasicMaterial({ color: s.color })
  const core = new THREE.Mesh(geo, mat)
  core.userData.stationId = s.id
  core.userData.index = index
  disposables.push(geo, mat)
  cores.push(core)
  group.add(core)

  const tex = glowTexture(s.color)
  const spriteMat = new THREE.SpriteMaterial({
    map: tex,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.72
  })
  const sprite = new THREE.Sprite(spriteMat)
  sprite.scale.set(s.radius * 13, s.radius * 13, 1)
  sprite.userData.stationId = s.id
  disposables.push(tex, spriteMat)
  glowSprites.push(sprite)
  group.add(sprite)

  // 从恒星拉一条细线到节点，让「星港环绕恒星」的关系看得见
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2])
  ])
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(s.color),
    transparent: true,
    opacity: 0.16
  })
  disposables.push(lineGeo, lineMat)
  group.add(new THREE.Line(lineGeo, lineMat))

  return group
}

function toNdc(event: PointerEvent | MouseEvent): void {
  const el = host.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
}

function pick(): StationId | null {
  if (!camera) return null
  raycaster.setFromCamera(pointer, camera)
  const hit = raycaster.intersectObjects(cores, false)[0]
  return hit ? ((hit.object.userData.stationId as StationId) ?? null) : null
}

function setHover(next: StationId | null): void {
  if (hovered === next) return
  hovered = next
  for (const el of labelEls) {
    if (el) el.classList.toggle('is-hover', el.dataset.station === next)
  }
  if (host.value) host.value.style.cursor = next ? 'pointer' : 'grab'
  emit('hover', next)
}

function onPointerDown(e: PointerEvent): void {
  dragging = true
  moved = 0
  lastX = e.clientX
  lastY = e.clientY
  ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  if (host.value) host.value.style.cursor = 'grabbing'
}

function onPointerMove(e: PointerEvent): void {
  if (dragging) {
    const dx = e.clientX - lastX
    const dy = e.clientY - lastY
    lastX = e.clientX
    lastY = e.clientY
    moved += Math.abs(dx) + Math.abs(dy)
    targetRotY += dx * 0.0052
    targetRotX = Math.max(-0.55, Math.min(0.55, targetRotX + dy * 0.0032))
    return
  }
  toNdc(e)
  setHover(pick())
}

function onPointerUp(e: PointerEvent): void {
  if (!dragging) return
  dragging = false
  if (host.value) host.value.style.cursor = hovered ? 'pointer' : 'grab'
  // 位移小于 6px 才算点击，避免「想转一下」却误进星港
  if (moved < 6) {
    toNdc(e)
    const id = pick()
    if (id) emit('select', id)
  }
}

function onWheel(e: WheelEvent): void {
  if (!camera) return
  e.preventDefault()
  camera.position.z = Math.max(31, Math.min(58, camera.position.z + e.deltaY * 0.02))
}

function resize(): void {
  const el = host.value
  if (!el || !renderer || !camera) return
  const w = el.clientWidth
  const h = el.clientHeight
  if (w === 0 || h === 0) return
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
}

const projected = new THREE.Vector3()

function updateLabels(): void {
  if (!camera || !host.value) return
  const w = host.value.clientWidth
  const h = host.value.clientHeight
  for (let i = 0; i < STATIONS.length; i += 1) {
    const el = labelEls[i]
    if (!el) continue
    const s = STATIONS[i]
    projected.set(s.pos[0], s.pos[1], s.pos[2])
    world?.localToWorld(projected)
    projected.project(camera)
    const x = (projected.x * 0.5 + 0.5) * w
    const y = (-projected.y * 0.5 + 0.5) * h
    const visible = projected.z < 1
    // 按深度微调字号，模拟近大远小，比纯投影更有空间感
    const scale = Math.max(0.84, Math.min(1.06, 1.02 - projected.z * 0.26))
    // 标签锚在节点右上方，不要压在球体上
    el.style.transform = `translate3d(${x + 16}px, ${y - 10}px, 0) scale(${scale})`
    el.style.opacity = visible ? '1' : '0'
  }
}

let lastTime = 0
/** 复用一个向量，避免每帧给每个节点 new 一个 */
const tmpScale = new THREE.Vector3()

function loop(time: number): void {
  if (disposed) return
  raf = requestAnimationFrame(loop)
  const dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0.016
  lastTime = time

  if (!dragging && hovered === null) targetRotY += dt * 0.075

  if (world) {
    world.rotation.y += (targetRotY - world.rotation.y) * 0.075
    world.rotation.x += (targetRotX - world.rotation.x) * 0.075
  }

  // 悬停放大 + 发光增强，用插值保证过渡不跳
  for (let i = 0; i < cores.length; i += 1) {
    const s = STATIONS[i]
    const on = hovered === s.id
    const target = on ? 1.3 : 1
    cores[i].scale.lerp(tmpScale.set(target, target, target), 0.18)
    const sprite = glowSprites[i]
    if (sprite) {
      const op = on ? 1 : 0.72
      sprite.material.opacity += (op - sprite.material.opacity) * 0.18
    }
  }

  updateLabels()
  if (renderer && scene && camera) renderer.render(scene, camera)
}

onMounted(() => {
  const el = host.value
  if (!el) return

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400)
  camera.position.set(0, 0, 41)

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x0a0d16, 1)
  el.appendChild(renderer.domElement)

  world = new THREE.Group()
  scene.add(world)
  world.add(buildStars())
  world.add(buildOrbits())
  world.add(buildSun())
  STATIONS.forEach((s, i) => world?.add(buildStation(s, i)))

  resize()
  ro = new ResizeObserver(resize)
  ro.observe(el)

  el.addEventListener('pointerdown', onPointerDown)
  el.addEventListener('pointermove', onPointerMove)
  el.addEventListener('pointerup', onPointerUp)
  el.addEventListener('pointercancel', onPointerUp)
  el.addEventListener('wheel', onWheel, { passive: false })

  raf = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(raf)
  ro?.disconnect()
  const el = host.value
  if (el) {
    el.removeEventListener('pointerdown', onPointerDown)
    el.removeEventListener('pointermove', onPointerMove)
    el.removeEventListener('pointerup', onPointerUp)
    el.removeEventListener('pointercancel', onPointerUp)
    el.removeEventListener('wheel', onWheel)
  }
  for (const d of disposables) d.dispose()
  renderer?.dispose()
  if (renderer?.domElement.parentNode) {
    renderer.domElement.parentNode.removeChild(renderer.domElement)
  }
  renderer = null
  scene = null
  camera = null
  world = null
  cores.length = 0
  glowSprites.length = 0
})
</script>

<template>
  <div ref="host" class="stage">
    <div ref="labelHost" class="labels">
      <div
        v-for="(s, i) in STATIONS"
        :key="s.id"
        :ref="(el) => setLabelRef(el as Element | null, i)"
        class="label"
        :data-station="s.id"
        :style="{ '--c': s.color }"
      >
        <span class="dot" />
        <span class="name">{{ s.name }}</span>
        <span class="latin">{{ s.latin }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.stage {
  // 作为 grid 的一个格子，不能 absolute 出去，否则会盖住右侧面板
  position: relative;
  overflow: hidden;
  cursor: grab;

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
}

.labels {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.label {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px 3px 7px;
  white-space: nowrap;
  border-radius: 999px;
  will-change: transform;
  transition: opacity var(--dur-base) var(--ease-out);
  transform-origin: left center;

  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--c);
    box-shadow: 0 0 8px var(--c);
  }

  .name {
    font-size: 12px;
    color: #e8eefc;
    letter-spacing: 0.02em;
  }

  .latin {
    font-family: var(--font-mono);
    font-size: 8.5px;
    letter-spacing: 0.16em;
    color: rgba(232, 238, 252, 0.42);
    text-transform: uppercase;
  }

  &.is-hover {
    background: rgba(255, 255, 255, 0.06);

    .name {
      color: #fff;
    }

    .latin {
      color: rgba(232, 238, 252, 0.7);
    }

    .dot {
      box-shadow: 0 0 14px var(--c);
    }
  }
}
</style>
