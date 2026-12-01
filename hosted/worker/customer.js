function customerHtml() {
  return new Response(CUSTOMER_PAGE, {headers:{
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'",
  }});
}

function customerSignIn(url) {
  return Response.redirect(url.origin + '/signin-with-chatgpt?return_to=%2Fapp', 302);
}

function customerIdentity(request) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (!id || !email) return null;
  return {accountId:id, email};
}

async function dailyCustomerUsage(env, day) {
  const {rows} = await snapshot(env);
  const postsByAccount = new Map();
  for (const post of rows) {
    // A confirmed activity consumes one shared allowance, regardless of platform.
    // Preserve usage even when a confirmed scheduled activity is later cancelled.
    if (!post.customerAccountId || !post.id ||
        !['scheduled','queued','sending','published','archived','cancelled','dismissed','review'].includes(post.status)||(!post.activityAcceptedAt&&!post.scheduledAt)) continue;
    const bookedAt = Date.parse(post.activityAcceptedAt||post.scheduledAt);
    if (!Number.isFinite(bookedAt) || lagosDay(bookedAt) !== day) continue;
    if (!postsByAccount.has(post.customerAccountId)) postsByAccount.set(post.customerAccountId, new Set());
    postsByAccount.get(post.customerAccountId).add(post.id);
  }
  return postsByAccount;
}

function customerAllowance(state, identity, postsByAccount, day) {
  const grant = state.grants.find(entry => entry.email === identity.email);
  // Subscription records are written by the trusted billing integration after payment verification.
  const subscription = identity.accountId && state.subscriptions?.find(entry =>
    entry.accountId === identity.accountId && entry.status === 'paid' &&
    ADMIN_PLANS.indexOf(entry.plan) > 0 && Date.parse(entry.paidThrough) > Date.now());
  const paidPlan = subscription?.plan ?? 'free';
  const grantedPlan = grant?.plan ?? 'free';
  const plan = ADMIN_PLANS.indexOf(grantedPlan) > ADMIN_PLANS.indexOf(paidPlan) ? grantedPlan : paidPlan;
  const dailyLimit = (grant?.plan === plan ? grant.limit : null) ?? state.plans[plan].limit;
  const used = postsByAccount.get(identity.accountId)?.size ?? 0;
  return {
    plan, dailyLimit, used, day,
    planSource:paidPlan !== 'free' && plan === paidPlan ? 'subscription' : grant ? 'grant' : 'free',
    remaining:dailyLimit === null ? null : Math.max(0, dailyLimit - used),
  };
}

async function joinCustomerWaitlist(request, env, url, identity, owner) {
  if (!['GET', 'POST'].includes(request.method)) return json({error:'Method not allowed.'}, 405);
  if (!identity) return json({error:'Sign in to join the waitlist.'}, 401);
  if (owner) return json({error:'The owner already has access.'}, 403);
  if (!env.BUCKET) return json({error:'Waitlist storage is temporarily unavailable.'}, 503);
  const saving = request.method === 'POST';
  let names;
  if (saving) {
    if (request.headers.get('Origin') !== url.origin) return json({error:'Open the After Dark app to save your profile.'}, 403);
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
      return json({error:'Send your first and last names.'}, 415);
    }
    try {
      const body = await request.text();
      if (body.length > 2048) return json({error:'The profile is too large.'}, 413);
      const {firstName, lastName} = JSON.parse(body) ?? {};
      names = {
        firstName:adminText(firstName, 60, 'your first name'),
        lastName:adminText(lastName, 60, 'your last name'),
      };
    } catch (error) {
      return json({error:error instanceof TypeError ? error.message : 'Enter your first and last names.'}, 400);
    }
  }

  const day = lagosDay();
  const usage = await dailyCustomerUsage(env, day);
  for (let attempt = 0; attempt < 8; attempt++) {
    const {state, record} = await readAdminState(env);
    let index = state.waitlist.findIndex(entry => entry.accountId === identity.accountId);
    if (index < 0) index = state.waitlist.findIndex(entry => !entry.accountId && entry.email === identity.email);
    const prior = state.waitlist[index];
    const firstName = names?.firstName ?? prior?.firstName ?? '';
    const lastName = names?.lastName ?? prior?.lastName ?? '';
    const result = {
      email:identity.email, firstName, lastName, profileComplete:Boolean(firstName && lastName),
      status:prior || saving ? 'waitlisted' : 'not_joined',
      ...customerAllowance(state, identity, usage, day),
    };
    if (!saving || (prior?.accountId === identity.accountId && prior.email === identity.email &&
        firstName === prior.firstName && lastName === prior.lastName)) return json(result);

    const entry = {...identity, ...names, name:firstName + ' ' + lastName, joinedAt:prior?.joinedAt ?? new Date().toISOString()};
    if (index < 0) state.waitlist.push(entry);
    else state.waitlist[index] = entry;

    const saved = await env.BUCKET.put(ADMIN_KEY, JSON.stringify(state), {
      onlyIf: record ? {etagMatches:record.etag} : {etagDoesNotMatch:'*'},
    });
    if (saved) return json(result, prior ? 200 : 201);
  }
  return json({error:'The waitlist is busy. Please try again.'}, 503);
}
