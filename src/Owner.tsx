import { useState, type FormEvent } from 'react';
import { messageOf } from './service';
import type { useDates } from './useDates';

type Dates = ReturnType<typeof useDates>;

export function Owner({ dates }: { dates: Dates }) {
  return dates.signedIn ? <Codes dates={dates} /> : <SignIn dates={dates} />;
}

function SignIn({ dates }: { dates: Dates }) {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await dates.signIn(password);
    } catch (error) {
      setMessage(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <section>
      <h2>Owner sign-in</h2>
      <p className="lead">For managing codes and seeing the dates people send.</p>
      <form className="stack" onSubmit={submit}>
        <input type="text" name="username" autoComplete="username" value="owner" readOnly hidden />
        <label>
          Master password
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="button solid" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="problem" role="alert">{message || dates.problem}</p>
    </section>
  );
}

function Codes({ dates }: { dates: Dates }) {
  const [label, setLabel] = useState('');
  const [made, setMade] = useState<{ code: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = made ? `${window.location.origin}${window.location.pathname}#/join/${made.code}` : '';

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setCopied(false);
    const code = await dates.createCode(label.trim());
    setBusy(false);
    if (code) {
      setMade({ code, label: label.trim() });
      setLabel('');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section>
      <h2>Access codes</h2>
      <p className="lead">Someone with a code can send you a date. They can’t see your dates.</p>

      <form className="stack" onSubmit={create}>
        <label>
          Who is it for?
          <input type="text" required maxLength={40} autoComplete="off" value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <button className="button solid" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create code'}</button>
      </form>
      <p className="problem" role="alert">{dates.problem}</p>

      {made && (
        <div className="note">
          <p>Code for {made.label}. Copy it now, because it won’t be shown again.</p>
          <p className="code">{made.code}</p>
          <div className="note-actions">
            <button className="button" type="button" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
          </div>
          <p className="link">{link}</p>
        </div>
      )}

      <h3 className="group">Working codes</h3>
      {dates.codes.length === 0 && <p className="group-note">None right now.</p>}
      <ul className="places">
        {dates.codes.map((code) => (
          <li className="place" key={code.id}>
            <div className="place-main">
              <h3>{code.label}</h3>
              <p>Created {new Date(code.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            </div>
            <button className="button" type="button" aria-label={`Cancel code for ${code.label}`}
              onClick={() => { setMade(null); void dates.cancelCode(code.id); }}>
              Cancel code
            </button>
          </li>
        ))}
      </ul>
      <button className="button quiet" type="button" onClick={dates.signOut}>Sign out</button>
    </section>
  );
}
