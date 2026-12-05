const ADMIN_KEY = 'admin/settings-v1';
const ADMIN_PLANS = ['free', 'go', 'plus', 'pro'];
const MEMBERSHIP_PERIOD_MS = 30 * 86400000;
// Legacy grants had no timestamps. Give them one fixed transition period,
// without extending the deadline every time a user opens the app.
const LEGACY_GRANT_EXPIRY = '2027-01-04T00:00:00.000Z';
function grantExpiry(grant) {return grant?.expiresAt || LEGACY_GRANT_EXPIRY;}

function initialAdminState() {
  return {
    plans: {
      free: {limit: 5, prices: {...LAUNCH_PRICES.free}},
      go: {limit: 2000, prices: {...LAUNCH_PRICES.go}},
      plus: {limit: null, prices: {...LAUNCH_PRICES.plus}},
      pro: {limit: null, prices: {...LAUNCH_PRICES.pro}},
    },
    promotion: null,
    freeDays: [],
    waitlist: [],
    grants: [],
    subscriptions: [],
    feedback: [],
  };
}

async function readAdminState(env) {
  const record = await env.BUCKET.get(ADMIN_KEY);
  const state = record ? await record.json() : initialAdminState();
  state.grants = (state.grants || []).map(grant => ({...grant, expiresAt:grantExpiry(grant)}));
  for (const plan of ADMIN_PLANS) {
    for (const currency of ['NGN', 'USD']) {
      state.plans[plan].prices[currency] ??= LAUNCH_PRICES[plan][currency];
    }
  }
  return {state, record};
}

async function publicPricing(env) {
  const {state} = env.BUCKET ? await readAdminState(env) : {state:initialAdminState()};
  return json({
    prices:Object.fromEntries(ADMIN_PLANS.map(plan => [plan, state.plans[plan].prices])),
    freeLimit:state.plans.free.limit,
  });
}

function requireAdminInput(condition, message) {
  if (!condition) throw new TypeError(message);
}

function adminText(value, max, label, optional = false) {
  requireAdminInput(typeof value === 'string', 'Enter ' + label + '.');
  const trimmed = value.trim();
  requireAdminInput((optional || trimmed.length > 0) && trimmed.length <= max, 'Check ' + label + '.');
  return trimmed;
}

function adminLimit(value) {
  if (value === '') return null;
  requireAdminInput(typeof value === 'string' && /^\d{1,7}$/.test(value), 'Enter a whole daily limit.');
  return Number(value);
}

function adminPrice(value) {
  if (value === '') return null;
  requireAdminInput(typeof value === 'string' && /^\d{1,8}(\.\d{1,2})?$/.test(value), 'Enter a price with up to two decimal places.');
  const [whole, fractional = ''] = value.split('.');
  return Number(whole) * 100 + Number(fractional.padEnd(2, '0'));
}

function adminEmail(value) {
  const email = adminText(value, 254, 'an email address').toLowerCase();
  requireAdminInput(/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email), 'Enter a valid email address.');
  return email;
}

function adminDate(value) {
  requireAdminInput(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), 'Choose a valid date.');
  const date = new Date(value + 'T12:00:00Z');
  requireAdminInput(Number.isFinite(+date) && date.toISOString().slice(0, 10) === value, 'Choose a valid date.');
  return value;
}

function editAdminState(state, body, ownerEmail) {
  const {action, fields} = body;
  requireAdminInput(fields && typeof fields === 'object' && !Array.isArray(fields), 'Missing form fields.');

  switch (action) {
    case 'plan': {
      requireAdminInput(ADMIN_PLANS.includes(fields.plan), 'Choose a valid plan.');
      const limit = adminLimit(fields.limit);
      requireAdminInput(fields.plan !== 'free' || limit !== null, 'Enter the Free daily limit.');
      const prices = fields.plan === 'free' ? {...LAUNCH_PRICES.free} : {
        NGN: adminPrice(fields.ngn) ?? LAUNCH_PRICES[fields.plan].NGN,
        USD: adminPrice(fields.usd) ?? LAUNCH_PRICES[fields.plan].USD,
      };
      state.plans[fields.plan] = {limit, prices};
      break;
    }
    case 'promotion':
      if (fields.enabled === 'off') {
        state.promotion = null;
        break;
      }
      requireAdminInput(fields.enabled === 'on' && ['Discount', 'Bonus', 'Combo'].includes(fields.kind), 'Choose a promotion type.');
      state.promotion = {
        kind: fields.kind,
        name: adminText(fields.name, 80, 'a promotion name'),
        details: adminText(fields.details, 240, 'promotion details'),
      };
      break;
    case 'free-day': {
      const date = adminDate(fields.date);
      requireAdminInput(date >= lagosDay(), 'Choose today or a future date.');
      state.freeDays = [...new Set([...state.freeDays, date])].sort();
      break;
    }
    case 'remove-free-day':
      state.freeDays = state.freeDays.filter(date => date !== adminDate(fields.date));
      break;
    case 'grant': {
      const email = adminEmail(fields.email);
      requireAdminInput(email !== ownerEmail, 'The owner already has full access.');
      requireAdminInput(['go', 'plus', 'pro'].includes(fields.plan), 'Choose a paid plan.');
      const now=Date.now();
      const grant = {email, plan: fields.plan, limit: adminLimit(fields.limit), grantedAt:new Date(now).toISOString(),expiresAt:new Date(now+MEMBERSHIP_PERIOD_MS).toISOString()};
      const index = state.grants.findIndex(entry => entry.email === email);
      if (index < 0) state.grants.push(grant);
      else state.grants[index] = grant;
      break;
    }
    case 'revoke-grant': {
      const email = adminEmail(fields.email);
      state.grants = state.grants.filter(entry => entry.email !== email);
      break;
    }
    case 'read-feedback': {
      const item = state.feedback.find(entry => entry.id === fields.id);
      requireAdminInput(item, 'Feedback could not be found.');
      item.read = true;
      break;
    }
    default:
      throw new TypeError('Unknown admin action.');
  }
}

async function adminRoute(request, env, url) {
  if (!['GET', 'POST'].includes(request.method)) return json({error: 'Method not allowed.'}, 405);
  if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) {
    return json({error: 'Open the admin dashboard and try again.'}, 403);
  }
  const {state, record} = await readAdminState(env);
  const revision = record?.etag ?? null;
  const day = lagosDay();
  const usage = await dailyCustomerUsage(env, day);
  const response = revision => json({
    state, revision,
    allowances:state.waitlist.map(entry => customerAllowance(state, entry, usage, day)),
  });
  if (request.method === 'GET') return response(revision);

  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return json({error: 'Send a JSON form.'}, 415);
  }
  const text = await request.text();
  if (text.length > 8192) return json({error: 'Form is too large.'}, 413);

  try {
    const body = JSON.parse(text);
    requireAdminInput(body && Object.hasOwn(body, 'revision'), 'Missing saved version.');
    if (body.revision !== revision) return json({error: 'Settings changed in another window. Review the latest values and try again.'}, 409);
    editAdminState(state, body, request.headers.get('oai-authenticated-user-email').toLowerCase());
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError) return json({error: error.message}, 400);
    throw error;
  }
  const saved = await env.BUCKET.put(ADMIN_KEY, JSON.stringify(state), {
    onlyIf: revision ? {etagMatches: revision} : {etagDoesNotMatch: '*'},
  });
  if (!saved) return json({error: 'Settings changed in another window. Review the latest values and try again.'}, 409);
  return response(saved.etag);
}
