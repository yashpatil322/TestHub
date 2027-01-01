# TestHub Quick Start Guide

**Status**: ✅ 5,915 Chemistry questions extracted, ready to upload

---

## 🚀 Upload Chemistry Questions (5 minutes)

```bash
cd ingest
python quick_upload.py --chem-only
```

**Expected**: 5,915 questions inserted with `bank_status='staged'`

---

## 🔍 Review & Promote (30 minutes)

1. **Start dev server**:
   ```bash
   npm run dev
   ```

2. **Log in as reviewer**

3. **Navigate to BulkReview** (add to routes if needed)

4. **Review 50 questions**:
   - Verify extracted answer matches source PDF
   - Click "Verify & Promote" to approve
   - Questions move to `in_bank` (visible to students)

---

## 👨‍🎓 Test Student Interface (15 minutes)

1. **Log in as student**

2. **Start practice test**

3. **Verify Chemistry questions appear**

---

## 📊 Current Status

| Subject | Questions | Status |
|---------|-----------|--------|
| Chemistry | 5,915 | ✅ Extracted, ready to upload |
| Physics | 0 | ⏳ Needs vision/OCR (options are images) |
| Mathematics | 0 | ⏳ Needs vision/OCR (options are images) |

---

## 🔧 Common Commands

### Extract Questions
```bash
cd ingest
python batch_extract.py --chem-only  # Chemistry only
python batch_extract.py  # All subjects
```

### Upload to Database
```bash
cd ingest
python quick_upload.py --chem-only  # Upload Chemistry
python quick_upload.py --chem-only --limit 2  # Test with 2 files
```

### Run Tests
```bash
npm run test:rls  # 22/22 security tests
```

---

## 📁 Key Files

- **Extracted questions**: `ingest/output/questions/Chemistry/*.jsonl`
- **Upload script**: `ingest/quick_upload.py`
- **Review UI**: `src/components/BulkReview.tsx`
- **Full docs**: `STATUS_REPORT.md`, `DEPLOYMENT_CHECKLIST.md`

---

## ⚠️ Important Notes

### Physics/Mathematics
Options are **images**, not extractable text. Need:
- Vision API ($23-47) — Recommended
- OCR (free, 80-90% accuracy)
- Manual entry (slowest)

### Licensing
ExamGOAL PDFs are third-party commercial content:
- ✅ Use for development/testing
- ⚠️ Verify licensing before production
- Safer: Source from official CEC papers

---

## 🎯 Next Steps After Upload

1. ✅ Upload Chemistry (5 min)
2. ✅ Review first 50 questions (30 min)
3. ✅ Promote verified questions (10 min)
4. ✅ Test student practice (15 min)
5. ⏳ Decide Physics/Math approach (vision vs OCR vs manual)
6. ⏳ Build analytics dashboard
7. ⏳ Deploy to production

---

## 📞 Support

- **Extraction issues**: `ingest/README.md`
- **Database issues**: `npm run test:rls`
- **Full details**: `STATUS_REPORT.md`

---

**Ready to go?** Start with: `cd ingest && python quick_upload.py --chem-only`