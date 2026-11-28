.PHONY: dev prod test demo install lint

UV := $(shell command -v uv 2>/dev/null || echo .venv/Scripts/uv)
PYTHON := .venv/Scripts/python
WEB_DIR := apps/web
API_DIR := apps/api

install:
	cd $(API_DIR) && $(UV) sync
	cd $(WEB_DIR) && pnpm install

dev:
	powershell -ExecutionPolicy Bypass -File scripts/run.ps1 dev

prod:
	powershell -ExecutionPolicy Bypass -File scripts/run.ps1 prod

test:
	powershell -ExecutionPolicy Bypass -File scripts/run.ps1 test

demo:
	powershell -ExecutionPolicy Bypass -File scripts/run.ps1 demo

