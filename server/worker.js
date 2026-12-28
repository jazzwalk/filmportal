// Zwischenserver für „Mein Filmportal“ (Cloudflare Worker)
// Holt Filmdaten bei TMDB und setzt dabei den Schlüssel ein. Der Schlüssel steht nicht hier,
// sondern in Cloudflare unter Settings → Variables and Secrets als Secret mit dem Namen TMDB_KEY.
const SITES = ['https://jazzwalk.github.io'];
// nur lesende Abfragen, die das Filmportal wirklich braucht
const PATHS = /^\/(configuration|discover\/(movie|tv)|search\/(multi|movie|tv|person)|genre\/(movie|tv)\/list|watch\/providers\/(movie|tv)|person\/\d+(\/combined_credits)?|(movie|tv)\/\d+(\/(watch\/providers|recommendations|similar|credits|videos))?|tv\/\d+\/season\/\d+|(movie|tv)\/(popular|top_rated)|trending\/(all|movie|tv)\/(day|week))$/;

// Prüfsumme (SHA-256) des Einladungscodes. Der Code selbst steht nur im verschickten Link, nie hier.
const EINLADUNG = '16cc066d0edb98c47a29df87ab7d86c4d121e6733fee60491caa6d656774daea';
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': SITES.includes(origin) ? origin : SITES[0], Vary: 'Origin' };
    const say = (status, text) => new Response(JSON.stringify({ error: text }), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
    const url = new URL(req.url);

    // Zum Prüfen im Browser: Adresse des Servers öffnen
    if (url.pathname === '/') return new Response(env.TMDB_KEY ? 'Alles bereit.' : 'TMDB_KEY fehlt noch.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    if (!SITES.includes(origin)) return say(403, 'Nur für das Filmportal.');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'accept', 'Access-Control-Max-Age': '86400' } });
    if (req.method !== 'GET') return say(405, 'Nur lesen erlaubt.');
    if (!PATHS.test(url.pathname)) return say(404, 'Unbekannte Abfrage.');
    if ((await sha(url.searchParams.get('einladung') || '')) !== EINLADUNG) return say(403, 'Nur mit Einladungslink.');
    const key = (env.TMDB_KEY || '').trim();
    if (!key) return say(500, 'TMDB_KEY fehlt noch.');

    const to = new URL('https://api.themoviedb.org/3' + url.pathname);
    for (const [k, v] of url.searchParams) if (k !== 'api_key' && k !== 'einladung') to.searchParams.set(k, v);
    const headers = { accept: 'application/json' };
    if (key.length > 40) headers.Authorization = 'Bearer ' + key; else to.searchParams.set('api_key', key);
    try {
      const r = await fetch(to.toString(), { headers });
      return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': r.ok ? 'public, max-age=3600' : 'no-store' } });
    } catch (e) { return say(502, 'TMDB ist gerade nicht erreichbar.'); }
  },
};
