"""Explicit public response boundary; internal notes and review metadata never escape."""

from typing import Literal

from pydantic import BaseModel, Field


class PublicTranslation(BaseModel):
    title: str = ""
    text: str = ""
    tts_ready: bool = False
    published: bool = False


class PublicPoi(BaseModel):
    id: str
    name: str
    address: str = ""
    short_description: str = ""
    category_id: str = ""
    latitude: float | None = None
    longitude: float | None = None
    trigger_radius_m: int = 100
    auto_narration_enabled: bool = False
    source: dict | None = None
    status: str = "published"
    revision: int = 1
    updated_at: str = ""
    image_id: str | None = None
    cover: int = 0
    translations: dict[str, PublicTranslation] = Field(default_factory=dict)
    has_published: bool = True
    is_demo: bool = False
    content_loaded: bool = True


class PublicCatalog(BaseModel):
    items: list[PublicPoi]
    total: int
    page: int
    page_size: int


class JourneyInput(BaseModel):
    model_config = {"extra": "forbid"}
    run_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    release_id: str = Field(min_length=1, max_length=32)
    kind: Literal["tour_started", "stop_completed", "tour_completed", "playback_error"]
    poi_id: str = Field(default="", max_length=32)
