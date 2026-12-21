import { SITE_BG_PATH_RE } from '@/lib/siteBackground';

export const CUSTOM_BGS_STORAGE_KEY = 'wg_custom_bgs';
export const FREE_COSMETICS_STORAGE_KEY = 'wg_free_cosmetics';
const MAX_CUSTOM_BACKGROUNDS = 8;

function hasStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function loadCustomBackgrounds() {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_BGS_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item) => item
        && typeof item.id === 'string'
        && typeof item.url === 'string'
        && SITE_BG_PATH_RE.test(item.url),
    );
  } catch (e) {
    return [];
  }
}

export function saveCustomBackgrounds(list) {
  if (!hasStorage()) return false;
  try {
    window.localStorage.setItem(CUSTOM_BGS_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    return false;
  }
}

export function getCustomBackgroundUrl(sku) {
  if (!sku || typeof sku !== 'string' || !sku.startsWith('custom_')) return null;
  const hit = loadCustomBackgrounds().find((item) => item.id === sku);
  return hit ? hit.url : null;
}

export function loadFreeCosmetics() {
  if (!hasStorage()) return null;
  try {
    const raw = window.localStorage.getItem(FREE_COSMETICS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      background: typeof parsed.background === 'string' ? parsed.background : null,
      nameGlow: typeof parsed.nameGlow === 'string' ? parsed.nameGlow : null,
      markerSkin: typeof parsed.markerSkin === 'string' ? parsed.markerSkin : null,
      emoteOrder: Array.isArray(parsed.emoteOrder) ? parsed.emoteOrder : null,
    };
  } catch (e) {
    return null;
  }
}

export function saveFreeCosmetics(equipped, emoteOrder) {
  if (!hasStorage()) return;
  try {
    const prev = loadFreeCosmetics() || {};
    const next = {
      background: equipped?.background ?? prev.background ?? null,
      nameGlow: equipped?.nameGlow ?? prev.nameGlow ?? null,
      markerSkin: equipped?.markerSkin ?? prev.markerSkin ?? null,
      emoteOrder: Array.isArray(emoteOrder) ? emoteOrder : (prev.emoteOrder ?? null),
    };
    window.localStorage.setItem(FREE_COSMETICS_STORAGE_KEY, JSON.stringify(next));
  } catch (e) { /* storage disabled / full */ }
}

export async function compressImageFileToDataUrl(file) {
  if (!file || typeof document === 'undefined') {
    throw new Error('No file selected');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file'));
      el.src = objectUrl;
    });
    const maxW = 1920;
    const maxH = 1080;
    const scale = Math.min(1, maxW / (img.naturalWidth || maxW), maxH / (img.naturalHeight || maxH));
    const width = Math.max(1, Math.round((img.naturalWidth || maxW) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxH) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', 0.82);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    }
    if (!SITE_BG_PATH_RE.test(dataUrl)) {
      throw new Error('Unsupported image encoding');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function addCustomBackgroundEntry(name, url) {
  const cleanUrl = (url || '').trim();
  if (!SITE_BG_PATH_RE.test(cleanUrl)) {
    throw new Error('Invalid image URL. Use https://..., a local image upload, or a valid image file.');
  }
  const label = (name || 'Custom Background').trim().slice(0, 40) || 'Custom Background';
  const entry = {
    id: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: label,
    url: cleanUrl,
    type: 'background',
    free: true,
    isCustom: true,
    price: 0,
  };
  const existing = loadCustomBackgrounds().filter((item) => item.url !== cleanUrl);
  const next = [entry, ...existing].slice(0, MAX_CUSTOM_BACKGROUNDS);
  if (!saveCustomBackgrounds(next)) {
    // If localStorage quota is tight with multiple large uploads, retry keeping only latest 2
    const trimmed = [entry, ...existing].slice(0, 2);
    if (!saveCustomBackgrounds(trimmed)) {
      if (!saveCustomBackgrounds([entry])) {
        throw new Error('Browser storage full — remove an old custom background or use an image URL.');
      }
    }
  }
  return entry;
}

export function removeCustomBackgroundEntry(id) {
  const existing = loadCustomBackgrounds();
  const next = existing.filter((item) => item.id !== id);
  saveCustomBackgrounds(next);
  return next;
}
