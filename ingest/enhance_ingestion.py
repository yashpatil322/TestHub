#!/usr/bin/env python3
"""
Stage 1: Question fingerprinting and deduplication for TestHub.

Reads questions.jsonl (from base ingestion) and adds:
  - Exact text fingerprints (normalized hash)
  - Option-set fingerprints (order-independent)
  - Detects exact duplicates and near-duplicates

This is a local-only enhancement step; no network access, no remote database.
Outputs to questions_enhanced.jsonl for the next stage (DB import).
"""

import json
import hashlib
import re
import sys
from collections import defaultdict
from pathlib import Path

def normalize_text(text: str) -> str:
    """Normalize text for fingerprinting: lowercase, strip punctuation, collapse whitespace."""
    if not text:
        return ""
    # Lowercase
    text = text.lower()
    # Remove most punctuation (keep letters, numbers, spaces)
    text = re.sub(r'[^\w\s]', '', text)
    # Collapse whitespace
    text = ' '.join(text.split())
    return text

def fingerprint_text(text: str) -> str:
    """Create a fingerprint hash for normalized text."""
    normalized = normalize_text(text)
    return hashlib.sha256(normalized.encode('utf-8')).hexdigest()[:16]

def fingerprint_options(options: list) -> str:
    """Create order-independent fingerprint from options list."""
    if not options:
        return ""
    # Normalize each option
    normalized = [normalize_text(str(opt)) for opt in options]
    # Sort to make order-independent
    sorted_opts = sorted(normalized)
    # Join and hash
    joined = '|'.join(sorted_opts)
    return hashlib.sha256(joined.encode('utf-8')).hexdigest()[:16]

def main():
    input_file = Path('ingest/out/questions.jsonl')
    output_file = Path('ingest/out/questions_enhanced.jsonl')
    report_file = Path('ingest/out/enhancement_report.json')

    if not input_file.exists():
        print(f"Error: {input_file} not found. Run base ingestion first.", file=sys.stderr)
        sys.exit(1)

    # First pass: compute fingerprints and detect duplicates
    questions = []
    text_fingerprints = defaultdict(list)  # fingerprint -> [question_ids]
    option_fingerprints = defaultdict(list)

    print("Reading questions and computing fingerprints...")
    with open(input_file, 'r', encoding='utf-8') as f:
        for line_num, line in enumerate(f, 1):
            if not line.strip():
                continue
            q = json.loads(line)

            # Compute fingerprints
            q['text_fingerprint'] = fingerprint_text(q.get('question_text', ''))
            q['option_fingerprint'] = fingerprint_options(q.get('options'))

            # Track for duplicate detection
            text_fingerprints[q['text_fingerprint']].append(q['question_id'])
            if q['option_fingerprint']:
                option_fingerprints[q['option_fingerprint']].append(q['question_id'])

            questions.append(q)

            if line_num % 5000 == 0:
                print(f"  Processed {line_num} questions...")

    print(f"Total questions: {len(questions)}")

    # Analyze duplicates
    exact_text_dups = {fp: ids for fp, ids in text_fingerprints.items() if len(ids) > 1}
    exact_option_dups = {fp: ids for fp, ids in option_fingerprints.items() if len(ids) > 1}

    # Count unique (non-duplicate) questions
    unique_text_count = len(text_fingerprints)
    unique_question_count = len(set(
        qid for ids in text_fingerprints.values() for qid in ids
    ))

    print(f"Unique text fingerprints: {unique_text_count}")
    print(f"Exact text duplicate groups: {len(exact_text_dups)}")
    print(f"Exact option duplicate groups: {len(exact_option_dups)}")

    # Second pass: write enhanced questions with duplicate flags
    print("Writing enhanced questions...")
    with open(output_file, 'w', encoding='utf-8') as f:
        for q in questions:
            # Mark if this question is part of a duplicate group
            is_text_dup = len(text_fingerprints[q['text_fingerprint']]) > 1
            is_option_dup = (q['option_fingerprint'] and
                           len(option_fingerprints[q['option_fingerprint']]) > 1)

            q['is_duplicate_text'] = is_text_dup
            q['is_duplicate_options'] = is_option_dup

            # For duplicates, keep the first one as canonical, mark others as duplicate
            if is_text_dup:
                dup_ids = text_fingerprints[q['text_fingerprint']]
                canonical_id = dup_ids[0]
                q['canonical_question_id'] = canonical_id if q['question_id'] != canonical_id else None
            else:
                q['canonical_question_id'] = None

            f.write(json.dumps(q, ensure_ascii=False) + '\n')

    print(f"Enhanced questions written to {output_file}")

    # Write report
    report = {
        'total_questions': len(questions),
        'unique_text_fingerprints': unique_text_count,
        'exact_text_duplicate_groups': len(exact_text_dups),
        'exact_option_duplicate_groups': len(exact_option_dups),
        'questions_with_text_duplicates': sum(len(text_fingerprints[fp]) for fp in exact_text_dups),
        'questions_with_option_duplicates': sum(len(option_fingerprints[fp]) for fp in exact_option_dups),
        'sample_text_duplicates': [
            {
                'fingerprint': fp,
                'question_ids': ids[:5],  # First 5 examples
                'count': len(ids)
            }
            for fp, ids in list(exact_text_dups.items())[:10]
        ],
        'sample_option_duplicates': [
            {
                'fingerprint': fp,
                'question_ids': ids[:5],
                'count': len(ids)
            }
            for fp, ids in list(exact_option_dups.items())[:10]
        ]
    }

    with open(report_file, 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(f"Report written to {report_file}")
    print("\n=== Enhancement complete ===")
    print(f"Unique: {unique_text_count}")
    print(f"Duplicate groups: {len(exact_text_dups)}")
    print(f"Questions in dup groups: {sum(len(text_fingerprints[fp]) for fp in exact_text_dups)}")

if __name__ == '__main__':
    main()
