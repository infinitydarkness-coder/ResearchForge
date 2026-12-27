"""Opt-in local live checks. Never run as part of the automated suite."""

import argparse
import asyncio

from app.schemas.you import Answer, Contents, Research, Search
from app.services.usage import ProviderError, Settings
from app.services.you import YouClient


async def smoke(settings: Settings):
    owner = "local-smoke"
    question = "What is the purpose of the IANA example domains?"
    async with YouClient(settings) as client:
        search = await client.search(owner, Search(query=question, count=2))
        if not search.results.web:
            raise ProviderError("empty_search")
        print("Search returned web results.")
        pages = await client.contents(
            owner, Contents(urls=["https://www.iana.org/help/example-domains"])
        )
        if not pages[0].available:
            raise ProviderError("page_unavailable")
        print("Contents returned Markdown.")
        answer = await client.answer(owner, Answer(query=question))
        if not answer.citations:
            raise ProviderError("no_answer_citations")
        print("Answer returned citations.")
        research = await client.research(owner, Research(input=question))
        if not research.output.sources or not research.output.content.findings:
            raise ProviderError("missing_research_evidence")
        print("Research returned structured findings and sources.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-paid", action="store_true")
    if not parser.parse_args().confirm_paid:
        parser.error("Live requests disabled. Explicit spending approval required.")
    try:
        asyncio.run(smoke(Settings()))
    except ProviderError as exc:
        raise SystemExit(f"Smoke stopped: {exc.code}") from None
