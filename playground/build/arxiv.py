"""Two papers the s-process app takes tables from, as text.

    1912.00844   K. Lodders, "Solar Elemental Abundances": Tables 8 and 9
    1208.2879    B. Pritychenko and S. F. Mughabghab, Nucl. Data Sheets 113, 3120 (2012): Table XI

arXiv's PDFs, turned into text by `pdftotext -layout` (poppler), which has to be installed. Nothing of them goes
into the nuclear database: the app's own build reads the two text files.
"""
import subprocess
from pathlib import Path

URL = "https://arxiv.org/pdf/"
PAPERS = {"lodders": "1912.00844v1", "pritychenko": "1208.2879v3"}


def fetch(raw: Path) -> None:
    raw.mkdir(parents=True, exist_ok=True)
    for name, paper in PAPERS.items():
        pdf = raw / f"{name}.pdf"
        subprocess.run(["curl", "-fsSL", "-o", str(pdf), URL + paper], check=True)
        subprocess.run(["pdftotext", "-layout", str(pdf), str(raw / f"{name}.txt")], check=True)
        print(f"arxiv: {paper}, {pdf.stat().st_size / 1e6:.1f} MB")
