"""Generate deterministic demo PDFs, labelled_graph.json, and cached_llm responses."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

from app.config import settings  # noqa: E402
from app.extract.extractor import (  # noqa: E402
    EXTRACTION_SYSTEM_PROMPT,
    ExtractionBatch,
    group_chunks_by_section,
)
from app.ingest.metadata import extract_page1_metadata  # noqa: E402
from app.ingest.pipeline import chunk_pages, extract_pdf_pages  # noqa: E402
from app.llm.client import compute_prompt_hash  # noqa: E402

FIXTURES_DIR = ROOT / "fixtures" / "demo"
CACHE_DIR = FIXTURES_DIR / "cached_llm"


def _write_academic_pdf(path: Path, title: str, authors: str, pages_content: list[list[tuple[str, str, int]]]) -> None:
    doc = fitz.open()
    for p_idx, blocks in enumerate(pages_content):
        page = doc.new_page(width=595, height=842)
        y = 56
        if p_idx == 0:
            page.insert_text((50, y), title, fontsize=15, fontname="helv")
            y += 28
            page.insert_text((50, y), authors, fontsize=10, fontname="helv")
            y += 24
        for kind, text, _ in blocks:
            if kind == "heading":
                y += 8
                page.insert_text((50, y), text, fontsize=13, fontname="hebo")
                y += 20
            else:
                words = text.split()
                line = ""
                for w in words:
                    if len(line) + len(w) + 1 > 82:
                        page.insert_text((50, y), line, fontsize=10, fontname="helv")
                        y += 14
                        line = w
                    else:
                        line = f"{line} {w}".strip()
                if line:
                    page.insert_text((50, y), line, fontsize=10, fontname="helv")
                    y += 18
    doc.set_metadata({"title": title, "author": authors})
    path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(path))
    doc.close()


def build_pdfs() -> tuple[Path, Path]:
    pdf1 = FIXTURES_DIR / "crop_disease_lightweight_cnn.pdf"
    _write_academic_pdf(
        pdf1,
        title="Lightweight Depthwise-Separable Convolutional Networks for Crop Leaf Disease Detection on Edge Devices",
        authors="Aarav Sharma, Priya Nair, Liam O'Connor",
        pages_content=[
            [
                ("heading", "Abstract", 13),
                (
                    "body",
                    "DOI: 10.1109/AGRI.2024.00142 (2024). Rapid Crop Disease Detection is critical for smallholder agriculture. "
                    "Heavyweight convolutional backbones such as ResNet-50 require substantial memory and compute, hindering "
                    "deployment on low-power agricultural edge devices. In this paper, we evaluate MobileNetV2 and Depthwise "
                    "Separable Convolution paired with Knowledge Distillation on the PlantVillage dataset and an AppleLeafSubset "
                    "benchmark. MobileNetV2 achieves 94.2% classification accuracy with 1.8M parameters, while Knowledge Distillation "
                    "improves macro F1 by 2.4% on compact student CNN models.",
                    10,
                ),
                ("heading", "1. Introduction", 13),
                (
                    "body",
                    "Early foliar pathogen diagnosis prevents severe yield loss in tomato, apple, and maize crops. "
                    "Our central research question investigates whether lightweight deep-learning models can improve crop "
                    "disease detection accuracy and latency compared to standard baselines on CPU-only edge hardware. "
                    "Existing cloud-only pipelines fail in rural connectivity zones, motivating Edge Inference.",
                    10,
                ),
            ],
            [
                ("heading", "2. Methodology", 13),
                (
                    "body",
                    "We implement MobileNetV2 using Depthwise Separable Convolution blocks with inverted residuals to reduce "
                    "floating point operations by 78% relative to standard 3x3 convolutions. We also apply Knowledge Distillation "
                    "where a ResNet-50 teacher transfers soft logits to a compact 3-block Convolutional Neural Network student. "
                    "Reference training scripts are published in the CropLeaf-Lite Repository.",
                    10,
                ),
                ("heading", "3. Experiments and Datasets", 13),
                (
                    "body",
                    "Models are evaluated on the PlantVillage benchmark containing 54,306 leaf images across 38 classes, and "
                    "on AppleLeafSubset containing 400 curated leaf images for fast CPU reproduction. All experiments are "
                    "trained with cross-entropy loss and evaluated using top-1 accuracy, macro F1-score, and CPU inference latency.",
                    10,
                ),
            ],
            [
                ("heading", "4. Results and Limitations", 13),
                (
                    "body",
                    "On PlantVillage, MobileNetV2 reaches 94.2% accuracy with 1.8M parameters and 18ms CPU latency. On "
                    "AppleLeafSubset, a compact Depthwise Separable Convolution student trained with Knowledge Distillation "
                    "achieves 91.5% accuracy and outperforms an un-distilled baseline by 2.4% macro F1. "
                    "However, performance drops under uncontrolled field lighting and complex soil backgrounds because "
                    "laboratory datasets lack natural occlusion.",
                    10,
                ),
                ("heading", "References", 13),
                (
                    "body",
                    "[1] Hughes & Salathe, PlantVillage Dataset, 2015. [2] Sandler et al., MobileNetV2, CVPR 2018. "
                    "[3] Hinton et al., Distilling the Knowledge in a Neural Network, 2015.",
                    10,
                ),
            ],
        ],
    )

    pdf2 = FIXTURES_DIR / "plant_leaf_efficientnet_paper.pdf"
    _write_academic_pdf(
        pdf2,
        title="EfficientNet-Lite and Transfer Learning for Field-Scale Foliar Disease Classification",
        authors="Elena Rostova, Kenji Takahashi",
        pages_content=[
            [
                ("heading", "Abstract", 13),
                (
                    "body",
                    "DOI: 10.1016/j.compag.2024.108712 (2024). We study EfficientNet-Lite0 with Transfer Learning for "
                    "Crop Disease Detection across laboratory and field environments. Evaluated on PlantVillage and "
                    "FieldLeaf-2024, EfficientNet-Lite0 achieves 92.8% accuracy in field trials with 3.4M parameters.",
                    10,
                ),
                ("heading", "Methodology and Limitations", 13),
                (
                    "body",
                    "Pretrained ImageNet weights are fine-tuned using cosine annealing and data augmentation. While "
                    "Transfer Learning improves domain robustness compared to training from scratch, fine-tuning "
                    "EfficientNet-Lite0 incurs a high memory footprint on CPU-constrained devices and exhibits slower "
                    "batch latency than MobileNetV2.",
                    10,
                ),
            ],
        ],
    )
    return pdf1, pdf2


def _write_cache_entry(system_prompt: str, user_prompt: str, schema_cls, payload: dict) -> str:
    validated = schema_cls.model_validate(payload)
    h = compute_prompt_hash(settings.llm_model, system_prompt, user_prompt, schema_cls.__name__)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    (CACHE_DIR / f"{h}.json").write_text(
        json.dumps(
            {
                "prompt_hash": h,
                "schema": schema_cls.__name__,
                "model": settings.llm_model,
                "response": validated.model_dump(mode="json"),
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return h


def _cache_pdf_extractions(pdf_path: Path, batches_by_section: dict[str, dict]) -> None:
    pages, _ = extract_pdf_pages(pdf_path)
    meta = extract_page1_metadata(pages, pdf_path.stem)
    paper_title = meta["title"]
    chunks = chunk_pages("src_demo", "ws_demo", pages)
    groups = group_chunks_by_section(chunks)

    for sec_name, sec_chunks in groups:
        matched_data = {"entities": [], "relations": []}
        for key, val in batches_by_section.items():
            if key.lower() in sec_name.lower():
                matched_data = val
                break

        def _patch_ev(ev_list):
            out = []
            for ev in ev_list:
                target_chunk = sec_chunks[0]
                for ch in sec_chunks:
                    if ev["quote"].lower() in ch.text.lower():
                        target_chunk = ch
                        break
                short_cid = "_".join(target_chunk.chunk_id.split("_")[-2:])
                out.append({"chunk_id": short_cid, "page": target_chunk.page, "quote": ev["quote"]})
            return out

        patched_entities = [{**ent, "evidence": _patch_ev(ent.get("evidence", []))} for ent in matched_data.get("entities", [])]
        patched_relations = [{**rel, "evidence": _patch_ev(rel.get("evidence", []))} for rel in matched_data.get("relations", [])]

        formatted_chunks = "\n\n".join(
            f"[chunk_id={'_'.join(c.chunk_id.split('_')[-2:])} page={c.page} section={c.section}]\n{c.text}"
            for c in sec_chunks
        )
        user_prompt = (
            f"Paper title: {paper_title}\n"
            f"Section group: {sec_name}\n\n"
            f"Supplied chunks:\n{formatted_chunks}"
        )
        _write_cache_entry(
            EXTRACTION_SYSTEM_PROMPT,
            user_prompt,
            ExtractionBatch,
            {"entities": patched_entities, "relations": patched_relations},
        )


def build_cached_responses(pdf1: Path, pdf2: Path) -> None:
    pdf1_batches = {
        "Abstract": {
            "entities": [
                {
                    "name": "Crop Disease Detection",
                    "type": "concept",
                    "aliases": ["foliar pathogen diagnosis"],
                    "description": "Automated identification of plant leaf diseases using computer vision.",
                    "evidence": [{"quote": "Rapid Crop Disease Detection is critical for smallholder agriculture."}],
                    "confidence": 0.95,
                },
                {
                    "name": "Edge Inference",
                    "type": "concept",
                    "aliases": ["on-device inference"],
                    "description": "Running neural network predictions locally on CPU-only edge hardware.",
                    "evidence": [{"quote": "Existing cloud-only pipelines fail in rural connectivity zones, motivating Edge Inference."}],
                    "confidence": 0.92,
                },
                {
                    "name": "MobileNetV2",
                    "type": "method",
                    "aliases": ["MobileNet-V2"],
                    "description": "Lightweight convolutional architecture using inverted residuals and depthwise convolutions.",
                    "evidence": [{"quote": "MobileNetV2 achieves 94.2% classification accuracy with 1.8M parameters"}],
                    "confidence": 0.96,
                },
                {
                    "name": "Depthwise Separable Convolution",
                    "type": "method",
                    "aliases": ["DSC"],
                    "description": "Factorized convolution reducing parameters and FLOPs for mobile vision.",
                    "evidence": [{"quote": "we evaluate MobileNetV2 and Depthwise Separable Convolution paired with Knowledge Distillation"}],
                    "confidence": 0.94,
                },
                {
                    "name": "Knowledge Distillation",
                    "type": "method",
                    "aliases": ["KD"],
                    "description": "Training a compact student CNN from a larger ResNet-50 teacher's soft logits.",
                    "evidence": [{"quote": "Knowledge Distillation improves macro F1 by 2.4% on compact student CNN models."}],
                    "confidence": 0.94,
                },
                {
                    "name": "PlantVillage",
                    "type": "dataset",
                    "aliases": ["PlantVillage dataset"],
                    "description": "Public benchmark dataset of 54,306 crop leaf images across 38 disease classes.",
                    "evidence": [{"quote": "on the PlantVillage dataset and an AppleLeafSubset benchmark."}],
                    "confidence": 0.96,
                },
                {
                    "name": "AppleLeafSubset",
                    "type": "dataset",
                    "aliases": [],
                    "description": "Compact 400-image crop leaf benchmark designed for fast CPU reproduction.",
                    "evidence": [{"quote": "on the PlantVillage dataset and an AppleLeafSubset benchmark."}],
                    "confidence": 0.93,
                },
                {
                    "name": "MobileNetV2 achieves 94.2% accuracy with 1.8M parameters",
                    "type": "finding",
                    "aliases": [],
                    "description": "MobileNetV2 reaches 94.2% accuracy on PlantVillage with only 1.8M parameters.",
                    "evidence": [{"quote": "MobileNetV2 achieves 94.2% classification accuracy with 1.8M parameters"}],
                    "confidence": 0.95,
                },
            ],
            "relations": [
                {
                    "source_name": "MobileNetV2",
                    "source_type": "method",
                    "relation": "evaluated_on",
                    "target_name": "PlantVillage",
                    "target_type": "dataset",
                    "evidence": [{"quote": "we evaluate MobileNetV2 and Depthwise Separable Convolution paired with Knowledge Distillation on the PlantVillage dataset"}],
                    "confidence": 0.91,
                },
            ],
        },
        "2. Methodology": {
            "entities": [
                {
                    "name": "CropLeaf-Lite Repository",
                    "type": "code",
                    "aliases": ["CropLeaf-Lite"],
                    "description": "Reference training and evaluation scripts for lightweight crop disease CNNs.",
                    "evidence": [{"quote": "Reference training scripts are published in the CropLeaf-Lite Repository."}],
                    "confidence": 0.93,
                },
                {
                    "name": "MobileNetV2",
                    "type": "method",
                    "aliases": [],
                    "description": "Implemented with Depthwise Separable Convolution blocks reducing FLOPs by 78%.",
                    "evidence": [{"quote": "We implement MobileNetV2 using Depthwise Separable Convolution blocks with inverted residuals"}],
                    "confidence": 0.94,
                },
            ],
            "relations": [
                {
                    "source_name": "CropLeaf-Lite Repository",
                    "source_type": "code",
                    "relation": "implements",
                    "target_name": "MobileNetV2",
                    "target_type": "method",
                    "evidence": [{"quote": "Reference training scripts are published in the CropLeaf-Lite Repository."}],
                    "confidence": 0.89,
                },
            ],
        },
        "4. Results": {
            "entities": [
                {
                    "name": "Knowledge Distillation improves macro F1 by 2.4%",
                    "type": "finding",
                    "aliases": [],
                    "description": "Compact DSC student achieves 91.5% accuracy on AppleLeafSubset (+2.4% macro F1).",
                    "evidence": [{"quote": "achieves 91.5% accuracy and outperforms an un-distilled baseline by 2.4% macro F1."}],
                    "confidence": 0.94,
                },
                {
                    "name": "Performance drops under uncontrolled field lighting and complex soil backgrounds",
                    "type": "limitation",
                    "aliases": [],
                    "description": "Laboratory leaf datasets lack natural occlusion, reducing real-field accuracy.",
                    "evidence": [{"quote": "performance drops under uncontrolled field lighting and complex soil backgrounds because laboratory datasets lack natural occlusion."}],
                    "confidence": 0.95,
                },
            ],
            "relations": [],
        },
    }
    _cache_pdf_extractions(pdf1, pdf1_batches)

    pdf2_batches = {
        "Abstract": {
            "entities": [
                {
                    "name": "EfficientNet-Lite0",
                    "type": "method",
                    "aliases": ["EfficientNet Lite0"],
                    "description": "Lightweight compound-scaled CNN backbone for edge vision.",
                    "evidence": [{"quote": "We study EfficientNet-Lite0 with Transfer Learning for Crop Disease Detection"}],
                    "confidence": 0.95,
                },
                {
                    "name": "Transfer Learning",
                    "type": "method",
                    "aliases": ["ImageNet fine-tuning"],
                    "description": "Fine-tuning ImageNet-pretrained backbones for foliar disease recognition.",
                    "evidence": [{"quote": "We study EfficientNet-Lite0 with Transfer Learning for Crop Disease Detection"}],
                    "confidence": 0.94,
                },
                {
                    "name": "PlantVillage",
                    "type": "dataset",
                    "aliases": [],
                    "description": "Public leaf disease dataset used for laboratory evaluation.",
                    "evidence": [{"quote": "Evaluated on PlantVillage and FieldLeaf-2024, EfficientNet-Lite0 achieves 92.8% accuracy"}],
                    "confidence": 0.95,
                },
                {
                    "name": "FieldLeaf-2024",
                    "type": "dataset",
                    "aliases": [],
                    "description": "In-field crop disease image benchmark with natural backgrounds.",
                    "evidence": [{"quote": "Evaluated on PlantVillage and FieldLeaf-2024, EfficientNet-Lite0 achieves 92.8% accuracy"}],
                    "confidence": 0.92,
                },
                {
                    "name": "EfficientNet-Lite0 reaches 92.8% accuracy in field trials",
                    "type": "finding",
                    "aliases": [],
                    "description": "EfficientNet-Lite0 attains 92.8% accuracy with 3.4M parameters.",
                    "evidence": [{"quote": "EfficientNet-Lite0 achieves 92.8% accuracy in field trials with 3.4M parameters."}],
                    "confidence": 0.94,
                },
                {
                    "name": "High memory footprint during fine-tuning on CPU",
                    "type": "limitation",
                    "aliases": [],
                    "description": "Fine-tuning EfficientNet-Lite0 requires high CPU memory and slower batch latency than MobileNetV2.",
                    "evidence": [{"quote": "fine-tuning EfficientNet-Lite0 incurs a high memory footprint on CPU-constrained devices"}],
                    "confidence": 0.93,
                },
            ],
            "relations": [
                {
                    "source_name": "EfficientNet-Lite0",
                    "source_type": "method",
                    "relation": "evaluated_on",
                    "target_name": "PlantVillage",
                    "target_type": "dataset",
                    "evidence": [{"quote": "Evaluated on PlantVillage and FieldLeaf-2024, EfficientNet-Lite0 achieves 92.8% accuracy"}],
                    "confidence": 0.9,
                },
            ],
        },
    }
    _cache_pdf_extractions(pdf2, pdf2_batches)


def build_labelled_graph() -> None:
    labelled = {
        "paper_file": "crop_disease_lightweight_cnn.pdf",
        "expected_nodes": [
            {"type": "concept", "canonical_name": "crop disease detection", "aliases": ["Crop Disease Detection"]},
            {"type": "concept", "canonical_name": "edge inference", "aliases": ["Edge Inference"]},
            {"type": "method", "canonical_name": "mobilenetv2", "aliases": ["MobileNetV2"]},
            {
                "type": "method",
                "canonical_name": "depthwise separable convolution",
                "aliases": ["Depthwise Separable Convolution", "DSC"],
            },
            {
                "type": "method",
                "canonical_name": "knowledge distillation",
                "aliases": ["Knowledge Distillation", "KD"],
            },
            {"type": "dataset", "canonical_name": "plantvillage", "aliases": ["PlantVillage", "PlantVillage dataset"]},
            {"type": "dataset", "canonical_name": "appleleafsubset", "aliases": ["AppleLeafSubset"]},
            {"type": "code", "canonical_name": "cropleaf lite repository", "aliases": ["CropLeaf-Lite Repository"]},
            {
                "type": "finding",
                "canonical_name": "mobilenetv2 achieves 94 2 accuracy with 1 8m parameters",
                "aliases": ["MobileNetV2 achieves 94.2% accuracy with 1.8M parameters"],
            },
            {
                "type": "finding",
                "canonical_name": "knowledge distillation improves macro f1 by 2 4",
                "aliases": ["Knowledge Distillation improves macro F1 by 2.4%"],
            },
            {
                "type": "limitation",
                "canonical_name": "performance drops under uncontrolled field lighting and complex soil backgrounds",
                "aliases": ["Performance drops under uncontrolled field lighting and complex soil backgrounds"],
            },
        ],
        "expected_edges": [
            {"source_type": "paper", "relation": "discusses", "target_name": "mobilenetv2"},
            {"source_type": "paper", "relation": "discusses", "target_name": "depthwise separable convolution"},
            {"source_type": "paper", "relation": "discusses", "target_name": "knowledge distillation"},
            {"source_type": "paper", "relation": "uses", "target_name": "plantvillage"},
            {"source_type": "paper", "relation": "uses", "target_name": "appleleafsubset"},
            {"source_type": "method", "relation": "evaluated_on", "target_name": "plantvillage"},
            {"source_type": "code", "relation": "implements", "target_name": "mobilenetv2"},
            {
                "source_type": "paper",
                "relation": "has_limitation",
                "target_name": "performance drops under uncontrolled field lighting and complex soil backgrounds",
            },
        ],
        "duplicate_pairs": [
            {"a": "Depthwise Separable Convolution", "b": "DSC", "type": "method", "should_merge": True},
            {"a": "Knowledge Distillation", "b": "KD", "type": "method", "should_merge": True},
            {"a": "CNN", "b": "Convolutional Neural Network", "type": "concept", "should_merge": True},
        ],
    }
    (FIXTURES_DIR / "labelled_graph.json").write_text(json.dumps(labelled, indent=2), encoding="utf-8")


if __name__ == "__main__":
    pdf1, pdf2 = build_pdfs()
    build_cached_responses(pdf1, pdf2)
    build_labelled_graph()
    print(f"Built PDFs ({pdf1.name}, {pdf2.name}), cached_llm entries ({len(list(CACHE_DIR.glob('*.json')))}), and labelled_graph.json")
