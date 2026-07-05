import time

def format_timestamp(dt):
    """Format datetime object into a readable string."""
    return dt.strftime("%Y-%m-%d %H:%M:%S")

def get_current_time_milliseconds():
    """Returns current time in milliseconds."""
    return int(time.time() * 1000)

def preprocess_text(text: str) -> str:
    """Preprocess the input text before sending it to the model."""
    # Basic cleanup
    return text.strip()
