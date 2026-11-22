from pathlib import Path

import uvicorn

if __name__ == "__main__":
    environment_file = Path(__file__).resolve().parent / ".env"
    uvicorn.run("antibiblioteca.app:app", host="127.0.0.1", port=8000,
                env_file=environment_file if environment_file.exists() else None)
