import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import {
  ApiError, errMsg, getApiUrl, newCaptcha, ownerSendOtp, ownerStart, ownerVerify, saveApiUrl, staffLogin,
  type Captcha,
} from './api';
import type { SessionUser } from './types';
import { Btn, ErrorBox, Field, Title } from './ui';
import { c } from './theme';

type Mode = 'staff' | 'owner';
type Step = 'creds' | 'captcha' | 'otp';

export function Login({ onDone }: { onDone: (u: SessionUser) => void }) {
  const [mode, setMode] = useState<Mode>('staff');
  const [step, setStep] = useState<Step>('creds');
  const [code, setCode] = useState('');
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
  const [lockLeft, setLockLeft] = useState(0);
  const [resendLeft, setResendLeft] = useState(0);
  const [showServer, setShowServer] = useState(false);
  const [serverUrl, setServerUrl] = useState(getApiUrl());
  const scroll = useRef<ScrollView>(null);

  // One timer drives both countdowns (the 15-minute lock and the 60-second resend cooldown).
  useEffect(() => {
    if (lockLeft <= 0 && resendLeft <= 0) return;
    const t = setInterval(() => {
      setLockLeft((n) => Math.max(0, n - 1));
      setResendLeft((n) => Math.max(0, n - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [lockLeft > 0, resendLeft > 0]);

  function reset() {
    setStep('creds'); setChallengeId(''); setCaptcha(null); setAnswer(''); setOtp(''); setInfo(null); setError(null);
  }

  function fail(e: unknown) {
    if (e instanceof ApiError) {
      if (e.status === 423) { setLockLeft(Number(e.data?.retryAfterSeconds) || 900); setError(e.message); reset2(); return; }
      if (e.status === 410) { setError(e.message); reset2(); return; }
      if (e.data?.captcha?.id) { setCaptcha(e.data.captcha); setAnswer(''); }
      if (e.status === 409 && e.data?.retryAfterSeconds) setResendLeft(Number(e.data.retryAfterSeconds));
      if (e.status === 401 && typeof e.data?.attemptsRemaining === 'number') {
        setError(`${e.message}. ${e.data.attemptsRemaining} attempt${e.data.attemptsRemaining === 1 ? '' : 's'} left before a 15 minute lock.`);
        return;
      }
    }
    setError(errMsg(e));
  }
  // Keep the error text but go back to the first step.
  function reset2() { setStep('creds'); setChallengeId(''); setCaptcha(null); setAnswer(''); setOtp(''); setInfo(null); }

  async function submitCreds() {
    if (!code.trim() || !username.trim() || !password) return setError('Fill in all fields');
    setBusy(true); setError(null);
    try {
      if (mode === 'staff') {
        onDone(await staffLogin(code.trim(), username.trim(), password));
      } else {
        const r = await ownerStart(code.trim(), username.trim(), password);
        setChallengeId(r.challengeId); setMaskedEmail(r.maskedEmail); setCaptcha(r.captcha); setAnswer('');
        setPassword(''); setStep('captcha');
      }
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  async function sendCode() {
    if (!captcha || answer.trim().length < 3) return setError('Type the characters you see in the image');
    setBusy(true); setError(null);
    try {
      const r = await ownerSendOtp(challengeId, captcha.id, answer.trim());
      setMaskedEmail(r.maskedEmail); setCaptcha(r.captcha); setAnswer('');
      setResendLeft(r.resendAfterSeconds); setInfo(`A 6-digit code was sent to ${r.maskedEmail}. It expires in ${Math.round(r.expiresInSeconds / 60)} minutes.`);
      setStep('otp');
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  async function resend() {
    if (!captcha || answer.trim().length < 3) return setError('Type the captcha to request a new code');
    await sendCode();
  }

  async function verify() {
    if (!/^\d{6}$/.test(otp.trim())) return setError('The code is 6 digits');
    setBusy(true); setError(null);
    try { onDone(await ownerVerify(challengeId, otp.trim())); } catch (e) { fail(e); } finally { setBusy(false); }
  }

  async function refreshCaptcha() {
    setBusy(true);
    try { setCaptcha(await newCaptcha()); setAnswer(''); } catch (e) { fail(e); } finally { setBusy(false); }
  }

  async function saveServer() {
    try { setServerUrl(await saveApiUrl(serverUrl)); setShowServer(false); setError(null); } catch (e) { setError(errMsg(e)); }
  }

  const locked = lockLeft > 0;
  const mmss = `${Math.floor(lockLeft / 60)}:${String(lockLeft % 60).padStart(2, '0')}`;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingTop: 70 }} keyboardShouldPersistTaps="handled">
        <Text style={{ fontSize: 30, fontWeight: '900', color: c.brand }}>Smart Table</Text>
        <Text style={{ color: c.muted, marginBottom: 24 }}>Staff app · Waiter, Manager and Owner</Text>

        {step === 'creds' && (
          <View style={{ flexDirection: 'row', marginBottom: 16, backgroundColor: '#e5e7eb', borderRadius: 10, padding: 3 }}>
            {(['staff', 'owner'] as Mode[]).map((m) => (
              <Text key={m} onPress={() => { setMode(m); setError(null); }}
                style={{ flex: 1, textAlign: 'center', paddingVertical: 8, borderRadius: 8, fontWeight: '700',
                  backgroundColor: mode === m ? '#fff' : 'transparent', color: mode === m ? c.ink : c.muted }}>
                {m === 'staff' ? 'Waiter / Manager' : 'Owner'}
              </Text>
            ))}
          </View>
        )}

        <ErrorBox text={error} />
        {locked && <ErrorBox text={`Account locked. Try again in ${mmss}.`} />}
        {info && <Text style={{ color: c.ok, marginBottom: 10 }}>{info}</Text>}

        {step === 'creds' && (
          <>
            <Field label="Restaurant code" value={code} onChangeText={setCode} placeholder="e.g. spice-garden" />
            <Field label="Username" value={username} onChangeText={setUsername} />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
            <Btn title={mode === 'owner' ? 'Continue' : 'Sign in'} onPress={submitCreds} busy={busy} disabled={locked} />
            {mode === 'owner' && <Text style={{ color: c.muted, fontSize: 12, marginTop: 10 }}>Owner sign-in needs a captcha and a code sent to your email.</Text>}
          </>
        )}

        {step === 'captcha' && (
          <>
            <Title>Verify you are human</Title>
            <CaptchaBox captcha={captcha} onRefresh={refreshCaptcha} busy={busy} />
            <Field label="Characters in the image" value={answer} onChangeText={setAnswer} maxLength={10} autoCapitalize="characters" />
            <Btn title={`Email me a code (${maskedEmail})`} onPress={sendCode} busy={busy} disabled={locked} />
            <View style={{ height: 8 }} /><Btn title="Back" kind="ghost" onPress={reset} />
          </>
        )}

        {step === 'otp' && (
          <>
            <Title>Enter the code</Title>
            <Field label="6-digit code" value={otp} onChangeText={setOtp} keyboardType="number-pad" maxLength={6} autoFocus />
            <Btn title="Sign in" onPress={verify} busy={busy} disabled={locked} />
            <View style={{ marginTop: 20 }}>
              <Text style={{ color: c.muted, marginBottom: 8 }}>
                {resendLeft > 0 ? `You can request another code in ${resendLeft}s` : 'Did not get it? Solve the captcha to request another code.'}
              </Text>
              {resendLeft <= 0 && (
                <>
                  <CaptchaBox captcha={captcha} onRefresh={refreshCaptcha} busy={busy} />
                  <Field label="Characters in the image" value={answer} onChangeText={setAnswer} maxLength={10} autoCapitalize="characters" />
                  <Btn title="Send a new code" kind="ghost" onPress={resend} busy={busy} disabled={locked} />
                </>
              )}
            </View>
            <View style={{ height: 8 }} /><Btn title="Start over" kind="ghost" onPress={reset} />
          </>
        )}

        <Text onPress={() => setShowServer((v) => !v)} style={{ color: c.muted, textAlign: 'center', marginTop: 30, textDecorationLine: 'underline' }}>
          Server settings
        </Text>
        {showServer && (
          <View style={{ marginTop: 12 }}>
            <Field label="Server URL" value={serverUrl} onChangeText={setServerUrl} keyboardType="url" />
            <Btn title="Save" kind="ghost" onPress={saveServer} />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function CaptchaBox({ captcha, onRefresh, busy }: { captcha: Captcha | null; onRefresh: () => void; busy: boolean }) {
  return (
    <View style={{ alignItems: 'center', marginBottom: 10 }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: c.line, padding: 6, minHeight: 60, justifyContent: 'center' }}>
        {captcha ? <SvgXml xml={captcha.svg} /> : null}
      </View>
      <Text onPress={busy ? undefined : onRefresh} style={{ color: c.info, marginTop: 6 }}>New image</Text>
    </View>
  );
}
