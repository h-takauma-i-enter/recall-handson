import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { repairStatusLabel, type PartKey, type Recall, type Vehicle } from "./recall";

export type ModelKind = "rav4" | "car-concept";

const modelUrls: Record<ModelKind, string> = {
  rav4: `${import.meta.env.BASE_URL}models/rav4.glb`,
  "car-concept": `${import.meta.env.BASE_URL}models/car-concept.glb`,
};

// PRD 5.8「部位とモデルのパーツの対応」。末尾の * は前方一致を表す。
const partNames: Record<ModelKind, Record<PartKey, string[]>> = {
  "car-concept": {
    seatbelt: ["InteriorSeats*"],
    meter: ["InteriorSteeringDash", "InteriorDashMid"],
    "motor-ecu": ["Engine"],
  },
  rav4: {
    seatbelt: ["Front_Seats", "Rear_Seats"],
    meter: ["Dashboard_Assembly"],
    "motor-ecu": ["Engine_Bay_Occluder"],
  },
};

// Car Conceptのロゴを含むパーツ（PRD 5.8）
const carConceptLogoParts = ["InteriorSteeringEmblem", "License Plate"];

const glowColors = { NOT_REPAIRED: 0xff2020, REPAIRED: 0x10c060 } as const;

// GLTFLoaderはノード名の空白などを置き換えるため、対応表の名前も同じ規則で変換して比べる
function nameMatches(objectName: string, pattern: string): boolean {
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(pattern.replace(/\*$/, ""));
  return pattern.endsWith("*") ? objectName.startsWith(sanitized) : objectName === sanitized;
}

function isInPart(mesh: THREE.Object3D, patterns: string[]): boolean {
  for (let o: THREE.Object3D | null = mesh; o; o = o.parent) {
    if (patterns.some((p) => nameMatches(o!.name, p))) return true;
  }
  return false;
}

type MaterialState = {
  material: THREE.MeshStandardMaterial;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  emissive: THREE.Color;
  emissiveIntensity: number;
};

export function VehicleViewer({
  vehicle,
  onModelLoaded,
}: {
  vehicle: Vehicle;
  onModelLoaded: (kind: ModelKind) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<((recall: Recall | null) => void) | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [focusIndex, setFocusIndex] = useState<number | null>(vehicle.recalls.length > 0 ? 0 : null);
  const focused = focusIndex === null ? null : vehicle.recalls[focusIndex];
  const focusedRef = useRef(focused);
  focusedRef.current = focused;

  useEffect(() => {
    const container = containerRef.current!;
    let disposed = false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setStatus("unavailable");
      return;
    }
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef6ff);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.01, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const resizeObserver = new ResizeObserver(() => {
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    resizeObserver.observe(container);

    // カメラの移動先。全体表示と部位の強調で切り替え、毎フレーム少しずつ近づける。
    const cameraGoal = { position: new THREE.Vector3(), target: new THREE.Vector3() };
    let animating = true;
    const stopAnimating = () => (animating = false);
    const materials: MaterialState[] = [];
    const meshes: { mesh: THREE.Mesh; states: MaterialState[] }[] = [];
    let wholeView = { position: new THREE.Vector3(), target: new THREE.Vector3() };
    let modelKind: ModelKind = "car-concept";
    let glow: { states: MaterialState[]; color: THREE.Color } | null = null;

    function aimAt(box: THREE.Box3, distanceScale: number) {
      const center = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      const direction = camera.position.clone().sub(controls.target).normalize();
      cameraGoal.target.copy(center);
      cameraGoal.position.copy(center).addScaledVector(direction, Math.max(radius * distanceScale, 0.5));
    }

    function focus(recall: Recall | null) {
      for (const s of materials) {
        s.material.transparent = s.transparent;
        s.material.opacity = s.opacity;
        s.material.depthWrite = s.depthWrite;
        s.material.emissive.copy(s.emissive);
        s.material.emissiveIntensity = s.emissiveIntensity;
        s.material.needsUpdate = true;
      }
      glow = null;

      if (!recall) {
        cameraGoal.position.copy(wholeView.position);
        cameraGoal.target.copy(wholeView.target);
        return;
      }

      const patterns = partNames[modelKind][recall.partKey];
      const targetBox = new THREE.Box3();
      const targetStates: MaterialState[] = [];
      for (const { mesh, states } of meshes) {
        if (isInPart(mesh, patterns)) {
          targetBox.expandByObject(mesh);
          targetStates.push(...states);
        }
      }
      const targetSet = new Set(targetStates);
      for (const s of materials) {
        if (targetSet.has(s)) continue;
        s.material.transparent = true;
        s.material.opacity = 0.08;
        s.material.depthWrite = false;
        s.material.needsUpdate = true;
      }
      glow = { states: targetStates, color: new THREE.Color(glowColors[recall.repairStatus]) };
      if (!targetBox.isEmpty()) aimAt(targetBox, 3);
    }

    async function loadModel() {
      const loader = new GLTFLoader();
      for (const kind of ["rav4", "car-concept"] as const) {
        try {
          return { kind, gltf: await loader.loadAsync(modelUrls[kind]) };
        } catch {
          // rav4.glbは任意のファイルなので、読めなければCar Conceptを使う
        }
      }
      return null;
    }

    loadModel().then((loaded) => {
      if (disposed) return;
      if (!loaded) {
        setStatus("unavailable");
        return;
      }
      modelKind = loaded.kind;
      const model = loaded.gltf.scene;

      if (modelKind === "car-concept") {
        model.traverse((o) => {
          if (carConceptLogoParts.some((name) => nameMatches(o.name, name))) o.visible = false;
        });
      }

      // 複数のメッシュが同じマテリアルを共有しているため、メッシュごとに複製してから書き換える。
      // 共有したままだと、強調したい部位と同じマテリアルの別パーツまで光ってしまう。
      model.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const source: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
        const states = source.map((m) => {
          const material = m.clone() as THREE.MeshStandardMaterial;
          if (modelKind === "car-concept" && material.name === "Tireside") {
            material.map = null;
            material.color.set(0x111111);
          }
          return {
            material,
            transparent: material.transparent,
            opacity: material.opacity,
            depthWrite: material.depthWrite,
            emissive: material.emissive.clone(),
            emissiveIntensity: material.emissiveIntensity,
          };
        });
        o.material = Array.isArray(o.material) ? states.map((s) => s.material) : states[0].material;
        meshes.push({ mesh: o, states });
        materials.push(...states);
      });

      scene.add(model);
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      wholeView = {
        target: center,
        position: center.clone().add(new THREE.Vector3(1, 0.6, 1.4).normalize().multiplyScalar(radius * 2.2)),
      };
      camera.position.copy(wholeView.position);
      controls.target.copy(wholeView.target);

      focusRef.current = (recall) => {
        animating = true;
        focus(recall);
      };
      focus(focusedRef.current);
      onModelLoaded(modelKind);
      setStatus("ready");
    });

    // ドラッグ操作を始めたら、カメラの自動移動を止める
    controls.addEventListener("start", stopAnimating);

    const timer = new THREE.Timer();
    renderer.setAnimationLoop(() => {
      timer.update();
      const t = timer.getElapsed();
      if (glow) {
        const intensity = 0.9 + 0.6 * Math.sin(t * 4);
        for (const s of glow.states) {
          s.material.emissive.copy(glow.color);
          s.material.emissiveIntensity = intensity;
        }
      }
      if (animating) {
        camera.position.lerp(cameraGoal.position, 0.08);
        controls.target.lerp(cameraGoal.target, 0.08);
      }
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      focusRef.current = null;
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      for (const s of materials) s.material.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // onModelLoaded は App の state 更新関数なので変わらない
  }, []);

  useEffect(() => {
    focusRef.current?.(focused);
  }, [focused]);

  if (status === "unavailable") {
    return (
      <div className="viewer">
        <h3>3D車両ビュー</h3>
        <p className="unavailable">3D表示を利用できません</p>
      </div>
    );
  }

  return (
    <div className="viewer">
      <h3>3D車両ビュー</h3>
      <div className="canvas" ref={containerRef} role="img" aria-label="3D車両モデル（ドラッグで回転、ホイールで拡大・縮小）">
        {status === "loading" && <span className="canvas-message">3Dモデルを読み込んでいます…</span>}
      </div>
      {vehicle.recalls.length > 0 && (
        <div className="viewer-bar">
          {focused && (
            <p className="focus">
              注目部位：{focused.component}（{repairStatusLabel[focused.repairStatus]}）
            </p>
          )}
          {vehicle.recalls.length > 1 &&
            vehicle.recalls.map((recall, i) => (
              <button type="button" key={recall.recallNumber} onClick={() => setFocusIndex(i)}>
                3Dで部位を見る（{recall.recallNumber}）
              </button>
            ))}
          <button type="button" onClick={() => setFocusIndex(null)}>
            全体表示
          </button>
        </div>
      )}
    </div>
  );
}
