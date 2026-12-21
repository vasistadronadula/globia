import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ItemPreview from './ItemPreview';
import EmoteWheel from './EmoteWheel';
import CountryFlag from '../utils/countryFlag';
import { loadMarkerSkinUrls, STOCK_PIN_KEY } from './markerPins';
import { asset } from '@/lib/basePath';
import { DEFAULT_BACKGROUND_PATH } from '@/lib/siteBackground';
import { GLOW_DARK, cachedNameGlowProps } from '@/components/utils/usernameWithFlag';
import { FREE_CATEGORY_ORDER } from '@/shared/shop/freeCustomCatalog';
import {
  CATEGORY_LABEL_KEY,
  DEFAULT_ITEMS,
  SLOT_FOR_TYPE,
  errorKeyFor,
  slotBusyKey,
} from './stampShopClient';
import {
  EMOTE_CATALOG,
  MAX_EMOTE_BAR,
  clearEmoteAt,
  resolveEmoteBar,
  setEmoteAt,
  toEmoteBarIds,
} from '@/shared/emotes/catalog';
import {
  FaPalette,
  FaRotateLeft,
  FaXmark,
  FaImage,
  FaLocationDot,
  FaWandMagicSparkles,
  FaFaceSmile,
  FaLayerGroup,
} from 'react-icons/fa6';

const FAIL_MS = 4200;

const StudioHeader = memo(function StudioHeader({
  sections, activeTab, onSelectTab, totalAllCount, title, closeLabel, onClose,
}) {
  return (
    <header className="gb-studio-head">
      <div className="gb-studio-brand">
        <span className="gb-studio-logo" aria-hidden="true"><FaPalette /></span>
        <h1 className="gb-studio-title">{title}</h1>
        <span className="shopFreeBadge">FREE</span>
      </div>

      <nav className="shopNav gb-shop-tabs" aria-label="Customize categories">
        <button
          type="button"
          className={`shopNav__item ${activeTab === 'all' ? 'shopNav__item--here' : ''}`}
          aria-current={activeTab === 'all' ? 'true' : undefined}
          onClick={() => onSelectTab('all')}
        >
          <FaLayerGroup aria-hidden="true" />
          <span>All</span>
          <span className="gb-tab-count">{totalAllCount}</span>
        </button>
        {sections.map((section) => (
          <button
            key={section.type}
            type="button"
            className={`shopNav__item ${section.type === activeTab ? 'shopNav__item--here' : ''}`}
            aria-current={section.type === activeTab ? 'true' : undefined}
            onClick={() => onSelectTab(section.type)}
          >
            <span>{section.label}</span>
            <span className="gb-tab-count">{section.count}</span>
          </button>
        ))}
      </nav>

      <button
        type="button"
        className="gb-studio-close"
        onClick={onClose}
        aria-label={closeLabel}
      >
        <FaXmark aria-hidden="true" />
        <span>{closeLabel || 'Close'}</span>
      </button>
    </header>
  );
});

function cardKey(item) {
  return item.sku || `emote:${item.emoteId}`;
}

const ShopCard = memo(function ShopCard({
  item,
  equipped,
  inBar,
  busy,
  username,
  markerUrls,
  failMessage,
  text,
  onEquip,
  onToggleEmote,
  onDeleteCustom,
  onPreviewNear,
}) {
  let action;
  if (item.isDefault) {
    action = (
      <button
        type="button"
        className={`shopCard__btn ${equipped ? 'shopCard__btn--on' : 'shopCard__btn--equip'}`}
        onClick={() => onEquip(item)}
        disabled={busy || equipped}
      >
        {equipped ? text('shopEquipped') : text('shopEquip')}
      </button>
    );
  } else if (item.type === 'emote') {
    action = (
      <>
        <button
          type="button"
          className="shopCard__hit"
          onClick={() => onToggleEmote(item)}
          disabled={busy}
          aria-pressed={inBar}
          aria-label={`${item.name} — ${inBar ? text('shopEmoteRemove') : text('shopEmoteAdd')}`}
        />
        <span
          className={`shopCard__tag ${inBar ? 'shopCard__tag--on' : 'shopCard__tag--add'}`}
          aria-hidden="true"
        >
          {inBar ? (
            <>
              <span className="shopCard__tagRest">✓ {text('shopEmoteOnWheel')}</span>
              <span className="shopCard__tagAlt">{text('shopEmoteRemove')}</span>
            </>
          ) : (
            <>＋ {text('shopEmoteAdd')}</>
          )}
        </span>
      </>
    );
  } else {
    action = (
      <button
        type="button"
        className={`shopCard__btn ${equipped ? 'shopCard__btn--on' : 'shopCard__btn--equip'}`}
        onClick={() => onEquip(item)}
        disabled={busy}
      >
        {equipped ? text('shopEquipped') : text('shopEquip')}
      </button>
    );
  }

  return (
    <article
      className={`shopCard ${item.isDefault ? 'shopCard--default' : ''} ${(equipped || (item.type === 'emote' && inBar)) ? 'shopCard--equipped' : ''} ${failMessage ? 'shopCard--nope' : ''}`}
    >
      {item.isCustom && onDeleteCustom && (
        <button
          type="button"
          className="shopCustomRemove"
          aria-label={`Remove ${item.name}`}
          title="Remove custom background"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteCustom(item.sku);
          }}
        >
          ✕
        </button>
      )}

      <ItemPreview
        item={item}
        username={username}
        markerUrls={markerUrls}
        text={text}
        adFreeDailyCap={3}
        adFreeMsLeft={0}
        onNear={onPreviewNear}
      />

      <div className="shopCard__body">
        <div className="gb-card-titleRow">
          <h3 className="shopCard__name">
            <span className="shopCard__nameText">{item.name || text('shopDefaultName')}</span>
            {item.cc && <CountryFlag countryCode={item.cc} size={0.82} marginRight="0" />}
          </h3>
          {(item.isCustom || item.isDefault) && (
            <span className="gb-card-badge">
              {item.isCustom ? 'Custom' : 'Default'}
            </span>
          )}
        </div>

        {action}
      </div>

      {failMessage && (
        <p className="shopCard__fail" role="status">{failMessage}</p>
      )}
    </article>
  );
});

function CustomBackgroundPanel({ onAddFile, onAddUrl, bgSearch, setBgSearch, totalCount }) {
  const fileInputRef = useRef(null);
  const [urlInput, setUrlInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');

  const handleFiles = async (file) => {
    if (!file) return;
    setErr('');
    setUploading(true);
    try {
      await onAddFile(file, nameInput.trim() || undefined);
      setNameInput('');
    } catch (e) {
      setErr(e?.message || 'Failed to read image');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUrlSubmit = async (e) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setErr('');
    setUploading(true);
    try {
      await onAddUrl(urlInput.trim(), nameInput.trim() || 'Custom URL');
      setUrlInput('');
      setNameInput('');
    } catch (e2) {
      setErr(e2?.message || 'Invalid image URL');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="shopCustomPanel">
      <div className="shopCustomPanel__row">
        <div className="shopCustomPanel__upload">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            style={{ display: 'none' }}
            onChange={(e) => handleFiles(e.target.files?.[0])}
          />
          <button
            type="button"
            className="shopCustomBtn"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? 'Saving...' : '+ Add Your Own Image'}
          </button>
          <input
            type="text"
            className="shopCustomInput"
            placeholder="Label (optional)"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            maxLength={40}
          />
        </div>

        <form className="shopCustomPanel__urlForm" onSubmit={handleUrlSubmit}>
          <input
            type="url"
            className="shopCustomInput shopCustomInput--url"
            placeholder="Or paste image URL (https://...)"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
          />
          <button type="submit" className="shopCustomBtn shopCustomBtn--secondary" disabled={uploading || !urlInput.trim()}>
            Apply URL
          </button>
        </form>
      </div>

      <div className="shopCustomPanel__searchRow">
        <input
          type="search"
          className="shopCustomInput shopCustomInput--search"
          placeholder={`Search ${totalCount} free backgrounds (cities, countries, yours)...`}
          value={bgSearch}
          onChange={(e) => setBgSearch(e.target.value)}
        />
      </div>

      {err && <p className="shopCustomPanel__err" role="alert">{err}</p>}
    </div>
  );
}

export default function ShopView({
  shop, username, title, closeLabel, onClose, text: rawText, lang,
}) {
  const {
    cosmetics, catalog, busySku, refreshCatalog, equip, equipEmotes,
    addCustomBackgroundFile, addCustomBackgroundUrl, deleteCustomBackground,
  } = shop;

  const [fail, setFail] = useState(null);
  const failSeqRef = useRef(0);
  const [markerUrls, setMarkerUrls] = useState(null);
  const [bgSearch, setBgSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all');

  const cosmeticsRef = useRef(cosmetics);
  cosmeticsRef.current = cosmetics;
  const emoteGridRef = useRef(null);

  const textRef = useRef(rawText);
  textRef.current = rawText;
  const text = useCallback((key, vars) => textRef.current(key, vars), []);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    refreshCatalog();
    if (!markerRequestedRef.current) {
      markerRequestedRef.current = true;
      loadMarkerSkinUrls().then((urls) => {
        if (mountedRef.current) setMarkerUrls(urls);
      });
    }
  }, [refreshCatalog]);

  const byType = useMemo(() => {
    const groups = {};
    (catalog.items || []).forEach((item) => {
      (groups[item.type] = groups[item.type] || []).push(item);
    });
    return groups;
  }, [catalog.items]);

  const emoteItems = useMemo(() => (
    EMOTE_CATALOG.map((emote) => ({
      sku: emote.sku || null,
      type: 'emote',
      price: 0,
      name: emote.name,
      emoteId: emote.id,
      glyph: emote.glyph,
      fx: emote.fx || null,
      freeEmote: !emote.sku,
    }))
  ), []);

  const sectionTypes = useMemo(
    () => FREE_CATEGORY_ORDER.filter((type) => (
      type === 'emote' ? emoteItems.length > 0 : (byType[type] || []).length > 0
    )),
    [byType, emoteItems],
  );

  const navSections = useMemo(
    () => sectionTypes.map((type) => ({
      type,
      label: text(CATEGORY_LABEL_KEY[type]),
      count: (type === 'emote' ? emoteItems.length : (byType[type] || []).length) + (SLOT_FOR_TYPE[type] ? 1 : 0),
    })),
    [sectionTypes, text, lang, byType, emoteItems],
  );

  const visibleTypes = useMemo(
    () => (activeTab === 'all' ? sectionTypes : sectionTypes.filter((t) => t === activeTab)),
    [activeTab, sectionTypes],
  );

  const totalAllCount = useMemo(
    () => navSections.reduce((sum, s) => sum + s.count, 0),
    [navSections],
  );

  const endEl = useRef(null);

  const markerRequestedRef = useRef(false);
  const onPreviewNear = useCallback((type) => {
    if (type !== 'marker' || markerRequestedRef.current) return;
    markerRequestedRef.current = true;
    loadMarkerSkinUrls().then((urls) => {
      if (mountedRef.current) setMarkerUrls(urls);
    });
  }, []);

  const showFail = useCallback((scope, message) => {
    failSeqRef.current += 1;
    setFail({ at: failSeqRef.current, scope, message });
  }, []);

  useEffect(() => {
    if (!fail) return undefined;
    const id = setTimeout(() => {
      if (mountedRef.current) setFail(null);
    }, FAIL_MS);
    return () => clearTimeout(id);
  }, [fail]);

  const writeEmoteBar = useCallback(async (ids) => {
    setFail(null);
    const owned = FREE_CATEGORY_ORDER && EMOTE_CATALOG.map((e) => e.sku).filter(Boolean);
    try {
      await equipEmotes(toEmoteBarIds(ids, owned), 'emoteOrder');
    } catch (error) {
      showFail('emoteOrder', text(errorKeyFor(error)));
    }
  }, [equipEmotes, text, showFail]);

  const visibleBarIds = useCallback((from) => {
    const cosmeticsNow = from || cosmeticsRef.current;
    const allEmoteSkus = EMOTE_CATALOG.map((e) => e.sku).filter(Boolean);
    return resolveEmoteBar(cosmeticsNow?.emoteOrder, allEmoteSkus).map((e) => e.id);
  }, []);

  const removeEmoteCell = useCallback(async (index) => {
    const current = visibleBarIds();
    const next = clearEmoteAt(current, index);
    if (next === current) return;
    await writeEmoteBar(next);
  }, [visibleBarIds, writeEmoteBar]);

  const toggleEmote = useCallback(async (item) => {
    const id = item.emoteId;
    if (!id) return;
    const current = visibleBarIds();
    const at = current.indexOf(id);
    const next = at >= 0
      ? clearEmoteAt(current, at)
      : setEmoteAt(current, current.length, id);

    if (next === current) {
      showFail(
        cardKey(item),
        at >= 0 ? text('shopEmoteSlotClearLast') : text('shopEmoteWheelFull', { count: MAX_EMOTE_BAR }),
      );
      return;
    }

    setFail(null);
    await writeEmoteBar(next);
  }, [visibleBarIds, writeEmoteBar, showFail, text]);

  const resetEmoteBar = useCallback(async () => {
    setFail(null);
    if ((cosmeticsRef.current?.emoteOrder || []).length === 0) return;
    try {
      await equipEmotes([], 'emoteOrder');
    } catch (error) {
      showFail('emoteOrder', text(errorKeyFor(error)));
    }
  }, [equipEmotes, text, showFail]);

  const scrollToEmoteShelf = useCallback(() => {
    const el = emoteGridRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const onEquip = useCallback(async (item) => {
    setFail(null);
    const slot = SLOT_FOR_TYPE[item.type];
    if (!slot) return;
    const current = cosmeticsRef.current?.equipped?.[slot] ?? null;
    const next = item.isDefault ? null : (current === item.sku ? null : item.sku);
    if (current === next) return;
    try {
      await equip(item.type, next, item.isDefault ? undefined : item.sku);
    } catch (error) {
      showFail(item.isDefault ? slotBusyKey(slot) : item.sku, text(errorKeyFor(error)));
    }
  }, [equip, text, showFail]);

  const allEmoteSkus = useMemo(() => EMOTE_CATALOG.map((e) => e.sku).filter(Boolean), []);
  const bar = resolveEmoteBar(cosmetics.emoteOrder, allEmoteSkus);
  const barIds = bar.map((e) => e.id);
  const barIsDefault = (cosmetics.emoteOrder || []).length === 0;
  const searchQuery = bgSearch.trim().toLowerCase();

  const activeBgItem = (byType.background || []).find((i) => i.sku === cosmetics?.equipped?.background);
  const activeGlowItem = (byType.glow || []).find((i) => i.sku === cosmetics?.equipped?.nameGlow);
  const activePinItem = (byType.marker || []).find((i) => i.sku === cosmetics?.equipped?.markerSkin);

  const rawBg = activeBgItem ? (activeBgItem.url || activeBgItem.path) : DEFAULT_BACKGROUND_PATH;
  const previewBgSrc = !rawBg
    ? asset(DEFAULT_BACKGROUND_PATH)
    : (rawBg.startsWith('data:') || /^https?:\/\//i.test(rawBg) ? rawBg : asset(rawBg));
  const previewGlow = cachedNameGlowProps(cosmetics?.equipped?.nameGlow, GLOW_DARK, { ownBox: true });
  const activePinUrl = markerUrls?.[activePinItem?.sku || STOCK_PIN_KEY];

  return (
    <div className="shop gb-shop-shell">
      <StudioHeader
        sections={navSections}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        totalAllCount={totalAllCount}
        title={title}
        closeLabel={closeLabel}
        onClose={onClose}
      />

      <div className="gb-studio-body">
        {/* Left Sticky Live Loadout Sidebar */}
        <aside className="gb-studio-rail" aria-label="Active loadout preview">
          <div className="gb-loadout-stage" style={{ backgroundImage: `url("${previewBgSrc}")` }}>
            <div className="gb-loadout-scrim" aria-hidden="true" />
            <div className="gb-loadout-stageTop">
              <span className="gb-loadout-kicker">LIVE PREVIEW</span>
              {activePinUrl && (
                <img
                  className="gb-loadout-pin"
                  src={activePinUrl.src}
                  srcSet={activePinUrl.srcSet}
                  alt=""
                  width={28}
                  height={33}
                  draggable={false}
                />
              )}
            </div>
            <div className="gb-loadout-stageBottom">
              <span
                className={`gb-loadout-name wg-name-clip ${previewGlow?.className || ''}`.trim()}
                style={previewGlow?.style}
              >
                {username || 'Globia Explorer'}
              </span>
              <span className="gb-loadout-sub">
                {activeBgItem ? activeBgItem.name : 'Earth from Space'}
              </span>
            </div>
          </div>

          <div className="gb-loadout-slots">
            <div
              className={`gb-slot-row ${activeTab === 'background' ? 'gb-slot-row--active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab('background')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setActiveTab('background'); }}
            >
              <span className="gb-slot-icon"><FaImage aria-hidden="true" /></span>
              <div className="gb-slot-meta">
                <span className="gb-slot-k">Backdrop</span>
                <strong className="gb-slot-v">{activeBgItem ? activeBgItem.name : 'Earth from Space'}</strong>
              </div>
              {activeBgItem && (
                <button
                  type="button"
                  className="gb-slot-reset"
                  title="Reset to 4K Earth"
                  aria-label="Reset backdrop"
                  disabled={busySku === slotBusyKey('background')}
                  onClick={(e) => { e.stopPropagation(); onEquip(DEFAULT_ITEMS.background); }}
                >
                  <FaRotateLeft aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              className={`gb-slot-row ${activeTab === 'glow' ? 'gb-slot-row--active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab('glow')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setActiveTab('glow'); }}
            >
              <span className="gb-slot-icon"><FaWandMagicSparkles aria-hidden="true" /></span>
              <div className="gb-slot-meta">
                <span className="gb-slot-k">Name Glow</span>
                <strong className="gb-slot-v">{activeGlowItem ? activeGlowItem.name : 'None'}</strong>
              </div>
              {activeGlowItem && (
                <button
                  type="button"
                  className="gb-slot-reset"
                  title="Clear name glow"
                  aria-label="Reset name glow"
                  disabled={busySku === slotBusyKey('nameGlow')}
                  onClick={(e) => { e.stopPropagation(); onEquip(DEFAULT_ITEMS.glow); }}
                >
                  <FaRotateLeft aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              className={`gb-slot-row ${activeTab === 'marker' ? 'gb-slot-row--active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab('marker')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setActiveTab('marker'); }}
            >
              <span className="gb-slot-icon"><FaLocationDot aria-hidden="true" /></span>
              <div className="gb-slot-meta">
                <span className="gb-slot-k">Map Pin</span>
                <strong className="gb-slot-v">{activePinItem ? activePinItem.name : 'Default Pin'}</strong>
              </div>
              {activePinItem && (
                <button
                  type="button"
                  className="gb-slot-reset"
                  title="Reset to default pin"
                  aria-label="Reset map pin"
                  disabled={busySku === slotBusyKey('markerSkin')}
                  onClick={(e) => { e.stopPropagation(); onEquip(DEFAULT_ITEMS.marker); }}
                >
                  <FaRotateLeft aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              className={`gb-slot-row ${activeTab === 'emote' ? 'gb-slot-row--active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab('emote')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setActiveTab('emote'); }}
            >
              <span className="gb-slot-icon"><FaFaceSmile aria-hidden="true" /></span>
              <div className="gb-slot-meta">
                <span className="gb-slot-k">Emote Bar</span>
                <strong className="gb-slot-v">
                  {barIds.length} / {MAX_EMOTE_BAR} &nbsp;
                  {bar.slice(0, 4).map((e, i) => <span key={i}>{e.glyph || ''}</span>)}
                </strong>
              </div>
            </div>
          </div>
        </aside>

        <div className="shopMain">
          {visibleTypes.map((type) => {
            let items = type === 'emote' ? emoteItems : (byType[type] || []);
            const rawCount = items.length;
            if (type === 'background' && searchQuery) {
              items = items.filter((item) => (
                (item.name || '').toLowerCase().includes(searchQuery)
                || (item.cc || '').toLowerCase().includes(searchQuery)
              ));
            }
            const sectionSlot = SLOT_FOR_TYPE[type];
            const defaultItem = sectionSlot ? DEFAULT_ITEMS[type] : null;

            return (
              <section
                key={type}
                className="shopSection"
                aria-labelledby={`shopSection-${type}`}
              >
                <header className="shopSection__head">
                  <h2 className="shopSection__title" id={`shopSection-${type}`}>
                    {text(CATEGORY_LABEL_KEY[type])}
                  </h2>
                </header>

                {type === 'background' && (
                  <CustomBackgroundPanel
                    onAddFile={addCustomBackgroundFile}
                    onAddUrl={addCustomBackgroundUrl}
                    bgSearch={bgSearch}
                    setBgSearch={setBgSearch}
                    totalCount={rawCount + 1}
                  />
                )}

                {type === 'emote' && (
                  <EmoteWheel
                    bar={bar}
                    isDefault={barIsDefault}
                    busy={busySku === 'emoteOrder'}
                    failMessage={fail?.scope === 'emoteOrder' ? fail.message : null}
                    landedAt={0}
                    text={text}
                    onRemove={removeEmoteCell}
                    onReset={resetEmoteBar}
                    onAddMore={scrollToEmoteShelf}
                  />
                )}

                <div
                  className={`shop__grid shop__grid--${type}`}
                  ref={type === 'emote' ? emoteGridRef : null}
                >
                  {defaultItem && (!searchQuery || (defaultItem.name || '').toLowerCase().includes(searchQuery)) && (
                    <ShopCard
                      item={defaultItem}
                      equipped={!cosmetics.equipped[sectionSlot]}
                      busy={busySku === slotBusyKey(sectionSlot)}
                      failMessage={fail?.scope === slotBusyKey(sectionSlot) ? fail.message : null}
                      username={username}
                      markerUrls={type === 'marker' ? markerUrls : null}
                      text={text}
                      onEquip={onEquip}
                      onPreviewNear={onPreviewNear}
                    />
                  )}
                  {items.map((item) => {
                    const key = cardKey(item);
                    const slot = SLOT_FOR_TYPE[item.type];
                    return (
                      <ShopCard
                        key={key}
                        item={item}
                        equipped={!!slot && cosmetics.equipped[slot] === item.sku}
                        inBar={!!item.emoteId && barIds.includes(item.emoteId)}
                        failMessage={fail?.scope === key ? fail.message : null}
                        busy={busySku === key}
                        username={username}
                        markerUrls={item.type === 'marker' ? markerUrls : null}
                        text={text}
                        onEquip={onEquip}
                        onToggleEmote={toggleEmote}
                        onDeleteCustom={item.isCustom ? deleteCustomBackground : undefined}
                        onPreviewNear={onPreviewNear}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}

          <div className="shopEnd" ref={endEl} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
