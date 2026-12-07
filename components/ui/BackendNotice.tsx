import { Notice } from '@/components/ui/Bits';
import { useServerSlow } from '@/hooks/useLive';
import { useIsOnline } from '@/hooks/useServices';

/** Explains connection problems on the sign-in screens in plain words. */
export function BackendNotice() {
  const online = useIsOnline();
  const slow = useServerSlow();
  if (!online) {
    return (
      <Notice
        icon="wifi-off"
        tone="coral"
        title="You're offline"
        message="Connect to the internet to sign in. The offline demo still works."
      />
    );
  }
  if (slow) {
    return (
      <Notice
        icon="loader"
        tone="honey"
        title="Waking up the Yakap server"
        message="The first request after a quiet period can take up to a minute. Please keep this screen open."
      />
    );
  }
  return null;
}
