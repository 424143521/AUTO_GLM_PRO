from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from web.backend.websocket_manager import WebsocketManager

app = FastAPI(title="DeepAgents Web API")

# Setup CORS for development (allowing frontend at localhost:5173 or 3000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact domains
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

manager = WebsocketManager()

@app.websocket("/ws/chat")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    await manager.run_agent_session(websocket)
