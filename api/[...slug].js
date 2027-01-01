// Vercel serverless catch-all. Shares server/http-handler.mjs with the local dev API. In hosted staging (VERCEL=1) the local admin token is REFUSED — reviewer auth comes from Supabase Auth JWTs only.
import { createHandler } from '../server/http-handler.mjs'

// The shared handler is stateless per request; construct it once at module scope
// (cold start) and reuse it for warm invocations.
const handler = createHandler({ env: process.env })

const readBody = async (req) => {
  // Vercel parses JSON/text bodies for POST/PUT/PATCH into req.body already.
  if (req.body !== undefined && req.body !== null) return req.body
  if (!req.readable) return null
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 64 * 1024) return '[TOO_LARGE]'
    chunks.push(chunk)
  }
  if (!chunks.length) return null
  return Buffer.concat(chunks).toString('utf8')
}

export default async function catchAll(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const query = Object.fromEntries(url.searchParams.entries())

  let body = null
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    body = await readBody(req)
  }

  let result
  try {
    result = await handler({
      method: req.method,
      pathname: url.pathname,
      query,
      headers: req.headers || {},
      body,
    })
  } catch (e) {
    result = {
      status: 500,
      body: { error: String(e?.message || e || 'internal_error') },
      headers: { 'content-type': 'application/json; charset=utf-8' },
    }
  }

  const headers = result.headers || {}
  for (const [k, v] of Object.entries(headers)) {
    if (v != null) res.setHeader(k, v)
  }
  res.status(result.status ?? 200)

  if (result.body == null) {
    res.end()
    return
  }
  if (typeof result.body === 'string' || Buffer.isBuffer(result.body)) {
    res.end(result.body)
    return
  }
  res.end(JSON.stringify(result.body))
}