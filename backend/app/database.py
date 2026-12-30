
import sqlite3
from pathlib import Path
from datetime import datetime, timezone

DATABASE_PATH = Path(__file__).resolve().parent.parent / "minigpt.db"


def get_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():
    with get_connection() as connection:
        connection.execute("""
                           CREATE TABLE IF NOT EXISTS conversations (
                                                                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                                                                        title TEXT NOT NULL,
                                                                        model TEXT NOT NULL,
                                                                        created_at TEXT NOT NULL,
                                                                        updated_at TEXT NOT NULL
                           )
                           """)

        connection.execute("""
                           CREATE TABLE IF NOT EXISTS messages (
                                                                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                                                                   conversation_id INTEGER NOT NULL,
                                                                   role TEXT NOT NULL,
                                                                   content TEXT NOT NULL,
                                                                   model TEXT,
                                                                   created_at TEXT NOT NULL,
                                                                   FOREIGN KEY (conversation_id)
                               REFERENCES conversations(id)
                               ON DELETE CASCADE
                               )
                           """)


def current_timestamp():
    return datetime.now(timezone.utc).isoformat()


def create_conversation(title, model):
    timestamp = current_timestamp()

    with get_connection() as connection:
        cursor = connection.execute("""
                                    INSERT INTO conversations
                                        (title, model, created_at, updated_at)
                                    VALUES (?, ?, ?, ?)
                                    """, (title, model, timestamp, timestamp))

        return cursor.lastrowid


def save_message(conversation_id, role, content, model=None):
    timestamp = current_timestamp()

    with get_connection() as connection:
        connection.execute("""
                           INSERT INTO messages
                               (conversation_id, role, content, model, created_at)
                           VALUES (?, ?, ?, ?, ?)
                           """, (conversation_id, role, content, model, timestamp))

        connection.execute("""
                           UPDATE conversations
                           SET updated_at = ?
                           WHERE id = ?
                           """, (timestamp, conversation_id))


def get_conversations():
    with get_connection() as connection:
        rows = connection.execute("""
                                  SELECT * FROM conversations
                                  ORDER BY updated_at DESC
                                  """).fetchall()

        return [dict(row) for row in rows]


def get_conversation(conversation_id):
    with get_connection() as connection:
        conversation = connection.execute("""
                                          SELECT * FROM conversations WHERE id = ?
                                          """, (conversation_id,)).fetchone()

        if conversation is None:
            return None

        messages = connection.execute("""
                                      SELECT id, role, content, model, created_at
                                      FROM messages
                                      WHERE conversation_id = ?
                                      ORDER BY id ASC
                                      """, (conversation_id,)).fetchall()

        result = dict(conversation)
        result["messages"] = [dict(message) for message in messages]

        return result


def delete_conversation(conversation_id):
    with get_connection() as connection:
        connection.execute("PRAGMA foreign_keys = ON")

        cursor = connection.execute("""
                                    DELETE FROM conversations WHERE id = ?
                                    """, (conversation_id,))

        return cursor.rowcount > 0
