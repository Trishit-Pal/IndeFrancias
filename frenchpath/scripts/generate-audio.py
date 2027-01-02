"""Build-time offline studio French audio generator for FrenchPath.

Extracts every spoken French string from the 58 A1-C1 lesson packs, 4 DELF/DALF
mock exams, and Settings voice preview, synthesizes content-addressed 48 kbps
mono MP3 clips using permissive open-weight models:
  - Female ("f"): Kokoro-82M ff_siwis (Apache 2.0 / SIWIS CC-BY 4.0)
  - Male   ("m"): Piper fr_FR-mls-medium speaker 0 (MIT / MLS OpenSLR 94 CC-BY 4.0)

Outputs:
  - <out-dir>/f_<sha256_16>.mp3
  - <out-dir>/m_<sha256_16>.mp3
  - <manifest-out> (compact JSON index for src/lib/audio/audioManifestData.json)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

import lameenc
import numpy as np

BAND_ORDER = ["A1", "A2", "B1", "B2", "C1", "EXAMS"]
SETTINGS_PREVIEW_TEXT = "Bonjour, ravi de vous rencontrer !"


def normalize_audio_text(text: str) -> str:
    collapsed = re.sub(r"\s+", " ", text.strip())
    return unicodedata.normalize("NFC", collapsed)


def clip_id_for_text(text: str) -> str:
    norm = normalize_audio_text(text)
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()[:16]


def extract_exam_audio_texts(exams_dir: Path) -> list[str]:
    texts: list[str] = []
    # Match audioText: '...' or "..." across single/multiline TS literals
    pattern = re.compile(
        r"""audioText\s*:\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')""",
        re.DOTALL,
    )
    for ts_file in sorted(exams_dir.glob("*.ts")):
        src = ts_file.read_text(encoding="utf-8")
        for m in pattern.finditer(src):
            raw = m.group(1) if m.group(1) is not None else m.group(2)
            # Decode JS string escapes like \' or \"
            decoded = raw.replace("\\'", "'").replace('\\"', '"').replace("\\n", " ")
            texts.append(decoded)
    return texts


def collect_clips(content_root: Path) -> dict[str, tuple[str, str]]:
    """Returns {clip_id: (normalized_text, earliest_band)}."""
    clips: dict[str, tuple[str, str]] = {}

    def register(raw: object, band: str) -> None:
        if not isinstance(raw, str):
            return
        norm = normalize_audio_text(raw)
        if not norm:
            return
        cid = clip_id_for_text(norm)
        if cid not in clips:
            clips[cid] = (norm, band)

    register(SETTINGS_PREVIEW_TEXT, "A1")

    for level in ["a1", "a2", "b1", "b2", "c1"]:
        band = level.upper()
        pack_dir = content_root / "packs" / level
        for pack_file in sorted(pack_dir.glob("*.json")):
            unit = json.loads(pack_file.read_text(encoding="utf-8"))
            for card in unit.get("cards", []):
                register(card.get("french"), band)
                example = card.get("example")
                if isinstance(example, dict):
                    register(example.get("french"), band)
            for ex in unit.get("exercises", []):
                register(ex.get("audioText"), band)
                if ex.get("type") == "speak":
                    register(ex.get("phrase"), band)

    for text in extract_exam_audio_texts(content_root / "exams"):
        register(text, "EXAMS")

    return clips


def encode_mp3_pcm16(pcm16_bytes: bytes, sample_rate: int, bitrate_kbps: int = 48) -> bytes:
    enc = lameenc.Encoder()
    enc.set_bit_rate(bitrate_kbps)
    enc.set_in_sample_rate(sample_rate)
    enc.set_channels(1)
    enc.set_quality(5)
    return enc.encode(pcm16_bytes) + enc.flush()


def encode_mp3_float(samples: np.ndarray, sample_rate: int, bitrate_kbps: int = 48) -> bytes:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16)
    return encode_mp3_pcm16(pcm.tobytes(), sample_rate, bitrate_kbps)


_KOKORO = None
_PIPER = None


def _init_kokoro(model_dir: str) -> None:
    global _KOKORO
    os.environ["OMP_NUM_THREADS"] = "2"
    os.environ["OPENBLAS_NUM_THREADS"] = "2"
    import onnxruntime as ort
    from kokoro_onnx import Kokoro

    sess_opts = ort.SessionOptions()
    sess_opts.intra_op_num_threads = 2
    sess_opts.inter_op_num_threads = 1
    sess = ort.InferenceSession(
        str(Path(model_dir) / "kokoro-v1.0.onnx"),
        sess_options=sess_opts,
        providers=["CPUExecutionProvider"],
    )
    _KOKORO = Kokoro.from_session(
        sess,
        str(Path(model_dir) / "voices-v1.0.bin"),
    )


def _synth_kokoro_one(args: tuple[str, str, str]) -> tuple[str, int, float]:
    cid, text, out_path_str = args
    out_path = Path(out_path_str)
    if out_path.exists() and out_path.stat().st_size > 256:
        return (cid, out_path.stat().st_size, 0.0)
    samples, sr = _KOKORO.create(text, voice="ff_siwis", speed=1.0, lang="fr-fr")
    mp3 = encode_mp3_float(samples, sr, 48)
    tmp = out_path.with_suffix(".mp3.tmp")
    tmp.write_bytes(mp3)
    tmp.replace(out_path)
    return (cid, len(mp3), round(len(samples) / sr, 2))


def _init_piper(model_dir: str) -> None:
    global _PIPER
    from piper_tts import PiperVoice

    _PIPER = PiperVoice.load(str(Path(model_dir) / "fr_FR-mls-medium.onnx"))


def _synth_piper_one(args: tuple[str, str, str, int]) -> tuple[str, int]:
    cid, text, out_path_str, speaker_id = args
    out_path = Path(out_path_str)
    if out_path.exists() and out_path.stat().st_size > 256:
        return (cid, out_path.stat().st_size)
    from piper_tts import SynthesisConfig

    chunks = list(_PIPER.synthesize(text, SynthesisConfig(speaker_id=speaker_id)))
    pcm = b"".join(c.audio_int16_bytes for c in chunks)
    sr = chunks[0].sample_rate if chunks else 22050
    mp3 = encode_mp3_pcm16(pcm, sr, 48)
    tmp = out_path.with_suffix(".mp3.tmp")
    tmp.write_bytes(mp3)
    tmp.replace(out_path)
    return (cid, len(mp3))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--content-dir", required=True)
    parser.add_argument("--models-dir", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--manifest-out", required=True)
    parser.add_argument("--workers", type=int, default=max(1, min(4, (os.cpu_count() or 2) // 2)))
    parser.add_argument("--male-speaker-id", type=int, default=0)
    args = parser.parse_args()

    content_root = Path(args.content_dir)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    clips = collect_clips(content_root)
    ordered_ids = sorted(clips.keys())
    print(f"Collected {len(ordered_ids)} unique French clips.", flush=True)

    t0 = time.time()
    f_tasks = [(cid, clips[cid][0], str(out_dir / f"f_{cid}.mp3")) for cid in ordered_ids]
    f_sizes: dict[str, int] = {}

    done = 0
    with concurrent.futures.ProcessPoolExecutor(
        max_workers=args.workers,
        initializer=_init_kokoro,
        initargs=(args.models_dir,),
    ) as pool:
        for cid, size, _dur in pool.map(_synth_kokoro_one, f_tasks, chunksize=8):
            f_sizes[cid] = size
            done += 1
            if done % 150 == 0 or done == len(f_tasks):
                print(
                    f"[Kokoro ff_siwis] {done}/{len(f_tasks)} ({time.time() - t0:.1f}s)",
                    flush=True,
                )

    t1 = time.time()
    m_tasks = [
        (cid, clips[cid][0], str(out_dir / f"m_{cid}.mp3"), args.male_speaker_id)
        for cid in ordered_ids
    ]
    m_sizes: dict[str, int] = {}

    done = 0
    with concurrent.futures.ProcessPoolExecutor(
        max_workers=args.workers,
        initializer=_init_piper,
        initargs=(args.models_dir,),
    ) as pool:
        for cid, size in pool.map(_synth_piper_one, m_tasks, chunksize=16):
            m_sizes[cid] = size
            done += 1
            if done % 250 == 0 or done == len(m_tasks):
                print(
                    f"[Piper mls-{args.male_speaker_id}] {done}/{len(m_tasks)} ({time.time() - t1:.1f}s)",
                    flush=True,
                )

    packs: dict[str, dict[str, int]] = {
        b: {"count": 0, "bytesF": 0, "bytesM": 0} for b in BAND_ORDER
    }
    manifest_clips: dict[str, list[object]] = {}
    for cid in ordered_ids:
        _text, band = clips[cid]
        bf = f_sizes[cid]
        bm = m_sizes[cid]
        manifest_clips[cid] = [band, bf, bm]
        packs[band]["count"] += 1
        packs[band]["bytesF"] += bf
        packs[band]["bytesM"] += bm

    manifest = {
        "version": 1,
        "packs": packs,
        "clips": manifest_clips,
    }
    manifest_path = Path(args.manifest_out)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(
        json.dumps(manifest, separators=(",", ":"), ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    total_f = sum(f_sizes.values())
    total_m = sum(m_sizes.values())
    print(
        f"Done in {time.time() - t0:.1f}s — {len(ordered_ids)} clips "
        f"(female={total_f / 1024 / 1024:.2f} MiB, male={total_m / 1024 / 1024:.2f} MiB). "
        f"Manifest: {manifest_path} ({manifest_path.stat().st_size / 1024:.1f} KiB)",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
