import {
  BufferGeometry, DataTexture, Float32BufferAttribute, IcosahedronGeometry, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3,
} from "three";

/** A broken aiming line and a coral tip. Mipmaps keep the ink steady as the ball rolls. */
function alignmentMark() {
  const size = 256, pixels = new Uint8Array(size * size * 4).fill(255);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = Math.abs((i + .5) * 2 / size - 1), y = (j + .5) * 2 / size - 1;
    const tip = y > .29 && y < .63 && x < (.63 - y) * .58;
    const line = x < .086 && ((y > -.31 && y < .2) || (y > -.63 && y < -.43));
    if (tip || line) pixels.set(tip ? [255, 87, 65] : [22, 46, 78], (j * size + i) * 4);
  }
  const map = new DataTexture(pixels, size, size);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** One unit from centre to shell. Each of the 92 geodesic vertices becomes
 * a recessed cup, with a curved inner wall and a lip tangent to the shell. */
export function makeGolfBall(): Mesh {
  const guide = new IcosahedronGeometry(1, 2), source = guide.getAttribute("position");
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  function vertex(p: Vector3, n: Vector3, depth = 0) {
    const index = positions.length / 3;
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    // Cool occlusion inside each recess survives subpixel lighting at phone size.
    colors.push(1 - depth * .51, 1 - depth * .44, 1 - depth * .35);
    // Planar projection along the local YZ meridian puts the mark on both
    // faces with no texture seam at the poles.
    uv.push(.5 + .5 * p.x, .5 + .3 * p.y - .4 * p.z);
    return index;
  }

  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const middle = (a: Vector3, b: Vector3) => a.clone().add(b).normalize();
  for (let i = 0; i < source.count; i += 3) {
    corners.forEach((v, k) => v.fromBufferAttribute(source, i + k).normalize());
    const centre = corners[0].clone().add(corners[1]).add(corners[2]).normalize();
    // Splitting each face at its centre and edge midpoints gives every
    // dimple 10 or 12 spokes. Neighbouring patches share exact boundaries.
    for (let k = 0; k < 3; k++) {
      const axis = corners[k], floor = vertex(axis.clone().multiplyScalar(.96), axis, 1);
      const edges = [middle(axis, corners[(k + 1) % 3]), centre, middle(axis, corners[(k + 2) % 3])];
      let previous: number[] | undefined;
      for (const edge of edges) {
        const tangent = edge.clone().addScaledVector(axis, -axis.dot(edge)).normalize();
        const radial = (offset: number) => axis.clone().addScaledVector(tangent, offset).normalize();
        const lip = radial(.159);
        const spoke = [
          vertex(radial(.09).multiplyScalar(.981), radial(-.29), .39),
          vertex(lip, lip),
          vertex(edge, edge),
        ];
        if (previous) {
          indices.push(floor, previous[0], spoke[0]);
          for (let j = 0; j < 2; j++) {
            indices.push(previous[j], previous[j + 1], spoke[j + 1], previous[j], spoke[j + 1], spoke[j]);
          }
        }
        previous = spoke;
      }
    }
  }
  guide.dispose();
  const geometry = new BufferGeometry().setIndex(indices);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const shell = new MeshStandardMaterial({ vertexColors: true, map: alignmentMark(), roughness: .46 });
  return new Mesh(geometry, shell);
}
