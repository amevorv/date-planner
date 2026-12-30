import { useState } from 'react';
import { SERVICE_URL } from './config';
import { today, when, type Plan } from './lib';
import { messageOf } from './service';
import { ShareButton } from './ShareButton';
import type { useDates } from './useDates';

type Dates = ReturnType<typeof useDates>;

export function Plans({ dates }: { dates: Dates }) {
  const { plans, isGuest, signedIn, problem } = dates;
  const sorted = [...plans].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const coming = sorted.filter((p) => p.date >= today());
  const past = { title: 'Past', items: sorted.filter((p) => p.date < today()).reverse() };
  const groups = (
    isGuest
      ? [
          { title: 'Not sent yet', items: coming.filter((p) => !p.sent) },
          { title: 'Sent', items: coming.filter((p) => p.sent) },
          past,
        ]
      : [{ title: 'Coming up', items: coming }, past]
  ).filter((group) => group.items.length > 0);

  return (
    <section>
      <h2>My dates</h2>
      {isGuest && (
        <p className="lead">Choose Send on a date to share it with the person who gave you the code. They only see the ones you send.</p>
      )}
      {SERVICE_URL && !isGuest && (
        <p className="lead">
          {!signedIn && plans.length > 0 && 'These are on this device only. Nobody else can see them. '}
          <a href="#/owner">{signedIn ? 'Access codes and sign out' : 'Owner sign-in'}</a>
        </p>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {groups.length === 0 && (
        <p className="note">No dates yet. Pick an idea, then choose “{isGuest ? 'Pick this' : 'Plan this'}” on a place.</p>
      )}
      {groups.map((group) => (
        <div key={group.title}>
          <h3 className="group">{group.title}</h3>
          <ul className="places">
            {group.items.map((plan) => <PlanRow key={plan.id} plan={plan} dates={dates} />)}
          </ul>
        </div>
      ))}
    </section>
  );
}

function PlanRow({ plan, dates }: { plan: Plan; dates: Dates }) {
  const { isGuest, signedIn } = dates;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const send = async () => {
    setBusy(true);
    setProblem('');
    try {
      await dates.sendPlan(plan);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="place">
      <div className="place-main">
        <h3>{plan.placeName}</h3>
        <p>{plan.ideaName}{plan.address && `, ${plan.address}`}</p>
        {plan.from && <p className="tip">Picked by {plan.from}</p>}
        {plan.sent && !isGuest && <p className="tip">Sent with a code</p>}
        {signedIn && !plan.synced && !plan.sent && <p>Only on this device until you’re back online</p>}
      </div>
      <p className="price">{when(plan)}</p>
      <div className="place-actions">
        {isGuest && !plan.sent && plan.date >= today() && (
          <button className="button solid" type="button" disabled={busy} aria-label={`Send ${plan.placeName}`} onClick={() => void send()}>
            {busy ? 'Sending…' : 'Send'}
          </button>
        )}
        <a href={plan.mapsUrl} target="_blank" rel="noreferrer">Map</a>
        <ShareButton plan={plan} />
        {!plan.sent && (
          <button className="button quiet" type="button" aria-label={`Remove ${plan.placeName}`} onClick={() => void dates.removePlan(plan)}>
            Remove
          </button>
        )}
      </div>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </li>
  );
}
