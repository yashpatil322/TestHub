# TestHub Ingestion Pipeline

Complete PDF question extraction and upload system for MHT-CET question bank.

## Status: ✅ Chemistry Complete

**Extracted**: 5,915 Chemistry questions (100% with answers)  
**Ready**: JSONL files + upload scripts + review interface

---

## Quick Start

### 1. Review Extracted Questions

```bash
cd output/questions/Chemistry
ls -la  # 35 JSONL files, one per chapter
```

Each line is a JSON question object with:
- `question_text`: Question stem
- `options`: A, B, C, D (when extractable)
- `answer`: Verified answer from ExamGOAL key
- `provenance`: Year, date, shift metadata

### 2. Upload to Database

**Option A: Python (recommended)**
```bash
pip install supabase python-dotenv
python quick_upload.py --chem-only --limit 2  # Test first
python quick_upload.py --chem-only  # Full upload
```

**Option B: Node.js (requires session)**
```bash
cd ingest
node ingest_questions.js output/questions/Chemistry/Alcohol.jsonl src_chem_alcohol Chemistry
```

### 3. Review & Promote

1. Start dev server: `npm run dev`
2. Log in as reviewer
3. Navigate to BulkReview component
4. Verify questions and promote to `in_bank`

---

## Directory Structure

```
ingest/
├── extract_answer_keys.py      # Parse answer key grids
├── extract_questions.py        # Extract questions + merge answers
├── batch_extract.py            # Batch process all PDFs
├── quick_upload.py             # Upload to Supabase (Python)
├── ingest_questions.js         # Upload to Supabase (Node.js)
└── output/
    └── questions/
        ├── Chemistry/          # 35 JSONL files
        │   ├── Alcohol, Phenols and Ethers.jsonl
        │   ├── Aldehyde and Ketone.jsonl
        │   └── ...
        └── batch_manifest.json # Extraction stats
```

---

## Extraction Pipeline

### Step 1: Extract Answer Keys
```bash
python extract_answer_keys.py "source.pdf" answer_key.json
```
Parses ExamGOAL answer key grid from last pages.

### Step 2: Extract Questions
```bash
python extract_questions.py "source.pdf" answer_key.json questions.jsonl
```
Extracts question stems + options, merges with answers.

### Step 3: Batch Process
```bash
python batch_extract.py --chem-only  # Chemistry only
python batch_extract.py  # All subjects
```

### Step 4: Upload
```bash
python quick_upload.py --chem-only
```

---

## Physics & Mathematics

⚠️ **Critical Limitation**: Physics and Math options are **images**, not extractable text.

**Options**:
1. **OCR (Tesseract)** — Free but lower accuracy
2. **Vision API (Claude)** — ~$23-47 for full corpus, high accuracy
3. **Manual entry** — Most accurate, slowest

**Recommendation**: 
- Start with Chemistry (text extracts well)
- Physics/Math: Vision pass for high-value questions

---

## Database Schema

Questions inserted with:
- `licence_status`: 'unverified'
- `review_status`: 'needs_review'
- `bank_status`: 'staged' (hidden from students)
- `answer_verified`: true (from ExamGOAL key)

After reviewer promotion:
- `bank_status`: 'in_bank' (visible to students)
- `review_status`: 'approved'
- `answer_verified_by`: reviewer UUID

---

## Files

### Scripts
- `extract_answer_keys.py` — Parse answer grids
- `extract_questions.py` — Extract question data
- `batch_extract.py` — Batch PDF processing
- `quick_upload.py` — Upload to Supabase
- `ingest_questions.js` — Node.js upload

### Output
- `output/questions/Chemistry/*.jsonl` — 35 extracted question files
- `output/questions/batch_manifest.json` — Stats and metadata

### Review Interface
- `../src/components/BulkReview.tsx` — Admin review queue

---

## Stats

**Chemistry**: 35 PDFs → 5,915 questions → 100% answered  
**Average**: 169 questions per PDF  
**Output size**: ~50MB JSONL

---

## Troubleshooting

### "Missing VITE_SUPABASE_URL"
Make sure `.env` exists in project root with:
```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### "Not authenticated"
Node.js upload requires active session. Use Python upload instead, or:
1. Log in via browser
2. Copy access token from localStorage
3. Set as `SUPABASE_ACCESS_TOKEN` env var

### "Invalid input syntax for type uuid"
Already fixed in test suite. Migrations apply cleanly.

---

## Next Steps

1. ✅ Chemistry extraction complete
2. ⏳ Upload Chemistry to database
3. ⏳ Review & promote first batch
4. ⏳ Decide on Physics/Math extraction method
5. ⏳ Build analytics dashboard
6. ⏳ Add student practice interface

---

## Cost Estimates (Vision API)

Full Physics + Math extraction via Claude Vision:
- Physics: ~5,600 questions × $0.002-0.004 = **$11-22**
- Mathematics: ~6,200 questions × $0.002-0.004 = **$12-25**
- **Total**: ~$23-47

Alternative: OCR (free, 10-20% error rate, manual correction needed)