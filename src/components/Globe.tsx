import { useRef, useState, useMemo, useCallback } from "react";
import { Canvas, useFrame, useThree, useLoader } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import * as THREE from "three";
import { locations, type Location } from "@/data/locations";
import { Plus, Minus, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Move } from "lucide-react";

const EARTH_TEXTURE = "https://unpkg.com/three-globe@2.31.0/example/img/earth-blue-marble.jpg";


const RADIUS = 1.5;

function latLngToVec3(lat: number, lng: number, r = RADIUS) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta)
  );
}
function EarthSphere() {
  const tex = useLoader(THREE.TextureLoader, EARTH_TEXTURE);
  return (
    <mesh>
      <sphereGeometry args={[RADIUS, 64, 64]} />
      <meshPhongMaterial map={tex} shininess={8} />
    </mesh>
  );
}

function Atmosphere() {
  return (
    <mesh scale={1.15}>
      <sphereGeometry args={[RADIUS, 64, 64]} />
      <shaderMaterial
        transparent
        side={THREE.BackSide}
        uniforms={{}}
        vertexShader={`
          varying vec3 vNormal;
          void main(){
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
          }`}
        fragmentShader={`
          varying vec3 vNormal;
          void main(){
            float intensity = pow(0.7 - dot(vNormal, vec3(0.0,0.0,1.0)), 2.0);
            gl_FragColor = vec4(0.3, 0.6, 1.0, 1.0) * intensity;
          }`}
      />
    </mesh>
  );
}

interface MarkerProps {
  loc: Location;
  selected: boolean;
  onClick: (loc: Location) => void;
  onHover: (loc: Location | null) => void;
}

function Marker({ loc, selected, onClick, onHover }: MarkerProps) {
  const pos = useMemo(() => latLngToVec3(loc.lat, loc.lng, RADIUS * 1.005), [loc]);
  const ringRef = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);

  const size = 0.012 + Math.min(loc.count, 250) / 250 * 0.025;

  useFrame(({ clock }) => {
    const t = (clock.getElapsedTime() * 0.7) % 1.5;
    const scale = 1 + t * 2.5;
    const opacity = Math.max(0, 1 - t / 1.5);
    if (ringRef.current) {
      ringRef.current.scale.setScalar(scale);
      (ringRef.current.material as THREE.MeshBasicMaterial).opacity = opacity * 0.7;
    }
    if (ring2Ref.current) {
      const t2 = (clock.getElapsedTime() * 0.7 + 0.75) % 1.5;
      ring2Ref.current.scale.setScalar(1 + t2 * 2.5);
      (ring2Ref.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t2 / 1.5) * 0.5;
    }
  });

  // orient ring tangent to sphere
  const quat = useMemo(() => {
    const up = new THREE.Vector3(0, 0, 1);
    const dir = pos.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    return q;
  }, [pos]);

  return (
    <group position={pos} quaternion={quat}>
      {/* base dot */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onClick(loc);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(loc);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = "auto";
        }}
      >
        <circleGeometry args={[size, 16]} />
        <meshBasicMaterial color="#ff3b3b" transparent opacity={0.95} />
      </mesh>
      {/* glow */}
      <mesh>
        <circleGeometry args={[size * 1.8, 16]} />
        <meshBasicMaterial color="#ff0000" transparent opacity={0.3} />
      </mesh>
      {/* pulse rings */}
      <mesh ref={ringRef}>
        <ringGeometry args={[size * 1.0, size * 1.2, 32]} />
        <meshBasicMaterial color="#ff3b3b" transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ring2Ref}>
        <ringGeometry args={[size * 1.0, size * 1.2, 32]} />
        <meshBasicMaterial color="#ff6060" transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      {selected && (
        <>
          <mesh>
            <ringGeometry args={[size * 2.5, size * 2.8, 32]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.9} side={THREE.DoubleSide} />
          </mesh>
          <mesh>
            <ringGeometry args={[size * 3.5, size * 3.8, 32]} />
            <meshBasicMaterial color="#ff3b3b" transparent opacity={0.7} side={THREE.DoubleSide} />
          </mesh>
        </>
      )}
    </group>
  );
}

function Label({ loc }: { loc: Location }) {
  const pos = useMemo(() => latLngToVec3(loc.lat, loc.lng, RADIUS * 1.08), [loc]);
  return (
    <Html position={pos} center distanceFactor={6} zIndexRange={[10, 0]}>
      <div className="marker-label pointer-events-none flex items-center gap-1 whitespace-nowrap text-xs font-sans text-white">
        <img
          src={`https://flagcdn.com/w20/${loc.code}.png`}
          alt=""
          className="h-3 w-auto rounded-sm shadow"
          loading="lazy"
        />
        <span>{loc.name}</span>
        <span className="text-[10px] text-white/70">({loc.count})</span>
      </div>
    </Html>
  );
}

interface SceneProps {
  selected: Location | null;
  hovered: Location | null;
  setSelected: (l: Location | null) => void;
  setHovered: (l: Location | null) => void;
  interactingRef: React.MutableRefObject<number>;
  controlsRef: React.MutableRefObject<any>;
  cameraTargetRef: React.MutableRefObject<THREE.Spherical | null>;
}

function Scene({ selected, hovered, setSelected, setHovered, interactingRef, controlsRef, cameraTargetRef }: SceneProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  useFrame((_, delta) => {
    // continuous auto-rotation (never stops)
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.08;
    }
    // smooth camera focus
    if (cameraTargetRef.current) {
      const target = cameraTargetRef.current;
      const cur = new THREE.Spherical().setFromVector3(camera.position);
      const lerp = 0.08;
      cur.theta += (target.theta - cur.theta) * lerp;
      cur.phi += (target.phi - cur.phi) * lerp;
      cur.radius += (target.radius - cur.radius) * lerp;
      camera.position.setFromSpherical(cur);
      camera.lookAt(0, 0, 0);
      if (
        Math.abs(target.theta - cur.theta) < 0.001 &&
        Math.abs(target.phi - cur.phi) < 0.001
      ) {
        cameraTargetRef.current = null;
      }
    }
  });

  // top locations for permanent labels
  const topLocs = useMemo(
    () => [...locations].sort((a, b) => b.count - a.count).slice(0, 6),
    []
  );

  return (
    <>
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 3, 5]} intensity={1} />
      <Atmosphere />
      <group ref={groupRef}>
        <EarthSphere />
        {locations.map((loc) => (
          <Marker
            key={loc.name}
            loc={loc}
            selected={selected?.name === loc.name}
            onClick={(l) => setSelected(l)}
            onHover={setHovered}
          />
        ))}
        {locations.map((l) => (
          <Label key={"lbl-" + l.name} loc={l} />
        ))}
      </group>
      <OrbitControls
        ref={controlsRef}
        enablePan={false}
        minDistance={2.2}
        maxDistance={6}
        rotateSpeed={0.6}
        zoomSpeed={0.8}
        enableDamping
        dampingFactor={0.1}
        onStart={() => {
          interactingRef.current = performance.now();
        }}
        onChange={() => {
          interactingRef.current = performance.now();
        }}
        onEnd={() => {
          interactingRef.current = performance.now();
        }}
      />
    </>
  );
}

export default function Globe() {
  const [selected, setSelected] = useState<Location | null>(null);
  const [hovered, setHovered] = useState<Location | null>(null);
  const interactingRef = useRef<number>(0);
  const controlsRef = useRef<any>(null);
  const cameraTargetRef = useRef<THREE.Spherical | null>(null);

  const handleSelect = useCallback((loc: Location | null) => {
    setSelected(loc);
    if (loc && controlsRef.current) {
      // position camera so loc is centered facing camera
      const v = latLngToVec3(loc.lat, loc.lng, 1).normalize();
      const radius = controlsRef.current.object.position.length();
      const target = new THREE.Spherical().setFromVector3(v.multiplyScalar(radius));
      cameraTargetRef.current = target;
      interactingRef.current = performance.now() + 2000;
    }
  }, []);

  const zoom = (factor: number) => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.object as THREE.PerspectiveCamera;
    const dir = cam.position.clone().normalize();
    const newDist = Math.min(6, Math.max(2.2, cam.position.length() * factor));
    cam.position.copy(dir.multiplyScalar(newDist));
    interactingRef.current = performance.now();
  };

  const rotate = (delta: number) => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.object as THREE.PerspectiveCamera;
    const sph = new THREE.Spherical().setFromVector3(cam.position);
    sph.theta += delta;
    cam.position.setFromSpherical(sph);
    interactingRef.current = performance.now();
  };

  const tilt = (delta: number) => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.object as THREE.PerspectiveCamera;
    const sph = new THREE.Spherical().setFromVector3(cam.position);
    sph.phi = Math.max(0.2, Math.min(Math.PI - 0.2, sph.phi + delta));
    cam.position.setFromSpherical(sph);
    interactingRef.current = performance.now();
  };

  const recenter = () => {
    if (!controlsRef.current) return;
    const cam = controlsRef.current.object as THREE.PerspectiveCamera;
    cam.position.set(0, 0, 4);
    interactingRef.current = performance.now();
  };

  return (
    <div className="relative h-screen w-full globe-bg overflow-hidden">
      <div className="absolute inset-0 globe-stars" />
      <Canvas camera={{ position: [0, 0, 4], fov: 45 }}>
        <Scene
          selected={selected}
          hovered={hovered}
          setSelected={handleSelect}
          setHovered={setHovered}
          interactingRef={interactingRef}
          controlsRef={controlsRef}
          cameraTargetRef={cameraTargetRef}
        />
      </Canvas>

      {/* Hover tooltip */}
      {hovered && (
        <div className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-md bg-black/70 px-3 py-1.5 backdrop-blur-sm border border-white/10 text-sm text-white">
          <img src={`https://flagcdn.com/w20/${hovered.code}.png`} alt="" className="h-3 rounded-sm" />
          <span className="font-medium">{hovered.name}</span>
          <span className="text-white/60 text-xs">{hovered.count} visits</span>
        </div>
      )}

      {/* Controls cluster - bottom left */}
      <div className="absolute bottom-6 left-6 select-none">
        <div className="grid grid-cols-3 gap-1.5">
          <ControlBtn onClick={() => zoom(0.8)} label="Zoom in"><Plus className="h-3.5 w-3.5" /></ControlBtn>
          <ControlBtn onClick={() => rotate(-0.3)} label="Rotate left"><ChevronLeft className="h-3.5 w-3.5" /></ControlBtn>
          <ControlBtn onClick={() => tilt(-0.2)} label="Tilt up"><ChevronUp className="h-3.5 w-3.5" /></ControlBtn>
          <ControlBtn onClick={() => zoom(1.25)} label="Zoom out"><Minus className="h-3.5 w-3.5" /></ControlBtn>
          <ControlBtn onClick={() => rotate(0.3)} label="Rotate right"><ChevronRight className="h-3.5 w-3.5" /></ControlBtn>
          <ControlBtn onClick={() => tilt(0.2)} label="Tilt down"><ChevronDown className="h-3.5 w-3.5" /></ControlBtn>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <ControlBtn onClick={recenter} label="Recenter"><Move className="h-3.5 w-3.5" /></ControlBtn>
          <span className="text-white/90 text-lg font-semibold tracking-tight lowercase">globalpulse</span>
        </div>
      </div>
    </div>
  );
}

function ControlBtn({
  onClick,
  children,
  label,
}: {
  onClick: () => void;
  children: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="flex h-7 w-7 items-center justify-center rounded-sm bg-neutral-300/90 hover:bg-white text-neutral-900 shadow-md transition-colors"
    >
      {children}
    </button>
  );
}
