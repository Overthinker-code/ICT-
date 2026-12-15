// Run the canvas models here. The independent checks also run in the
// hosted agent and intentionally do not depend on these imports.
import { surfaceTrial } from "../labs/free-surface.mjs";
import { rainbowReading } from "../labs/rainbow.mjs";
import { exchange } from "../labs/leaf.mjs";
import { lunarReading } from "../labs/lunar.mjs";
import { eclipseReading } from "../labs/eclipses.mjs";
import { frameValues } from "../labs/reference-frames.mjs";
import { pythagorasLayout, squareLayer } from "../labs/dissection.mjs";

export function extraLive(kind, input, p) {
  switch (kind) {
    case "freeSurface":
      return { measurements: { elapsed: null, ...surfaceTrial(p).readings } };
    case "rainbow":
      return { measurements: rainbowReading(p) };
    case "leaf":
      return { measurements: exchange(p.light) };
    case "lunar":
      return { measurements: lunarReading(p.elongation) };
    case "referenceFrames":
      return { measurements: frameValues(input, p) };
    case "eclipses": {
      const { latitude, offset, illuminated, event } = eclipseReading(p);
      return {
        measurements: {
          latitude: Number(latitude.toFixed(3)),
          separation: Math.round(offset),
          illuminated: Number(illuminated.toFixed(1)),
          event,
        },
      };
    }
    case "dissection": {
      if (input.mode === "odd") {
        const k = p.placed;
        if (!Number.isInteger(k) || k < 0 || k > 24) throw new RangeError("拼图层数超出范围。");
        const layers = Array.from({ length: k }, (_, i) => squareLayer(i + 1));
        return { measurements: { side: k, tiles: k * k, layer: k ? 2 * k - 1 : 0, layers } };
      }
      const layout = pythagorasLayout(p.a, p.b, [p.p0, p.p2, p.p3]);
      const { frameArea, triangleArea, pieces } = layout;
      return {
        measurements: {
          frameArea,
          triangleArea,
          remaining: layout.first || layout.last ? layout.remaining : null,
          polygons: pieces.map((piece) => piece.polygon),
        },
      };
    }
    default:
      return null;
  }
}

export function extraControls(kind, p, input) {
  const variants = (...patches) => [p, ...patches.map((patch) => ({ ...p, ...patch }))];
  const scan = (key, values) => values.map((value) => ({ [key]: value }));
  switch (kind) {
    case "freeSurface": {
      const edge = surfaceTrial(p).readings.spillAt;
      const trial = [0, -p.tankAccel, 30, -30, edge * 0.99, edge, edge * 1.01].filter(
        (a) => Math.abs(a) <= 30,
      );
      const gentle = Math.min(
        1,
        (p.gravity * 0.5 * p.tankHeight * Math.min(p.liquidFill, 100 - p.liquidFill)) / (100 * p.tankWidth),
      );
      return variants(
        ...trial.map((tankAccel) => ({ tankAccel, slosh: 0 })),
        ...[0, 14, 50, 100].map((progress) => ({ slosh: 1, progress, tankAccel: gentle })),
      );
    }
    case "rainbow":
      return variants(...[0, 40, 41, 42, 90].map((altitude) => ({ altitude, droplets: 1 })), { droplets: 0 });
    case "leaf":
      return variants(...scan("light", [0, 8, 19, 20, 21, 100]), { light: 20, graph: 1 });
    case "lunar":
      return variants(...scan("elongation", [0, 45, 90, 135, 180, 225, 270, 315, 360]));
    case "eclipses":
      return variants(
        ...[0, 90, 180, 270, 360].flatMap((elongation) =>
          [0, 90].map((node) => ({ elongation, node, inclination: 5.145 })),
        ),
        { elongation: 180, node: 8, inclination: 5.145 },
        { elongation: 180, node: 13, inclination: 5.145 },
        { elongation: 180, node: 90, inclination: 0 },
      );
    case "referenceFrames":
      if (input.mode === "lift")
        return variants(
          ...[0, 1].flatMap((upward) =>
            [0, 12, 24.9, 25, 50, 74.9, 75, 88, 100].map((progress) => ({ upward, progress })),
          ),
        );
      if (input.mode === "wheel")
        return variants(
          ...scan("progress", [0, 25, 50, 75, 100]),
          { markRadius: 0, progress: 50 },
          { markRadius: 1, progress: 0 },
          { markRadius: 1, progress: 50 },
        );
      return variants(
        ...scan("progress", [0, 48, 100]),
        { angularRate: 0, progress: 50 },
        { angularRate: -1, progress: 50 },
      );
    case "dissection":
      if (input.mode === "odd") {
        if (!Number.isInteger(p.n) || p.n < 1 || p.n > 24) return [p];
        return variants(
          ...scan(
            "placed",
            Array.from({ length: p.n + 1 }, (_, i) => i),
          ),
        );
      }
      return variants(
        ...[
          [0, 0, 0],
          [0.5, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [1, 1, 1],
        ].map(([p0, p2, p3]) => ({ p0, p2, p3 })),
      );
    default:
      return [];
  }
}
