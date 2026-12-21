import GlobeLoader from "./ui/GlobeLoader";

export default function BannerText({ shown, text, hideCompass, subText, position }) {
  return (
    <div
      className={`banner-text gb-banner-text ${shown ? 'shown' : 'hidden'} ${hideCompass ? 'gb-banner-text--pill' : 'gb-banner-text--earth'}`}
      style={{
        position: position || 'fixed',
        zIndex: 1000,
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
      }}
    >
      {!hideCompass ? (
        <GlobeLoader />
      ) : (
        <div className="gb-status-pill">
          <span className="gb-status-pill__pulse" aria-hidden="true" />
          <span className="gb-status-pill__text">{text || 'Loading...'}</span>
          {subText ? <span className="gb-status-pill__sub">{subText}</span> : null}
        </div>
      )}
    </div>
  );
}
