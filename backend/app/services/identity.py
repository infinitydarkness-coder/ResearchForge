import re
from uuid import UUID

import httpx
from fastapi import HTTPException


async def identity(url: str, key: str, token: str, *, transport=None) -> str:
    if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url) or not key.startswith(
        "sb_publishable_"
    ):
        raise HTTPException(503, "auth_unavailable")
    if not token or len(token) > 8192 or not token.isascii():
        raise HTTPException(401, "sign_in_required")
    try:
        async with httpx.AsyncClient(
            timeout=6, trust_env=False, transport=transport
        ) as client:
            response = await client.get(
                url + "/auth/v1/user",
                headers={"apikey": key, "Authorization": "Bearer " + token},
            )
            if response.status_code in {400, 401, 403}:
                raise HTTPException(401, "sign_in_required")
            response.raise_for_status()
            user = response.json()
            if user.get("is_anonymous") or user.get("role") != "authenticated":
                raise HTTPException(401, "sign_in_required")
            return str(UUID(str(user["id"])))
    except (httpx.HTTPError, KeyError, ValueError, AttributeError, TypeError):
        raise HTTPException(503, "auth_unavailable") from None
