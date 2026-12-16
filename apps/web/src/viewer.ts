import {
  AmbientLight, Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, EdgesGeometry, Euler,
  GreaterDepth, Group, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Raycaster, Scene, Sphere, Vector2,
  Vector3, WebGLRenderer, WebGLRenderTarget, DoubleSide, type Material, type Object3D, type Texture,
} from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Kn5Material, Kn5Node } from '@kn5-inspector/kn5-parser';
import type { Surface } from '@kn5-inspector/track-folder';
import { findGates, findSpawns, type SpawnKind } from './markers.ts';
import { aimAt, createControls, turnAround } from './orbit.ts';
import { isMesh, isShown, type Filter, type Row } from './rows.ts';
import { SURFACE_KINDS, SURFACE_STYLES, surfaceKind, type SurfaceKind } from './surfaces.ts';

export type Mode = 'textured' | 'wireframe' | 'material' | 'surface';
export type CameraMode = 'orbit' | 'fly';

/** Finds the diffuse texture of a material. Undefined when it has none, or it cannot be shown. */
export type TextureSource = (material: Kn5Material, file: string) => Promise<Texture | undefined>;

type MeshNode = Exclude<Kn5Node, { kind: 'base' }>;
type Drawn = {
  row: Row;
  mesh: Mesh<BufferGeometry, Material>;
  shown: boolean;
  /** From the file, as the game measures it. Absent when the mesh is drawn at any distance. */
  lod?: { center: Vector3; near: number; far: number };
};
type Marker = {
  rows: Row[];
  object: Object3D;
  at: Vector3;
  label: HTMLElement;
  /** Spawns keep a minimum size on the screen. */
  scales: boolean;
};

/** A marked mesh that is too small on the screen for its outline to be seen gets a ring with its name. */
type Spot = { at: Vector3; radius: number; element: HTMLElement };

/** Outlines of larger meshes take too long to find. They get a box. */
const MOST_OUTLINED = 100_000;
/** Pixels. The outline of something smaller is a dot. */
const SPOT_RADIUS = 14;
const NO_TEXTURE = new Color('#a3a7a4');
const NO_MATERIAL = new MeshLambertMaterial({ color: '#d14fd1' });
const WALK = { KeyW: [0, 0, -1], KeyS: [0, 0, 1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] } as const;

export class Viewer {
  onSelect: (row: Row | undefined) => void = () => undefined;
  /** The browser dropped everything on the GPU. Textures are not kept in memory, so the track must be opened again. */
  onLost: () => void = () => undefined;
  loadTexture: TextureSource = () => Promise.resolve(undefined);

  private readonly renderer = new WebGLRenderer({ antialias: true });
  readonly hasS3tc = this.renderer.extensions.has('WEBGL_compressed_texture_s3tc');
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(55, 1, 0.1, 20000);
  private readonly controls: ReturnType<typeof createControls>;
  private readonly meshes = new Group();
  private readonly markers = new Group();
  private readonly selection = new Group();
  private readonly labels = document.createElement('div');
  /** Shows what the camera turns around. */
  private readonly pivot = document.createElement('div');
  private readonly geometries = new Map<Kn5Node, BufferGeometry>();
  private readonly materials = new Map<Kn5Material, { color: Color; modes: Partial<Record<Mode, Material>> }>();
  private readonly untextured = new Map<Material, { source: Kn5Material; file: string }>();
  private readonly pressed = new Set<string>();
  private drawn: Drawn[] = [];
  private marks: Marker[] = [];
  private spots: Spot[] = [];
  private surfaces: readonly Surface[] = [];
  private selected: Row | undefined;
  private readonly sky = new Color();
  private mode: Mode = 'textured';
  private useLod = false;
  private dirty = true;
  private lastFrame = 0;
  /** Metres down to what is below the camera, and where and when that was measured. */
  private height = Infinity;
  private readonly measuredAt = new Vector3(Infinity, Infinity, Infinity);
  private lastMeasured = 0;
  private fast = false;
  private readonly container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    const canvas = this.renderer.domElement;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '3D view of the track. Drag to turn, W A S D to move.');
    this.labels.className = 'labels';
    this.labels.ariaHidden = 'true';
    this.pivot.className = 'pivot';
    this.pivot.hidden = true;
    container.append(canvas, this.labels, this.pivot);

    this.updateTheme();
    const sun = new DirectionalLight('#fff6e6', 1.7);
    sun.position.set(0.5, 1, 0.3);
    this.scene.add(new AmbientLight('#ffffff', 0.8), new HemisphereLight('#e6f0f5', '#8c877c', 0.8), sun);
    this.scene.add(this.meshes, this.markers, this.selection);
    // Meshes never move, so their world matrices are set once.
    this.meshes.matrixWorldAutoUpdate = false;

    // Before the controls, which zoom by the distance to the target.
    this.aimBeforeZoom(canvas);
    this.controls = createControls(this.camera, canvas);
    this.controls.addEventListener('change', () => { this.invalidate(); });
    this.camera.position.set(10, 8, 10);
    this.controls.update();

    new ResizeObserver(() => { this.resize(); }).observe(container);
    this.listen(canvas);
    this.renderer.setAnimationLoop((time) => { this.frame(time); });
  }

  /** Shows a layout. Geometry and textures of nodes seen before are reused. The camera looks at all of it, unless told to stay. */
  show(rows: readonly Row[], surfaces: readonly Surface[], keepCamera = false): void {
    this.surfaces = surfaces;
    this.meshes.clear();
    this.clearMarkers();
    this.measuredAt.setScalar(Infinity);
    this.drawn = rows.filter((row) => isMesh(row.node)).map((row) => this.createMesh(row));
    for (const { mesh } of this.drawn) this.meshes.add(mesh);
    this.createMarkers(rows);
    this.setMode(this.mode);
    if (rows.length > 0 && !keepCamera) this.showAll();
  }

  /** Frees everything on the GPU that belongs to the open track. */
  clear(): void {
    this.meshes.clear();
    this.clearMarkers();
    this.drawn = [];
    this.select(undefined);
    for (const geometry of this.geometries.values()) geometry.dispose();
    for (const { modes } of this.materials.values()) {
      for (const material of Object.values(modes)) {
        if (material instanceof MeshLambertMaterial) material.map?.dispose();
        material.dispose();
      }
    }
    this.geometries.clear();
    this.materials.clear();
    this.untextured.clear();
    this.invalidate();
  }

  setFilter(filter: Filter): void {
    for (const item of this.drawn) item.shown = isShown(item.row, filter);
    // Inactive AC objects count in the validator and are normal in real tracks, so they keep their markers.
    const markers = { ...filter, undrawn: true };
    for (const { rows, object } of this.marks) object.visible = rows.every((row) => isShown(row, markers));
    this.invalidate();
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    for (const { row, mesh } of this.drawn) mesh.material = this.materialFor(row);
    this.invalidate();
  }

  setCamera(mode: CameraMode): void {
    this.controls.enabled = mode === 'orbit';
    // Flying starts from a near point, so the clipping planes and speed fit what is close.
    this.keepTarget(mode === 'fly' ? 20 : Math.max(this.distance(), 20));
    this.invalidate();
  }

  /** On: meshes appear at the distances stored in the file, as in the game. Off: the most detailed version, always. */
  setLod(on: boolean): void {
    this.useLod = on;
    this.invalidate();
  }

  /** `related` is marked too, such as the roof over a spawn. */
  select(row: Row | undefined, related: readonly Row[] = []): void {
    this.selected = row;
    for (const child of this.selection.children) if (child instanceof LineSegments2) child.geometry.dispose();
    this.selection.clear();
    for (const { element } of this.spots) element.remove();
    this.spots = [];
    for (const marked of row ? [row, ...related] : []) {
      // Exporters put each mesh in a group of its own, and that group is as good as the mesh.
      const inside = this.drawn.filter((item) => isWithin(item.row, marked));
      const mesh = inside.length === 1 ? inside[0]?.mesh : undefined;
      if (mesh) {
        for (const material of [FILL, FILL_COVERED]) {
          const overlay = new Mesh(mesh.geometry, material);
          overlay.userData.of = mesh;
          this.addMark(overlay, mesh.matrixWorld, 8);
        }
      }
      const bounds = this.boundsOf(marked);
      if (bounds.isEmpty()) continue;
      const size = bounds.getSize(new Vector3()), at = bounds.getCenter(new Vector3());
      const canOutline = mesh && (mesh.geometry.index?.count ?? 0) / 3 <= MOST_OUTLINED;
      const source = canOutline ? mesh.geometry : new BoxGeometry(...size.toArray());
      const edges = new EdgesGeometry(source, 35);
      const outline = new LineSegmentsGeometry().fromEdgesGeometry(edges);
      const matrix = canOutline ? mesh.matrixWorld : new Matrix4().setPosition(at);
      this.addMark(new LineSegments2(outline, OUTLINE_BACK), matrix, 9);
      this.addMark(new LineSegments2(outline, OUTLINE), matrix, 9.5);
      edges.dispose();
      const element = document.createElement('span');
      element.className = 'spot';
      element.append(document.createElement('b'));
      (element.firstChild as HTMLElement).textContent = marked.label;
      this.labels.append(element);
      this.spots.push({ at, radius: size.length() / 2, element });
    }
    for (const mark of this.marks) mark.label.classList.toggle('selected', row !== undefined && mark.rows.includes(row));
    this.invalidate();
  }

  private addMark(object: Object3D, matrix: Matrix4, order: number): void {
    object.matrixAutoUpdate = false;
    object.matrix.copy(matrix);
    object.renderOrder = order;
    this.selection.add(object);
  }

  /** Moves the camera to see all of `rows`. */
  focus(...rows: Row[]): void {
    const bounds = new Box3();
    for (const row of rows) {
      const own = this.boundsOf(row);
      bounds.union(own.isEmpty() ? own.expandByPoint(new Vector3(...positionOf(row))) : own);
    }
    this.lookAt(bounds, 14);
  }

  /** Reads the colours of the current theme from `style.css`. Textures and meshes with textures keep their own. */
  updateTheme(): void {
    const probe = document.createElement('span');
    this.container.append(probe);
    // A custom property holds both themes. The browser picks one when it is used as a colour.
    const read = (target: Color, name: string) => {
      probe.style.color = `var(--${name})`;
      target.setStyle(getComputedStyle(probe).color);
    };
    read(this.sky, 'sky');
    this.scene.background = this.sky;
    for (const { color } of [FILL, FILL_COVERED, OUTLINE]) read(color, 'marked');
    read(OUTLINE_BACK.color, 'marked-2');
    read(UP_MATERIAL.color, 'up');
    read(GATE_MATERIAL.color, 'gate');
    for (const [kind, { color }] of Object.entries(SPAWN_MATERIALS)) read(color, kind);
    for (const [kind, { material, second }] of SURFACE_MATERIALS) {
      read(material.color, `s-${kind}`);
      if (kind !== 'road' && kind !== 'none') read(second, `s-${kind}-2`);
    }
    probe.remove();
    for (const { color, modes: { wireframe } } of this.materials.values()) {
      if (wireframe instanceof MeshBasicMaterial) wireframe.color.copy(this.lineColor(color));
    }
    this.invalidate();
  }

  /** Thin lines need more contrast than faces: darker than the material colour on a light background, lighter on a dark one. */
  private lineColor(color: Color): Color {
    return this.sky.getHSL({ h: 0, s: 0, l: 0 }).l > 0.3 ? color.clone().multiplyScalar(0.6) : color.clone().lerp(WHITE, 0.35);
  }

  /** Draws on the next frame. Nothing is drawn while nothing changes. */
  private invalidate(): void {
    this.dirty = true;
  }

  private createMesh(row: Row): Drawn {
    const node = row.node as MeshNode;
    let geometry = this.geometries.get(node);
    if (!geometry) {
      geometry = new BufferGeometry()
        .setAttribute('position', new BufferAttribute(node.positions, 3))
        .setAttribute('normal', new BufferAttribute(node.normals, 3))
        .setAttribute('uv', new BufferAttribute(node.uvs, 2))
        .setIndex(new BufferAttribute(node.indices, 1));
      this.geometries.set(node, geometry);
    }
    const mesh = new Mesh<BufferGeometry, Material>(geometry);
    mesh.matrixWorld.fromArray(row.world);
    mesh.userData.row = row;
    mesh.onBeforeRender = () => { this.requestTexture(mesh.material); };
    const item: Drawn = { row, mesh, shown: true };
    if (node.kind === 'mesh' && (node.lodIn > 0 || node.lodOut > 0)) {
      item.lod = {
        center: new Vector3(...node.boundingSphere.center).applyMatrix4(mesh.matrixWorld),
        near: node.lodIn, far: node.lodOut > 0 ? node.lodOut : Infinity,
      };
    }
    return item;
  }

  private materialFor(row: Row): Material {
    if (this.mode === 'surface') return (SURFACE_MATERIALS.get(surfaceKind(row.node, this.surfaces)) as PatternMaterial).material;
    const source = row.material;
    if (!source) return NO_MATERIAL;
    let known = this.materials.get(source);
    if (!known) {
      // Steps of the golden ratio keep neighbours in the list apart.
      known = { color: new Color().setHSL(this.materials.size * 0.618034 % 1, 0.55, 0.5), modes: {} };
      this.materials.set(source, known);
    }
    return known.modes[this.mode] ??= this.createMaterial(source, row, known.color);
  }

  private createMaterial(source: Kn5Material, row: Row, color: Color): Material {
    if (this.mode === 'wireframe') return new MeshBasicMaterial({ color: this.lineColor(color), wireframe: true });
    if (this.mode === 'material') return new MeshLambertMaterial({ color });

    const material = new MeshLambertMaterial({ color: NO_TEXTURE });
    this.untextured.set(material, { source, file: row.file });
    if (source.blendMode === 1) material.transparent = true;
    // Alpha to coverage (2) is close enough to a test.
    if (source.alphaTested || source.blendMode === 2) material.alphaTest = 0.5;
    material.depthWrite = (source.depthMode ?? 0) === 0;
    material.depthTest = source.depthMode !== 2;
    return material;
  }

  /** Called for what is really drawn, so textures out of view or range stay in the file. */
  private requestTexture(material: Material): void {
    const wanted = this.untextured.get(material);
    if (!wanted || !(material instanceof MeshLambertMaterial)) return;
    this.untextured.delete(material);
    void this.loadTexture(wanted.source, wanted.file).then((map) => {
      if (!map) return;
      material.map = map;
      material.color.set('#ffffff');
      material.needsUpdate = true;
      this.invalidate();
    });
  }

  private createMarkers(rows: readonly Row[]): void {
    for (const { row, kind } of findSpawns(rows)) {
      const object = new Mesh(SPAWN, SPAWN_MATERIALS[kind]);
      const up = new Mesh(SPAWN_UP, UP_MATERIAL);
      object.add(up);
      object.renderOrder = up.renderOrder = 10;
      new Matrix4().fromArray(row.world).decompose(object.position, object.quaternion, new Vector3());
      this.addMarker({ rows: [row], object, at: object.position, scales: true }, row.node.name, kind);
    }
    for (const { name, left, right } of findGates(rows)) {
      const ends = [left, right].filter((row) => row !== undefined);
      const [from, to] = ends.map((row) => new Vector3(...positionOf(row))) as [Vector3, Vector3?];
      // A side on its own becomes a post.
      const end = to ?? from.clone().add(new Vector3(0, 5, 0));
      const geometry = new LineGeometry().setPositions([...from, ...end]);
      const object = new Line2(geometry, GATE_MATERIAL);
      object.renderOrder = 10;
      const label = to ? name : `${name}: only ${left ? '_L' : '_R'}`;
      this.addMarker({ rows: ends, object, at: from.clone().lerp(end, 0.5), scales: false }, label, 'gate');
    }
  }

  private addMarker(marker: Omit<Marker, 'label'>, text: string, color: SpawnKind | 'gate'): void {
    const label = document.createElement('span');
    label.textContent = text;
    label.style.setProperty('--marker', `var(--${color})`);
    this.labels.append(label);
    marker.object.userData.row = marker.rows[0];
    this.markers.add(marker.object);
    this.marks.push({ ...marker, label });
  }

  private clearMarkers(): void {
    for (const { object } of this.marks) if (object instanceof Line2) object.geometry.dispose();
    this.markers.clear();
    this.labels.replaceChildren();
    this.marks = [];
  }

  /** World bounds of the meshes in a node and below it. */
  private boundsOf(row: Row): Box3 {
    const bounds = new Box3();
    const visit = (at: Row) => {
      const geometry = this.geometries.get(at.node);
      if (geometry) {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        bounds.union((geometry.boundingBox as Box3).clone().applyMatrix4(new Matrix4().fromArray(at.world)));
      }
      at.children.forEach(visit);
    };
    visit(row);
    return bounds;
  }

  /** Looks at the whole track. The ground around it is often far larger, so physical meshes decide when there are any. */
  showAll(): void {
    const bounds = new Box3();
    const physical = this.drawn.filter(({ row }) => row.group === 'physical');
    for (const { row } of physical.length > 0 ? physical : this.drawn) bounds.union(this.boundsOf(row));
    for (const { at } of this.marks) bounds.expandByPoint(at);
    if (bounds.isEmpty()) bounds.setFromCenterAndSize(new Vector3(), new Vector3(10, 10, 10));
    this.camera.position.set(0.35, 0.8, 0.9);
    this.controls.target.set(0, 0, 0);
    this.lookAt(bounds, 5);
  }

  /** Moves the camera to see all of `bounds`, from the side it is on now. */
  private lookAt(bounds: Box3, nearest: number): void {
    const { center, radius } = bounds.getBoundingSphere(new Sphere());
    const back = this.camera.position.clone().sub(this.controls.target).normalize();
    const angle = Math.min(this.camera.fov, this.camera.fov * this.camera.aspect) * Math.PI / 360;
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(back, Math.max(radius / Math.sin(angle), nearest));
    this.camera.lookAt(center);
    this.invalidate();
  }

  private distance(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  /** Puts the orbit target straight ahead of the camera. */
  private keepTarget(distance: number): void {
    this.controls.target.copy(this.camera.position).addScaledVector(this.camera.getWorldDirection(new Vector3()), distance);
  }

  /** Aims the controls at the surface under the cursor. Over the sky they keep the last distance. */
  private aim(x: number, y: number): Vector3 | undefined {
    const point = this.surfaceAt(x, y);
    if (point) aimAt(this.camera, this.controls.target, point);
    return point;
  }

  private aimBeforeZoom(canvas: HTMLCanvasElement): void {
    let last: { x: number; y: number; time: number; point: Vector3 | undefined } | undefined;
    canvas.addEventListener('wheel', ({ clientX: x, clientY: y, timeStamp: time }) => {
      if (!this.controls.enabled) return;
      // Zooming keeps the point under the cursor, so a long scroll needs to find it once. That takes about 10 ms on a large track.
      if (last?.point && time - last.time < 300 && Math.hypot(x - last.x, y - last.y) < 3 && this.pressed.size === 0) {
        aimAt(this.camera, this.controls.target, last.point);
        last.time = time;
      } else last = { x, y, time, point: this.aim(x, y) };
    }, { capture: true, passive: true });
  }

  private listen(canvas: HTMLCanvasElement): void {
    let down: { x: number; y: number; moved: boolean; around?: Vector3 | undefined } | undefined;
    const fingers = new Map<number, PointerEvent>();
    const release = () => {
      down = undefined;
      this.pivot.hidden = true;
    };
    canvas.addEventListener('pointerdown', (event) => {
      canvas.focus();
      release();
      if (event.isPrimary) {
        fingers.clear();
        down = { x: event.clientX, y: event.clientY, moved: false };
      }
      fingers.set(event.pointerId, event);
      if (!this.controls.enabled) canvas.setPointerCapture(event.pointerId);
      else if (down) {
        const point = this.markAt(event.clientX, event.clientY) ?? this.surfaceAt(event.clientX, event.clientY);
        if (point) aimAt(this.camera, this.controls.target, point);
        // With another button, or a key held, the controls pan.
        if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey) down.around = point ?? this.controls.target.clone();
      } else {
        const [a, b] = [...fingers.values()];
        if (a && b) this.aim((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      }
    });
    canvas.addEventListener('webglcontextlost', () => { this.onLost(); });
    canvas.addEventListener('pointermove', (event) => {
      if (fingers.has(event.pointerId)) fingers.set(event.pointerId, event);
      if (!down || !event.isPrimary) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) down.moved = true;
      if (this.controls.enabled) {
        if (!down.around) return;
        if (down.moved && this.pivot.hidden) this.showPivot(down.around);
        const perPixel = 2 * Math.PI / canvas.clientHeight, distance = this.distance();
        turnAround(this.camera, down.around, -event.movementX * perPixel, -event.movementY * perPixel);
        this.keepTarget(distance);
        this.invalidate();
        return;
      }
      const turn = new Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      turn.y -= event.movementX * 0.003;
      turn.x = Math.max(-1.55, Math.min(1.55, turn.x - event.movementY * 0.003));
      const distance = this.distance();
      this.camera.quaternion.setFromEuler(turn);
      this.keepTarget(distance);
      this.invalidate();
    });
    canvas.addEventListener('pointerup', (event) => {
      if (down && !down.moved && event.button === 0) this.onSelect(this.pick(event));
      fingers.delete(event.pointerId);
      release();
    });
    canvas.addEventListener('pointercancel', (event) => {
      fingers.delete(event.pointerId);
      release();
    });
    canvas.addEventListener('keydown', (event) => {
      if (event.code in WALK && !event.metaKey && !event.ctrlKey) this.pressed.add(event.code);
      this.fast = event.shiftKey;
    });
    window.addEventListener('keyup', (event) => {
      this.pressed.delete(event.code);
      this.fast = event.shiftKey;
    });
    canvas.addEventListener('blur', () => { this.pressed.clear(); });
  }

  /** It stays there while the camera turns. */
  private showPivot(point: Vector3): void {
    const { x, y } = point.clone().project(this.camera);
    this.pivot.style.left = `${(x + 1) * 50}%`;
    this.pivot.style.top = `${(1 - y) * 50}%`;
    this.pivot.hidden = false;
  }

  private walk(seconds: number): void {
    const step = new Vector3();
    for (const code of this.pressed) step.add(new Vector3(...WALK[code as keyof typeof WALK]));
    if (step.lengthSq() === 0) return;
    step.applyQuaternion(this.camera.quaternion).setLength(seconds * (this.fast ? 150 : 30));
    this.camera.position.add(step);
    this.controls.target.add(step);
    this.invalidate();
  }

  private rayAt(x: number, y: number): Raycaster {
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((x - left) / width * 2 - 1, 1 - (y - top) / height * 2), this.camera);
    return ray;
  }

  private visibleMeshes(): Mesh<BufferGeometry, Material>[] {
    return this.drawn.filter(({ mesh }) => mesh.visible).map(({ mesh }) => mesh);
  }

  /** The place of the label or marker there. Zooming does not use it, since it may be beside or above the surface. */
  private markAt(x: number, y: number): Vector3 | undefined {
    const ray = this.rayAt(x, y);
    ray.params.Line2 = { threshold: 8 };
    const mark = this.marks.find(({ label }) => {
      const box = label.getBoundingClientRect();
      return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    }) ?? this.marks.find(({ object }) => object.visible && ray.intersectObject(object).length > 0);
    return mark?.at.clone();
  }

  /** The first surface that is really drawn there. Undefined over the sky. */
  private surfaceAt(x: number, y: number): Vector3 | undefined {
    const hits = this.rayAt(x, y).intersectObjects<Mesh<BufferGeometry, Material>>(this.visibleMeshes());
    return hits.find(({ object }) => !this.isHole(object, x, y))?.point;
  }

  /** Whether the texture is see-through there, as between leaves and in a fence. Draws the mesh alone in one pixel to find out. */
  private isHole({ geometry, material, matrixWorld }: Mesh<BufferGeometry, Material>, x: number, y: number): boolean {
    if (!(material instanceof MeshLambertMaterial) || !material.map || (material.alphaTest === 0 && !material.transparent)) return false;
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    PROBE.map = material.map;
    PROBE.alphaTest = material.alphaTest || 0.1;
    PROBE.side = material.side;
    const mesh = new Mesh(geometry, PROBE);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrixWorld);
    const alpha = this.renderer.getClearAlpha(), pixel = new Uint8Array(4);
    this.camera.setViewOffset(width, height, x - left - 0.5, y - top - 0.5, 1, 1);
    this.renderer.setClearAlpha(0);
    this.renderer.setRenderTarget(PIXEL);
    this.renderer.render(mesh, this.camera);
    this.renderer.readRenderTargetPixels(PIXEL, 0, 0, 1, 1, pixel);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearAlpha(alpha);
    this.camera.clearViewOffset();
    return pixel[3] === 0;
  }

  /** The height decides how close things can be to the camera. Finding it takes a while on a large track, so not on every frame. */
  private measureHeight(time: number): void {
    const { position } = this.camera;
    if (position.distanceTo(this.measuredAt) <= Math.min(this.height, 100) * 0.1) return;
    if (time - this.lastMeasured < 200) {
      this.invalidate();
      return;
    }
    this.height = new Raycaster(position, new Vector3(0, -1, 0)).intersectObjects(this.visibleMeshes())[0]?.distance ?? Infinity;
    this.measuredAt.copy(position);
    this.lastMeasured = time;
  }

  private pick(event: PointerEvent): Row | undefined {
    const ray = this.rayAt(event.clientX, event.clientY);
    ray.params.Line2 = { threshold: 8 };
    const hit = (objects: Object3D[]) => {
      let object = ray.intersectObjects(objects)[0]?.object;
      while (object && !object.userData.row) object = object.parent ?? undefined;
      return object?.userData.row as Row | undefined;
    };
    // Markers are drawn over everything, so they are also hit first.
    return hit(this.marks.filter(({ object }) => object.visible).map(({ object }) => object))
      ?? hit(this.visibleMeshes());
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private frame(time: number): void {
    // After a pause in drawing the gap would be one long step.
    this.walk(Math.min(time - this.lastFrame, 100) / 1000);
    this.lastFrame = time;
    if (!this.dirty) return;
    this.dirty = false;

    const eye = this.camera.position;
    // As far out as possible, since it keeps depth precise far away. Near the ground there are things close by, also when looking far.
    this.measureHeight(time);
    this.camera.near = Math.max(0.1, Math.min(5, Math.min(this.height, this.distance()) * 0.05));
    this.camera.updateProjectionMatrix();
    for (const { row, mesh, shown, lod } of this.drawn) {
      const distance = lod && this.useLod ? eye.distanceTo(lod.center) : 0;
      mesh.visible = shown && (!lod || row === this.selected || (distance >= lod.near && distance < lod.far));
    }
    // A hidden node that is selected keeps its outline only.
    for (const child of this.selection.children) if (child.userData.of) child.visible = (child.userData.of as Object3D).visible;
    for (const { object, at, scales } of this.marks) if (scales) object.scale.setScalar(Math.max(1, eye.distanceTo(at) * 0.006));
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  /** Puts each label over its marker and leaves out those that would cover another. */
  private placeLabels(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    const taken: [number, number, number][] = [];
    // The selected one first, then the few gates, then what is nearest.
    const rank = (mark: Marker) => this.selected && mark.rows.includes(this.selected) ? -2 : mark.scales ? mark.at.distanceToSquared(this.camera.position) : -1;
    const ranked = this.marks.map((mark) => ({ mark, rank: rank(mark) })).sort((a, b) => a.rank - b.rank);
    for (const { mark } of ranked) {
      const point = mark.at.clone().project(this.camera);
      const x = (point.x + 1) / 2 * width, y = (1 - point.y) / 2 * height;
      const half = (mark.label.textContent.length * 6.5 + 12) / 2;
      const free = mark.object.visible && point.z < 1 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1
        && taken.every(([otherX, otherY, otherHalf]) => Math.abs(x - otherX) > half + otherHalf || Math.abs(y - otherY) > 20);
      mark.label.hidden = !free;
      if (!free) continue;
      taken.push([x, y, half]);
      mark.label.style.transform = `translate(-50%, -170%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    const perPixel = 2 * Math.tan(this.camera.fov * Math.PI / 360) / height;
    for (const { at, radius, element } of this.spots) {
      const point = at.clone().project(this.camera);
      element.hidden = point.z >= 1 || radius / (at.distanceTo(this.camera.position) * perPixel) > SPOT_RADIUS;
      element.style.transform = `translate(${((point.x + 1) / 2 * width).toFixed(1)}px, ${((1 - point.y) / 2 * height).toFixed(1)}px)`;
    }
  }
}

const positionOf = ({ world }: Row) => [world[12] ?? 0, world[13] ?? 0, world[14] ?? 0] as const;

function isWithin(row: Row, top: Row): boolean {
  for (let at: Row | undefined = row; at; at = at.parent) if (at === top) return true;
  return false;
}

const WHITE = new Color('#ffffff');
/** For `isHole`. */
const PROBE = new MeshBasicMaterial();
const PIXEL = new WebGLRenderTarget(1, 1);
/** Colours come from `updateTheme`. */
const OVER = { depthTest: false, transparent: true };
/**
 * What is selected, in every mode: a fill, weaker where something covers it, and an outline over everything. The outline has a
 * light edge, since no single colour stands out from every texture, material and surface.
 */
const FILL = new MeshBasicMaterial({ opacity: 0.5, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const FILL_COVERED = new MeshBasicMaterial({ opacity: 0.3, transparent: true, depthWrite: false, side: DoubleSide, depthFunc: GreaterDepth, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const OUTLINE = new LineMaterial({ linewidth: 2, ...OVER });
const OUTLINE_BACK = new LineMaterial({ linewidth: 5, ...OVER });
type PatternMaterial = { material: MeshLambertMaterial; second: Color };
/** Patterns have a fixed size on the screen, so they look the same near, far and in the legend. */
const SURFACE_MATERIALS = new Map(SURFACE_KINDS.map((kind): [SurfaceKind, PatternMaterial] => {
  const { pattern } = SURFACE_STYLES[kind];
  const second = new Color();
  const isGap = kind === 'none';
  // Both sides, since a wall seen from behind has physics too. What has none gives way to physics at the same place.
  const material = new MeshLambertMaterial({ side: DoubleSide, polygonOffset: isGap, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  material.customProgramCacheKey = () => kind;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.second = { value: second };
    shader.fragmentShader = `uniform vec3 second;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 p = gl_FragCoord.xy / ${Math.min(devicePixelRatio, 2).toFixed(2)};
      if (${pattern}) ${isGap ? 'discard' : 'diffuseColor.rgb = second'};`);
  };
  return [kind, { material, second }];
}));
const UP_MATERIAL = new MeshBasicMaterial(OVER);
const GATE_MATERIAL = new LineMaterial({ linewidth: 4, ...OVER });
const SPAWN_MATERIALS = {
  start: new MeshBasicMaterial(OVER),
  pit: new MeshBasicMaterial(OVER),
  hotlap: new MeshBasicMaterial(OVER),
};
/** A 4 m arrow along local +Z, the driving direction, and a 2 m bar along local +Y. */
const SPAWN = mergeGeometries([
  new CylinderGeometry(0.12, 0.12, 2.8).rotateX(Math.PI / 2).translate(0, 0, 1.4),
  new ConeGeometry(0.45, 1.2).rotateX(Math.PI / 2).translate(0, 0, 3.4),
]);
const SPAWN_UP = new CylinderGeometry(0.08, 0.08, 2).translate(0, 1, 0);
