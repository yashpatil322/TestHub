// Minimal local dev API for TestHub (Node built-ins only). Thin wrapper over createHandler
// from http-handler.mjs so this server and the Vercel serverless function share identical behavior.
import http from 'node:http'
import { createHandler } from './http-handler.mjs'

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787
const HOST = process.env.HOST || '127.0.0.1'
const MAX_BODY = 64 * 1024

const handle = createHandler()

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || HOST}`)

  // Collect raw body, capped at 64KB.
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > MAX_BODY) {
      res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' })
      return res.end(JSON.stringify({ error: 'body_too_large' }))
    }
  }

  // Convert searchParams to a plain object.
  const query = Object.fromEntries(url.searchParams)

  // Delegate to the shared handler.
  const result = await handle({
    method: req.method,
    pathname: url.pathname,
    query,
    headers: req.headers,
    body: body.trim() ? body : null,
  })

  // Write the response back.
  res.writeHead(result.status, result.headers || {})
  res.end(result.body != null ? (typeof result.body === 'string' ? result.body : JSON.stringify(result.body)) : null)
})

server.listen(PORT, HOST, () => console.log(`TestHub dev API on http://${HOST}:${PORT}`))