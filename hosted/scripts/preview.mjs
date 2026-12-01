// Local preview with in-memory storage. It never connects to Facebook.
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import worker from '../dist/server/index.js';

const records = new Map();
const BUCKET = {
  async get(key) { return records.get(key) ?? null; },
  async put(key, value, options) {
    const etag = records.get(key)?.etag;
    const condition = options?.onlyIf;
    if (condition?.etagMatches && condition.etagMatches !== etag) return null;
    if (condition?.etagDoesNotMatch === '*' && etag) return null;
    const object = {etag:randomUUID(), json:async () => JSON.parse(value)};
    records.set(key, object);
    return object;
  },
};

const previewOwner=process.argv.includes('--owner');
const portArg = process.argv.indexOf('--port');
const port = Number(portArg < 0 ? process.env.PORT : process.argv[portArg + 1]) || 3000;
const siteOrigin = 'https://toretto-post-desk.cloudlesspoppy8.chatgpt.site';
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, siteOrigin);
    if (url.pathname === '/signin-with-chatgpt') {
      res.writeHead(302, {Location:'/app', 'Set-Cookie':'local-preview=1; HttpOnly; SameSite=Lax; Path=/'});
      return res.end();
    }
    if (url.pathname === '/signout-with-chatgpt') {
      res.writeHead(302, {Location:'/welcome', 'Set-Cookie':'local-preview=; Max-Age=0; Path=/'});
      return res.end();
    }
    const headers = new Headers(req.headers);
    if (headers.has('Origin')) headers.set('Origin', siteOrigin);
    if(previewOwner&&!headers.get('Cookie')?.split('; ').includes('local-preview=1')){headers.set('oai-authenticated-user-id','local-preview-owner');headers.set('oai-authenticated-user-email','torettosavads1@gmail.com');}
    if (headers.get('Cookie')?.split('; ').includes('local-preview=1')) {
      headers.set('oai-authenticated-user-id', 'local-preview-customer');
      headers.set('oai-authenticated-user-email', 'preview@example.test');
    }
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : req;
    const reply = await worker.fetch(new Request(url, {method:req.method, headers, body, duplex:'half'}), {BUCKET});
    const responseHeaders = Object.fromEntries(reply.headers);
    if (responseHeaders.location?.startsWith(siteOrigin + '/')) {
      responseHeaders.location = responseHeaders.location.slice(siteOrigin.length);
    }
    res.writeHead(reply.status, responseHeaders);
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch {
    res.writeHead(500).end('Preview unavailable');
  }
}).listen(port, '0.0.0.0');
