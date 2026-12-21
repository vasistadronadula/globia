// Playwire RAMP disabled on Globia website — no external ad scripts are loaded.
export const RAMP_PUB_ID = "";
export const RAMP_WEB_ID = "";

export function rampQue() {
  return () => {};
}

export function preloadRampScript() {}
export function loadRampScript() {}

export function activeUnitIds() {
  return [];
}

export function sweepVideoUnits() {
  return () => {};
}
