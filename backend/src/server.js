require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const setupChatSocket = require('./socket/chatSocket');

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

setupChatSocket(io);

server.listen(PORT, () => {
  console.log(`MayBay API running on http://localhost:${PORT}`);
  console.log(`Socket.io chat server ready`);
});
