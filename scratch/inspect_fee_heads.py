import sys
from pathlib import Path
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir / "desktop app"))

import backend.app.db.base
from backend.app.db.session import SessionLocal
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem

db = SessionLocal()
try:
    heads = db.query(FeeHead).all()
    print("Existing Fee Heads in Database:")
    for h in heads:
        print(f"  ID: {h.id}, Name: '{h.name}', Fee Type: {h.fee_type}, Default: {h.default_amount}, Active: {h.is_active}")
    
    structs = db.query(FeeStructure).all()
    print("\nExisting Fee Structures in Database:")
    for s in structs:
        print(f"  ID: {s.id}, Name: '{s.name}', Class: '{s.class_name}', Items: {len(s.items)}")
finally:
    db.close()
