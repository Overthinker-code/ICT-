"""绘语的 AgentArts 运行时入口，支持本地调试和云端托管。"""
import hmac
import os
from contextlib import AsyncExitStack
from pathlib import Path

import httpx
from agentarts.sdk import AgentArtsRuntimeApp, RequestContext
from dotenv import load_dotenv
from starlette.responses import JSONResponse, StreamingResponse

here = Path(__file__).resolve().parent
if __name__ == "__main__":
    load_dotenv(here.parent / ".env")
    if os.environ.get("MAAS_ENV_FILE"):
        load_dotenv(os.environ["MAAS_ENV_FILE"])

instructions = (here / "tutor.txt").read_text(encoding="utf-8").strip()
app = AgentArtsRuntimeApp()


def local_token():
    return os.environ.get("HUIYU_LOCAL_TOKEN") or os.environ.get("WHATIF_LOCAL_TOKEN")


@app.entrypoint
async def tutor(payload: dict, context: RequestContext):
    local_key = local_token()
    if local_key and not hmac.compare_digest(
        context.request.headers.get("authorization", ""), "Bearer " + local_key
    ):
        return JSONResponse({"error": "运行时认证失败"}, status_code=401)
    messages = payload.get("messages")
    effort = payload.get("effort", "none")
    if effort not in ("none", "low", "high", "max") or not isinstance(messages, list) or not messages:
        return JSONResponse({"error": "无效的学习请求"}, status_code=400)
    if any(not isinstance(m, dict) or m.get("role") not in ("user", "assistant", "tool") for m in messages):
        return JSONResponse({"error": "无效的对话角色"}, status_code=400)
    body = {
        "model": os.environ.get("MAAS_MODEL", "deepseek-v4.1-flash-1017"),
        "messages": [{"role": "system", "content": instructions}, *messages],
        "thinking": {"type": "disabled" if effort == "none" else "enabled"},
        "max_tokens": 2048 if effort == "none" else 8192,
    }
    if payload.get("long_reading") is True:
        body["max_tokens"] = 4096 if effort == "none" else 12288
    max_tokens = payload.get("maxTokens")
    if type(max_tokens) is int and 1 <= max_tokens <= 12288:
        body["max_tokens"] = max_tokens
    if payload.get("practice") is True:
        body["response_format"] = {"type": "json_object"}
    if effort != "none":
        body["reasoning_effort"] = effort
    if payload.get("tools"):
        body["tools"] = payload["tools"]
    key = os.environ.get("MAAS_API_KEY")
    if not key:
        return JSONResponse({"error": "运行时缺少模型凭证"}, status_code=503)
    base = os.environ.get("MAAS_BASE_URL", "https://api.modelarts-maas.com/openai/v1")
    streaming = payload.get("stream") is True
    if streaming:
        body.update(stream=True, stream_options={"include_usage": True})
    resources = AsyncExitStack()
    owns_stream = False
    try:
        client = await resources.enter_async_context(httpx.AsyncClient(timeout=httpx.Timeout(100.0, connect=10.0)))
        response = await resources.enter_async_context(client.stream(
            "POST", base.rstrip("/") + "/chat/completions",
            headers={"Authorization": "Bearer " + key}, json=body))
        if not response.is_success:
            status = response.status_code if response.status_code in (429, 504) else 502
            return JSONResponse({"error": f"MaaS HTTP {response.status_code}"}, status_code=status)
        if streaming:
            async def chunks():
                async with resources:
                    async for chunk in response.aiter_bytes():
                        yield chunk
            result = StreamingResponse(chunks(), media_type="text/event-stream")
            owns_stream = True
            return result
        await response.aread()
        return response.json()
    except httpx.TimeoutException:
        return JSONResponse({"error": "模型连接超时"}, status_code=504)
    finally:
        if not owns_stream:
            await resources.aclose()


if __name__ == "__main__":
    hosted = os.environ.get("AGENTARTS_HOSTED") == "1"
    if not hosted and not local_token():
        raise SystemExit("本地调试需配置 HUIYU_LOCAL_TOKEN")
    app.run(host="0.0.0.0" if hosted else "127.0.0.1",
            port=int(os.environ.get("RUNTIME_PORT", "8080" if hosted else "4422")))
