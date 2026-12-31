"""Builds every GLB. Run with a Python that has the `bpy` module (pip install bpy) or: blender -b -P blender/build_all.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import character, props, weapons  # noqa: E402

for part in (weapons, props, character):
    part.build()
