import time
import json
import requests
from typing import Generator
from app.config import HUGGINGFACE_API_KEY, MODEL_ID, HF_PROVIDER
from app.models import Message

# HuggingFace router endpoint — featherless-ai uses standard OpenAI-compatible format
HF_API_URL = f"https://router.huggingface.co/{HF_PROVIDER}/v1/chat/completions"


def _build_payload(formatted_messages: list, stream: bool = False) -> dict:
    return {
        "model": MODEL_ID,
        "messages": formatted_messages,
        "max_tokens": 1024,
        "temperature": 0.7,
        "top_p": 0.9,
        "stream": stream,
    }


def _format_messages(messages: list[Message]) -> list:
    return [{"role": msg.role, "content": msg.content} for msg in messages]


def _headers() -> dict:
    return {
        "Authorization": f"Bearer {HUGGINGFACE_API_KEY}",
        "Content-Type": "application/json",
    }


def get_chat_response(messages: list[Message]) -> tuple[str, float]:
    """
    Blocking call — returns full response text and generation time (ms).
    """
    if not HUGGINGFACE_API_KEY:
        raise Exception("Hugging Face API key not configured.")

    start_time = time.time()
    try:
        response = requests.post(
            HF_API_URL,
            headers=_headers(),
            json=_build_payload(_format_messages(messages), stream=False),
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        generation_time_ms = (time.time() - start_time) * 1000
        reply_content = data["choices"][0]["message"]["content"]
        return reply_content, generation_time_ms

    except requests.exceptions.HTTPError:
        raise Exception(f"API HTTP error {response.status_code}: {response.text}")
    except requests.exceptions.ConnectionError as e:
        raise Exception(f"Connection error — check your internet: {str(e)}")
    except Exception as e:
        raise Exception(f"Error during API call: {str(e)}")


def stream_chat_response(messages: list[Message]) -> Generator[str, None, None]:
    """
    Streaming call — yields SSE-formatted chunks as tokens arrive.
    Each yielded string is a `data: ...\n\n` SSE line.
    A final `data: [DONE]\n\n` is sent when streaming ends.
    """
    if not HUGGINGFACE_API_KEY:
        yield 'data: {"error": "Hugging Face API key not configured."}\n\n'
        return

    try:
        response = requests.post(
            HF_API_URL,
            headers=_headers(),
            json=_build_payload(_format_messages(messages), stream=True),
            timeout=60,
            stream=True,
        )
        response.raise_for_status()

        for raw_line in response.iter_lines():
            if not raw_line:
                continue

            line = raw_line.decode("utf-8") if isinstance(raw_line, bytes) else raw_line

            # Strip "data: " prefix
            if line.startswith("data: "):
                line = line[6:]

            if line == "[DONE]":
                yield "data: [DONE]\n\n"
                return

            try:
                chunk = json.loads(line)
                delta = chunk["choices"][0].get("delta", {})
                token = delta.get("content", "")
                if token:
                    yield f"data: {json.dumps({'token': token})}\n\n"
            except (json.JSONDecodeError, KeyError, IndexError):
                continue  # skip malformed chunks

        yield "data: [DONE]\n\n"

    except requests.exceptions.HTTPError:
        yield f'data: {{"error": "API HTTP error {response.status_code}: {response.text}"}}\n\n'
    except Exception as e:
        yield f'data: {{"error": "{str(e)}"}}\n\n'
