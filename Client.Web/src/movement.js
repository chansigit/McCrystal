// HumanObject.MoveDelay: the server lets a character take one step every 600 ms, walking
// or running (Server/MirObjects/HumanObject.cs:186, 2494, 2616), and native's own walk and
// run cycles are six frames at 100 ms, so 600 is the cadence on both sides. A step that
// arrives early is queued for retry rather than refused (MirConnection.cs:1164-1181), so
// there is nothing to buy with a safety margin -- the 630 that used to be here was 5 per
// cent of walking speed given away for nothing.
export const MOVE_INTERVAL = 600;
export function blockedTurn(direction, currentDirection, path) {
  return !path.length && Number.isInteger(direction) && direction >= 0 && direction < 8 &&
    direction !== currentDirection ? direction : null;
}
export function walkingPath(direction, pathInDirection) {
  if (!Number.isInteger(direction) || direction < 0 || direction > 7) return [];
  // Native CanWalk tries the facing cell, then its two adjacent directions.
  for (const candidate of [direction, (direction + 1) % 8, (direction + 7) % 8]) {
    const path = pathInDirection(candidate);
    if (path.length) return path.slice(0, 1);
  }
  return [];
}
export function singleDetourStep(directPath, routedPath) {
  const path = directPath.length ? directPath : routedPath;
  return path.slice(0, 1);
}
export function resetMotion(object, location, direction) {
  object.Location = { ...location };
  object.Direction = direction;
  object.from = null;
  object.movedAt = 0;
  object.running = false;
  object.attackStartedAt = null;
  object.struckStartedAt = null;
  object.reviveStartedAt = null;
  object.castUntil = 0;
  object.harvestUntil = 0;
}
export function canPath(grid, from, to) {
  return !!grid && [from, to].every((point) => point && Number.isInteger(point.X) && Number.isInteger(point.Y) && grid.isInside(point.X, point.Y));
}
export function worldScale(width, height) {
  // Keep the viewport inside the server's 16-cell interest radius, with a loading margin.
  return Math.max(1, width / (26 * 48), height / (24 * 32));
}

export function motionPosition(object, now) {
  const t = object.from
    ? Math.max(0, Math.min(1, (now - object.movedAt) / (object.moveDuration || MOVE_INTERVAL)))
    : 1;
  return {
    X: (object.from?.X ?? object.Location.X) + (object.Location.X - (object.from?.X ?? object.Location.X)) * t,
    Y: (object.from?.Y ?? object.Location.Y) + (object.Location.Y - (object.from?.Y ?? object.Location.Y)) * t,
    moving: t < 1,
  };
}

/// <param name="duration">What the move takes, when it is no ordinary step.</param>
export function beginMotion(object, location, now, duration = 0) {
  const distance = Math.max(Math.abs(location.X - object.Location.X), Math.abs(location.Y - object.Location.Y));
  if (!distance) return;
  // Continue from the displayed position, including when a packet arrives mid-step.
  object.from = distance <= 3 || duration ? motionPosition(object, now) : location;
  object.running = distance > 1;
  object.Location = location;
  object.movedAt = now;
  // One frame of slack, so the interpolation does not finish and stall before the next
  // step's packet arrives.
  object.moveDuration = (duration || MOVE_INTERVAL) + 16;
}

export function movementLength(from, path, running, distance = 2) {
  if (!path.length) return 0;
  if (!running || path.length < distance) return 1;
  const dx = path[0].X - from.X;
  const dy = path[0].Y - from.Y;
  for (let i = 1; i < distance; i++) {
    if (path[i].X !== from.X + dx * (i + 1) ||
        path[i].Y !== from.Y + dy * (i + 1)) return 1;
  }
  return distance;
}

// MapControl.MouseDirection. Up to two cells away the signs of the offset decide; further out it
// is eight 45 degree sectors of the screen, where a cell is 48 by 32. By signs alone anything
// not exactly in line was a diagonal, so a click to the right rarely turned the player right.
export function directionTo(from, to) {
  const dx = to.X - from.X, dy = to.Y - from.Y;
  if (!dx && !dy) return -1;
  const near = Math.max(Math.abs(dx), Math.abs(dy)) <= 2;
  const angle = near ? Math.atan2(Math.sign(dx), -Math.sign(dy)) : Math.atan2(dx * 48, -dy * 32);
  return (Math.round(angle / (Math.PI / 4)) + 8) % 8;
}
