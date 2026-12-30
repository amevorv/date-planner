import { useEffect } from 'react';
import { IDEAS, ideaById } from './ideas';
import type { Database, Location, Scope } from './places';
import { useHash, useStored, type Plan } from './lib';
import { LocationBar } from './LocationBar';
import { Plans } from './Plans';
import { Results } from './Results';

const LETTERS = [...new Set(IDEAS.map((idea) => idea.letter))];

const NEARBY: Scope = { kind: 'near', km: 10 };

export function App({ db }: { db: Database }) {
  const route = useHash();
  const [location, setLocation] = useStored<Location | null>('date-planner:ghana-location', null);
  const [scope, setScope] = useStored<Scope>('date-planner:scope', NEARBY);
  const [plans, setPlans] = useStored<Plan[]>('date-planner:plans', []);
  const idea = ideaById(route);
  const showPlans = route === 'plans';
  const open = Boolean(idea) || showPlans;

  useEffect(() => {
    if (open) window.scrollTo(0, 0);
  }, [route, open]);

  const surprise = () => {
    const others = IDEAS.filter((item) => item.id !== idea?.id);
    const pick = others[Math.floor(Math.random() * others.length)];
    if (pick) window.location.hash = `/${pick.id}`;
  };

  return (
    <div className={open ? 'app is-open' : 'app'}>
      <header className="top">
        <a className="brand" href="#/">Date Planner</a>
        <LocationBar db={db} location={location} scope={scope} onScope={setScope}
          onChange={(next) => { setLocation(next); if (scope.kind !== 'near') setScope(NEARBY); }} />
        <a className="plans-link" href="#/plans" aria-current={showPlans ? 'page' : undefined}>
          My dates{plans.length > 0 && <span className="count">{plans.length}</span>}
        </a>
      </header>

      <nav className="ideas" aria-label="Date ideas">
        <div className="ideas-head">
          <h1>Pick a date, A to Z</h1>
          <button className="button" type="button" onClick={surprise}>Surprise us</button>
        </div>
        <ul>
          {LETTERS.map((letter) => (
            <li key={letter}>
              <span className="letter" aria-hidden="true">{letter}</span>
              <div className="pills">
                {IDEAS.filter((item) => item.letter === letter).map((item) => (
                  <a key={item.id} href={`#/${item.id}`} aria-current={item.id === idea?.id ? 'page' : undefined}>
                    {item.name}
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </nav>

      <main className="panel">
        {open && <a className="back" href="#/">All ideas</a>}
        {showPlans && <Plans plans={plans} onRemove={(id) => setPlans(plans.filter((p) => p.id !== id))} />}
        {idea && (
          <Results key={idea.id} db={db} idea={idea} location={location} scope={scope} onScope={setScope}
            onPlan={(plan) => setPlans((old) => [...old, plan])} />
        )}
        {!open && (
          <div className="empty">
            <h2>Where are you two going?</h2>
            <p>Choose an idea and you’ll see places across Ghana, nearest first.</p>
          </div>
        )}
      </main>
    </div>
  );
}
