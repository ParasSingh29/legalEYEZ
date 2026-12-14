import io
import asyncio
from typing import Any, Dict, Optional
import numpy as np
import soundfile as sf

_whisper_model: Any = None


def _get_whisper_model() -> Any:
    global _whisper_model
    if _whisper_model is None:
        from faster_whisper import WhisperModel
        _whisper_model = WhisperModel("tiny", device="cpu", compute_type="int8")
    return _whisper_model


async def transcribe_audio_volatile(audio_bytes: bytes, language: Optional[str] = None) -> Dict[str, Any]:
    """
    Section 3.2, 3.3, 3.4:
    Decodes WAV/FLAC audio strictly from volatile memory (BytesIO), runs Whisper ASR,
    and discards audio buffers immediately after transcription.
    Runs transcription in a thread pool to avoid blocking the FastAPI event loop.
    """
    buf = io.BytesIO(audio_bytes)
    try:
        loop = asyncio.get_event_loop()
        samples, sample_rate = await loop.run_in_executor(None, sf.read, buf, dtype="float32")
    finally:
        buf.close()

    if samples.ndim > 1:
        samples = np.mean(samples, axis=1)

    # Resample linearly to 16 kHz if needed (Whisper expects 16 kHz mono float32)
    if sample_rate != 16000 and len(samples) > 0:
        duration = len(samples) / float(sample_rate)
        target_len = max(1, int(round(duration * 16000)))
        samples = np.interp(
            np.linspace(0, len(samples) - 1, target_len),
            np.arange(len(samples)),
            samples,
        ).astype(np.float32)

    model = _get_whisper_model()
    lang_arg = None if not language or language in ("auto", "dialect") else language[:2]
    # Run transcription in thread pool to avoid blocking the event loop
    segments, info = await loop.run_in_executor(
        None, model.transcribe, samples, lang_arg, 1
    )
    transcript = " ".join(seg.text.strip() for seg in segments).strip()

    # Clear audio buffer from memory immediately
    del samples

    return {
        "transcript": transcript,
        "detected_language": getattr(info, "language", lang_arg or "en"),
        "language_probability": round(float(getattr(info, "language_probability", 1.0)), 3),
    }
