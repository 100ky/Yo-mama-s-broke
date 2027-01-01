import * as THREE from 'three';

function addPanel(
  scene: THREE.Scene,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  width: number,
  height: number,
  position: readonly [number, number, number],
  rotation: readonly [number, number, number],
  color: THREE.Color,
): void {
  const geometry = new THREE.PlaneGeometry(width, height);
  const material = new THREE.MeshBasicMaterial({ color });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  scene.add(mesh);
  geometries.push(geometry);
  materials.push(material);
}

/**
 * Bakes a warm sunlit retro room environment map for PBR reflections on
 * tinplate toys, chrome trim, glass jars, slot-car rails, and varnished floors.
 */
export function createIndoorEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // Warm cream plaster room shell
  const shellGeo = new THREE.BoxGeometry(24, 14, 24);
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0xe6d4b5,
    side: THREE.BackSide,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.y = 3;
  envScene.add(shell);
  geometries.push(shellGeo);
  materials.push(shellMat);

  // Warm wood floor bounce
  addPanel(
    envScene,
    geometries,
    materials,
    24,
    24,
    [0, -3.9, 0],
    [-Math.PI / 2, 0, 0],
    new THREE.Color(0x8a5f39),
  );

  // Lower dark wainscoting strips so metallic surfaces show crisp horizon contrast
  const wainscotColor = new THREE.Color(0x523924);
  addPanel(
    envScene,
    geometries,
    materials,
    24,
    3.6,
    [0, -2.1, -11.9],
    [0, 0, 0],
    wainscotColor,
  );
  addPanel(
    envScene,
    geometries,
    materials,
    24,
    3.6,
    [0, -2.1, 11.9],
    [0, Math.PI, 0],
    wainscotColor,
  );
  addPanel(
    envScene,
    geometries,
    materials,
    24,
    3.6,
    [-11.9, -2.1, 0],
    [0, Math.PI / 2, 0],
    wainscotColor,
  );
  addPanel(
    envScene,
    geometries,
    materials,
    24,
    3.6,
    [11.9, -2.1, 0],
    [0, -Math.PI / 2, 0],
    wainscotColor,
  );

  // Bright sunlit window panel (warm HDR specular highlight)
  const sunWindow = new THREE.Color().setRGB(3.2, 2.9, 2.35);
  addPanel(
    envScene,
    geometries,
    materials,
    8.5,
    6.5,
    [11.8, 4.2, 2.2],
    [0, -Math.PI / 2, 0],
    sunWindow,
  );

  // Cool sky fill window on opposite wall for subtle rim reflections
  const coolWindow = new THREE.Color().setRGB(1.15, 1.4, 1.8);
  addPanel(
    envScene,
    geometries,
    materials,
    7.5,
    5.5,
    [-11.8, 3.8, -3.5],
    [0, Math.PI / 2, 0],
    coolWindow,
  );

  // Warm overhead ceiling lamp panel
  const ceilingLamp = new THREE.Color().setRGB(2.1, 1.75, 1.25);
  addPanel(
    envScene,
    geometries,
    materials,
    6,
    6,
    [1.5, 9.85, 0],
    [Math.PI / 2, 0, 0],
    ceilingLamp,
  );

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(envScene, 0.04);

  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  pmrem.dispose();

  return envTarget;
}
