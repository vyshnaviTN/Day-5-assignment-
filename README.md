# IntelliBot

A production-ready AI & NLP chatbot leveraging the Hugging Face Inference API and FastAPI backend.

## Features
- Fully functional modern, ChatGPT-like UI with Dark/Light modes.
- Responsive for web and mobile.
- API interactions powered by FastAPI.
- Chat history backed by SQLite database.
- Typing animations, markdown rendering, code formatting.

## Setup Instructions

### Environment Setup
Create a virtual environment:
```bash
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

Install requirements:
```bash
pip install -r requirements.txt
```

### Configuration
1. Copy `.env.example` to `.env`.
2. Add your Hugging Face API key to the `.env` file. (The required `MODEL_ID` is pre-configured).

### Running Locally
To launch the FastAPI server:
```bash
uvicorn app.main:app --reload
```
Navigate to `http://localhost:8000` to chat.

### Docker Deployment
```bash
docker build -t intellibot .
docker run -p 8000:8000 --env-file .env intellibot
```
