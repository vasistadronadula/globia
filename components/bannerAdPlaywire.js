import { memo } from "react";

export function findAdType() {
  return -1;
}

export function inGameAdTypes() {
  return [[728, 90]];
}

function PlaywireAd() {
  return null;
}

export function propsEqual(a, b) {
  return a.selectorId === b.selectorId && a.screenW === b.screenW && a.screenH === b.screenH;
}

export default memo(PlaywireAd, propsEqual);
