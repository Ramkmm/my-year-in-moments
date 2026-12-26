import crypto from 'node:crypto';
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

    const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
    if (!keySecret) {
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

    const body = parseJsonBody<{
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
      plan?: unknown;
    }>(req);

    const razorpayOrderId =
      typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
    const razorpayPaymentId =
      typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
    const razorpaySignature =
      typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      sendJson(res, 400, { error: 'Missing Razorpay verification fields.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature, 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      sendJson(res, 400, { error: 'Razorpay payment signature verification failed.' });
      return;
    }

    const { data: orderRow, error: orderFetchErr } = await supabase
      .from('razorpay_orders')
      .select('id, user_id, plan, status')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle<{ id: string; user_id: string; plan: string; status: string }>();

    if (orderFetchErr || !orderRow) {
      sendJson(res, 404, { error: 'Razorpay order record not found.' });
      return;
    }

    if (orderRow.user_id !== user.id) {
      sendJson(res, 403, { error: 'Order does not belong to the signed-in user.' });
      return;
    }

    const targetPlan = String(orderRow.plan || body.plan || '').trim().toLowerCase();
    if (targetPlan !== 'pro' && targetPlan !== 'prime') {
      sendJson(res, 400, { error: 'Invalid target plan on order.' });
      return;
    }

    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setFullYear(periodEnd.getFullYear() + 1);

    // Update order row status to 'paid' (retrying minimal fields if optional columns differ).
    const orderUpdateAttempt = await supabase
      .from('razorpay_orders')
      .update({
        status: 'paid',
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
      })
      .eq('id', orderRow.id);

    if (orderUpdateAttempt.error) {
      const retryMinimal = await supabase
        .from('razorpay_orders')
        .update({ status: 'paid' })
        .eq('id', orderRow.id);
      if (retryMinimal.error) {
        sendJson(res, 500, { error: `Could not update order status: ${retryMinimal.error.message}` });
        return;
      }
    }

    if (orderRow.status !== 'paid') {
      const { error: subErr } = await supabase.from('subscriptions').insert({
        user_id: user.id,
        plan: targetPlan,
        status: 'active',
        provider: 'razorpay',
        provider_subscription_id: razorpayPaymentId,
        current_period_start: now.toISOString(),
        current_period_end: periodEnd.toISOString(),
      });
      if (subErr) {
        sendJson(res, 500, { error: `Could not record active subscription: ${subErr.message}` });
        return;
      }
    }

    // Updating profiles.plan fires any Supabase trigger crediting the referrer's 50% affiliate commission.
    const { error: profErr } = await supabase
      .from('profiles')
      .update({ plan: targetPlan })
      .eq('id', user.id);

    if (profErr) {
      sendJson(res, 500, { error: `Could not upgrade user plan: ${profErr.message}` });
      return;
    }

    sendJson(res, 200, { verified: true, plan: targetPlan });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected payment verification error.';
    sendJson(res, 500, { error: message });
  }
}
