import io
import json
import pytest
from app.extract import vietnamese_gloss


def test_batch_preserves_identity_and_sense_separators(monkeypatch):
    class Http:
        def open(self, request, timeout):
            return io.BytesIO(json.dumps([[["0: do dự; tự mãn\n1: bó, buộc", ""]]], ensure_ascii=False).encode())
    monkeypatch.setattr(vietnamese_gloss, "_http", Http())
    assert vietnamese_gloss.translate_batch(["hesitate; smug", "bundle; bind"]) == ["do dự; tự mãn", "bó, buộc"]


def test_batch_refuses_misaligned_definitions(monkeypatch):
    class Http:
        def open(self, request, timeout):
            return io.BytesIO(json.dumps([[["", ""]]]).encode())
    monkeypatch.setattr(vietnamese_gloss, "_http", Http())
    with pytest.raises(ValueError):
        vietnamese_gloss.translate_batch(["hesitate", "bundle"])


def test_reflow_recovers_each_definition_without_cross_assigning_meanings(monkeypatch):
    def response(text):
        if text.startswith("0:"):
            return "nguồn dịch đã bỏ các mã dòng"
        return {"hesitate": "do dự", "bundle": "bó, cuộn"}[text]
    monkeypatch.setattr(vietnamese_gloss, "_translate_text", response)
    assert vietnamese_gloss.translate_batch(["hesitate", "bundle"]) == ["do dự", "bó, cuộn"]
