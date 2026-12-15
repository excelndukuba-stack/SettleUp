const RECENTER_DISTANCE_METERS = 100;
const METERS_PER_DEGREE = 111_320;

export function shouldRecenterMap(previousCenter, nextCenter) {
  if (!previousCenter) return true;

  let longitudeDelta = nextCenter[0] - previousCenter[0];
  if (longitudeDelta > 180) longitudeDelta -= 360;
  if (longitudeDelta < -180) longitudeDelta += 360;

  const averageLatitude = ((previousCenter[1] + nextCenter[1]) / 2) * (Math.PI / 180);
  const eastWestMeters = longitudeDelta * Math.cos(averageLatitude) * METERS_PER_DEGREE;
  const northSouthMeters = (nextCenter[1] - previousCenter[1]) * METERS_PER_DEGREE;

  return Math.hypot(eastWestMeters, northSouthMeters) >= RECENTER_DISTANCE_METERS;
}
