// KaraPro Admin: Anmeldung mit Passkey (Face ID / Fingerabdruck).
// Die Prüfung läuft hier auf dem Server, damit niemand sie im Browser umgehen kann.
// db = Datenbank-Zugriff (Edge Function: Supabase, Test: Speicher), wa = @simplewebauthn/server
export function makeHandler({ db, wa, rpID, origins }) {
  const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));
  const challengeOf = resp => {
    try { return JSON.parse(new TextDecoder().decode(unb64u(resp.response.clientDataJSON))).challenge || ''; } catch { return ''; }
  };
  const sha256hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
  const USER_ID = new TextEncoder().encode('karapro-admin');

  return async function handle(body) {
    const action = String(body?.action || '');
    if (action === 'reg-options') {
      if ((await db.adminOk(body.pw)) !== 'ok') return { error: 'falsch' };
      const existing = await db.listCreds();
      const opts = await wa.generateRegistrationOptions({
        rpName: 'KaraPro Admin', rpID, userName: 'KaraPro Admin', userID: USER_ID, attestationType: 'none',
        excludeCredentials: existing.map(c => ({ id: c.id })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
      });
      if (!(await db.addChallenge(opts.challenge, 'reg'))) return { error: 'viel' };
      return { ok: true, options: opts };
    }
    if (action === 'reg-verify') {
      if ((await db.adminOk(body.pw)) !== 'ok') return { error: 'falsch' };
      const resp = body.response; const ch = challengeOf(resp);
      if (!ch || !(await db.takeChallenge(ch, 'reg'))) return { error: 'abgelaufen' };
      let v;
      try { v = await wa.verifyRegistrationResponse({ response: resp, expectedChallenge: ch, expectedOrigin: origins, expectedRPID: rpID, requireUserVerification: true }); }
      catch { return { error: 'ungueltig' }; }
      if (!v.verified || !v.registrationInfo) return { error: 'ungueltig' };
      const c = v.registrationInfo.credential;
      await db.saveCred({ id: c.id, pub: b64u(c.publicKey), counter: c.counter || 0, name: String(body.name || 'Passkey').slice(0, 40) });
      return { ok: true };
    }
    if (action === 'auth-options') {
      const opts = await wa.generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] });
      if (!(await db.addChallenge(opts.challenge, 'auth'))) return { error: 'viel' };
      return { ok: true, options: opts };
    }
    if (action === 'auth-verify') {
      const resp = body.response; const ch = challengeOf(resp);
      if (!ch || !(await db.takeChallenge(ch, 'auth'))) return { error: 'abgelaufen' };
      const cred = resp && typeof resp.id === 'string' ? await db.getCred(resp.id) : null;
      if (!cred) return { error: 'unbekannt' };
      let v;
      try {
        v = await wa.verifyAuthenticationResponse({ response: resp, expectedChallenge: ch, expectedOrigin: origins, expectedRPID: rpID, requireUserVerification: true,
          credential: { id: cred.id, publicKey: unb64u(cred.pub), counter: Number(cred.counter) || 0 } });
      } catch { return { error: 'ungueltig' }; }
      if (!v.verified) return { error: 'ungueltig' };
      const token = 'kt1.' + b64u(crypto.getRandomValues(new Uint8Array(32)));
      const days = body.remember ? 30 : 0.5;
      await db.useCred(cred.id, v.authenticationInfo.newCounter || 0);
      await db.addSession(await sha256hex(token), days);
      return { ok: true, token, name: cred.name };
    }
    return { error: 'action' };
  };
}
