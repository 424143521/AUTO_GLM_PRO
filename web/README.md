# DeepAgents Web Version

这是一个基于网页的图形界面版本。

## 目录结构
- `backend/`: FastAPI 后端服务，负责运行 Agent。
- `frontend/`: React + Vite 前端界面。

## 快速启动

在项目根目录下运行：

```bash
./start_web.sh
```

- 后端 API: http://localhost:8000
- 前端页面: http://localhost:5173

## 开发说明
如果您修改了 `backend` 代码，服务会自动重启。
如果您修改了 `frontend` 代码，浏览器会自动刷新。
