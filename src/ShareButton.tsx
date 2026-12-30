import { when, type Plan } from './lib';

/** Opens the phone's share sheet, or WhatsApp where there isn't one. */
export function ShareButton({ plan }: { plan: Plan }) {
  const share = async () => {
    const place = [plan.placeName, plan.address].filter(Boolean).join(', ');
    const text = `${plan.ideaName} on ${when(plan)}: ${place}. ${plan.mapsUrl}`;
    if (!('share' in navigator)) {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      return;
    }
    try {
      await navigator.share({ text });
    } catch {
      // Closing the share sheet lands here too, and needs no message.
    }
  };
  return (
    <button className="button quiet" type="button" aria-label={`Share ${plan.placeName}`} onClick={() => void share()}>
      Share
    </button>
  );
}
