import Database from "better-sqlite3";

export type FontDatabase = Database.Database;

export function openFontDatabase(path: string): FontDatabase {
  const database = new Database(path);
  database.pragma("foreign_keys = ON");

  if (path !== ":memory:") {
    database.pragma("journal_mode = WAL");
    database.pragma("synchronous = NORMAL");
  }

  database.exec(`
    CREATE TABLE IF NOT EXISTS roots (
      id TEXT PRIMARY KEY,
      path TEXT NOT NULL UNIQUE,
      last_scan_at TEXT
    );

    CREATE TABLE IF NOT EXISTS fonts (
      id INTEGER PRIMARY KEY,
      path TEXT NOT NULL,
      root_id TEXT NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
      face_index INTEGER NOT NULL,
      ext TEXT NOT NULL,
      size INTEGER NOT NULL,
      mtime REAL NOT NULL,
      group_key TEXT,
      postscript_name TEXT,
      family TEXT,
      style TEXT,
      typo_family TEXT,
      typo_style TEXT,
      full_name TEXT,
      weight INTEGER,
      width INTEGER,
      italic INTEGER,
      is_variable INTEGER NOT NULL,
      axes_json TEXT NOT NULL,
      glyph_count INTEGER,
      designer TEXT,
      foundry TEXT,
      license_text TEXT,
      license_url TEXT,
      embed_flag INTEGER,
      has_latin INTEGER NOT NULL,
      has_bangla INTEGER NOT NULL,
      has_arabic INTEGER NOT NULL,
      latin_coverage REAL NOT NULL,
      bangla_coverage REAL NOT NULL,
      arabic_coverage REAL NOT NULL,
      status TEXT NOT NULL CHECK (
        status IN ('active', 'duplicate', 'unsupported', 'broken')
      ),
      is_preferred INTEGER NOT NULL DEFAULT 1,
      parse_error TEXT,
      UNIQUE (root_id, path, face_index)
    );

    CREATE INDEX IF NOT EXISTS fonts_root_path_idx
      ON fonts(root_id, path);
    CREATE INDEX IF NOT EXISTS fonts_postscript_name_idx
      ON fonts(postscript_name);
  `);

  return database;
}
