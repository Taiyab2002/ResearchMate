
"""OpenRouter-compatible chat-completions provider for ResearchMate."""

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from dotenv import load_dotenv


# Load environment variables from backend/.env
BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")


class AIProviderError(Exception):
    """Safe provider error suitable for returning to an API client."""


def is_configured():
    return bool(
        os.environ.get("AI_API_KEY", "").strip()
        and os.environ.get("AI_MODEL", "").strip()
    )


def chat(
    prompt,
    system="You are ResearchMate, a careful academic research assistant."
):
    api_key = os.environ.get("AI_API_KEY", "").strip()

    if not api_key:
        raise AIProviderError("AI_API_KEY is not configured.")

    endpoint = os.environ.get(
        "AI_API_BASE_URL",
        "https://openrouter.ai/api/v1/chat/completions"
    ).strip()

    model = os.environ.get("AI_MODEL", "openrouter/free").strip()

    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.3,
    }

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:5500",
        "X-Title": "ResearchMate",
    }

    request = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )

    timeout = int(os.environ.get("AI_REQUEST_TIMEOUT", "60"))

    try:
        with urllib.request.urlopen(
            request,
            timeout=max(5, min(timeout, 120))
        ) as response:
            result = json.loads(response.read().decode("utf-8"))

        content = result["choices"][0]["message"]["content"]

        if isinstance(content, list):
            content = "".join(
                part.get("text", "")
                for part in content
                if isinstance(part, dict)
            )

        content = str(content).strip()

        if not content:
            raise AIProviderError("AI provider returned an empty response.")

        return content

    except AIProviderError:
        raise

    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise AIProviderError(
                "AI provider authentication failed. Check AI_API_KEY."
            ) from None

        if exc.code == 429:
            raise AIProviderError(
                "AI provider rate limit or quota reached."
            ) from None

        raise AIProviderError(
            f"AI provider returned HTTP {exc.code}."
        ) from None

    except (urllib.error.URLError, TimeoutError):
        raise AIProviderError(
            "Could not connect to the AI provider; check network and endpoint settings."
        ) from None

    except (KeyError, IndexError, TypeError, ValueError):
        raise AIProviderError(
            "AI provider response was not in the expected chat-completions format."
        ) from None
