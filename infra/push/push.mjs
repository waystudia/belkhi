import {createCipheriv, createDecipheriv, randomBytes, createHash, ECDH} from 'node:crypto';

export const fail = status => Object.assign(Error('Push operation failed'), {status});
const digest = value => createHash('sha256').update(value).digest('hex');
// Restrict both the entire origin and the provider-specific delivery path. No URL parameters,
// credentials, ports, nested URLs, redirects or user-controlled domains.
const allowed = /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm\/send|wp)\/|updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/|web\.push\.apple\.com\/)[A-Za-z0-9_:=\-]{16,1900}$/;
function fingerprint(endpoint) {
  if (typeof endpoint !== 'string' || !allowed.test(endpoint) || new URL(endpoint).href !== endpoint) throw fail(400);
  return digest(endpoint);
}
function subscription(input) {
  const {endpoint, keys} = input;
  fingerprint(endpoint);
  const {p256dh, auth} = keys || {};
  if (typeof p256dh !== 'string' || !/^[\w-]{87}$/.test(p256dh) ||
      typeof auth !== 'string' || !/^[\w-]{22}$/.test(auth)) throw fail(400);
  try {
    const point = Buffer.from(p256dh, 'base64url');
    if (point[0] !== 4 || !ECDH.convertKey(point, 'prime256v1').equals(point)) throw fail(400);
  } catch { throw fail(400); }
  return {endpoint, keys:{p256dh, auth}};
}
export function pushService({key, rpc, send}) {
  if (key.length !== 32) throw Error('Invalid PUSH_STORAGE_KEY');
  const aad = row => Buffer.from(row.owner_id + '/' + row.fingerprint);
  function seal(row, value) {
    const iv = randomBytes(12);
    const enc = createCipheriv('aes-256-gcm', key, iv);
    enc.setAAD(aad(row));
    return Buffer.concat([iv, enc.update(JSON.stringify(value)), enc.final(), enc.getAuthTag()]).toString('base64url');
  }
  function open(row) {
    const raw = Buffer.from(row.sealed, 'base64url');
    const dec = createDecipheriv('aes-256-gcm', key, raw.subarray(0,12));
    dec.setAAD(aad(row));
    dec.setAuthTag(raw.subarray(-16));
    const value = JSON.parse(Buffer.concat([dec.update(raw.subarray(12,-16)), dec.final()]));
    return subscription(value);
  }
  return {
    async manage(actor, op, data) {
      if (!['subscribe','unsubscribe','status'].includes(op) || !data?.endpoint) throw fail(400);
      const args = {owner_id:actor, fingerprint:fingerprint(data.endpoint)};
      if (op === 'subscribe') args.sealed = seal(args, subscription(data));
      return rpc(op, args);
    },
    async deliverOne() {
      const row = await rpc('claim', {});
      if (!row) return false;
      let state = 'sent';
      try {
        // Only a constant, encrypted signal. No names, titles, IDs, links or counts.
        await send(open(row), 'inbox', {TTL:300, timeout:8000, urgency:'normal'});
      } catch (e) {
        state = [404, 410].includes(e.statusCode) ? 'expired' : 'retry';
        if (state === 'retry') console.warn('Push delivery deferred');
      }
      await rpc(state, {fingerprint:row.fingerprint, lease:row.lease});
      return true;
    }
  };
}
