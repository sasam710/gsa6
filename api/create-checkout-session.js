const Stripe = require('stripe');

const DEFAULT_PRODUCT_DEPOSIT = 'prod_UMlLm1whVAW8GJ';
const DEFAULT_PRODUCT_FULL = 'prod_UMlKyzgTAH5SJo';
const DEFAULT_DEPOSIT_CENTS = 340000;
const DEFAULT_FULL_CENTS = 849700;

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    return res.status(500).json({
      error: 'Stripe is not configured. Add STRIPE_SECRET_KEY in Vercel environment variables.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  }
  body = body || {};

  const plan = body.plan;
  const productDeposit = process.env.STRIPE_PRODUCT_DEPOSIT || DEFAULT_PRODUCT_DEPOSIT;
  const productFull = process.env.STRIPE_PRODUCT_FULL || DEFAULT_PRODUCT_FULL;
  const depositCents = parseInt(process.env.STRIPE_DEPOSIT_AMOUNT_CENTS || String(DEFAULT_DEPOSIT_CENTS), 10);
  const fullCents = parseInt(process.env.STRIPE_FULL_AMOUNT_CENTS || String(DEFAULT_FULL_CENTS), 10);

  let product;
  let unitAmount;
  if (plan === 'deposit') {
    product = productDeposit;
    unitAmount = depositCents;
  } else if (plan === 'full') {
    product = productFull;
    unitAmount = fullCents;
  } else {
    return res.status(400).json({ error: 'Invalid plan. Use "deposit" or "full".' });
  }

  if (!Number.isFinite(unitAmount) || unitAmount < 50) {
    return res.status(500).json({ error: 'Invalid amount configuration' });
  }

  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!host) {
    return res.status(500).json({ error: 'Could not determine host for redirect URLs' });
  }
  const origin = `${proto}://${host}`;

  const stripe = new Stripe(secret);

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            product,
            unit_amount: unitAmount,
          },
        },
      ],
      success_url: `${origin}/book?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/book?cancelled=1`,
      metadata: {
        plan,
        trip: 'cape-town-nov-2026',
      },
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('Stripe checkout error:', err.message);
    return res.status(500).json({
      error: err.message || 'Could not start checkout',
    });
  }
};
