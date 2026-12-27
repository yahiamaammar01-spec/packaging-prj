import re
import unicodedata


def strip_accents(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", value) if not unicodedata.combining(c))


def slugify(value: str, max_length: int = 200) -> str:
    value = strip_accents(value).lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value[:max_length].strip("-") or "item"


def normalize_header(value: str) -> str:
    """'Prix Unitaire (TND)' -> 'prixunitairetnd' for tolerant column matching."""
    return re.sub(r"[^a-z0-9]", "", strip_accents(str(value)).lower())
