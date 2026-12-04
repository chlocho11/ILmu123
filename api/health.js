import { send } from '../lib/http.js';
import { aiReady, speechReady } from '../lib/ai.js';
import { env } from '../lib/env.js';
export default function handler(req, res) {
  send(res, 200, { ok: true, ai: aiReady(), speech: speechReady(), database: !!env('SUPABASE_URL') });
}
