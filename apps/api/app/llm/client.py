from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from app.config import settings

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


def compute_prompt_hash(
    model: str,
    system_prompt: str,
    user_prompt: str,
    schema_name: str,
) -> str:
    payload = json.dumps(
        {
            "model": model,
            "system_prompt": system_prompt,
            "user_prompt": user_prompt,
            "schema_name": schema_name,
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]


class LLMClient:
    """Provider-agnostic structured JSON LLM client with repair retries and disk cache."""

    def __init__(
        self,
        provider: str | None = None,
        model: str | None = None,
        cache_dir: str | Path | None = None,
        demo_mode: bool | None = None,
    ) -> None:
        self.provider = (provider or settings.llm_provider).lower()
        self.model = model or settings.llm_model
        self.cache_dir = Path(cache_dir or settings.llm_cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.demo_mode = settings.demo_mode if demo_mode is None else demo_mode

    def _cache_path(self, prompt_hash: str) -> Path:
        return self.cache_dir / f"{prompt_hash}.json"

    def _read_cache(self, prompt_hash: str) -> dict[str, Any] | None:
        path = self._cache_path(prompt_hash)
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        return None

    def _write_cache(self, prompt_hash: str, data: dict[str, Any]) -> None:
        path = self._cache_path(prompt_hash)
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    def _call_provider(self, system_prompt: str, user_prompt: str) -> str:
        if self.provider == "openai":
            if not settings.openai_api_key:
                raise RuntimeError("OPENAI_API_KEY is not set")
            resp = httpx.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={
                    "model": self.model,
                    "response_format": {"type": "json_object"},
                    "temperature": 0.0,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
                timeout=60.0,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]

        if self.provider == "openrouter":
            if not settings.openrouter_api_key:
                raise RuntimeError("OPENROUTER_API_KEY is not set")
            headers = {
                "Authorization": f"Bearer {settings.openrouter_api_key}",
                "HTTP-Referer": "http://localhost:3000",
                "X-Title": "ResearchGraph",
            }
            payload: dict[str, Any] = {
                "model": self.model,
                "response_format": {"type": "json_object"},
                "temperature": 0.0,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }
            resp = httpx.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers=headers,
                json=payload,
                timeout=60.0,
            )
            if resp.status_code == 400:
                payload.pop("response_format", None)
                resp = httpx.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers=headers,
                    json=payload,
                    timeout=60.0,
                )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]

        if self.provider == "anthropic":
            if not settings.anthropic_api_key:
                raise RuntimeError("ANTHROPIC_API_KEY is not set")
            resp = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.anthropic_api_key,
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": self.model,
                    "max_tokens": 2048,
                    "temperature": 0.0,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_prompt}],
                },
                timeout=60.0,
            )
            resp.raise_for_status()
            return resp.json()["content"][0]["text"]

        if self.provider == "gemini":
            if not settings.gemini_api_key:
                raise RuntimeError("GEMINI_API_KEY is not set")
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{self.model}:generateContent?key={settings.gemini_api_key}"
            )
            resp = httpx.post(
                url,
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"parts": [{"text": user_prompt}]}],
                    "generationConfig": {
                        "temperature": 0.0,
                        "responseMimeType": "application/json",
                    },
                },
                timeout=60.0,
            )
            resp.raise_for_status()
            return resp.json()["candidates"][0]["content"]["parts"][0]["text"]

        raise ValueError(f"Unsupported LLM provider: {self.provider}")

    @staticmethod
    def _strip_json_fences(raw: str) -> str:
        text = raw.strip()
        if text.startswith("```"):
            lines = text.splitlines()
            if lines and lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            text = "\n".join(lines).strip()
        return text

    def generate_structured(
        self,
        schema: type[T],
        system_prompt: str,
        user_prompt: str,
        max_retries: int = 2,
    ) -> T:
        prompt_hash = compute_prompt_hash(
            self.model, system_prompt, user_prompt, schema.__name__
        )
        cached = self._read_cache(prompt_hash)
        if cached is None and self.demo_mode and self.model != "gpt-4o-mini":
            fallback_hash = compute_prompt_hash(
                "gpt-4o-mini", system_prompt, user_prompt, schema.__name__
            )
            cached = self._read_cache(fallback_hash)
        if cached is not None:
            return schema.model_validate(cached["response"])

        if self.demo_mode:
            raise FileNotFoundError(
                f"DEMO_MODE=true cache miss for {schema.__name__} (hash={prompt_hash}). "
                f"Expected cached file at {self._cache_path(prompt_hash)}"
            )

        schema_json = json.dumps(schema.model_json_schema(), indent=2)
        enriched_system = (
            f"{system_prompt}\n\n"
            f"Respond ONLY with valid JSON conforming to this Pydantic schema:\n{schema_json}"
        )

        last_err: Exception | None = None
        current_user_prompt = user_prompt
        for attempt in range(max_retries + 1):
            raw = self._call_provider(enriched_system, current_user_prompt)
            cleaned = self._strip_json_fences(raw)
            try:
                parsed = json.loads(cleaned)
                validated = schema.model_validate(parsed)
                self._write_cache(
                    prompt_hash,
                    {
                        "prompt_hash": prompt_hash,
                        "schema": schema.__name__,
                        "model": self.model,
                        "response": validated.model_dump(mode="json"),
                    },
                )
                return validated
            except (json.JSONDecodeError, ValidationError) as exc:
                last_err = exc
                logger.warning("Structured LLM parse attempt %s failed: %s", attempt + 1, exc)
                current_user_prompt = (
                    f"{user_prompt}\n\n"
                    f"Previous output failed validation with error: {exc}\n"
                    f"Previous output was:\n{cleaned}\n"
                    f"Return corrected valid JSON only."
                )

        raise ValueError(f"LLM failed to produce valid {schema.__name__}: {last_err}")

