import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_BACKGROUND_PATH, IS_PORTAL_BUILD, accentForSku, backgroundUrlForSku, paintSiteBackground } from '@/lib/siteBackground';
import { asset } from '@/lib/basePath';
import { FREE_SHOP_ITEMS } from '@/shared/shop/freeCustomCatalog';
import { getItem } from '@/shared/shop/catalog';
import {
  addCustomBackgroundEntry,
  compressImageFileToDataUrl,
  loadCustomBackgrounds,
  loadFreeCosmetics,
  removeCustomBackgroundEntry,
  saveFreeCosmetics,
} from './customBackgrounds';
import {
  shopRequest,
  SLOT_FOR_TYPE,
} from './stampShopClient';

const EMPTY_COSMETICS = {
  owned: [],
  equipped: { background: null, nameGlow: null, markerSkin: null },
  emoteOrder: [],
};

const hasOwn = (obj, key) => Boolean(obj && Object.prototype.hasOwnProperty.call(obj, key));

function mergeEntitlementsWithLocal(token) {
  const local = loadFreeCosmetics();
  const baseEquipped = {
    background: token?.cosmetics?.equipped?.background || null,
    nameGlow: token?.cosmetics?.equipped?.nameGlow || null,
    markerSkin: token?.cosmetics?.equipped?.markerSkin || null,
  };
  const baseEmotes = Array.isArray(token?.cosmetics?.emoteOrder) ? token.cosmetics.emoteOrder : [];

  return {
    stamps: 0,
    adFreeUntil: null,
    stampsEnabled: true,
    cosmetics: {
      owned: Array.isArray(token?.cosmetics?.owned) ? token.cosmetics.owned : [],
      equipped: {
        background: hasOwn(local, 'background') ? local.background : baseEquipped.background,
        nameGlow: hasOwn(local, 'nameGlow') ? local.nameGlow : baseEquipped.nameGlow,
        markerSkin: hasOwn(local, 'markerSkin') ? local.markerSkin : baseEquipped.markerSkin,
      },
      emoteOrder: Array.isArray(local?.emoteOrder) ? local.emoteOrder : baseEmotes,
    },
  };
}

function patchSessionCache(entitlements) {
  try {
    const raw = window.localStorage.getItem('wg_session_cache');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.secret) return;
    window.localStorage.setItem('wg_session_cache', JSON.stringify({ ...parsed, ...entitlements }));
  } catch (e) { /* noop */ }
}

function applyBackground(sku) {
  if (IS_PORTAL_BUILD || typeof document === 'undefined') return;
  const customMatch = sku ? loadCustomBackgrounds().find((c) => c.id === sku) : null;
  const url = customMatch?.url || backgroundUrlForSku(sku);
  const accent = customMatch ? null : accentForSku(sku);
  if (url) paintSiteBackground(url, true, accent);
  else paintSiteBackground(asset(DEFAULT_BACKGROUND_PATH), false, null);
}

export default function useStampShop({ session, setSession }) {
  const secret = session?.token?.secret || null;

  const sessionEntitlements = useMemo(
    () => mergeEntitlementsWithLocal(session?.token),
    [session?.token],
  );

  const [patch, setPatch] = useState(null);
  const state = patch || sessionEntitlements || { stamps: 0, adFreeUntil: null, stampsEnabled: true, cosmetics: EMPTY_COSMETICS };

  // Customize is always free and unlocked for all players (signed-in or guest)
  const enabled = true;

  const [customBackgrounds, setCustomBackgrounds] = useState(() => loadCustomBackgrounds());

  const buildItems = useCallback((customList) => {
    const customCards = (customList || []).map((entry) => ({
      sku: entry.id,
      type: 'background',
      name: entry.name,
      url: entry.url,
      path: entry.url,
      price: 0,
      free: true,
      isCustom: true,
      platforms: ['web'],
    }));
    return [...customCards, ...FREE_SHOP_ITEMS];
  }, []);

  const [catalog, setCatalog] = useState(() => ({
    status: 'ready',
    items: buildItems(loadCustomBackgrounds()),
    emotes: [],
    error: null,
  }));
  const [busySku, setBusySku] = useState(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const paintedBackgroundRef = useRef(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const initialBg = stateRef.current?.cosmetics?.equipped?.background;
    if (initialBg && String(initialBg).startsWith('custom_bg_') && paintedBackgroundRef.current === undefined) {
      paintedBackgroundRef.current = initialBg;
      applyBackground(initialBg);
    }
    return () => { mountedRef.current = false; };
  }, []);

  const applyEntitlements = useCallback((entitlements, persistLocal = false) => {
    if (!entitlements) return;

    const nextBackground = entitlements.cosmetics.equipped.background;
    if (paintedBackgroundRef.current === undefined) {
      paintedBackgroundRef.current = stateRef.current?.cosmetics?.equipped?.background ?? null;
    }
    if (paintedBackgroundRef.current !== nextBackground) {
      paintedBackgroundRef.current = nextBackground;
      applyBackground(nextBackground);
    }

    if (persistLocal) {
      saveFreeCosmetics(entitlements.cosmetics.equipped, entitlements.cosmetics.emoteOrder);
      // Allow explicit reset to default Earth background when user picks Earth Default
      try {
        if (!nextBackground && typeof window !== 'undefined') {
          const prev = JSON.parse(window.localStorage.getItem('wg_free_cosmetics') || '{}');
          prev.background = null;
          window.localStorage.setItem('wg_free_cosmetics', JSON.stringify(prev));
        }
      } catch (e) { /* noop */ }
    }

    setPatch(entitlements);
    if (setSession) {
      setSession((prev) => (prev ? { ...prev, token: { ...prev.token, ...entitlements } } : prev));
    }
    patchSessionCache(entitlements);
  }, [setSession]);

  const refreshCatalog = useCallback(() => {
    const customList = loadCustomBackgrounds();
    setCustomBackgrounds(customList);
    setCatalog({
      status: 'ready',
      items: buildItems(customList),
      emotes: [],
      error: null,
    });
  }, [buildItems]);

  const equip = useCallback(async (type, sku) => {
    const slot = SLOT_FOR_TYPE[type];
    if (!slot) return;

    const before = stateRef.current;
    const nextEquipped = {
      ...before.cosmetics.equipped,
      [slot]: sku || null,
    };
    const nextEntitlements = {
      ...before,
      cosmetics: {
        ...before.cosmetics,
        equipped: nextEquipped,
      },
    };

    applyEntitlements(nextEntitlements, true);

    // Optional server sync when signed in and equipping a legacy server SKU
    if (secret && (!sku || getItem(sku))) {
      shopRequest('equip', { token: secret, slot, sku: sku || null }).catch(() => {});
    }
  }, [secret, applyEntitlements]);

  const equipEmotes = useCallback(async (emoteOrder) => {
    const before = stateRef.current;
    const nextList = Array.isArray(emoteOrder) ? emoteOrder : [];
    const nextEntitlements = {
      ...before,
      cosmetics: {
        ...before.cosmetics,
        emoteOrder: nextList,
      },
    };

    applyEntitlements(nextEntitlements, true);

    if (secret) {
      shopRequest('equip', { token: secret, emoteOrder: nextList }).catch(() => {});
    }
  }, [secret, applyEntitlements]);

  const addCustomBackgroundFile = useCallback(async (file, customName) => {
    const dataUrl = await compressImageFileToDataUrl(file);
    const fallbackName = (file?.name || 'Custom Background').replace(/\.[^.]+$/, '');
    const entry = addCustomBackgroundEntry(customName || fallbackName, dataUrl);
    const updated = loadCustomBackgrounds();
    if (mountedRef.current) {
      setCustomBackgrounds(updated);
      setCatalog({ status: 'ready', items: buildItems(updated), emotes: [], error: null });
    }
    await equip('background', entry.id);
    return entry;
  }, [buildItems, equip]);

  const addCustomBackgroundUrl = useCallback(async (url, customName) => {
    const entry = addCustomBackgroundEntry(customName || 'Custom URL', url);
    const updated = loadCustomBackgrounds();
    if (mountedRef.current) {
      setCustomBackgrounds(updated);
      setCatalog({ status: 'ready', items: buildItems(updated), emotes: [], error: null });
    }
    await equip('background', entry.id);
    return entry;
  }, [buildItems, equip]);

  const deleteCustomBackground = useCallback(async (id) => {
    const updated = removeCustomBackgroundEntry(id);
    if (mountedRef.current) {
      setCustomBackgrounds(updated);
      setCatalog({ status: 'ready', items: buildItems(updated), emotes: [], error: null });
    }
    if (stateRef.current?.cosmetics?.equipped?.background === id) {
      await equip('background', null);
    }
  }, [buildItems, equip]);

  // Every customization item is free and unlocked
  const ownedSkus = useMemo(() => {
    const all = new Set(FREE_SHOP_ITEMS.map((i) => i.sku));
    customBackgrounds.forEach((c) => all.add(c.id));
    (state.cosmetics.owned || []).forEach((sku) => all.add(sku));
    return all;
  }, [customBackgrounds, state.cosmetics.owned]);

  const purchase = useCallback(async () => ({ duplicate: false }), []);
  const claimYoutube = useCallback(async () => ({ claimed: true }), []);

  return {
    enabled,
    signedIn: !!secret,
    stamps: 0,
    cosmetics: state.cosmetics,
    ownedSkus,
    adFreeMsLeft: 0,
    catalog,
    busySku,
    customBackgrounds,
    refreshCatalog,
    purchase,
    equip,
    equipEmotes,
    addCustomBackgroundFile,
    addCustomBackgroundUrl,
    deleteCustomBackground,
    youtube: null,
    claimYoutube,
    setBusySku,
  };
}
