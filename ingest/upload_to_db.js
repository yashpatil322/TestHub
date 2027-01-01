#!/usr/bin/env node
/**
 * Upload extracted questions to TestHub database.
 *
 * Reads JSONL files from output/questions/ and inserts them as staged questions
 * (licence_status='unverified', review_status='needs_review', bank_status='staged').
 *
 * Usage:
 *   node upload_to_db.js [--chem-only] [--dry-run]
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Load .env.local from project root
const envPath = path.join(__dirname, '..', '.env.local')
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
  // .env.local doesn't exist, fall back to root .env
}

const SUPABASE_URL = process.env.VITE_SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false }
})

const QUESTIONS_DIR = path.join(process.cwd(), '..', 'output', 'questions')

async function upsertSource(fileName, subject) {
  // Create or get source record
  const { data: existing } = await supabase
    .from('sources')
    .select('source_id')
    .eq('file_name', fileName)
    .maybeSingle()

  if (existing) return existing.source_id

  const sourceId = `src_${fileName.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 50)}`

  const { error } = await supabase
    .from('sources')
    .insert({
      source_id: sourceId,
      file_name: fileName,
      year: null, // We could parse from filename if needed
      stream: subject,
      pages: null,
      licence_status: 'unverified',
      origin: 'examgoal_compilation'
    })

  if (error) {
    console.error(`Failed to upsert source ${fileName}:`, error.message)
    return null
  }

  return sourceId
}

async function uploadQuestions(jsonlPath, sourceId, dryRun = false) {
  const content = await fs.readFile(jsonlPath, 'utf-8')
  const lines = content.trim().split('\n').filter(l => l.trim())

  let uploaded = 0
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

    if (dryRun) {
      uploaded++
      continue
    }

    // Build options array
    const options = ['A', 'B', 'C', 'D'].map(letter => q.options[letter] || null)

    // Insert question
    const { error } = await supabase
      .from('questions')
      .insert({
        question_id: questionId,
        source_id: sourceId,
        question_number: q.question_number,
        subject: sourceId.includes('Chemistry') ? 'Chemistry' :
                 sourceId.includes('Physics') ? 'Physics' : 'Mathematics',
        question_text: q.question_text,
        raw_text: q.question_text, // Could store full markdown later
        options: options,
        answer: q.answer,
        question_type: 'mcq_single', // Most are single, could detect multi-correct
        quality: 'needs_review',
        licence_status: 'unverified',
        review_status: 'needs_review',
        bank_status: 'staged',
        topic_slug: null, // Could be filled by classifier
        difficulty: null,
        marks: 4, // MHT-CET standard
        answer_verified: true,
        answer_source: q.answer_source || 'ExamGOAL answer key',
        answer_verified_at: new Date().toISOString(),
        answer_verified_by: null // System import, not reviewer
      })

    if (error) {
      console.error(`Failed to insert ${questionId}:`, error.message)
    } else {
      uploaded++
    }

    // Rate limit: small delay to avoid overwhelming
    if (uploaded % 50 === 0) {
      await new Promise(r => setTimeout(r, 200))
    }
  }

  return { uploaded, skipped, total: lines.length }
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const chemOnly = args.includes('--chem-only')

  console.log('=== TestHub Question Upload ===')
  if (dryRun) console.log('DRY RUN MODE - no database changes')
  console.log()

  const subjectDirs = chemOnly ? ['Chemistry'] : ['Chemistry', 'Physics', 'Mathematics']

  let totalUploaded = 0
  let totalSkipped = 0

  for (const subject of subjectDirs) {
    const subjectDir = path.join(QUESTIONS_DIR, subject)

    try {
      const files = await fs.readdir(subjectDir)
      const jsonlFiles = files.filter(f => f.endsWith('.jsonl'))

      console.log(`\n=== ${subject} (${jsonlFiles.length} files) ===`)

      for (const file of jsonlFiles) {
        const filePath = path.join(subjectDir, file)
        console.log(`Processing ${file}...`)

        const sourceId = await upsertSource(file.replace('.jsonl', '.pdf'), subject)
        if (!sourceId) continue

        const stats = await uploadQuestions(filePath, sourceId, dryRun)

        console.log(`  Uploaded: ${stats.uploaded}, Skipped: ${stats.skipped}, Total: ${stats.total}`)
        totalUploaded += stats.uploaded
        totalSkipped += stats.skipped
      }
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.error(`Error processing ${subject}:`, err.message)
      }
    }
  }

  console.log('\n=== Summary ===')
  console.log(`Total uploaded: ${totalUploaded}`)
  console.log(`Total skipped: ${totalSkipped}`)
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})