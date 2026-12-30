import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path


def migrate_legacy_sequence_ids(database: Path) -> None:
    """Convert sequence IDs written by Chroma's legacy SQLite backend."""
    if not database.is_file():
        return

    with closing(sqlite3.connect(database)) as connection, connection:
        connection.execute("BEGIN IMMEDIATE")
        updates = {}
        for table in ("embeddings", "max_seq_id"):
            if not connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (table,),
            ).fetchone():
                continue
            rows = connection.execute(f"SELECT rowid, seq_id FROM {table} WHERE typeof(seq_id) = 'blob'")
            values = []
            for row_id, encoded in rows:
                sequence_id = int.from_bytes(encoded, "big")
                if len(encoded) != 8 or sequence_id >= 2**63:
                    raise ValueError(f"Unsupported legacy Chroma sequence ID in {table}, row {row_id}")
                values.append((sequence_id, row_id))
            if values:
                updates[table] = values

        if not updates:
            return
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        backup = database.with_name(f"{database.name}.before-seq-id-{stamp}.bak")
        with closing(sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)) as source:
            with closing(sqlite3.connect(backup)) as target:
                source.backup(target)

        for table, values in updates.items():
            connection.executemany(f"UPDATE {table} SET seq_id = ? WHERE rowid = ?", values)
