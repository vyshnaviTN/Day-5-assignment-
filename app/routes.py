from fastapi import APIRouter, Depends, HTTPException, Body
from fastapi.responses import StreamingResponse
from sqlmodel import Session, select
from typing import List, Dict, Any, Generator
import json
from app.database import get_session
from app.models import Conversation, Message
from app.chatbot import get_chat_response, stream_chat_response
from app.utils import preprocess_text
from pydantic import BaseModel

router = APIRouter()

class ChatRequest(BaseModel):
    conversation_id: int | None = None
    message: str

@router.post("/chat")
def chat_endpoint(request: ChatRequest, session: Session = Depends(get_session)):
    user_message_content = preprocess_text(request.message)
    if not user_message_content:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    
    # Get or create conversation
    if request.conversation_id:
        conversation = session.get(Conversation, request.conversation_id)
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        conversation = Conversation()
        session.add(conversation)
        session.commit()
        session.refresh(conversation)
    
    # Save user message
    user_msg = Message(conversation_id=conversation.id, role="user", content=user_message_content)
    session.add(user_msg)
    session.commit()
    
    # Retrieve recent chat history for context
    statement = select(Message).where(Message.conversation_id == conversation.id).order_by(Message.created_at)
    history = session.exec(statement).all()
    
    try:
        # Call AI model
        reply_content, gen_time = get_chat_response(history)
        
        # Save bot response
        bot_msg = Message(conversation_id=conversation.id, role="assistant", content=reply_content)
        session.add(bot_msg)
        session.commit()
        session.refresh(bot_msg)
        
        return {
            "conversation_id": conversation.id,
            "response": reply_content,
            "generation_time_ms": round(gen_time, 2),
            "created_at": bot_msg.created_at.isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/chat/stream")
def chat_stream_endpoint(request: ChatRequest, session: Session = Depends(get_session)):
    """Streaming endpoint — returns tokens via Server-Sent Events."""
    user_message_content = preprocess_text(request.message)
    if not user_message_content:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    # Get or create conversation
    if request.conversation_id:
        conversation = session.get(Conversation, request.conversation_id)
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        conversation = Conversation()
        session.add(conversation)
        session.commit()
        session.refresh(conversation)

    # Save user message
    user_msg = Message(conversation_id=conversation.id, role="user", content=user_message_content)
    session.add(user_msg)
    session.commit()

    # Fetch history for context
    statement = select(Message).where(Message.conversation_id == conversation.id).order_by(Message.created_at)
    history = session.exec(statement).all()
    conv_id = conversation.id

    def event_generator() -> Generator[str, None, None]:
        full_reply = []
        for chunk in stream_chat_response(history):
            yield chunk
            # Collect tokens to save later
            if chunk.startswith("data: ") and chunk.strip() != "data: [DONE]":
                try:
                    payload = json.loads(chunk[6:])
                    if "token" in payload:
                        full_reply.append(payload["token"])
                except Exception:
                    pass

        # Persist bot reply after streaming completes
        reply_text = "".join(full_reply)
        if reply_text:
            with Session(session.bind) as save_session:
                bot_msg = Message(conversation_id=conv_id, role="assistant", content=reply_text)
                save_session.add(bot_msg)
                save_session.commit()

        # Send conversation id so frontend can update state
        yield f"data: {json.dumps({'conv_id': conv_id})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/conversations")
def get_conversations(session: Session = Depends(get_session)):
    statement = select(Conversation).order_by(Conversation.created_at.desc())
    conversations = session.exec(statement).all()
    return [{"id": c.id, "created_at": c.created_at.isoformat()} for c in conversations]

@router.get("/conversations/{conversation_id}")
def get_conversation_history(conversation_id: int, session: Session = Depends(get_session)):
    conversation = session.get(Conversation, conversation_id)
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")
    
    statement = select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at)
    messages = session.exec(statement).all()
    
    return [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "created_at": m.created_at.isoformat()
        } for m in messages
    ]

@router.delete("/conversations/{conversation_id}")
def clear_conversation(conversation_id: int, session: Session = Depends(get_session)):
    conversation = session.get(Conversation, conversation_id)
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")
    
    # Delete all messages
    statement = select(Message).where(Message.conversation_id == conversation_id)
    messages = session.exec(statement).all()
    for m in messages:
        session.delete(m)
        
    session.delete(conversation)
    session.commit()
    
    return {"message": "Conversation deleted successfully."}
