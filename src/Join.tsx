import { useEffect, useRef, useState, type FormEvent } from 'react';
import { checkCode, messageOf } from './service';

export function Join({ code: given, onJoined }: { code: string; onJoined: (code: string) => void }) {
  const [code, setCode] = useState(given);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);

  const join = async (value: string) => {
    setBusy(true);
    setMessage('');
    try {
      await checkCode(value);
      onJoined(value.trim().toUpperCase());
    } catch (error) {
      setMessage(messageOf(error));
      setBusy(false);
    }
  };

  // A shared link already has the code in it, so there's nothing to type.
  useEffect(() => {
    if (!given || tried.current) return;
    tried.current = true;
    void join(given);
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void join(code);
  };

  return (
    <section>
      <h2>Pick our next date</h2>
      <p className="lead">Enter the six-letter code you were given. Dates you send will go to that person.</p>
      <form className="stack" onSubmit={submit}>
        <label>
          Code
          <input className="code-input" type="text" required minLength={6} maxLength={6} autoComplete="off" autoCapitalize="characters"
            spellCheck={false} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </label>
        <button className="button solid" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
      </form>
      <p className="problem" role="alert">{message}</p>
    </section>
  );
}
