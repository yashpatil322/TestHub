#!/usr/bin/env python3
"""
Extract detailed answer explanations from ExamGOAL PDFs.

ExamGOAL PDFs have detailed solutions after each question:
- Q1. [question text]
- (A) option A
- (B) option B
- ...
- **Answer: B**
- **Explanation:** [detailed solution with steps]

This script extracts both the question and its full explanation.
"""
import sys
import re
import json
from pathlib import Path

def extract_question_with_explanation(pdf_path: Path) -> list[dict]:
    """Extract questions + full explanations from PDF."""
    import pymupdf

    doc = pymupdf.open(pdf_path)

    # Get all text from document
    full_text = ""
    for page in doc:
        full_text += page.get_text()

    doc.close()

    # Split by question markers: "Q<number>."
    question_pattern = r'\bQ(\d+)\.\s+'
    question_blocks = re.split(question_pattern, full_text)

    questions = []
    current_q_num = None
    current_q_text = []

    # Process question blocks
    for i in range(1, len(question_blocks), 2):
        q_num = int(question_blocks[i])
        q_body = question_blocks[i + 1] if i + 1 < len(question_blocks) else ""

        # Look for answer and explanation patterns
        answer_match = re.search(r'\*\*?Answer:?\s*([A-D](?:,\s*[A-D])*)\*?\*?', q_body, re.IGNORECASE)
        explanation_match = re.search(r'\*\*?Explanation:?\*?\*?\s*(.+?)(?=\bQ\d+\.|$)', q_body, re.DOTALL | re.IGNORECASE)

        if not answer_match:
            # Try alternative pattern without ** markers
            answer_match = re.search(r'Answer:?\s*([A-D](?:,\s*[A-D])*)', q_body, re.IGNORECASE)
            if not explanation_match:
                explanation_match = re.search(r'Explanation:?\s*(.+?)(?=\bQ\d+\.|$)', q_body, re.DOTALL | re.IGNORECASE)

        answer = None
        if answer_match:
            ans_str = answer_match.group(1)
            if ',' in ans_str:
                answer = [a.strip() for a in ans_str.split(',')]
            else:
                answer = ans_str.strip()

        explanation = None
        if explanation_match:
            exp_text = explanation_match.group(1).strip()
            # Clean up explanation
            exp_text = re.sub(r'\s+', ' ', exp_text)
            exp_text = exp_text[:3000]  # Limit length
            explanation = exp_text

        # Extract question stem and options from q_body
        # Remove explanation section
        q_stem_body = q_body
        if explanation:
            q_stem_body = q_body.split('Explanation:')[0].split('**Explanation')[0]

        # Extract options
        options = {}
        option_pattern = r'\(([A-D])\)\s*([^()]+?)(?=\([A-D]\)|\*\*?Answer|$)'
        option_matches = re.findall(option_pattern, q_stem_body, re.DOTALL)

        for opt_letter, opt_text in option_matches:
            opt_text = re.sub(r'\s+', ' ', opt_text).strip()
            # Clean up
            opt_text = re.sub(r'Open solution', '', opt_text).strip()
            if opt_text and len(opt_text) > 2:
                options[opt_letter] = opt_text

        # Extract question stem (text before options)
        stem_match = re.search(r'^(.+?)(?=\([A-D]\))', q_stem_body, re.DOTALL)
        question_text = ""
        if stem_match:
            question_text = re.sub(r'\s+', ' ', stem_match.group(1)).strip()
        else:
            # Fallback: take first 500 chars
            question_text = re.sub(r'\s+', ' ', q_stem_body[:500]).strip()

        # Remove answer/explanation from question text
        question_text = re.sub(r'\*\*?Answer:?.*$', '', question_text, flags=re.IGNORECASE | re.DOTALL)
        question_text = question_text.strip()

        if question_text or answer:  # Only add if we have something
            questions.append({
                'question_number': q_num,
                'question_text': question_text[:2000],
                'options': options,
                'answer': answer,
                'explanation': explanation,
                'has_explanation': explanation is not None
            })

    return questions

def main():
    if len(sys.argv) != 3:
        print("Usage: python extract_explanations.py <pdf_path> <output_json>")
        sys.exit(1)

    pdf_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2])

    if not pdf_path.exists():
        print(f"Error: {pdf_path} not found", file=sys.stderr)
        sys.exit(1)

    try:
        questions = extract_question_with_explanation(pdf_path)

        output_path.parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(questions, f, indent=2, ensure_ascii=False)

        with_explanations = sum(1 for q in questions if q['has_explanation'])
        with_answers = sum(1 for q in questions if q['answer'])

        print(f"Extracted {len(questions)} questions from {pdf_path.name}")
        print(f"  - {with_answers} with answers")
        print(f"  - {with_explanations} with explanations")
        print(f"Output: {output_path}")

    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == '__main__':
    main()