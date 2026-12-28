"""Offline-first SQL readiness CLI; no diagnostics against real servers without approval."""
import argparse
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"src"))
from dashspec.pilot_diagnostics import add_arguments,run_cli

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    add_arguments(parser)
    sys.exit(run_cli(parser.parse_args(),forbidden_root=ROOT))
