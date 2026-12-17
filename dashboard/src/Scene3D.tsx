import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Html,
  Lightformer,
  RoundedBox,
} from "@react-three/drei";
import { CatmullRomCurve3, Group, MathUtils, Mesh, Vector3 } from "three";

type Props = {
  active: boolean;
  small: boolean;
  onPhase: (phase: number) => void;
  onReady: () => void;
  onLost: () => void;
};
type Point = [number, number, number];
const lime = "#d6ef85";
const LabelPortal = createContext<RefObject<HTMLElement> | undefined>(
  undefined,
);

function Label({
  title,
  subtitle,
  position,
  core = false,
}: {
  title: string;
  subtitle: string;
  position: Point;
  core?: boolean;
}) {
  const portal = useContext(LabelPortal);
  return (
    <Html
      portal={portal}
      center
      position={position}
      zIndexRange={[10, 5]}
      style={{ pointerEvents: "none" }}
    >
      <div className={`scene-label${core ? " scene-label-core" : ""}`}>
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
    </Html>
  );
}

function Device({
  position,
  name,
  via,
  tilt = 0,
  labelAbove = false,
}: {
  position: Point;
  name: string;
  via: string;
  tilt?: number;
  labelAbove?: boolean;
}) {
  return (
    <group position={position}>
      <group rotation={[0, tilt, 0]}>
        <RoundedBox
          args={[1.65, 0.32, 1.1]}
          radius={0.08}
          smoothness={4}
          position={[0, 0.12, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color="#8ca892"
            metalness={0.72}
            roughness={0.3}
          />
        </RoundedBox>
        <RoundedBox
          args={[1.48, 0.07, 0.94]}
          radius={0.05}
          smoothness={4}
          position={[0, 0.3, 0]}
        >
          <meshStandardMaterial
            color="#183e32"
            roughness={0.3}
            metalness={0.55}
          />
        </RoundedBox>
        {[0, 1, 2].map((i) => (
          <mesh
            key={i}
            position={[-0.13 + i * 0.13, 0.345, -0.04]}
            rotation={[0, 0.45, 0]}
          >
            <boxGeometry args={[0.055, 0.015, 0.35 - i * 0.065]} />
            <meshStandardMaterial
              color={lime}
              emissive={lime}
              emissiveIntensity={0.35}
            />
          </mesh>
        ))}
        <mesh position={[0.52, 0.345, 0.27]}>
          <boxGeometry args={[0.15, 0.015, 0.025]} />
          <meshStandardMaterial
            color={lime}
            emissive={lime}
            emissiveIntensity={0.7}
          />
        </mesh>
      </group>
      <Label
        title={name}
        subtitle={via}
        position={labelAbove ? [0, 1.1, -0.6] : [0, 0, 1.8]}
      />
    </group>
  );
}

function Transport({
  points,
  start,
  end,
  clock,
}: {
  points: Point[];
  start: number;
  end: number;
  clock: React.RefObject<number>;
}) {
  const packet = useRef<Mesh>(null);
  const curve = useMemo(
    () => new CatmullRomCurve3(points.map((p) => new Vector3(...p))),
    [points],
  );
  useFrame(() => {
    const progress = (clock.current - start) / (end - start);
    if (packet.current) {
      packet.current.visible = progress >= 0 && progress <= 1;
      packet.current.position.copy(
        curve.getPoint(MathUtils.clamp(progress, 0, 1)),
      );
    }
  });
  return (
    <>
      <mesh>
        <tubeGeometry args={[curve, 48, 0.028, 6, false]} />
        <meshStandardMaterial
          color="#86aa74"
          metalness={0.55}
          roughness={0.38}
          emissive="#a7cd66"
          emissiveIntensity={0.14}
        />
      </mesh>
      <mesh ref={packet}>
        <sphereGeometry args={[0.1, 12, 8]} />
        <meshStandardMaterial
          color={lime}
          emissive={lime}
          emissiveIntensity={3}
          toneMapped={false}
        />
        <pointLight color={lime} intensity={0.5} distance={1.4} />
      </mesh>
    </>
  );
}

function Assembly({ active, small, onPhase, onReady }: Omit<Props, "onLost">) {
  const clock = useRef(0);
  const phase = useRef(-1);
  const top = useRef<Group>(null);
  const { invalidate, camera, gl, size } = useThree();
  const compact = small;
  const x = compact ? 2.35 : 6.8;
  const rear = compact ? -1.85 : -1.15;
  const front = compact ? 2.2 : 2.1;
  const reviewerX = small ? 0 : -1.7;
  const reviewerY = small ? 1.5 : 1;
  const reviewerZ = small ? -1.2 : -0.9;
  const paths = useMemo(
    () => [
      {
        points: [
          [-x, 0.36, rear],
          [-x * 0.6, 0.8, rear - 0.1],
          [-0.9, 0.75, -0.3],
          [0, 0.8, 0],
        ] as Point[],
        start: 0.2,
        end: 2.3,
      },
      {
        points: [
          [reviewerX, reviewerY, reviewerZ],
          [reviewerX * 0.5, reviewerY - 0.05, reviewerZ * 0.5],
          [0, 1.05, 0],
          [0, 0.9, 0],
        ] as Point[],
        start: 2.6,
        end: 4.3,
      },
      {
        points: [
          [0, 0.8, 0],
          [1.4, 0.8, -0.3],
          [x * 0.7, 0.65, rear],
          [x, 0.36, rear],
        ] as Point[],
        start: 4.8,
        end: 6.8,
      },
      {
        points: [
          [0, 0.6, 0],
          [1.3, 0.7, 1.5],
          [x * 0.7, 0.65, front],
          [x, 0.36, front],
        ] as Point[],
        start: 7.2,
        end: 9.3,
      },
      {
        points: [
          [0, 0.6, 0],
          [-1.4, 0.6, 1.6],
          [-x * 0.8, 0.55, front],
          [-x, 0.36, front],
        ] as Point[],
        start: 7.6,
        end: 9.7,
      },
    ],
    [x, rear, front, reviewerX, reviewerY, reviewerZ],
  );
  useEffect(() => {
    invalidate();
  }, [active, invalidate]);
  useEffect(() => {
    camera.zoom = Math.min(
      size.width / (small ? 7.8 : 20),
      size.height / (small ? 7.8 : 6.3),
    );
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, small, invalidate]);
  useEffect(() => {
    const timer = setTimeout(onReady, 200);
    return () => clearTimeout(timer);
  }, [onReady]);
  useFrame((state, delta) => {
    if (!active) return;
    clock.current = (clock.current + Math.min(delta, 0.05)) % 10;
    const next =
      clock.current < 2.5
        ? 0
        : clock.current < 4.6
          ? 1
          : clock.current < 7.1
            ? 2
            : 3;
    if (next !== phase.current) {
      phase.current = next;
      onPhase(next);
    }
    if (top.current) {
      const t = clock.current;
      // The top plate seats when the note lands, then lifts at the loop seam.
      const lift =
        t < 2
          ? 0.25
          : t < 2.5
            ? 0.25 * (1 - (t - 2) / 0.5)
            : t > 9.5
              ? (0.25 * (t - 9.5)) / 0.5
              : 0;
      top.current.position.y = 1.02 + lift;
    }
    camera.position.x = MathUtils.lerp(
      camera.position.x,
      state.pointer.x * 0.28,
      0.025,
    );
    camera.lookAt(0, 0, 0);
    gl.domElement.dataset.time = clock.current.toFixed(2);
    invalidate();
  });
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[-5, 8, 3]} intensity={3} color="#f0f6dd" />
      <pointLight
        position={[3, 4, -3]}
        intensity={20}
        color="#d6ef85"
        distance={15}
      />
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={3}
          position={[0, 6, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[8, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={2}
          position={[-5, 2, 1]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[5, 3, 1]}
          color="#d6ef85"
        />
        <Lightformer
          form="rect"
          intensity={4}
          position={[4, 3, -2]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[2, 5, 1]}
        />
      </Environment>
      <RoundedBox
        args={[compact ? 6.6 : 17, 0.18, 5.6]}
        radius={0.24}
        smoothness={4}
        position={[0, -0.2, 0.65]}
        receiveShadow
      >
        <meshStandardMaterial
          color="#345747"
          metalness={0.45}
          roughness={0.52}
        />
      </RoundedBox>
      <ContactShadows
        position={[0, -0.09, 0]}
        opacity={0.24}
        scale={[compact ? 6.5 : 16.5, 5.3]}
        blur={2.6}
        far={2}
        resolution={256}
        frames={2}
        color="#193e35"
      />
      {paths.map((p, i) => (
        <Transport key={i} {...p} clock={clock} />
      ))}
      <Device
        name="Claude Code"
        labelAbove={!small}
        via="Baton hook · writes"
        position={[-x, 0, rear]}
        tilt={0.12}
      />
      <Device
        name="Codex"
        labelAbove={!small}
        via="baton exec · recalls"
        position={[x, 0, rear]}
        tilt={-0.12}
      />
      <Device
        name="Any MCP client"
        via="Meko MCP server"
        position={[-x, 0, front]}
        tilt={0.12}
      />
      <Device
        name="Cursor"
        via="Meko MCP server"
        position={[x, 0, front]}
        tilt={-0.12}
      />
      {[0, 1, 2, 3].map((i) => (
        <RoundedBox
          key={i}
          args={[2.05, 0.17, 1.65]}
          radius={0.09}
          smoothness={4}
          position={[0, 0.12 + i * 0.22, 0]}
        >
          <meshStandardMaterial
            color={i === 2 ? "#b5d478" : "#50725b"}
            metalness={0.8}
            roughness={0.26}
          />
        </RoundedBox>
      ))}
      <group ref={top} position={[0, 1.02, 0]}>
        <RoundedBox args={[2.05, 0.22, 1.65]} radius={0.1} smoothness={4}>
          <meshStandardMaterial
            color="#d6ef85"
            metalness={0.55}
            roughness={0.27}
          />
        </RoundedBox>
        {[-0.22, 0.22].map((n, i) => (
          <RoundedBox
            key={n}
            args={[0.14, 0.035, 0.65]}
            radius={0.05}
            smoothness={4}
            rotation={[0, -0.45, 0]}
            position={[n, 0.13, i ? 0.12 : -0.12]}
          >
            <meshStandardMaterial
              color="#193e35"
              metalness={0.65}
              roughness={0.28}
            />
          </RoundedBox>
        ))}
      </group>
      <Label
        core
        title="Team memory"
        subtitle="Meko datapack"
        position={small ? [0, -0.3, 5.4] : [0, 0, 3.8]}
      />
      <RoundedBox
        args={[0.5, 0.08, 0.7]}
        position={[reviewerX, reviewerY, reviewerZ]}
        rotation={[0.15, 0.25, 0.1]}
        radius={0.04}
        smoothness={4}
      >
        <meshStandardMaterial
          color="#d6ef85"
          metalness={0.35}
          roughness={0.45}
        />
      </RoundedBox>
      <Label
        title="Reviewer rule"
        subtitle="writes to memory"
        position={[reviewerX, reviewerY + (small ? 1 : 1.15), reviewerZ]}
      />
    </>
  );
}

export default function Scene3D(props: Props) {
  const portal = useRef<HTMLDivElement>(null!);
  return (
    <div className="scene-live" aria-hidden="true">
      <div className="scene-labels" ref={portal} />
      <LabelPortal.Provider value={portal}>
        <Canvas
          orthographic
          frameloop="demand"
          dpr={[1, 1.5]}
          camera={{
            position: [0, 8, 12],
            zoom: props.small ? 45 : 62,
            near: 0.1,
            far: 100,
          }}
          gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
          onCreated={({ gl, camera }) => {
            camera.lookAt(0, 0, 0);
            gl.domElement.addEventListener("webglcontextlost", props.onLost, {
              once: true,
            });
          }}
        >
          <Assembly {...props} />
        </Canvas>
      </LabelPortal.Provider>
    </div>
  );
}
