/* Trainingsportal: Weiterleitung für die Garmin Personal API (Cloudflare Worker)

   Zweck: Garmin lässt Abrufe aus dem Browser nicht zu. Dieses Programm reicht die Anfragen des
   Trainingsportals an Garmin weiter und gibt die Antwort zurück.

   - Nur lesen: GET auf die Datenpfade, POST nur für die Anmeldung.
   - Nur zu personal.connectapi.garmin.com, nur vom Trainingsportal aus.
   - Es wird nichts gespeichert und nichts protokolliert. Der Schlüssel steht nicht in diesem Programm. */
const ZIEL = 'https://personal.connectapi.garmin.com';
const PORTAL = ['https://reistalex0-cpu.github.io'];
const ANMELDUNG = '/personalapitoken-service/personal-api/personal-api-key/token';
const DATEN = /^\/(activity-service|download-service|goal-service|nutrition-service|wellnessactivity-service|hrv-service|sleep-service|wellness-service|usersummary-service|metrics-service|weight-service|activitylist-service|biometric-service|userprofile-service|fitnessage-service)\/[A-Za-z0-9/_.-]*$/;

export default {
  async fetch(request) {
    const herkunft = request.headers.get('Origin') || '';
    const erlaubt = PORTAL.includes(herkunft);
    const kopf = {
      'Access-Control-Allow-Origin': erlaubt ? herkunft : PORTAL[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    };
    const nein = (status, text) => new Response(text, { status, headers: { ...kopf, 'Content-Type': 'text/plain; charset=utf-8' } });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: kopf });
    if (!erlaubt) return nein(403, 'Nur für das Trainingsportal.');
    const url = new URL(request.url);
    const anmeldung = url.pathname === ANMELDUNG;
    if (anmeldung ? request.method !== 'POST' : !(request.method === 'GET' && DATEN.test(url.pathname))) return nein(403, 'Diese Anfrage ist nicht erlaubt.');
    const auth = request.headers.get('Authorization') || '';
    if (!(anmeldung ? /^ApiKey \S+$/ : /^Bearer \S+$/).test(auth)) return nein(401, 'Anmeldung fehlt.');
    let antwort;
    try {
      antwort = await fetch(ZIEL + url.pathname + url.search, { method: request.method, headers: { Authorization: auth, Accept: '*/*' }, redirect: 'manual' });
    } catch (e) {
      return nein(502, 'Garmin ist nicht erreichbar.');
    }
    return new Response(antwort.body, { status: antwort.status, headers: { ...kopf, 'Content-Type': antwort.headers.get('Content-Type') || 'text/plain; charset=utf-8' } });
  }
};
