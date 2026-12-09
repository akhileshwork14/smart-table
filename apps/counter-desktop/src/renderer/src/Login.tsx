import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Banner, Field } from './ui';
import type { SessionUser } from './types';

interface Captcha { id: string; svg: string }
type Step = 'creds' | 'captcha' | 'otp';

const captchaSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

// Counter Login is the only option on this screen (no Manager/Waiter login here).
// Three steps: 1) username + password  2) captcha, then a code is emailed  3) enter the code.
export default function Login({ onSignedIn }: { onSignedIn: (u: SessionUser) => void }) {
  const [step, setStep] = useState<Step>('creds');
  const [code, setCode] = useState(() => { try { return localStorage.getItem('restaurantCode') ?? ''; } catch { return ''; } });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [answer, setAnswer] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [lockLeft, setLockLeft] = useState(0);     // seconds until the account unlocks
  const [resendLeft, setResendLeft] = useState(0); // seconds until another code can be requested
  const [showServer, setShowServer] = useState(false);
  const [apiUrl, setApiUrl] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => { window.desktop.getConfig().then((c) => { setApiUrl(c.apiUrl); setWebUrl(c.customerWebUrl); }); }, []);

  // One timer drives both countdowns.
  useEffect(() => {
    if (lockLeft <= 0 && resendLeft <= 0) return;
    const id = setInterval(() => {
      setLockLeft((n) => Math.max(0, n - 1));
      setResendLeft((n) => Math.max(0, n - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [lockLeft > 0, resendLeft > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (step === 'otp') otpRef.current?.focus(); }, [step]);

  const locked = lockLeft > 0;
  const lockText = `${Math.floor(lockLeft / 60)}:${String(lockLeft % 60).padStart(2, '0')}`;

  function restart(message?: string) {
    setStep('creds'); setChallengeId(''); setCaptcha(null); setAnswer(''); setOtp(''); setInfo(null);
    setError(message ?? null);
  }

  /** Shared handling of error responses. Returns true if it handled the response. */
  function handleFailure(r: { status: number; data: any }): boolean {
    const d = r.data ?? {};
    if (d.captcha?.id) { setCaptcha(d.captcha); setAnswer(''); }
    if (r.status === 423) {
      setLockLeft(Number(d.retryAfterSeconds) || 900);
      restart(d.message ?? 'Account locked. Try again later.');
    } else if (r.status === 410) restart('This sign-in expired. Please start again.');
    else if (r.status === 401 && typeof d.attemptsRemaining === 'number') {
      setError(`${d.message}. ${d.attemptsRemaining} attempt${d.attemptsRemaining === 1 ? '' : 's'} left before the account is locked for 15 minutes.`);
    } else if (r.status === 409 && d.retryAfterSeconds) { setResendLeft(Number(d.retryAfterSeconds)); setError(d.message); }
    else if (r.status === 429) setError('Too many requests. Wait a minute and try again.');
    else setError(Array.isArray(d.message) ? d.message.join(', ') : d.message ?? `Request failed (${r.status})`);
    return true;
  }

  async function submitCreds(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await window.desktop.loginStart(code.trim().toLowerCase(), username.trim(), password);
    setBusy(false);
    if (r.status === 200 && r.data?.step === 'otp') {
      try { localStorage.setItem('restaurantCode', code.trim().toLowerCase()); } catch { /* ignore */ }
      setPassword(''); // the password is not needed again
      setChallengeId(r.data.challengeId); setMaskedEmail(r.data.maskedEmail); setCaptcha(r.data.captcha);
      setAnswer(''); setStep('captcha');
    } else handleFailure(r);
  }

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    if (!captcha) return;
    setBusy(true); setError(null); setInfo(null);
    const r = await window.desktop.otpSend(challengeId, captcha.id, answer);
    setBusy(false);
    if (r.status === 200) {
      setMaskedEmail(r.data.maskedEmail); setCaptcha(r.data.captcha); setAnswer('');
      setResendLeft(r.data.resendAfterSeconds ?? 60); setOtp('');
      setInfo(`We sent a 6-digit code to ${r.data.maskedEmail}. It expires in ${Math.round((r.data.expiresInSeconds ?? 300) / 60)} minutes.`);
      setStep('otp');
    } else handleFailure(r);
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await window.desktop.otpVerify(challengeId, otp);
    setBusy(false);
    if (r.ok && r.user) onSignedIn(r.user);
    else { handleFailure({ status: r.status, data: r.data }); setOtp(''); }
  }

  async function refreshCaptcha() {
    const r = await window.desktop.newCaptcha();
    if (r.status === 200) { setCaptcha(r.data); setAnswer(''); } else handleFailure(r);
  }

  async function saveServer() {
    const r = await window.desktop.setConfig({ apiUrl, customerWebUrl: webUrl });
    if (!r.ok) setError(r.message ?? 'Invalid server settings'); else { setError(null); setShowServer(false); }
  }

  return (
    <div className="login-wrap">
      <div className="login">
        <h1>Counter Login</h1>
        <p>{step === 'creds' ? 'Smart Table restaurant control center' : `Step ${step === 'captcha' ? 2 : 3} of 3: verify it is you`}</p>
        {locked && <Banner>Account locked after too many failed attempts. Try again in <b>{lockText}</b>.</Banner>}
        {error && !locked && <Banner>{error}</Banner>}
        {info && <Banner kind="ok">{info}</Banner>}

        {step === 'creds' && (
          <form onSubmit={submitCreds}>
            <Field label="Restaurant code"><input value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoCapitalize="none" /></Field>
            <Field label="Username"><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" /></Field>
            <Field label="Password"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
            <button className="btn primary" disabled={busy || locked || !code || !username || !password}>{busy ? 'Checking…' : 'Continue'}</button>
          </form>
        )}

        {step === 'captcha' && captcha && (
          <form onSubmit={sendCode}>
            <p className="muted" style={{ marginTop: -6 }}>Password accepted. Type the characters you see and we will email a code to <b>{maskedEmail}</b>.</p>
            <div className="captcha">
              <img src={captchaSrc(captcha.svg)} alt="Captcha: distorted letters and numbers" />
              <button type="button" className="btn sm" onClick={refreshCaptcha} disabled={busy}>New image</button>
            </div>
            <Field label="Characters in the image"><input value={answer} onChange={(e) => setAnswer(e.target.value)} autoFocus autoCapitalize="characters" maxLength={10} /></Field>
            <button className="btn primary" disabled={busy || locked || answer.trim().length < 3 || resendLeft > 0}>
              {busy ? 'Sending…' : resendLeft > 0 ? `Send code (wait ${resendLeft}s)` : 'Send code'}
            </button>
            <button type="button" className="link" onClick={() => restart()}>Start over</button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={verify}>
            <Field label="6-digit code"><input ref={otpRef} value={otp} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} style={{ letterSpacing: 6, fontSize: 20, textAlign: 'center' }} /></Field>
            <button className="btn primary" disabled={busy || locked || otp.length !== 6}>{busy ? 'Verifying…' : 'Sign in'}</button>
            <button type="button" className="link" disabled={resendLeft > 0} onClick={() => { setError(null); setInfo(null); setStep('captcha'); }}>
              {resendLeft > 0 ? `Request a new code in ${resendLeft}s` : 'Request a new code'}
            </button>
            <button type="button" className="link" onClick={() => restart()}>Start over</button>
          </form>
        )}

        {step === 'creds' && (
          <>
            <button type="button" className="link" onClick={() => setShowServer((s) => !s)}>Server settings</button>
            {showServer && (
              <div style={{ marginTop: 12 }}>
                <Field label="Server URL" hint="The Smart Table API, e.g. https://api.yourdomain.com/v1"><input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} /></Field>
                <Field label="Customer web URL" hint="Used for table QR codes"><input value={webUrl} onChange={(e) => setWebUrl(e.target.value)} /></Field>
                <button type="button" className="btn" onClick={saveServer}>Save</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
