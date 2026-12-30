
from typing import Literal, Optional

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    model: Literal["base", "v7", "v7_1"] = "base"
    conversation_id: Optional[int] = None
    messages: list[ChatMessage] = Field(min_length=1, max_length=12)
    max_new_tokens: int = Field(default=384, ge=1, le=1024)
    temperature: float = Field(default=0.7, ge=0.1, le=1.5)


class ChatResponse(BaseModel):
    reply: str
    model: str
    conversation_id: int
