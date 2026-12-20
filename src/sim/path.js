// A polyline the enemies walk along, measured by distance travelled.
export function createPath(points) {
  const segments = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = segments.reduce((a, b) => a + b, 0);
  const end = points[points.length - 1];
  function pointAt(d) {
    for (let i = 0; i < segments.length; i++) {
      if (d <= segments[i]) {
        const t = d / segments[i];
        return {x: points[i][0] + (points[i + 1][0] - points[i][0]) * t, y: points[i][1] + (points[i + 1][1] - points[i][1]) * t};
      }
      d -= segments[i];
    }
    return {x: end[0], y: end[1]};
  }
  function distanceTo(x, y) {
    let result = 1e9;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
      result = Math.min(result, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
    return result;
  }
  return {points, total, pointAt, distanceTo};
}
