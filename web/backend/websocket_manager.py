import asyncio
import json
import logging
from typing import Any, Dict, List

from fastapi import WebSocket, WebSocketDisconnect
from langgraph.types import Command

from deepagents_cli.agent import create_cli_agent
from deepagents_cli.config import SessionState, create_model, settings
from deepagents_cli.tools import fetch_url, http_request, web_search

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class WebsocketManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        logger.info(f"New WebSocket connection: {websocket.client}")

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
            logger.info(f"WebSocket disconnected: {websocket.client}")

    async def broadcast(self, message: str):
        for connection in self.active_connections:
            try:
                await connection.send_text(message)
            except Exception as e:
                logger.error(f"Error broadcasting to {connection.client}: {e}")

    async def send_json(self, websocket: WebSocket, data: Dict[str, Any]):
        try:
            await websocket.send_json(data)
        except Exception as e:
            logger.error(f"Error sending JSON: {e}")

    async def run_agent_session(self, websocket: WebSocket, assistant_id: str = "web_user"):
        """
        Main loop to handling agent interaction over WebSocket.
        Similar to simple_cli in deepagents_cli/main.py but adapted for WebSocket.
        """
        print(f"DEBUG: Starting run_agent_session for {assistant_id}")
        try:
            # 1. Initialize Agent
            print("DEBUG: Creating model...")
            model = create_model()
            session_state = SessionState(auto_approve=False)  # Require approval by default for safety

            # Setup tools (mirroring main.py logic)
            print("DEBUG: Setting up tools...")
            tools = [http_request, fetch_url]
            if settings.has_tavily:
                tools.append(web_search)

            # Create the agent using the existing CLI factory
            # We use local mode (sandbox=None) for now
            print("DEBUG: Creating agent graph...")
            
            # Sub-agent callback
            async def autoglm_step_callback(step_info: dict) -> None:
                 await self.send_json(websocket, step_info)

            agent_graph, composite_backend = create_cli_agent(
                model=model,
                assistant_id=assistant_id,
                tools=tools,
                auto_approve=session_state.auto_approve,
                enable_memory=True, # Preserve memory features
                enable_skills=True,
                enable_shell=True,
                autoglm_callback=autoglm_step_callback,
            )
            print("DEBUG: Agent graph created successfully.")
            
            # Initial greeting
            print("DEBUG: Sending initial greeting...")
            await self.send_json(websocket, {
                "type": "system", 
                "content": "DeepAgents Web Interface Ready. What would you like to build?"
            })

            # 2. Main Event Loop
            while True:
                # Wait for user input
                try:
                    data = await websocket.receive_text()
                    message = json.loads(data)
                    print(f"DEBUG: Received message: {message}")
                except json.JSONDecodeError:
                    print("DEBUG: JSON decode error")
                    continue
                except WebSocketDisconnect:
                    print("DEBUG: Client disconnected")
                    break

                user_input = message.get("content", "").strip()
                message_type = message.get("type", "chat")

                if message_type == "approval":
                    # Handle HITL approval responses if we can hook into interrupt logic
                    # For now, we rely on the agent graph loop to handle interruptions
                    pass

                if not user_input:
                    continue

                # Echo user message back (ack)
                await self.send_json(websocket, {
                    "type": "user_message",
                    "content": user_input
                })

                # Execute Agent Step
                # We need to stream the recursive graph execution
                
                # Streaming implementation:
                print(f"DEBUG: Streaming response for input: {user_input}")
                request = {"messages": [("user", user_input)]}
                config = {"configurable": {"thread_id": assistant_id}}

                await self.send_json(websocket, {"type": "status", "content": "thinking"})

                try:
                    # Execution Loop to handle Interrupts/Resumes
                    while True:
                        async for event in agent_graph.astream_events(request, config, version="v2"):
                            kind = event["event"]
                            # print(f"DEBUG: Event received: {kind}") # Too noisy
                            
                            # Stream tokens for chat model
                            if kind == "on_chat_model_stream":
                                content = event["data"]["chunk"].content
                                if content:
                                    await self.send_json(websocket, {
                                        "type": "token",
                                        "content": content
                                    })
                            
                            # Handle Tool Calls
                            elif kind == "on_tool_start":
                                tool_data = event["data"]
                                tool_name = event["name"]
                                print(f"DEBUG: Tool start: {tool_name}")
                                await self.send_json(websocket, {
                                    "type": "tool_start",
                                    "tool": tool_name,
                                    "input": tool_data.get("input")
                                })
                            
                            elif kind == "on_tool_end":
                                tool_name = event["name"]
                                output = event["data"].get("output")
                                print(f"DEBUG: Tool end: {tool_name}")
                                await self.send_json(websocket, {
                                    "type": "tool_end",
                                    "tool": tool_name,
                                    "output": str(output)
                                })

                        # Check for interrupts (Human in the Loop)
                        snapshot = await agent_graph.aget_state(config)
                        if snapshot.tasks and snapshot.tasks[0].interrupts:
                            print("DEBUG: Interrupt detected")
                            interrupt = snapshot.tasks[0].interrupts[0]
                            interrupt_id = interrupt.id
                            approval_data = interrupt.value # HITLRequest
                            
                            # Send approval request to frontend
                            await self.send_json(websocket, {
                                "type": "approval",
                                "approval_data": approval_data,
                                "interrupt_id": interrupt_id
                            })
                            
                            # Wait for client response
                            # We expect a specific approval_response type
                            print("DEBUG: Waiting for approval...")
                            start_time = asyncio.get_event_loop().time()
                            response_data = None
                            
                            # Simple wait loop for specific message type
                            # In a real app we might handle this differently to avoid blocking pings
                            while True:
                                data = await websocket.receive_text()
                                try:
                                    msg = json.loads(data)
                                    if msg.get("type") == "approval_response":
                                        response_data = msg
                                        break
                                    elif msg.get("type") == "chat":
                                        # User aborted and sent new chat? 
                                        # For now, treat as aborting the resume
                                        # But we need to handle this gracefully
                                        print("DEBUG: Received chat during approval, aborting resume")
                                        # Push back to outer loop or just break?
                                        # If we break here, we process `msg` in next outer iteration?
                                        # No, we just consumed it.
                                        # Simplest: Just use this as new input and break strict loop
                                        # But implementation is tricky.
                                        # Let's enforcing replying to approval for now.
                                        await self.send_json(websocket, {"type": "error", "content": "Please approve or reject the current action first."})
                                except:
                                    pass
                            
                            if response_data:
                                decision = response_data.get("decision", "reject")
                                print(f"DEBUG: Received decision: {decision}")
                                
                                # Construct logic similar to deepagents_cli execution.py
                                # hitl_response[interrupt_id] = {"decisions": [{"type": "approve"}]}
                                hitl_response = {
                                    interrupt_id: {"decisions": [{"type": decision}]}
                                }
                                
                                # Resume execution
                                request = Command(resume=hitl_response)
                                continue # Loop back to astream_events

                        # No interrupts, execution finished
                        break

                except Exception as stream_err:
                    print(f"DEBUG: Streaming error: {stream_err}")
                    import traceback
                    traceback.print_exc()
                    await self.send_json(websocket, {"type": "error", "content": f"Streaming error: {stream_err}"})
                    
                await self.send_json(websocket, {"type": "status", "content": "ready"})
                print("DEBUG: Response complete.")

        except WebSocketDisconnect:
            self.disconnect(websocket)
        except Exception as e:
            logger.error(f"Session error: {e}", exc_info=True)
            await self.send_json(websocket, {"type": "error", "content": str(e)})
