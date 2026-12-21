import { OrbitControls, RoundedBox } from "@react-three/drei"
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber"
import { useEffect, useMemo, useRef, useState, type RefObject } from "react"
import * as THREE from "three"
import { edgeEmphasis, emphasisFor, frameCamera, labelOffset, labelVisible, nodeRadius, type Point3 } from "@/lib/graph"
import { useGraphPalette } from "@/lib/theme"
import type { GraphEdge, GraphNode } from "@/types"

export function GraphScene({
  nodes,
  edges,
  positions,
  selectedNode,
  selectedEdge,
  flyToken,
  showAllLabels,
  onSelectNode,
  onSelectEdge,
  onMove,
}: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  positions: Record<string, Point3>
  selectedNode: string | null
  selectedEdge: string | null
  flyToken: number
  showAllLabels: boolean
  onSelectNode: (id: string | null) => void
  onSelectEdge: (id: string | null) => void
  onMove: (id: string, position: Point3) => void
}) {
  const palette = useGraphPalette()
  const [hover, setHover] = useState<string | null>(null)
  const director = useRef<Director | null>(null)
  const hoveredNode = nodes.find((node) => node.id === hover)
  const hoveredEdge = edges.find((edge) => edge.id === hover)
  const layoutKey = nodes.map((node) => node.id).join("|")

  return (
    <div className="relative h-full w-full">
      <Canvas
        camera={{ position: [0, 3.2, 12], fov: 42, near: 0.1, far: 240 }}
        dpr={nodes.length > 40 ? [1, 1.25] : [1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onPointerMissed={() => {
          onSelectNode(null)
          onSelectEdge(null)
        }}
      >
        <color attach="background" args={[palette.background]} />
        <hemisphereLight args={[palette.light, palette.background, 0.5]} />
        <ambientLight intensity={0.35} />
        <directionalLight position={[7, 11, 6]} intensity={1.15} />
        <directionalLight position={[-6, -3, -5]} intensity={0.22} color={palette.light} />
        <SceneContents
          nodes={nodes}
          edges={edges}
          positions={positions}
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          hover={hover}
          showAllLabels={showAllLabels}
          onHover={setHover}
          onSelectNode={onSelectNode}
          onSelectEdge={onSelectEdge}
          onMove={onMove}
        />
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.12}
          minDistance={2.2}
          maxDistance={90}
          zoomSpeed={0.85}
          onStart={() => director.current?.cancel()}
        />
        <CameraDirector
          api={director}
          positions={positions}
          selectedNode={selectedNode}
          flyToken={flyToken}
          layoutKey={layoutKey}
        />
      </Canvas>
      <div className="absolute top-3 right-3 z-10 flex gap-2">
        <button type="button" aria-label="Fit the graph in view" className="rounded-md border border-border bg-popover px-2 py-1 text-xs" onClick={() => director.current?.fit()}>
          Fit
        </button>
        <button type="button" aria-label="Reset the camera" className="rounded-md border border-border bg-popover px-2 py-1 text-xs" onClick={() => director.current?.reset()}>
          Reset
        </button>
      </div>
      {(hoveredNode || hoveredEdge) && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-sm rounded-md border border-border bg-popover/95 px-3 py-2 text-sm text-foreground">
          {hoveredNode ? hoveredNode.title : `${hoveredEdge?.label}: ${hoveredEdge?.source_title} → ${hoveredEdge?.target_title}`}
        </div>
      )}
    </div>
  )
}

type Director = { fit: () => void; reset: () => void; cancel: () => void }

function CameraDirector({
  api,
  positions,
  selectedNode,
  flyToken,
  layoutKey,
}: {
  api: RefObject<Director | null>
  positions: Record<string, Point3>
  selectedNode: string | null
  flyToken: number
  layoutKey: string
}) {
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls) as { target: THREE.Vector3 } | null
  const goal = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null)
  const positionsRef = useRef(positions)
  const home = useRef<{ position: Point3; target: Point3 } | null>(null)
  positionsRef.current = positions

  const moveTo = (position: Point3, target: Point3) => {
    goal.current = {
      position: new THREE.Vector3(position.x, position.y, position.z),
      target: new THREE.Vector3(target.x, target.y, target.z),
    }
  }

  useEffect(() => {
    api.current = {
      fit: () => {
        const frame = frameCamera(Object.values(positionsRef.current))
        moveTo(frame.position, frame.target)
      },
      reset: () => {
        const frame = home.current ?? frameCamera(Object.values(positionsRef.current))
        moveTo(frame.position, frame.target)
      },
      cancel: () => {
        goal.current = null
      },
    }
  })

  useEffect(() => {
    const frame = frameCamera(Object.values(positions))
    home.current = frame
    moveTo(frame.position, frame.target)
  }, [layoutKey])

  useEffect(() => {
    if (!flyToken || !selectedNode || !positions[selectedNode]) return
    const point = positions[selectedNode]
    moveTo({ x: point.x + 4.2, y: point.y + 2.4, z: point.z + 8.2 }, point)
  }, [flyToken])

  useFrame((_, delta) => {
    if (!goal.current || !controls) return
    const step = 1 - Math.exp(-3.4 * delta)
    camera.position.lerp(goal.current.position, step)
    controls.target.lerp(goal.current.target, step)
    if (camera.position.distanceTo(goal.current.position) < 0.05) goal.current = null
  })

  return null
}

function SceneContents({
  nodes,
  edges,
  positions,
  selectedNode,
  selectedEdge,
  hover,
  showAllLabels,
  onHover,
  onSelectNode,
  onSelectEdge,
  onMove,
}: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  positions: Record<string, Point3>
  selectedNode: string | null
  selectedEdge: string | null
  hover: string | null
  showAllLabels: boolean
  onHover: (id: string | null) => void
  onSelectNode: (id: string | null) => void
  onSelectEdge: (id: string | null) => void
  onMove: (id: string, position: Point3) => void
}) {
  const crowded = nodes.length > 40
  return (
    <>
      {edges.map((edge) => {
        const from = positions[edge.source]
        const to = positions[edge.target]
        if (!from || !to) return null
        return (
          <EdgeMesh
            key={edge.id}
            edge={edge}
            from={from}
            to={to}
            emphasis={edgeEmphasis(edge, selectedNode, selectedEdge)}
            onSelect={() => {
              onSelectNode(null)
              onSelectEdge(edge.id)
            }}
            onHover={onHover}
          />
        )
      })}
      {nodes.map((node) => {
        const position = positions[node.id]
        if (!position) return null
        const emphasis = emphasisFor(node.id, edges, selectedNode, selectedEdge)
        return (
          <NodeMesh
            key={node.id}
            node={node}
            position={position}
            emphasis={emphasis}
            showLabel={labelVisible(node.id, emphasis, hover, nodes.length, showAllLabels)}
            crowded={crowded}
            onSelect={() => {
              onSelectEdge(null)
              onSelectNode(node.id)
            }}
            onMove={onMove}
            onHover={onHover}
          />
        )
      })}
    </>
  )
}

function NodeMesh({
  node,
  position,
  emphasis,
  showLabel,
  crowded,
  onSelect,
  onMove,
  onHover,
}: {
  node: GraphNode
  position: Point3
  emphasis: "selected" | "near" | "dim" | "idle"
  showLabel: boolean
  crowded: boolean
  onSelect: () => void
  onMove: (id: string, position: Point3) => void
  onHover: (id: string | null) => void
}) {
  const palette = useGraphPalette()
  const controls = useThree((state) => state.controls) as { enabled?: boolean } | null
  const dragging = useRef(false)
  const moved = useRef(false)
  const plane = useRef(new THREE.Plane())
  const hit = useRef(new THREE.Vector3())
  const offset = useRef(new THREE.Vector3())
  const radius = node.entity_type === "resource" ? nodeRadius(node.size) : 0.42
  const opacity = emphasis === "dim" ? Math.min(node.opacity, 0.14) : emphasis === "near" ? Math.max(node.opacity, 0.92) : node.opacity
  const color = palette.nodes[node.entity_type] ?? palette.nodes.resource

  function pointerDown(event: ThreeEvent<PointerEvent>) {
    event.stopPropagation()
    dragging.current = true
    moved.current = false
    if (controls) controls.enabled = false
    const world = new THREE.Vector3(position.x, position.y, position.z)
    const normal = event.camera.getWorldDirection(new THREE.Vector3())
    plane.current.setFromNormalAndCoplanarPoint(normal, world)
    if (event.ray.intersectPlane(plane.current, hit.current)) offset.current.copy(world).sub(hit.current)
  }

  function pointerMove(event: ThreeEvent<PointerEvent>) {
    if (!dragging.current) return
    event.stopPropagation()
    if (!event.ray.intersectPlane(plane.current, hit.current)) return
    const next = hit.current.clone().add(offset.current)
    if (next.distanceTo(new THREE.Vector3(position.x, position.y, position.z)) > 0.08) moved.current = true
    onMove(node.id, { x: next.x, y: next.y, z: next.z })
  }

  function pointerUp(event: ThreeEvent<PointerEvent>) {
    if (!dragging.current) return
    event.stopPropagation()
    dragging.current = false
    if (controls) controls.enabled = true
    if (!moved.current) onSelect()
  }

  return (
    <group position={[position.x, position.y, position.z]} scale={emphasis === "selected" ? 1.16 : 1}>
      <NodeBody
        type={node.entity_type}
        radius={radius}
        color={color}
        opacity={opacity}
        selected={emphasis === "selected"}
        crowded={crowded}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation()
          onHover(node.id)
        }}
        onPointerOut={() => onHover(null)}
      />
      {showLabel && <LabelSprite id={node.id} text={node.title} emphasis={emphasis} />}
    </group>
  )
}

function LabelSprite({ id, text, emphasis }: { id: string; text: string; emphasis: "selected" | "near" | "dim" | "idle" }) {
  const palette = useGraphPalette()
  const texture = useMemo(() => drawLabel(shortLabel(text), palette.text, palette.labelBackground), [text, palette.text, palette.labelBackground])
  const sprite = useRef<THREE.Sprite>(null)
  const camera = useThree((state) => state.camera)
  const up = useMemo(() => new THREE.Vector3(), [])
  const offset = labelOffset(id)
  const right = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => () => texture.dispose(), [texture])
  useFrame(() => {
    if (!sprite.current) return
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    sprite.current.position.copy(up.multiplyScalar(offset.lift)).add(right.multiplyScalar(offset.shift))
  })
  const scale: [number, number, number] = emphasis === "selected" ? [0.32, 0.09, 1] : [0.26, 0.074, 1]
  return (
    <sprite ref={sprite} scale={scale} renderOrder={emphasis === "selected" ? 12 : 10}>
      <spriteMaterial map={texture} transparent opacity={emphasis === "dim" ? 0.45 : 1} depthTest={false} depthWrite={false} sizeAttenuation={false} toneMapped={false} />
    </sprite>
  )
}

function shortLabel(text: string) {
  const trimmed = text.trim()
  if (trimmed.length <= 42) return trimmed
  return `${trimmed.slice(0, 40).trim()}…`
}

function drawLabel(text: string, color: string, background: string) {
  const canvas = document.createElement("canvas")
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext("2d")
  if (context) {
    context.font = "500 36px Outfit, sans-serif"
    context.textAlign = "center"
    context.textBaseline = "middle"
    const lines: string[] = []
    let line = ""
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word
      if (context.measureText(next).width > 480 && line) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    if (line) lines.push(line)
    const shown = lines.slice(0, 2)
    const start = 64 - ((shown.length - 1) * 40) / 2
    const width = Math.min(512, Math.max(...shown.map((row) => context.measureText(row).width), 1) + 24)
    const height = shown.length * 40 + 16
    context.fillStyle = background
    context.globalAlpha = 0.94
    context.beginPath()
    context.roundRect((512 - width) / 2, (128 - height) / 2, width, height, 12)
    context.fill()
    context.globalAlpha = 1
    context.fillStyle = color
    shown.forEach((row, index) => context.fillText(row, 256, start + index * 40))
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

function NodeBody({
  type,
  radius,
  color,
  opacity,
  selected,
  crowded,
  ...handlers
}: {
  type: string
  radius: number
  color: string
  opacity: number
  selected: boolean
  crowded: boolean
} & Record<string, unknown>) {
  const material = (
    <meshStandardMaterial
      color={color}
      transparent={opacity < 0.98}
      opacity={opacity}
      roughness={0.68}
      metalness={0.06}
      emissive={color}
      emissiveIntensity={selected ? 0.16 : 0}
    />
  )
  if (type === "note") {
    return (
      <RoundedBox args={[0.78, 0.5, 0.2]} radius={0.08} smoothness={3} {...handlers}>
        {material}
      </RoundedBox>
    )
  }
  return (
    <mesh {...handlers}>
      {type === "dictionary_entry" && <octahedronGeometry args={[0.48, 0]} />}
      {type === "project" && <boxGeometry args={[0.64, 0.64, 0.64]} />}
      {type === "resource" && <sphereGeometry args={[radius, crowded ? 16 : 28, crowded ? 12 : 20]} />}
      {material}
    </mesh>
  )
}

function EdgeMesh({
  edge,
  from,
  to,
  emphasis,
  onSelect,
  onHover,
}: {
  edge: GraphEdge
  from: Point3
  to: Point3
  emphasis: "selected" | "near" | "dim" | "idle"
  onSelect: () => void
  onHover: (id: string | null) => void
}) {
  const palette = useGraphPalette()
  const pose = useMemo(() => orient(from, to), [from.x, from.y, from.z, to.x, to.y, to.z])
  const radius = emphasis === "selected" ? 0.05 : emphasis === "near" ? 0.028 : 0.018
  const opacity = emphasis === "dim" ? 0.08 : emphasis === "selected" ? 0.95 : emphasis === "near" ? 0.82 : 0.58
  return (
    <group>
      <mesh
        position={pose.mid}
        quaternion={pose.quaternion}
        onClick={(event) => {
          event.stopPropagation()
          onSelect()
        }}
        onPointerOver={(event) => {
          event.stopPropagation()
          onHover(edge.id)
        }}
        onPointerOut={() => onHover(null)}
      >
        <cylinderGeometry args={[0.055, 0.055, pose.length, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh position={pose.mid} quaternion={pose.quaternion}>
        <cylinderGeometry args={[radius, radius, pose.length, 6]} />
        <meshStandardMaterial color={emphasis === "selected" ? palette.connection : palette.edge} transparent opacity={opacity} roughness={0.55} />
      </mesh>
      {edge.directed && (
        <mesh position={pose.arrow} quaternion={pose.quaternion}>
          <coneGeometry args={[0.07, 0.18, 8]} />
          <meshStandardMaterial color={emphasis === "selected" ? palette.connection : palette.edge} transparent opacity={opacity} roughness={0.5} />
        </mesh>
      )}
    </group>
  )
}

function orient(from: Point3, to: Point3) {
  const start = new THREE.Vector3(from.x, from.y, from.z)
  const end = new THREE.Vector3(to.x, to.y, to.z)
  const direction = end.clone().sub(start)
  const full = Math.max(direction.length(), 0.001)
  const unit = direction.clone().multiplyScalar(1 / full)
  const inset = Math.min(0.5, full * 0.28)
  const length = Math.max(full - inset * 2, 0.15)
  return {
    mid: start.clone().addScaledVector(unit, inset + length / 2),
    arrow: start.clone().addScaledVector(unit, inset + length - 0.02),
    quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit),
    length,
  }
}
