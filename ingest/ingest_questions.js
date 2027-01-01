#!/usr/bin/env node
/**
 * Ingest extracted questions into the database.
 *
 * This is a simpler CLI tool that uses the user's session instead of service role key.
 * It inserts questions with review_status='needs_review', licence_status='unverified',
 * and bank_status='staged' so they appear in the admin review queue.
 *
 * Usage:
 *   node ingest_questions.js <jsonl_file> <source_id> <subject>
 */
import fs from 'node:fs/promises'
import { createClient } from '@supabase/supabase-js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Load env from project root
const envPath = path.join(__dirname, '..', '.env')
try {
  const envContent = await fs.readFile(envPath, 'utf-8')
  envContent.split('\n').forEach(line => {
    const match = line.match(/^([^#=]+)=(.*)$/)
    if (match) {
      const key = match[1].trim()
      const value = match[2].trim().replace(/^["']|["']$/g, '')
      if (!process.env[key]) process.env[key] = value
    }
  })
} catch {
  console.error('Could not load .env file')
  process.exit(1)
}

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !ANON_KEY) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { persistSession: false }
})

async function main() {
  const [,, jsonlPath, sourceId, subject] = process.argv

  if (!jsonlPath || !sourceId || !subject) {
    console.error('Usage: node ingest_questions.js <jsonl_file> <source_id> <subject>')
    console.error('Example: node ingest_questions.js ../output/questions/Chemistry/Alcohol.jsonl src_chem_alcohol Chemistry')
    process.exit(1)
  }

  console.log(`Ingesting questions from ${jsonlPath}`)
  console.log(`Source: ${sourceId}, Subject: ${subject}`)

  // Check if we have a session
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    console.error('\n❌ Not authenticated')
    console.error('\nThis tool requires an active session. Please:')
    console.error('1. Start the dev server: npm run dev')
    console.error('2. Log in to the app in your browser')
    console.error('3. Copy the access token from browser localStorage')
    console.error('4. Set it as SUPABASE_ACCESS_TOKEN environment variable')
    console.error('\nOr run this from the admin interface directly.\n')
    process.exit(1)
  }

  console.log(`Authenticated as: ${session.user.email}`)

  // Read JSONL file
  const content = await fs.readFile(jsonlPath, 'utf-8')
  const lines = content.trim().split('\n').filter(l => l.trim())

  let ingested = 0
  let skipped = 0

  for (const line of lines) {
    const q = JSON.parse(line)

    if (!q.answer) {
      skipped++
      continue
    }

    const questionId = `${sourceId}_q${String(q.question_number).padStart(4, '0')}`

    // Check if already exists
    const { data: existing } = await supabase
      .from('questions')
      .select('question_id')
      .eq('question_id', questionId)
      .maybeSingle()

    if (existing) {
      skipped++
      continue
    }

    // Build options array
    const options = ['A', 'B', 'C', 'D'].map(letter => q.options[letter] || null)

    // Insert as staged question
    const { error } = await supabase
      .from('questions')
      .insert({
        question_id: questionId,
        source_id: sourceId,
        question_number: q.question_number,
        subject: subject,
        question_text: q.question_text,
        raw_text: q.question_text,
        options: options,
        answer: q.answer,
        question_type: 'mcq_single',
        quality: 'needs_review',
        licence_status: 'unverified',
        review_status: 'needs_review',
        bank_status: 'staged',
        topic_slug: null,
        difficulty: null,
        marks: 4,
        answer_verified: true,
        answer_source: q.answer_source || 'ExamGOAL answer key',
        answer_verified_at: new Date().toISOString(),
        answer_verified_by: session.user.id
      })

    if (error) {
      console.error(`Failed to insert ${questionId}:`, error.message)
    } else {
      ingested++
      if (ingested % 20 === 0) {
        console.log(`  Progress: ${ingested} ingested, ${skipped} skipped`)
      }
    }

    // Rate limit
    if (ingested % 50 === 0) {
      await new Promise(r => setTimeout(r, 300))
    }
  }

  console.log('\n=== Complete ===')
  console.log(`Ingested: ${ingested}`)
  console.log(`Skipped: ${skipped}`)
  console.log(`Total: ${lines.length}`)
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})