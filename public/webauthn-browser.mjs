// Browser side of passkeys: only converts data between the server's JSON and the browser's WebAuthn calls. No fingerprint or face data is ever visible here.
export const RP_HOSTS = ['azizschoolmanagementsystem.com', 'www.azizschoolmanagementsystem.com'];
export const hostAllowed = (host) => RP_HOSTS.includes(String(host || '').toLowerCase());
export const passkeysSupported = (win) => !!(win && win.PublicKeyCredential && win.navigator && win.navigator.credentials);
export function b64uToBuf(s) { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4)); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) a[i] = bin.charCodeAt(i); return a.buffer; }
export function bufToB64u(buf) { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 1) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export const creationFromJSON = (o) => ({ ...o, challenge: b64uToBuf(o.challenge), user: { ...o.user, id: b64uToBuf(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })) });
export const requestFromJSON = (o) => ({ ...o, challenge: b64uToBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })) });
export const createdToJSON = (c) => ({ id: c.id, rawId: bufToB64u(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {}, authenticatorAttachment: c.authenticatorAttachment || undefined,
  response: { clientDataJSON: bufToB64u(c.response.clientDataJSON), attestationObject: bufToB64u(c.response.attestationObject), transports: c.response.getTransports ? c.response.getTransports() : [] } });
export const assertedToJSON = (c) => ({ id: c.id, rawId: bufToB64u(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {}, authenticatorAttachment: c.authenticatorAttachment || undefined,
  response: { clientDataJSON: bufToB64u(c.response.clientDataJSON), authenticatorData: bufToB64u(c.response.authenticatorData), signature: bufToB64u(c.response.signature), userHandle: c.response.userHandle ? bufToB64u(c.response.userHandle) : undefined } });
