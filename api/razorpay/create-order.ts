import {
  extractBearerToken,
  getSupabaseAdmin,
  handleCors,
  parseJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from '../storage/_shared.js';

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  if (handleCors(req, res)) return;
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    const keyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
    if (!keyId || !keySecret) {
      sendJson(res, 503, { error: 'Razorpay is not configured on this server.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendJson(res, 503, {
        error: 'Supabase service role credentials are not configured on this server.',
      });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      sendJson(res, 401, { error: 'Missing Authorization bearer token.' });
      return;
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !authData?.user) {
      sendJson(res, 401, { error: 'Invalid or expired Supabase session token.' });
      return;
    }
    const user = authData.user;

    const body = parseJsonBody<{ plan?: unknown }>(req);
    const plan = String(body.plan ?? '').trim().toLowerCase();
    if (plan !== 'pro' && plan !== 'prime') {
      sendJson(res, 400, { error: 'Invalid plan selected. Choose Pro or Prime.' });
      return;
    }

    const { data: limitRow, error: limitErr } = await supabase
      .from('plan_limits')
      .select('yearly_price_inr')
      .eq('tier', plan)
      .maybeSingle<{ yearly_price_inr?: number | null }>();

    if (limitErr) {
      sendJson(res, 500, { error: 'Could not look up plan pricing.' });
      return;
    }

    const fallbackPrice = plan === 'prime' ? 749 : 365;
    const yearlyPriceInr = Number(limitRow?.yearly_price_inr ?? fallbackPrice);
    if (!Number.isFinite(yearlyPriceInr) || yearlyPriceInr <= 0) {
      sendJson(res, 400, { error: 'Configured plan price must be greater than zero.' });
      return;
    }

    const amountPaise = Math.round(yearlyPriceInr * 100);
    const currency = 'INR';
    const receipt = `m365_${plan}_${user.id.slice(0, 8)}_${Date.now()}`;
    const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt,
        notes: {
          user_id: user.id,
          plan,
        },
      }),
    });

    const rzpText = await rzpRes.text().catch(() => '');
    let rzpJson: { id?: string; error?: { description?: string; reason?: string } } = {};
    if (rzpText) {
      try {
        rzpJson = JSON.parse(rzpText) as typeof rzpJson;
      } catch {
        rzpJson = {};
      }
    }

    if (!rzpRes.ok || !rzpJson.id) {
      const desc =
        rzpJson.error?.description || rzpJson.error?.reason || rzpText.trim().slice(0, 200);
      sendJson(res, 502, {
        error: desc ? `Razorpay order creation failed: ${desc}` : 'Razorpay order creation failed.',
      });
      return;
    }

    const { error: insertErr } = await supabase.from('razorpay_orders').insert({
      user_id: user.id,
      plan,
      razorpay_order_id: rzpJson.id,
      amount_paise: amountPaise,
      currency,
      status: 'created',
    });

    if (insertErr) {
      sendJson(res, 500, { error: `Could not record Razorpay order: ${insertErr.message}` });
      return;
    }

    sendJson(res, 200, {
      orderId: rzpJson.id,
      amountPaise,
      currency,
      keyId,
      plan,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error creating Razorpay order.';
    sendJson(res, 500, { error: message });
  }
}
