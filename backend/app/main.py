
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import FRONTEND_ORIGIN
from app.schemas import ChatRequest, ChatResponse
from app.model_service import MiniGPTService

from app.database import (
    initialize_database,
    create_conversation,
    save_message,
    get_conversations,
    get_conversation,
    delete_conversation,
)


model_service = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global model_service

    print("Starting MiniGPT backend...")

    initialize_database()
    print("SQLite database initialized.")

    model_service = MiniGPTService()

    yield

    print("Shutting down MiniGPT backend.")


app = FastAPI(
    title="MiniGPT API",
    description="AI chatbot with Base Qwen, MiniGPT V7 and V7.1",
    version="1.0.0",
    lifespan=lifespan,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        FRONTEND_ORIGIN,
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "MiniGPT API is running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "model_loaded": model_service is not None,
    }


@app.get("/api/models")
def get_models():
    available = ["base"]

    if model_service:
        available.extend(model_service.loaded_adapters.keys())

    return {
        "models": available
    }


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest):

    if model_service is None:
        raise HTTPException(
            status_code=503,
            detail="Model is not loaded yet."
        )

    if request.messages[-1].role != "user":
        raise HTTPException(
            status_code=400,
            detail="The last message must be from the user."
        )

    conversation_id = request.conversation_id

    # Create a conversation if this is a new chat.
    if conversation_id is None:

        first_message = next(
            (message.content for message in request.messages
             if message.role == "user"),
            "New Chat"
        )

        title = first_message[:60]

        conversation_id = create_conversation(
            title=title,
            model=request.model
        )

    else:
        # Check whether the requested conversation exists.
        existing_conversation = get_conversation(conversation_id)

        if existing_conversation is None:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found."
            )

    try:
        reply = model_service.generate(
            messages=request.messages,
            model_name=request.model,
            max_new_tokens=request.max_new_tokens,
            temperature=request.temperature,
        )

        # Save the latest user message.
        user_message = request.messages[-1]

        save_message(
            conversation_id=conversation_id,
            role="user",
            content=user_message.content,
            model=request.model
        )

        # Save the AI response.
        save_message(
            conversation_id=conversation_id,
            role="assistant",
            content=reply,
            model=request.model
        )

        return ChatResponse(
            reply=reply,
            model=request.model,
            conversation_id=conversation_id,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        )

    except Exception as error:
        print(f"Generation error: {error}")

        raise HTTPException(
            status_code=500,
            detail="An error occurred while generating the response."
        )


@app.post("/api/conversations")
def new_conversation(model: str = "base", title: str = "New Chat"):

    if model not in ["base", "v7", "v7_1"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid model selected."
        )

    conversation_id = create_conversation(
        title=title,
        model=model
    )

    return {
        "id": conversation_id,
        "title": title,
        "model": model,
        "message": "Conversation created successfully."
    }


@app.get("/api/conversations")
def list_conversations():

    return {
        "conversations": get_conversations()
    }


@app.get("/api/conversations/{conversation_id}")
def read_conversation(conversation_id: int):

    conversation = get_conversation(conversation_id)

    if conversation is None:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found."
        )

    return conversation


@app.delete("/api/conversations/{conversation_id}")
def remove_conversation(conversation_id: int):

    deleted = delete_conversation(conversation_id)

    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found."
        )

    return {
        "message": "Conversation deleted successfully."
    }
