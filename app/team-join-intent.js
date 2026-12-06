// Email confirmation can open a fresh tab. Keep the bearer link on this origin
// until it is redeemed, cancelled, or expires, and bind signup to its email.
const key = 'belkhi-team-join';
export const validJoinToken = token => /^[0-9a-f]{64}$/.test(token || '');

export function pendingTeamJoin() {
  let intent;
  try { intent = JSON.parse(localStorage.getItem(key)); } catch { return null; }
  if (!validJoinToken(intent?.token) || !(Date.parse(intent.expiresAt) > Date.now())) return null;
  return intent;
}

export function rememberTeamJoin(token, expiresAt, extra = {}) {
  const prior = pendingTeamJoin();
  localStorage.setItem(key, JSON.stringify({
    ...(prior?.token === token ? prior : {}), token, expiresAt, ...extra
  }));
}

export function forgetTeamJoin(token) {
  if (pendingTeamJoin()?.token === token) localStorage.removeItem(key);
}


export function afterTeamAuth(destination) {
  const invite = pendingTeamJoin();
  return invite && !destination.startsWith('signup-') ? 'join/' + invite.token : destination;
}
