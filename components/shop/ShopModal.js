import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Modal from '@/components/ui/Modal';
import { useTranslation } from '@/components/useTranslations';
import useStampShop from './useStampShop';
import ShopView from './ShopView';

const EXIT_MS = 220;

export default function ShopModal({ session, setSession, onClose, onReady, coveredEntry = false }) {
  const { t: text, lang } = useTranslation('common');
  const shop = useStampShop({ session, setSession });
  const [open, setOpen] = useState(true);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const readyNotifiedRef = useRef(false);
  useLayoutEffect(() => {
    if (readyNotifiedRef.current) return;
    readyNotifiedRef.current = true;
    if (onReadyRef.current) onReadyRef.current();
  }, []);

  const exitTimerRef = useRef(null);
  useEffect(() => () => {
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
  }, []);

  const requestClose = useCallback(() => {
    if (exitTimerRef.current) return;
    setOpen(false);
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null;
      if (onCloseRef.current) onCloseRef.current();
    }, EXIT_MS);
  }, []);

  return (
    <Modal
      isOpen={open}
      onClose={requestClose}
      variant="shopFullscreen"
      coveredEntry={coveredEntry}
    >
      <ShopView
        shop={shop}
        username={session?.token?.username}
        title="Customize Globia"
        closeLabel={text('close')}
        onClose={requestClose}
        text={text}
        lang={lang}
      />
    </Modal>
  );
}
