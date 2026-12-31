# -*- coding: utf-8 -*-
"""Ingest MHT-CET past-paper PDFs into a provenance-tracked question bank.

Non-destructive: never modifies source PDFs. Outputs:
  out/sources.jsonl   one record per paper (year, stream, date, shift)
  out/questions.jsonl one record per parsed question (with raw extracted text)
  out/parse_report.json aggregate statistics
  out/testhub.db      SQLite copy of the bank (for local dev API)

Everything is marked review_status='needs_review' and licence_status='unverified'.
Nothing here asserts copyright permission; that must be confirmed before launch.

Layout: these CET PDFs are two-column. PyMuPDF blocks come back roughly column-major,
so we sort each page into heading blocks (centred, narrow), left column, right column,
then split on "N." question starts.
"""
import fitz  # PyMuPDF
import sys, io, json, re, os, hashlib, sqlite3, collections, unicodedata
import argparse

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Third-party branded PYQs, not TestHub-licensed content — excluded pending permission.
EXCLUDED = [
    'MHT CET Matrices and Determinants Previous Year Questions with Answer Key.pdf',
    'MHT CET Rotational Motion Previous Year Questions with Answer Key.pdf',
    'MHT CET Solid State Previous Year Questions with Answer Key.pdf',
    'MHT CET Solid State Previous Year Questions with Answer Key (1).pdf',
]

SUBJECT_RE = re.compile(r'^\s*(Physics|Chemistry|Mathematics|Biology)\b', re.I)
SKIP_RE = re.compile(
    r'^(MHT CET|Page \d+ of \d+|Time Allowed|Total Questions|Maximum Marks|General Instructions|Test Booklet|Signature|\(i+\))',
    re.I)
Q_START = re.compile(r'^\s*(\d{1,3})\.\s+')

def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 16), b''):
            h.update(chunk)
    return h.hexdigest()[:16]

FILENAME_RE = re.compile(
    r'MHT[- ]?CET-(?P<year>\d{4})-(?P<stream>PCM|PCB|Mathematics)(?:-(?P<rest>.*?))?(?:-Question)?-?Paper',
    re.I)

def parse_filename(name):
    m = FILENAME_RE.search(name)
    if not m:
        return None
    rest = (m.group('rest') or '').strip('-_ ')
    return {'year': int(m.group('year')), 'stream': m.group('stream').upper(), 'rest': rest}

def clean_text(s):
    s = unicodedata.normalize('NFKC', s)
    s = s.replace('\u200b', '').replace('\xa0', ' ')
    s = s.replace('‐', '-').replace('‑', '-').replace('‒', '-')
    s = re.sub(r'[ \t]+', ' ', s)
    return s.strip()

def page_lines(page):
    """Return ordered line strings for a two-column page: headings, left col, right col."""
    width = page.rect.width
    mid = width / 2
    blocks = page.get_text('blocks')
    items = []
    for b in blocks:
        x0, y0, x1, y1, text, *_ = b
        t = clean_text(text)
        if not t:
            continue
        cx = (x0 + x1) / 2
        col = 'head' if (x1 - x0) < width * 0.6 and abs(cx - mid) < width * 0.25 else ('left' if cx < mid else 'right')
        items.append({'col': col, 'y': y0, 'x': x0, 'text': t})
    heads = sorted([i for i in items if i['col'] == 'head'], key=lambda i: i['y'])
    left = sorted([i for i in items if i['col'] == 'left'], key=lambda i: (i['y'], i['x']))
    right = sorted([i for i in items if i['col'] == 'right'], key=lambda i: (i['y'], i['x']))
    # Headings interleave between columns by vertical position is unreliable; emit heads first,
    # then left then right (typical CET reading order), tracking subject from any heading.
    lines = []
    for i in heads + left + right:
        for ln in i['text'].split('\n'):
            ln = clean_text(ln)
            if ln:
                lines.append(ln)
    return lines

def parse_paper(path):
    meta = parse_filename(os.path.basename(path))
    doc = fitz.open(path)
    all_lines = []
    for page in doc:
        all_lines.extend(page_lines(page))
    doc.close()

    subject = 'Unknown'
    results = []
    current = None
    for ln in all_lines:
        if SKIP_RE.match(ln):
            continue
        sm = SUBJECT_RE.match(ln)
        if sm and 'Multiple Choice' in ln or (sm and len(ln) < 60):
            subject = sm.group(1).capitalize()
            continue
        m = Q_START.match(ln)
        if m:
            if current:
                results.append(current)
            current = {'number': int(m.group(1)), 'subject': subject, 'segments': [ln[m.end():].strip()]}
        elif current is not None:
            current['segments'].append(ln)
    if current:
        results.append(current)

    questions = []
    for item in results:
        body = clean_text(' '.join(item['segments']))
        body = re.sub(r'\s+', ' ', body)
        m_opts = re.search(r'\(A\)\s*(.+?)\s*\(B\)\s*(.+?)\s*\(C\)\s*(.+?)\s*\(D\)\s*(.+)$', body)
        options, stem = None, body
        if m_opts:
            options = [clean_text(m_opts.group(i)) for i in range(1, 5)]
            stem = clean_text(body[:m_opts.start()])
        issues = []
        if not options:
            issues.append('options_not_parsed')
        elif any(len(o) == 0 or len(o) > 300 for o in options):
            issues.append('options_look_suspicious')
        if len(stem) < 15:
            issues.append('stem_too_short')
        if re.search(r'[=+\-*/^]\s*$|\(\s*$', stem):
            issues.append('stem_truncated')
        math_markers = len(re.findall(r'[∫√πΔΣθλω]|\\frac|\\sqrt|\^|_\d|\bsin\b|\bcos\b|\btan\b|\blog\b|\bln\b', body))
        questions.append({
            'question_number': item['number'],
            'subject': item['subject'],
            'question_text': stem,
            'raw_text': body,
            'options': options,
            'answer': None,
            'question_type': 'single_correct',
            'has_math': math_markers >= 4,
            'table_like': bool(re.search(r'\b(row|column|table)\b', body, re.I)),
            'quality': 'needs_review' if issues else 'parsed',
            'quality_issues': issues,
        })
    return meta, results, questions

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    ap.add_argument('--report', required=True)
    ap.add_argument('--bank', required=True)
    args = ap.parse_args()

    os.makedirs(os.path.dirname(args.bank) or '.', exist_ok=True)
    files = sorted(f for f in os.listdir(args.root) if f.lower().endswith('.pdf'))
    sources, questions = [], []
    failed, excluded = [], []
    for f in files:
        if any(ex.lower() in f.lower() for ex in EXCLUDED):
            excluded.append(f)
            continue
        path = os.path.join(args.root, f)
        try:
            meta, _, qs = parse_paper(path)
        except Exception as e:
            failed.append({'file': f, 'error': repr(e)})
            continue
        if not meta:
            meta = {'year': None, 'stream': None, 'rest': ''}
        src_id = 'SRC-' + sha256_file(path)
        doc = fitz.open(path)
        pages = len(doc)
        doc.close()
        sources.append({'source_id': src_id, 'file_name': f, 'year': meta['year'],
                        'stream': meta['stream'], 'rest': meta['rest'], 'pages': pages,
                        'licence_status': 'unverified', 'origin': 'cet_cell_paper'})
        for q in qs:
            q['question_id'] = 'Q-' + hashlib.sha1(f"{src_id}:{q['question_number']}:{q['question_text'][:160]}".encode('utf-8', 'ignore')).hexdigest()[:16]
            q['source_id'] = src_id
            q['origin'] = 'cet_cell_paper'
            q['licence_status'] = 'unverified'
            q['review_status'] = 'needs_review'
            q['bank_status'] = 'quarantine'
            questions.append(q)

    by_subject = collections.Counter(q['subject'] for q in questions)
    by_year = collections.Counter(s['year'] for s in sources if s['year'])
    by_stream = collections.Counter(s['stream'] for s in sources if s['stream'])
    by_quality = collections.Counter(q['quality'] for q in questions)
    with_opts = sum(1 for q in questions if q['options'])
    report = {
        'papers_total': len(files), 'papers_excluded': excluded, 'papers_failed': failed,
        'questions_total': len(questions), 'by_quality': dict(by_quality),
        'by_year': dict(sorted(by_year.items())), 'by_subject': dict(by_subject),
        'by_stream': dict(by_stream),
        'option_coverage': round(100.0 * with_opts / len(questions), 1) if questions else 0.0,
        'questions_with_options': with_opts,
    }
    with open(args.report, 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2)
    with io.open(os.path.join(os.path.dirname(args.bank) or '.', 'questions.jsonl'), 'w', encoding='utf-8') as f:
        for q in questions:
            f.write(json.dumps(q, ensure_ascii=False) + '\n')
    with io.open(os.path.join(os.path.dirname(args.bank) or '.', 'sources.jsonl'), 'w', encoding='utf-8') as f:
        for s in sources:
            f.write(json.dumps(s, ensure_ascii=False) + '\n')

    if os.path.exists(args.bank):
        os.remove(args.bank)
    db = sqlite3.connect(args.bank)
    db.executescript('''CREATE TABLE sources(source_id TEXT PRIMARY KEY, file_name TEXT, year INTEGER, stream TEXT, rest TEXT, pages INTEGER, licence_status TEXT, origin TEXT);
CREATE TABLE questions(question_id TEXT PRIMARY KEY, source_id TEXT, question_number INTEGER, subject TEXT, question_text TEXT, raw_text TEXT, options TEXT, answer TEXT, question_type TEXT, has_math INTEGER, table_like INTEGER, quality TEXT, quality_issues TEXT, origin TEXT, licence_status TEXT, review_status TEXT, bank_status TEXT);''')
    db.executemany('INSERT OR IGNORE INTO sources VALUES (?,?,?,?,?,?,?,?)',
        [(s['source_id'], s['file_name'], s['year'], s['stream'], s['rest'], s['pages'], s['licence_status'], s['origin']) for s in sources])
    db.executemany('INSERT OR IGNORE INTO questions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [(q['question_id'], q['source_id'], q['question_number'], q['subject'], q['question_text'], q['raw_text'],
          json.dumps(q['options'], ensure_ascii=False) if q['options'] else None, q['answer'],
          q['question_type'], int(q['has_math']), int(q['table_like']), q['quality'],
          json.dumps(q['quality_issues']), q['origin'], q['licence_status'], q['review_status'], q['bank_status']) for q in questions])
    db.commit(); db.close()
    print(json.dumps(report, indent=2))

if __name__ == '__main__':
    main()
