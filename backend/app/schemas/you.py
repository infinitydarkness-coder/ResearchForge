"""Provider wire models. All text and links are untrusted, even when cited."""

from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    field_validator,
)

Freshness = Literal["day", "week", "month", "year"]
Effort = Literal["lite", "standard", "deep", "exhaustive"]
Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class Search(Request):
    query: Question = Field(max_length=1000)
    count: int = Field(default=10, ge=1, le=50, strict=True)
    freshness: Freshness | None = None


class Answer(Request):
    query: Question = Field(max_length=400)
    freshness: Freshness | None = None


class Research(Request):
    input: Question = Field(max_length=39000)
    research_effort: Effort = "standard"


class Contents(Request):
    urls: tuple[HttpUrl, ...] = Field(min_length=1, max_length=10)

    @field_validator("urls")
    @classmethod
    def public_only(cls, urls):
        for url in urls:
            if (
                url.username
                or url.password
                or url.port not in (80, 443)
                or not url.host
                or "%" in url.host
            ):
                raise ValueError("URL credentials and non-web ports are forbidden")
        return tuple(dict.fromkeys(HttpUrl(str(url).split("#")[0]) for url in urls))


class Highlights(BaseModel):
    highlights: list[str] | None = None


class Source(BaseModel):
    url: HttpUrl
    title: str | None = None
    description: str | None = None
    page_age: str | None = None
    snippets: list[str] | None = None
    contents: Highlights | None = None

    @property
    def passages(self) -> list[str]:
        return (self.contents and self.contents.highlights) or self.snippets or []


class Results(BaseModel):
    web: list[Source] = Field(default_factory=list)


class SearchResponse(BaseModel):
    results: Results
    metadata: dict | None = None


class Page(BaseModel):
    url: HttpUrl
    title: str | None = None
    markdown: str | None = None
    metadata: dict | None = None

    @property
    def available(self) -> bool:
        return bool(self.markdown and self.markdown.strip())


class Citation(BaseModel):
    source: HttpUrl
    excerpts: list[str]


class AnswerResponse(BaseModel):
    answer: str = Field(min_length=1)
    citations: list[Citation]
    results: Results


class Analysis(Request):
    findings: list[str]
    limitations: list[str]
    candidate_gaps: list[str]
    conflicts: list[str]


class Output(BaseModel):
    content: Analysis | str
    content_type: Literal["object", "text"]
    sources: list[Source]


class ResearchResponse(BaseModel):
    output: Output
