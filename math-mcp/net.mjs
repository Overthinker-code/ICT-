import { vec } from "./geometry.mjs";

function netCenter(vertices) {
  return vec.mul(vertices.reduce((sum, vertex) => vec.add(sum, vertex), [0, 0, 0]), 1 / vertices.length);
}

function separatedInPlane(a, b, normal, epsilon) {
  // A shared boundary is allowed; the interiors must stay disjoint.
  return [a, b].some((vertices) => vertices.some((vertex, i) => {
    const edge = vec.sub(vertices[(i + 1) % vertices.length], vertex);
    if (vec.norm(edge) <= epsilon) return false;
    const axis = vec.unit(vec.cross(edge, normal));
    const first = a.map((p) => vec.dot(vec.sub(p, vertex), axis));
    const second = b.map((p) => vec.dot(vec.sub(p, vertex), axis));
    return Math.max(...first) <= Math.min(...second) + epsilon ||
      Math.max(...second) <= Math.min(...first) + epsilon;
  }));
}

export function solidNet(points, faces) {
  if (faces.length < 4) return null;
  const vertices = [...new Set(faces.flat())].map((name) => points[name]);
  const center = netCenter(vertices);
  const span = Math.max(...vertices.map((v) => vec.norm(vec.sub(v, center))));
  const epsilon = Math.max(span * 1e-7, 1e-12);
  const edges = new Map();
  const normals = faces.map((face, i) => {
    const polygon = face.map((name) => points[name]);
    const first = polygon[0];
    const second = polygon[1];
    let normal = vec.cross(vec.sub(second, first), vec.sub(polygon[2], first));
    if (vec.norm(normal) < epsilon * epsilon) return null;
    normal = vec.unit(normal);
    if (vec.dot(normal, vec.sub(center, first)) > 0) normal = vec.mul(normal, -1);
    if (polygon.some((v) => Math.abs(vec.dot(normal, vec.sub(v, first))) > epsilon) ||
        vertices.some((v) => vec.dot(normal, vec.sub(v, first)) > epsilon) ||
        Math.abs(vec.dot(normal, vec.sub(center, first))) < epsilon) return null;
    for (let j = 0; j < face.length; j++) {
      const a = face[j], b = face[(j + 1) % face.length];
      const key = JSON.stringify([a, b].sort());
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({ face: i, a, b });
    }
    return normal;
  });
  if (normals.some((n) => !n) || [...edges.values()].some((pair) => pair.length !== 2)) return null;
  const neighbors = faces.map(() => []);
  for (const [a, b] of edges.values()) {
    neighbors[a.face].push({ ...b, edge: [a.a, a.b] });
    neighbors[b.face].push({ ...a, edge: [b.a, b.b] });
  }
  // Prefer a horizontal lower face. Otherwise choose the face with the most edges.
  const score = (i) => faces[i].length + (normals[i][2] < -0.9999 ? 100 : 0);
  const base = faces.reduce((best, _, i) => score(i) > score(best) ? i : best, 0);
  const queue = [{ index: base }];
  const visited = new Set([base]);
  for (const parent of queue) {
    for (const { face: index, edge } of neighbors[parent.index]) {
      if (visited.has(index)) continue;
      visited.add(index);
      const [a, b] = edge.map((name) => points[name]);
      const axis = vec.unit(vec.sub(b, a));
      const angle = Math.atan2(
        vec.dot(axis, vec.cross(normals[index], normals[parent.index])),
        vec.dot(normals[index], normals[parent.index]),
      );
      queue.push({ index, parent: parent.index, edge, a, axis, angle });
    }
  }
  if (queue.length !== faces.length) return null;
  const east = vec.unit(vec.sub(points[faces[base][1]], points[faces[base][0]]));
  const net = { queue, base, east, normal: vec.mul(normals[base], -1) };
  const flat = netPose(net, points, faces, 1);
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      if (!separatedInPlane(flat[i].vertices, flat[j].vertices, net.normal, epsilon)) return null;
    }
  }
  return net;
}

export function netPose(net, points, faces, progress) {
  const transforms = [];
  return net.queue.map(({ index, parent, edge, a, axis, angle }) => {
    if (parent === undefined) transforms[index] = (p) => p;
    else {
      const radians = angle * progress;
      const c = Math.cos(radians), s = Math.sin(radians);
      transforms[index] = (p) => {
        const v = vec.sub(p, a);
        const rotated = vec.add(vec.add(vec.mul(v, c), vec.mul(vec.cross(axis, v), s)),
          vec.mul(axis, vec.dot(axis, v) * (1 - c)));
        return transforms[parent](vec.add(a, rotated));
      };
    }
    const names = faces[index];
    return { index, parent, edge, names, vertices: names.map((name) => transforms[index](points[name])) };
  });
}
