# DeepAgents Web Version

这是一个基于网页的图形界面版本。

## 目录结构
- `backend/`: FastAPI 后端服务，负责运行 Agent。
- `frontend/`: React + Vite 前端界面。

## 🚀 快速启动

### 1. 启动服务

我们提供了一键启动脚本，可同时启动后端 API 服务和前端页面。在项目根目录下运行：

```bash
./start_web.sh
```

脚本会自动执行以下操作：
- 检查并安装必要的 Python 依赖
- 检查并安装必要的 Node.js 依赖
- 启动 FastAPI 后端服务 (Port 8000)
- 启动 Vite 前端开发服务器 (Port 5173)

### 2. 访问页面

服务启动成功后，请在浏览器中访问：

- **前端交互界面**: [http://localhost:5173](http://localhost:5173)
- **后端 API 文档**: [http://localhost:8000/docs](http://localhost:8000/docs)

### 3. 常见问题

- **端口冲突**：如果 `8000` 或 `5173` 端口被占用，请先停止占用端口的进程。
- **ADB 冲突**：请确保不要同时运行命令行版 `deepagents` 和 Web 版服务，否则会因抢占 ADB 连接而导致 WebSocket 断开。

## 开发说明
如果您修改了 `backend` 代码，服务会自动重启。
如果您修改了 `frontend` 代码，浏览器会自动刷新。
