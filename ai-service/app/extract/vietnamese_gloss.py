"""Translate public reference glosses to Vietnamese; never accepts private example text.

The build script writes the results to the versioned seed CSV. Backend also persists
new translations by dictionary key, so normal lookups don't contact this provider.
This is independent of the optional Gemini key and sentence translation feature.
"""
from __future__ import annotations

import json
import re
import urllib.parse
import urllib.request
from functools import lru_cache

MODEL = "reference-en-vi-v1"
_http = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _translate_text(text: str) -> str:
    query = urllib.parse.urlencode({"client": "gtx", "sl": "en", "tl": "vi", "dt": "t", "q": text})
    req = urllib.request.Request("https://translate.googleapis.com/translate_a/single?" + query,
                                 headers={"User-Agent": "NihonGen-reference-data/1.0"})
    with _http.open(req, timeout=25) as response:
        data = json.load(response)
    return "".join(s[0] for s in data[0] if s[0]).strip()


def translate_batch(glosses: list[str]) -> list[str]:
    if not glosses:
        return []
    # Numeric markers preserve identity even when the translator reflows lines.
    text = "\n".join(f"{i}: {re.sub(r'[\r\n]+', ' ', g).strip()}" for i, g in enumerate(glosses))
    translated = _translate_text(text)
    matches = list(re.finditer(r"(?m)^\s*(\d+)\s*[:：]\s*", translated))
    if [int(m[1]) for m in matches] != list(range(len(glosses))):
        if len(glosses)>1:
            middle=len(glosses)//2
            return translate_batch(glosses[:middle])+translate_batch(glosses[middle:])
        # One definition has no identity ambiguity; retry without the formatting marker.
        single=_translate_text(glosses[0])
        if not single:
            raise ValueError("Empty reference translation")
        return [single]
    out = [translated[m.end():matches[i+1].start() if i+1<len(matches) else len(translated)].strip()
           for i, m in enumerate(matches)]
    if any(not value for value in out):
        raise ValueError("Empty reference translation")
    return out


@lru_cache(maxsize=4096)
def translate(gloss: str) -> str:
    return translate_batch([gloss])[0]
