from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    demo_mode: bool = True
    database_url: str = f"sqlite:///{(REPO_ROOT / 'data' / 'researchgraph.db').as_posix()}"
    chroma_persist_dir: str = str(REPO_ROOT / "data" / "chroma")
    experiment_runs_dir: str = str(REPO_ROOT / "experiments" / "runs")
    llm_cache_dir: str = str(REPO_ROOT / "fixtures" / "demo" / "cached_llm")
    llm_provider: str = "openai"
    llm_model: str = "gpt-4o-mini"
    openai_api_key: str = ""
    openrouter_api_key: str = ""
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    cors_origins: str = ""

    @model_validator(mode="after")
    def _resolve_relative_paths(self) -> "Settings":
        for field_name in ("chroma_persist_dir", "experiment_runs_dir", "llm_cache_dir"):
            p = Path(getattr(self, field_name))
            if not p.is_absolute():
                setattr(self, field_name, str((REPO_ROOT / p).resolve()))
        if self.database_url.startswith("sqlite:///./"):
            rel = self.database_url.removeprefix("sqlite:///./")
            self.database_url = f"sqlite:///{(REPO_ROOT / rel).resolve().as_posix()}"
        return self


settings = Settings()
