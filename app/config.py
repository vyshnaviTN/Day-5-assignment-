import os
from dotenv import load_dotenv

load_dotenv()

HUGGINGFACE_API_KEY = os.getenv("HUGGINGFACE_API_KEY")
MODEL_ID = os.getenv("MODEL_ID", "microsoft/Phi-3-mini-4k-instruct")
HF_PROVIDER = os.getenv("HF_PROVIDER", "featherless-ai")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./database/chatbot.db")
