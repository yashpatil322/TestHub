#!/usr/bin/env python3
"""
Extract answer keys from ExamGOAL PDFs.

The ExamGOAL chapter PDFs (94 files) have answer keys at the END as a compact grid:
  "Answer Key"
  "1. D 6. A 11. C 16. C 21. A ..."
  "5. B 10. B 15. A ... 155. A"

This script extracts those grids as JSON for ingestion.

Usage:
  python extract_answer_keys.py <pdf_path> <output_json>

Output format:
  {
    "source_file": "Rotational Motion.pdf",
    "total_questions": 273,
    "answer_key": {
      "1": "D",
      "2": "B",
      ...
      "273": ["C", "D"]  # multi-correct questions
    }
  }
"""
import sys
import re
import json
from pathlib import Path

def extract_answer_key(pdf_path: Path) -> dict:
    """Extract the answer key grid from an ExamGOAL PDF."""
    import fitz  # PyMuPDF

    doc = fitz.open(pdf_path)

    # Answer keys are typically in the last 2-5 pages
    # Scan backwards from the end
    answer_key = {}
    found_key_section = False

    for page_num in range(max(0, len(doc) - 5), len(doc)):
        page = doc[page_num]
        text = page.get_text()

        # Look for "Answer Key" header
        if not found_key_section:
            if re.search(r'Answer\s+Key', text, re.IGNORECASE):
                found_key_section = True
            else:
                continue

        # Extract question.number pairs like "1. D", "6. A", "273. C, D"
        # Pattern: number followed by period, then one or more letters (A-Z), optionally comma-separated
        matches = re.findall(r'(\d+)\.\s+([A-Z](?:,\s*[A-Z])*)', text)

        for q_num, ans in matches:
            q_num = int(q_num)
            # Clean up the answer
            if ',' in ans:
                # Multi-correct: "C, D" -> ["C", "D"]
                answers = [a.strip() for a in ans.split(',')]
                answer_key[q_num] = answers
            else:
                # Single correct: "D" -> "D"
                answer_key[q_num] = ans.strip()

    doc.close()

    return {
        "source_file": pdf_path.name,
        "total_questions": max(answer_key.keys()) if answer_key else 0,
        "answer_key": {str(k): v for k, v in sorted(answer_key.items())}
    }

def main():
    if len(sys.argv) != 3:
        print("Usage: python extract_answer_keys.py <pdf_path> <output_json>", file=sys.stderr)
        sys.exit(1)

    pdf_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2])

    if not pdf_path.exists():
        print(f"Error: {pdf_path} not found", file=sys.stderr)
        sys.exit(1)

    try:
        result = extract_answer_key(pdf_path)

        output_path.parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(result, f, indent=2, ensure_ascii=False)

        print(f"Extracted {len(result['answer_key'])} answers from {pdf_path.name}")
        print(f"Output: {output_path}")

    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)

if __name__ == '__main__':
    main()