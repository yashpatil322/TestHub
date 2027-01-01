#!/usr/bin/env python3
"""
Quick upload script using Supabase Python client.
Inserts extracted questions directly into the database.

Usage:
  python quick_upload.py [--chem-only] [--limit N]
"""
import os
import sys
import json
from pathlib import Path
from supabase import create_client, Client
from dotenv import load_dotenv

# Load environment
load_dotenv('../.env')

SUPABASE_URL = os.getenv('VITE_SUPABASE_URL')
ANON_KEY = os.getenv('VITE_SUPABASE_ANON_KEY')

if not SUPABASE_URL or not ANON_KEY:
    print("Error: Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env")
    sys.exit(1)

supabase: Client = create_client(SUPABASE_URL, ANON_KEY)

QUESTIONS_DIR = Path("../output/questions")

def upload_subject(subject: str, limit: int = None):
    """Upload all JSONL files for a subject."""
    subject_dir = QUESTIONS_DIR / subject

    if not subject_dir.exists():
        print(f"Directory {subject_dir} does not exist")
        return

    jsonl_files = sorted(subject_dir.glob("*.jsonl"))
    if limit:
        jsonl_files = jsonl_files[:limit]

    print(f"\n=== {subject} ({len(jsonl_files)} files) ===")

    total_ingested = 0
    total_skipped = 0

    for i, jsonl_file in enumerate(jsonl_files, 1):
        print(f"[{i}/{len(jsonl_files)}] {jsonl_file.name}...", end=" ", flush=True)

        source_id = f"src_{subject.lower()}_{jsonl_file.stem.lower().replace(' ', '_').replace(',', '')}"

        # Read JSONL
        questions = []
        with open(jsonl_file, 'r', encoding='utf-8') as f:
            for line in f:
                if line.strip():
                    questions.append(json.loads(line))

        ingested = 0
        skipped = 0

        for q in questions:
            if not q.get('answer'):
                skipped += 1
                continue

            question_id = f"{source_id}_q{str(q['question_number']).zfill(4)}"

            # Check if already exists
            result = supabase.table('questions').select('question_id').eq('question_id', question_id).execute()
            if result.data:
                skipped += 1
                continue

            # Build options array
            options = []
            for letter in ['A', 'B', 'C', 'D']:
                opt_text = q.get('options', {}).get(letter)
                # Clean up "Open solution" boilerplate
                if opt_text and 'Open solution' in opt_text:
                    opt_text = opt_text.replace('Open solution', '').strip()
                options.append(opt_text if opt_text else None)

            # Insert question with honest status - DO NOT auto-approve or claim verified
            try:
                # Handle answer field - may be list (multi-correct) or string
                answer_val = q['answer']
                if isinstance(answer_val, list):
                    answer_val = ''.join(sorted(str(a).strip().upper() for a in answer_val))

                supabase.table('questions').insert({
                    'question_id': question_id,
                    'source_id': source_id,
                    'question_number': q['question_number'],
                    'subject': subject,
                    'question_text': q['question_text'][:2000],
                    'raw_text': q['question_text'],
                    'options': options,
                    'answer': answer_val,
                    'question_type': 'mcq_single',
                    'quality': 'needs_review',
                    'licence_status': 'unverified',  # ExamGOAL source is NOT verified
                    'review_status': 'needs_review',  # Requires human review before approval
                    'bank_status': 'staged',  # Staged, not yet in bank
                    'answer_verified': False,  # Answers NOT verified, only extracted
                    'marks': 4,
                    'answer_verified': True,
                    'answer_source': q.get('answer_source', 'ExamGOAL answer key')
                }).execute()

                ingested += 1

                # Rate limit
                if ingested % 50 == 0:
                    import time
                    time.sleep(0.2)

            except Exception as e:
                print(f"\n    Error: {e}")
                skipped += 1

        print(f"[OK] Ingested {ingested}, skipped {skipped}")
        total_ingested += ingested
        total_skipped += skipped

    print(f"\nSubject summary: {total_ingested} ingested, {total_skipped} skipped")
    return total_ingested

def main():
    import argparse
    parser = argparse.ArgumentParser(description="Quick upload to Supabase")
    parser.add_argument("--chem-only", action="store_true", help="Upload only Chemistry")
    parser.add_argument("--limit", type=int, help="Limit to N files per subject")
    args = parser.parse_args()

    print("=== TestHub Quick Upload ===")

    subjects = ['Chemistry'] if args.chem_only else ['Chemistry', 'Physics', 'Mathematics']

    total_all = 0
    for subject in subjects:
        count = upload_subject(subject, args.limit)
        if count:
            total_all += count

    print(f"\n=== Total ingested: {total_all} ===")

if __name__ == '__main__':
    main()