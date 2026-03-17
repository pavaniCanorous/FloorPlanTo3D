import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { writeFileSync } from 'node:fs'

// Polyfill FileReader for Node.js (GLTFExporter uses it internally)
if (typeof FileReader === 'undefined') {
  global.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(buf => {
        this.result = buf
        this.onloadend && this.onloadend()
      })
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then(buf => {
        const b64 = Buffer.from(buf).toString('base64')
        const type = blob.type || 'application/octet-stream'
        this.result = `data:${type};base64,${b64}`
        this.onloadend && this.onloadend()
      })
    }
  }
}

const args     = process.argv.slice(2)
const sceneArg = args[args.indexOf('--scene') + 1]
const outArg   = args[args.indexOf('--out')   + 1]

if (!sceneArg || !outArg) {
  console.error('Usage: node index.js --scene <json> --out <path.glb>')
  process.exit(1)
}

const { points, classes, averageDoor, Width, Height } = JSON.parse(sceneArg)
const scale       = 1 / (averageDoor || 37)
const WALL_HEIGHT = 2.8

const scene = new THREE.Scene()
scene.background = new THREE.Color(0xf5f0e8)

const sun = new THREE.DirectionalLight(0xffffff, 1.2)
sun.position.set(5, 10, 5)
const sunTarget = new THREE.Object3D()
sunTarget.position.set(0, 0, -1)
sun.add(sunTarget)
sun.target = sunTarget
scene.add(sun)

const floorGeo = new THREE.PlaneGeometry(Width * scale, Height * scale)
const floorMat = new THREE.MeshStandardMaterial({ color: 0xd4a870 })
const floor    = new THREE.Mesh(floorGeo, floorMat)
floor.rotation.x = -Math.PI / 2
floor.position.set((Width * scale) / 2, 0, (Height * scale) / 2)
scene.add(floor)

points.forEach((bbox, i) => {
  const { x1, y1, x2, y2 } = bbox
  const type = classes[i]?.name
  const cx = ((x1 + x2) / 2) * scale
  const cz = ((y1 + y2) / 2) * scale
  const w  = Math.max(Math.abs(x2 - x1) * scale, 0.15)
  const d  = Math.max(Math.abs(y2 - y1) * scale, 0.15)

  if (type === 'wall') {
    const geo  = new THREE.BoxGeometry(w, WALL_HEIGHT, d)
    const mat  = new THREE.MeshStandardMaterial({ color: 0xe8e0d0 })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(cx, WALL_HEIGHT / 2, cz)
    scene.add(mesh)

  } else if (type === 'door') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x6B4C2A })
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.1, 0.12), frameMat
    )
    top.position.set(cx, 2.1, cz)
    scene.add(top)
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x9B7340 })
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.9, 2.0, 0.06), panelMat
    )
    panel.position.set(cx, 1.0, cz)
    scene.add(panel)

  } else if (type === 'window') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xcccccc })
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x88ccff, transparent: true, opacity: 0.4
    })
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.9, 0.1), frameMat
    )
    frame.position.set(cx, 1.4, cz)
    scene.add(frame)
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.85, 0.75, 0.05), glassMat
    )
    glass.position.set(cx, 1.4, cz)
    scene.add(glass)
  }
})

const exporter = new GLTFExporter()
exporter.parse(
  scene,
  (buffer) => {
    writeFileSync(outArg, Buffer.from(buffer))
    console.log(`GLB written: ${outArg}`)
  },
  (err) => {
    console.error('GLTFExporter error:', err)
    process.exit(1)
  },
  { binary: true }
)
