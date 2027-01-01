#!/usr/bin/env python3
"""
Extract questions from ExamGOAL PDFs with answer key integration.

ExamGOAL chapter PDFs structure:
- Questions numbered Q1, Q2, ... Q273
- Each question has a provenance tag: "Q1. MHT CET 2026 20th May Morning Shift"
- Options are (A), (B), (C), (D) — but in Physics/Math they're often IMAGES
- Answer key at the END as a grid

This script extracts:
1. Question stems (text that extracts cleanly)
2. Options (when they're text, not images)
3. Provenance metadata (year, date, shift from the tag)
4. Merges with answer key

Output: JSONL file with one question per line.

Usage:
  python extract_questions.py <pdf_path> <answer_key_json> <output_jsonl>
"""
import sys
import re
import json
from pathlib import Path
from datetime import datetime

def parse_provenance_tag(stem_text: str) -> dict:
    """
    Extract year/date/shift from question stems.

    ExamGOAL tags look like:
    "Q1. MHT CET 2026 20th May Morning Shift"
    "Q5. MHT CET 2024 31st Jan Evening Shift"

    Returns:
      {"year": "2026", "date": "2026-05-20", "shift": "morning", "paper": "MHT-CET-2026-PCM"}
    """
    # Match year (4 digits)
    year_match = re.search(r'\b(20\d{2})\b', stem_text)
    year = year_match.group(1) if year_match else None

    # Match date patterns like "20th May", "31st Jan"
    date_match = re.search(r'(\d{1,2})(?:st|nd|rd|th)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)', stem_text, re.IGNORECASE)

    date_iso = None
    if date_match and year:
        day = date_match.group(1)
        month_str = date_match.group(2)
        month_map = {
            'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04',
            'May': '05', 'Jun': '06', 'Jul': '07', 'Aug': '08',
            'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12'
        }
        month = month_map.get(month_str.title(), '01')
        date_iso = f"{year}-{month}-{day.zfill(2)}"

    # Match shift
    shift = None
    if re.search(r'Morning\s+Shift', stem_text, re.IGNORECASE):
        shift = 'morning'
    elif re.search(r'Evening\s+Shift', stem_text, re.IGNORECASE):
        shift = 'evening'
    elif re.search(r'Afternoon\s+Shift', stem_text, re.IGNORECASE):
        shift = 'afternoon'

    # Subject and paper
    paper = "MHT-CET-UNKNOWN"
    if 'PCM' in stem_text or 'Physics' in stem_text or 'Chemistry' in stem_text or 'Mathematics' in stem_text:
        paper = "MHT-CET-PCM"
    elif 'PCB' in stem_text:
        paper = "MHT-CET-PCB"

    return {
        "year": year,
        "date": date_iso,
        "shift": shift,
        "paper": paper
    }

def extract_questions_from_pdf(pdf_path: Path, answer_key: dict) -> list[dict]:
    """
    Extract questions from ExamGOAL PDF.

    Returns list of question dicts ready for ingestion.
    """
    import pymupdf

    doc = pymupdf.open(pdf_path)

    # Build reverse lookup: page_number -> text
    all_text = []
    for page_num in range(len(doc)):
        page = doc[page_num]
        text = page.get_text()
        all_text.append(text)

    full_text = '\n'.join(all_text)

    # Find question boundaries: "Q<number>." followed by text
    # Split on "Q<number>." pattern
    question_pattern = r'\bQ(\d+)\.\s+'
    question_splits = re.split(question_pattern, full_text)

    questions = []
    current_q_num = None
    current_q_text = []

    # question_splits structure: [before_first, q_num_1, text_1, q_num_2, text_2, ...]
    for i in range(1, len(question_splits), 2):
        q_num = int(question_splits[i])
        q_body = question_splits[i + 1] if i + 1 < len(question_splits) else ""

        # Save previous question if exists
        if current_q_num is not None:
            question_text = ' '.join(current_q_text).strip()

            # Clean up question text
            question_text = re.sub(r'\s+', ' ', question_text)

            # Extract options (A), (B), (C), (D) when they're text
            options = {}
            option_pattern = r'\(([A-D])\)\s*([^()]+?)(?=\([A-D]\)|$)'
            option_matches = re.findall(option_pattern, question_text, re.DOTALL)

            for opt_letter, opt_text in option_matches:
                opt_text = opt_text.strip()
                # Only keep if it's not empty and has some substance
                if opt_text and len(opt_text) > 2:
                    options[opt_letter] = opt_text

            # Clean options from question_text (keep only stem)
            stem_text = re.sub(r'\([A-D]\)[^()]*', '', question_text).strip()

            # Get answer from key
            answer = answer_key.get(str(q_num))

            # Parse provenance
            provenance = parse_provenance_tag(stem_text)

            question = {
                "question_number": q_num,
                "question_text": stem_text[:2000],  # Truncate very long questions
                "options": options,
                "answer": answer,
                "answer_verified": answer is not None,
                "answer_source": "ExamGOAL answer key grid" if answer else None,
                "provenance": provenance,
                "source_file": pdf_path.name,
                "extraction_method": "text",  # Can be "ocr" or "vision" later
                "quality": "needs_review" if not options else "parsed",
                "extracted_at": datetime.utcnow().isoformat() + "Z"
            }

            questions.append(question)

        # Start new question
        current_q_num = q_num
        current_q_text = [q_body[:500]]  # First 500 chars of question

    doc.close()

    return questions

def main():
    if len(sys.argv) != 4:
        print("Usage: python extract_questions.py <pdf_path> <answer_key_json> <output_jsonl>", file=sys.stderr)
        sys.exit(1)

    pdf_path = Path(sys.argv[1])
    answer_key_path = Path(sys.argv[2])
    output_path = Path(sys.argv[3])

    if not pdf_path.exists():
        print(f"Error: {pdf_path} not found", file=sys.stderr)
        sys.exit(1)

    if not answer_key_path.exists():
        print(f"Error: {answer_key_path} not found", file=sys.stderr)
        sys.exit(1)

    try:
        # Load answer key
        with open(answer_key_path, 'r', encoding='utf-8') as f:
            key_data = json.load(f)
        answer_key = key_data['answer_key']

        # Extract questions
        questions = extract_questions_from_pdf(pdf_path, answer_key)

        # Write JSONL
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, 'w', encoding='utf-8') as f:
            for q in questions:
                f.write(json.dumps(q, ensure_ascii=False) + '\n')

        print(f"Extracted {len(questions)} questions from {pdf_path.name}")
        print(f"Output: {output_path}")

        # Stats
        with_options = sum(1 for q in questions if q['options'])
        with_answers = sum(1 for q in questions if q['answer'])
        print(f"  - {with_options} questions have text options")
        print(f"  - {with_answers} questions have answers")

    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == '__main__':
    main()