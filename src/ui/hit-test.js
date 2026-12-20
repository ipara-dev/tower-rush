// Map pointer events to canvas coordinates and build sites.

// The canvas is letterboxed with object-fit: contain, so account for the scale and offset.
export function canvasPoint(e, rect, W, H) {
  const scale = Math.min(rect.width / W, rect.height / H);
  return {x: (e.clientX - rect.left - (rect.width - W * scale) / 2) / scale, y: (e.clientY - rect.top - (rect.height - H * scale) / 2) / scale};
}

// Returns the site index under p, or -1. Built towers include their illustrated roof.
export function siteAt(game, p) {
  const hit = game.towers.slice().reverse().find(t => { const [x, y] = game.sites[t.site]; return Math.abs(p.x - x) < 28 && p.y > y - 82 && p.y < y + 22; });
  return hit ? hit.site : game.sites.findIndex(s => Math.hypot(s[0] - p.x, s[1] - p.y) < 34);
}
