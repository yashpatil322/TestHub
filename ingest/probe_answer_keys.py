# -*- coding: utf-8 -*-
"""Read-only probe: do the MHT-CET PDFs actually contain answer keys?

This does NOT modify anything. It scans a sample of PDFs and reports whether
answer-key-like content exists, and in what form. The whole question bank is
gated on this: without trustworthy keys nothing can be graded.
"""
import fitz
import os
import re
import sys
import json
from collections import Counter

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

ROOT = r'Y:\normal data\cet\MHT-CET_PCM_All_PDFs'

KEY_HDR = re.compile(r'answer\s*(key|sheet)|correct\s*(answer|option)|solutions?\b', re.I)
KEY_ROW = re.compile(r'^\s*(\d{1,3})\s*[\.\)\s:-]+\s*([A-Da-d1-4])\s*[\.\)\s:-]*', re.M)

def probe(path, max_pages=None):
    doc = fitz.open(path)
    n_pages = len(doc) if max_pages is None else min(len(doc), max_pages)
    texts = []
    for i in range(n_pages):
        try:
            texts.append(doc[i].get_text())
        except Exception:
            texts.append('')
    doc.close()
    full = '\n'.join(texts)

    hdr_hits = len(KEY_HDR.findall(full))
    rows = KEY_ROW.findall(full)
    # A key table would show many numbered rows in a row.
    return {
        'pages_scanned': n_pages,
        'key_header_hits': hdr_hits,
        'numbered_key_rows': len(rows),
        'tail_sample': full[-600:] if full.strip() else '',
    }

def main():
    results = {}
    per_dir = {}
    for subj in sorted(os.listdir(ROOT)):
        d = os.path.join(ROOT, subj)
        if not os.path.isdir(d):
            continue
        pdfs = sorted(f for f in os.listdir(d) if f.lower().endswith('.pdf'))
        per_dir[subj] = len(pdfs)
        # sample: first, last, and one with 'Answer Key' in name if any
        sample = []
        with_key = [f for f in pdfs if 'answer key' in f.lower()]
        sample.append(pdfs[0])
        if len(pdfs) > 1:
            sample.append(pdfs[-1])
        if with_key:
            sample.append(with_key[0])
        sample = sorted(set(sample))
        for f in sample:
            p = os.path.join(d, f)
            try:
                r = probe(p)
            except Exception as e:
                r = {'error': repr(e)}
            results[f'{subj}/{f}'] = r

    print('=== PDFs per folder ===')
    print(json.dumps(per_dir, indent=2))
    print('\n=== Answer-key probe (sampled files) ===')
    print(json.dumps(results, indent=2)[:8000])

if __name__ == '__main__':
    main()
