// Which Google OAuth clients may sign in to AP Tracker.

function splitClientIds(value) {
  return String(value || '').split(',').map(id => id.trim()).filter(Boolean);
}

export function allowedGoogleClientIds(env = {}) {
  return [...splitClientIds(env.GOOGLE_CLIENT_ID), ...splitClientIds(env.GOOGLE_IOS_CLIENT_ID)];
}

// Without GOOGLE_CLIENT_ID, any client in the AP Tracker Google project is
// accepted (that's how the web app signs in today). Setting only the iOS ID
// must not switch that off.
export function googleAudienceAllowed(aud, env = {}) {
  const audience = String(aud || '');
  if (allowedGoogleClientIds(env).includes(audience)) return true;
  if (!splitClientIds(env.GOOGLE_CLIENT_ID).length) return audience.startsWith('943200266003-');
  return false;
}
