/** Golden chevrons on the asphalt that follow the GPS route. */
import * as THREE from 'three';
import type { GpsNavigator } from './gps';
import { groundHeightAt } from './worldData';

const COUNT = 26, STEP = 7;
export class RouteGuide {
  readonly mesh: THREE.InstancedMesh;
  constructor() {
    const s = new THREE.Shape([[-0.95, -0.55], [0, 0.45], [0.95, -0.55], [0.95, 0.05], [0, 1.05], [-0.95, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffb21e, transparent: true, opacity: 0.8, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), COUNT);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3).fill(1), 3);
  }
  update(nav: GpsNavigator, show: boolean, time: number) {
    this.mesh.visible = show && !!nav.route;
    if (!this.mesh.visible) return;
    const p = { x: 0, z: 0, dx: 0, dz: 0 }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    // anchored to the route, so the arrows stay put on the road while the player drives over them
    const first = STEP - (nav.done % STEP); let n = 0;
    for (let i = 0; i < COUNT; i++) {
      const s = first + i * STEP; if (s < 5 || !nav.ahead(s, p)) continue;
      const y = groundHeightAt(p.x, p.z), y2 = groundHeightAt(p.x + p.dx, p.z + p.dz);
      e.set(-Math.atan(y2 - y), Math.atan2(p.dx, p.dz), 0);
      m.compose(v.set(p.x, y + 0.09, p.z), q.setFromEuler(e), one); this.mesh.setMatrixAt(n, m);
      const k = (1 - i / COUNT) * (0.72 + 0.28 * Math.sin(time * 5 - i * 0.55)); this.mesh.setColorAt(n++, c.setScalar(k));
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
