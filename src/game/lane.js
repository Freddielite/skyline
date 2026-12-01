// Smooth driving (0.9.14). Vehicles used to run in straight lines through every tile and, at a turn, jump to the start of the
// next tile on a new axis: that was the teleporting. Here a corner is a curve (a quadratic Bezier from the middle of one tile
// edge to the next, with the corner as its control point), and the lane offset is taken sideways from the heading, so the
// position joins up exactly from one tile to the next and the heading turns smoothly.

// a point on the rounded corner at W, coming in along unit (pux,puy), leaving along (ux,uy), radius R, parameter tau 0..1
function fillet(Wx, Wy, pux, puy, ux, uy, R, tau, out) {
  const a = (1 - tau) * (1 - tau), b = 2 * tau * (1 - tau), c = tau * tau;
  out.x = a * (Wx - pux * R) + b * Wx + c * (Wx + ux * R);
  out.y = a * (Wy - puy * R) + b * Wy + c * (Wy + uy * R);
  out.hx = (1 - tau) * pux + tau * ux; out.hy = (1 - tau) * puy + tau * uy;
}

function finish(out, off) {
  const m = Math.hypot(out.hx, out.hy) || 1; out.hx /= m; out.hy /= m;
  out.x += -out.hy * off; out.y += out.hx * off;                       // the lane: sideways of the heading
  out.ang = Math.atan2(out.hy, out.hx);
  const ax = Math.abs(out.hx) >= Math.abs(out.hy);                     // the nearest tile direction, for things that need one
  out.dx = ax ? Math.sign(out.hx) || 1 : 0; out.dy = ax ? 0 : Math.sign(out.hy) || 1;
  return out;
}

// On a route of waypoints p (tile centres), on segment seg, fraction t of the way: position, heading, angle.
export function polyLane(p, seg, t, off, out) {
  const A = p[seg], B = p[seg + 1], ax = B[0] - A[0], ay = B[1] - A[1], len = Math.hypot(ax, ay) || 0.001, ux = ax / len, uy = ay / len, s = t * len;
  out.x = A[0] + ax * t; out.y = A[1] + ay * t; out.hx = ux; out.hy = uy;
  if (seg > 0) {                                                       // a corner at the start of this segment
    const Z = p[seg - 1], px = A[0] - Z[0], py = A[1] - Z[1], pl = Math.hypot(px, py) || 1, pux = px / pl, puy = py / pl;
    const R = Math.min(0.5, len / 2, pl / 2), dot = pux * ux + puy * uy;
    if (s < R && dot < 0.99 && dot > -0.99) { fillet(A[0], A[1], pux, puy, ux, uy, R, 0.5 + 0.5 * s / R, out); return finish(out, off); }
  }
  if (seg + 2 < p.length) {                                            // a corner at the end
    const C = p[seg + 2], nx = C[0] - B[0], ny = C[1] - B[1], nl = Math.hypot(nx, ny) || 1, nux = nx / nl, nuy = ny / nl;
    const R = Math.min(0.5, len / 2, nl / 2), dot = ux * nux + uy * nuy, dl = len - s;
    if (dl < R && dot < 0.99 && dot > -0.99) { fillet(B[0], B[1], ux, uy, nux, nuy, R, 0.5 - 0.5 * dl / R, out); return finish(out, off); }
  }
  return finish(out, off);
}

// A car on a road tile (cx, cy are the tile centre) that came in along (pax, pay) and leaves along (dx, dy), t = 0..1 across the tile.
export function tileLane(cx, cy, pax, pay, dx, dy, t, off, out) {
  if (!dx && !dy) { dx = pax; dy = pay; } if (!pax && !pay) { pax = dx; pay = dy; } if (!dx && !dy) { dx = 1; pax = 1; }     // no direction yet: straight on
  const dot = pax * dx + pay * dy;
  if (dot > 0.99) { out.x = cx + dx * (t - 0.5); out.y = cy + dy * (t - 0.5); out.hx = dx; out.hy = dy; return finish(out, off); }
  if (dot > -0.99) { fillet(cx, cy, pax, pay, dx, dy, 0.5, t, out); return finish(out, off); }
  // a U-turn at a dead end: a loop that swings out toward the other lane, and comes back on it
  const Ex = cx - pax * 0.5, Ey = cy - pay * 0.5, qx = -pay, qy = pax;     // the entry point and the sideways direction
  const P1x = Ex + pax * 0.8 - qx * 0.28, P1y = Ey + pay * 0.8 - qy * 0.28, P2x = Ex + pax * 0.8 + qx * 0.28, P2y = Ey + pay * 0.8 + qy * 0.28;
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
  out.x = a * Ex + b * P1x + c * P2x + e * Ex; out.y = a * Ey + b * P1y + c * P2y + e * Ey;
  out.hx = 3 * u * u * (P1x - Ex) + 6 * u * t * (P2x - P1x) + 3 * t * t * (Ex - P2x);
  out.hy = 3 * u * u * (P1y - Ey) + 6 * u * t * (P2y - P1y) + 3 * t * t * (Ey - P2y);
  return finish(out, off);
}
