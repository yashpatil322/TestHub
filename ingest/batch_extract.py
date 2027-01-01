#!/usr/bin/env python3
"""
Batch extract questions from all ExamGOAL PDFs in the corpus.

Usage:
  python batch_extract.py [--chem-only] [--physics-only] [--math-only] [--limit N]

Output:
  - Creates output/questions/ directory with one JSONL per source PDF
  - Creates output/batch_manifest.json with stats
"""
import sys
import json
import argparse
from pathlib import Path
from datetime import datetime
from extract_questions import extract_questions_from_pdf
from extract_answer_keys import extract_answer_key

CORPUS_ROOT = Path("Y:/normal data/cet/MHT-CET_PCM_All_PDFs")
OUTPUT_ROOT = Path("output/questions")

def process_pdf(pdf_path: Path, output_dir: Path) -> dict:
    """Extract questions + answers from one PDF and save as JSONL."""
    try:
        # Extract answer key first
        key_data = extract_answer_key(pdf_path)
        answer_key = key_data['answer_key']

        # Extract questions
        questions = extract_questions_from_pdf(pdf_path, answer_key)

        # Save JSONL
        output_dir.mkdir(parents=True, exist_ok=True)
        output_file = output_dir / f"{pdf_path.stem}.jsonl"

        with open(output_file, 'w', encoding='utf-8') as f:
            for q in questions:
                f.write(json.dumps(q, ensure_ascii=False) + '\n')

        return {
            "source_file": pdf_path.name,
            "status": "success",
            "total_questions": len(questions),
            "with_answers": sum(1 for q in questions if q['answer']),
            "with_text_options": sum(1 for q in questions if q['options'] and len(q['options']) > 0),
            "output_file": str(output_file)
        }

    except Exception as e:
        return {
            "source_file": pdf_path.name,
            "status": "error",
            "error": str(e)
        }

def main():
    parser = argparse.ArgumentParser(description="Batch extract ExamGOAL PDFs")
    parser.add_argument("--chem-only", action="store_true", help="Extract only Chemistry")
    parser.add_argument("--physics-only", action="store_true", help="Extract only Physics")
    parser.add_argument("--math-only", action="store_true", help="Extract only Mathematics")
    parser.add_argument("--limit", type=int, help="Limit to N files (for testing)")
    args = parser.parse_args()

    # Determine which subjects to process
    subjects = []
    if args.chem_only:
        subjects = ["Chemistry"]
    elif args.physics_only:
        subjects = ["Physics"]
    elif args.math_only:
        subjects = ["Mathematics"]
    else:
        subjects = ["Chemistry", "Physics", "Mathematics"]

    manifest = {
        "started_at": datetime.utcnow().isoformat() + "Z",
        "subjects": subjects,
        "results": []
    }

    total_processed = 0
    for subject in subjects:
        subject_dir = CORPUS_ROOT / subject
        if not subject_dir.exists():
            print(f"Warning: {subject_dir} not found, skipping", file=sys.stderr)
            continue

        pdf_files = sorted(subject_dir.glob("*.pdf"))
        if args.limit:
            remaining = args.limit - total_processed
            if remaining <= 0:
                break
            pdf_files = pdf_files[:remaining]

        print(f"\n=== {subject} ({len(pdf_files)} PDFs) ===")

        for i, pdf_path in enumerate(pdf_files, 1):
            print(f"[{i}/{len(pdf_files)}] {pdf_path.name}...", end=" ", flush=True)

            output_dir = OUTPUT_ROOT / subject
            result = process_pdf(pdf_path, output_dir)
            manifest["results"].append(result)
            total_processed += 1

            if result["status"] == "success":
                print(f"[OK] {result['total_questions']} questions, {result['with_answers']} answered")
            else:
                print(f"[ERR] {result['error']}")

    manifest["completed_at"] = datetime.utcnow().isoformat() + "Z"
    manifest["total_processed"] = total_processed

    # Save manifest
    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    manifest_file = OUTPUT_ROOT / "batch_manifest.json"
    with open(manifest_file, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)

    print(f"\n=== Summary ===")
    print(f"Processed {total_processed} PDFs")
    print(f"Manifest: {manifest_file}")

if __name__ == '__main__':
    main()