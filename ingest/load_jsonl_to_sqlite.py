#!/usr/bin/env python3
"""
Load extracted JSONL questions with answers into SQLite database.

This fixes the disconnect between:
- extract_questions.py -> JSONL (has answers from answer key grid)
- ingest.py -> SQLite (no answers, answer field is NULL)

Usage:
  python load_jsonl_to_sqlite.py [--chem-only]
"""
import json
import sqlite3
from pathlib import Path
import argparse
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

def load_jsonl_to_sqlite(subject_dir: Path, db_path: Path):
    """Load extracted JSONL questions with answers into SQLite database"""

    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # Get subject name
    subject = subject_dir.name

    # Create source entry
    source_id = f"src_{subject.lower()}_examoal"

    # Check if source exists
    cursor.execute("SELECT source_id FROM sources WHERE source_id = ?", (source_id,))
    if not cursor.fetchone():
        cursor.execute("""
            INSERT INTO sources (source_id, file_name, year, stream)
            VALUES (?, ?, ?, ?)
        """, (source_id, f"{subject}_ExamGOAL_chapters.jsonl", 2024, "PCM"))
        print(f"Created source: {source_id}")
    else:
        print(f"Source already exists: {source_id}")

    # Load all JSONL files
    jsonl_files = sorted(subject_dir.glob('*.jsonl'))
    total_loaded = 0
    skipped = 0

    for jsonl_file in jsonl_files:
        with open(jsonl_file, 'r', encoding='utf-8') as f:
            for line in f:
                if not line.strip():
                    continue

                q = json.loads(line)
                question_id = f"{source_id}_q{q['question_number']:04d}"

                # Check if already exists
                cursor.execute("SELECT question_id FROM questions WHERE question_id = ?", (question_id,))
                if cursor.fetchone():
                    skipped += 1
                    continue

                # Build options JSON - must be a string or None for SQLite
                options_json = None
                if q.get('options'):
                    options_list = []
                    for letter in ['A', 'B', 'C', 'D']:
                        opt_text = q['options'].get(letter)
                        if opt_text and 'Open solution' in opt_text:
                            opt_text = opt_text.replace('Open solution', '').strip()
                        options_list.append(opt_text)
                    # Convert to JSON string if we have any options
                    if any(options_list):
                        options_json = json.dumps(options_list, ensure_ascii=False)

                # Handle answer field - may be list (multi-correct) or string
                answer_val = q.get('answer')
                if isinstance(answer_val, list):
                    # Convert list of letters to sorted string (e.g., ["B", "D"] -> "BD")
                    answer_val = ''.join(sorted(str(a).strip().upper() for a in answer_val))
                elif answer_val is None:
                    answer_val = None
                else:
                    answer_val = str(answer_val)

                # Insert question with answer
                # IMPORTANT: Keep honest status - needs review, not verified
                cursor.execute("""
                    INSERT INTO questions (
                        question_id, source_id, question_number, subject,
                        question_text, raw_text, options, answer,
                        question_type, has_math, table_like,
                        quality, quality_issues, origin,
                        licence_status, review_status, bank_status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    question_id,
                    source_id,
                    q['question_number'],
                    subject,
                    q['question_text'][:2000],
                    q['question_text'],
                    options_json,  # Already a JSON string
                    answer_val,  # THIS IS THE KEY - answers from JSONL (string or None)
                    'single_correct',
                    False,
                    False,
                    'parsed',
                    '[]',
                    'examoal',
                    'unverified',  # Keep honest - not verified yet
                    'needs_review',  # Keep honest - needs review
                    'staged'  # Keep honest - staged, not in_bank
                ))

                total_loaded += 1

    conn.commit()
    conn.close()

    return total_loaded, skipped, len(jsonl_files)

def main():
    parser = argparse.ArgumentParser(description="Load JSONL with answers into SQLite")
    parser.add_argument("--chem-only", action="store_true", help="Load only Chemistry")
    args = parser.parse_args()

    print("=== Loading JSONL with answers into SQLite ===\n")

    db_path = Path("out/testhub.db")
    questions_dir = Path("output/questions")

    subjects = ['Chemistry'] if args.chem_only else ['Chemistry', 'Physics', 'Mathematics']

    total_all = 0
    for subject in subjects:
        subject_dir = questions_dir / subject
        if not subject_dir.exists():
            print(f"Skipping {subject} - directory not found")
            continue

        print(f"\n--- {subject} ---")
        loaded, skipped, files = load_jsonl_to_sqlite(subject_dir, db_path)

        print(f"Files processed: {files}")
        print(f"Questions loaded: {loaded}")
        print(f"Questions skipped (already exist): {skipped}")

        total_all += loaded

    print(f"\n=== Total questions loaded: {total_all} ===\n")

    # Verify final state
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    cursor.execute("""
        SELECT subject,
               COUNT(*) as total,
               SUM(CASE WHEN answer IS NOT NULL AND answer != '' THEN 1 ELSE 0 END) as with_answers
        FROM questions
        GROUP BY subject
        ORDER BY total DESC
    """)

    print("Database state after loading:")
    for subject, total, with_answers in cursor.fetchall():
        pct = 100*with_answers/total if total > 0 else 0
        print(f"  {subject}: {total} questions, {with_answers} with answers ({pct:.1f}%)")

    conn.close()

if __name__ == '__main__':
    main()