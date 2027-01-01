# TestHub Question Ingestion Pipeline

## Status: ✅ Chemistry Extraction Complete

**Extracted**: 5,915 questions with verified answers from 35 Chemistry chapter PDFs  
**Source**: Y:\normal data\cet\MHT-CET_PCM_All_PDFs\Chemistry\

---

## Extraction Results

### Corpus Overview
- **94 ExamGOAL chapter PDFs** (Chemistry: 35, Physics: 28, Mathematics: 31)
- **144 official CEC question papers** (2014-2026, no answer keys)
- **98 ExamGOAL compilations** with machine-readable answer key grids

### Chemistry Extraction ✅
All 35 Chemistry PDFs successfully extracted:
- **5,915 total questions** with 100% answer coverage
- Questions extracted as JSONL with metadata (year, date, shift, provenance)
- Options extracted as text (Chemistry extracts cleanly via pdftotext)
- Answer keys parsed from ExamGOAL grid at PDF end

**Sample extraction quality**:
```json
{
  "question_text": "Which of the following reactions is used to prepare diethyl ether from ethyl chloride?",
  "options": {
    "A": "Wurtz reaction",
    "B": "Wurtz- fitting reaction", 
    "C": "Williamson's reaction",
    "D": "Reimer- Tiemann reaction"
  },
  "answer": "C",
  "provenance": {"year": "2026", "date": "2026-05-19", "shift": "evening"}
}
```

---

## Architecture

### 1. PDF Extraction (`ingest/`)
- **extract_answer_keys.py**: Parses answer key grids from ExamGOAL PDFs
- **extract_questions.py**: Extracts question stems + options + merges with answers
- **batch_extract.py**: Batch processes all PDFs in corpus, outputs JSONL per source

### 2. Database Upload
- **quick_upload.py**: Uploads JSONL to Supabase using anon key
- Questions inserted as `bank_status='staged'`, `review_status='needs_review'`
- Rate limited (50 questions per batch with 200ms delay)

### 3. Admin Review Interface
- **src/components/BulkReview.tsx**: Review queue for verifying and promoting questions
- Shows extracted question + answer + options
- Reviewer can: Verify & Promote / Skip / Reject
- Updates: `bank_status='in_bank'`, `review_status='approved'`

---

## Next Steps

### 1. Physics & Mathematics Extraction
⚠️ **Critical Limitation**: Physics and Math options are **images**, not text

**Options**:
1. **OCR pipeline** (Tesseract + preprocessing) — moderate accuracy for printed text
2. **Vision model pass** (Claude vision API) — high accuracy but costs ~$0.01-0.02 per question
3. **Manual entry** — most accurate but slowest

**Recommendation**: Start with Chemistry (text extracts well), then:
- Physics: Vision pass for high-value questions only
- Mathematics: Vision pass + manual spot-check

### 2. Upload to Production
```bash
cd ingest
python quick_upload.py --chem-only --limit 10  # Test with 10 files
python quick_upload.py --chem-only  # Full Chemistry upload
```

### 3. Review & Promote
1. Log in to app as reviewer
2. Navigate to `/bulk-review`
3. Verify extracted answers against source PDFs
4. Promote questions to `in_bank` status

---

## Files Created

### Extraction Scripts
- `ingest/extract_answer_keys.py` — Parse answer key grids
- `ingest/extract_questions.py` — Extract questions + metadata
- `ingest/batch_extract.py` — Batch process PDF corpus

### Upload Tools
- `ingest/quick_upload.py` — Upload to Supabase (anon key)
- `ingest/ingest_questions.js` — Node.js upload (requires session)

### Review Interface
- `src/components/BulkReview.tsx` — Admin review queue

### Output
- `ingest/output/questions/Chemistry/*.jsonl` — 35 extracted question files
- `ingest/output/questions/batch_manifest.json` — Extraction stats

---

## Licensing Note

**ExamGOAL compilations** (98 files):
- Third-party branded content with commercial attribution
- No explicit license statement
- **Redistribution risk** for production deployment

**Official CEC papers** (144 files):
- Provenance: State Common Entrance Test Cell, Maharashtra
- No explicit license line
- **Safer base** for production questions

**Recommendation**: 
- Use ExamGOAL extractions for development/testing
- For production: Re-verify licensing or source from official CEC papers

---

## Technical Details

### Answer Key Format
ExamGOAL PDFs have answer keys as compact grids at PDF end:
```
Answer Key
1. D 6. A 11. C 16. C 21. A ...
5. B 10. B 15. A ... 155. A
```

Multi-correct questions: `"273. C, D"` → `["C", "D"]`

### Question Provenance Tags
Each question has metadata tag:
```
"Q1. MHT CET 2026 20th May Morning Shift"
```

Extracted fields:
- `year`: "2026"
- `date`: "2026-05-20" 
- `shift`: "morning" | "evening" | "afternoon"
- `paper`: "MHT-CET-PCM" | "MHT-CET-PCB"

### Database Schema
Questions inserted with:
- `licence_status`: 'unverified' (needs CEC verification)
- `review_status`: 'needs_review' (human verification required)
- `bank_status`: 'staged' (not visible to students)
- `answer_verified`: true (from ExamGOAL key, not reviewer)
- `answer_source`: "ExamGOAL answer key"

After review & promotion:
- `bank_status`: 'in_bank' (visible to students)
- `review_status`: 'approved'
- `answer_verified_by`: reviewer UUID

---

## Cost Estimates (if using Vision API)

Per-question vision extraction:
- Input: ~1000 tokens (question image + context)
- Output: ~200 tokens (question text + options)
- Cost: ~$0.002-0.004 per question

Full Physics corpus (28 PDFs × ~200 questions = ~5,600 questions):
- Estimated: **$11-22** for vision extraction

Full Mathematics corpus (31 PDFs × ~200 questions = ~6,200 questions):
- Estimated: **$12-25** for vision extraction

**Total Physics + Math**: ~$23-47 for complete extraction

Alternative: OCR (free) but lower accuracy, may need manual correction for 10-20% of questions.