require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const { randomBytes } = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = Number(process.env.PORT || 3000);
const rooms = new Map();
const ROOM_TTL = Math.max(30, Number(process.env.ROOM_TTL_MINUTES || 240)) * 60 * 1000;

app.use(express.json({ limit: "20kb" }));

// Les fichiers restent tous à la racine du projet, sans dossier public.
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/style.css", (_req, res) => res.sendFile(path.join(__dirname, "style.css")));
app.get("/app.js", (_req, res) => res.sendFile(path.join(__dirname, "app.js")));

function newCode() { return randomBytes(4).toString("hex").slice(0, 6).toUpperCase(); }
function cleanName(value) {
  return String(value || "Invité").trim().replace(/[<>]/g, "").slice(0, 24) || "Invité";
}
function validVideoUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return false;
    return true;
  } catch { return false; }
}
function getRoom(id) {
  const room = rooms.get(String(id || "").toUpperCase());
  if (!room) return null;
  if (Date.now() - room.lastActivity > ROOM_TTL) { rooms.delete(room.id); return null; }
  return room;
}
function playbackSnapshot(room) {
  const state = room.playback;
  let currentTime = state.currentTime;
  if (!state.paused && state.updatedAt) currentTime += (Date.now() - state.updatedAt) / 1000;
  return { url: state.url, currentTime, paused: state.paused };
}
function participants(room) {
  return [...room.members.values()].map(m => ({ name: m.name, isHost: m.isHost }));
}
function touch(room) { room.lastActivity = Date.now(); }

app.get("/api/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.post("/api/rooms", (_req, res) => {
  let id = newCode();
  while (rooms.has(id)) id = newCode();
  const room = {
    id, createdAt: Date.now(), lastActivity: Date.now(),
    members: new Map(), hostSocketId: null, messages: [],
    playback: { url: null, currentTime: 0, paused: true, updatedAt: Date.now() }
  };
  rooms.set(id, room);
  res.status(201).json({ room: { id: room.id, createdAt: room.createdAt } });
});
app.get("/api/rooms/:id", (req, res) => {
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: "Salon introuvable ou expiré." });
  touch(room);
  res.json({ room: { id: room.id, participants: room.members.size }, playback: playbackSnapshot(room) });
});

io.on("connection", socket => {
  socket.on("room:join", ({ roomId, name } = {}, ack = () => {}) => {
    const room = getRoom(roomId);
    if (!room) return ack({ ok: false, error: "Salon introuvable ou expiré." });
    const username = cleanName(name);
    const isHost = !room.hostSocketId;
    if (isHost) room.hostSocketId = socket.id;
    room.members.set(socket.id, { name: username, isHost });
    touch(room);
    socket.join(room.id);
    socket.data.roomId = room.id;
    socket.data.name = username;
    socket.data.isHost = isHost;
    ack({ ok: true, isHost, playback: playbackSnapshot(room), messages: room.messages.slice(-60) });
    io.to(room.id).emit("room:participants", participants(room));
    io.to(room.id).emit("room:notice", `${username} a rejoint le salon.`);
  });

  socket.on("chat:send", ({ text } = {}) => {
    const room = getRoom(socket.data.roomId);
    const message = String(text || "").trim().slice(0, 500);
    if (!room || !message) return;
    const item = { id: randomBytes(5).toString("hex"), name: socket.data.name, text: message, at: Date.now() };
    room.messages.push(item);
    room.messages = room.messages.slice(-100);
    touch(room);
    io.to(room.id).emit("chat:message", item);
  });

  socket.on("video:set", ({ url } = {}, ack = () => {}) => {
    const room = getRoom(socket.data.roomId);
    if (!room) return ack({ ok: false, error: "Salon introuvable." });
    if (!socket.data.isHost) return ack({ ok: false, error: "Seul l'hôte peut choisir la vidéo." });
    if (!validVideoUrl(url)) return ack({ ok: false, error: "Lien invalide. Utilise une adresse HTTP ou HTTPS." });
    room.playback = { url: String(url).trim(), currentTime: 0, paused: true, updatedAt: Date.now() };
    touch(room);
    io.to(room.id).emit("video:state", playbackSnapshot(room));
    ack({ ok: true });
  });

  socket.on("video:command", ({ action, currentTime, paused } = {}) => {
    const room = getRoom(socket.data.roomId);
    if (!room || !room.playback.url) return;
    const time = Math.max(0, Math.min(Number(currentTime) || 0, 60 * 60 * 24));
    if (action === "play") {
      room.playback.currentTime = time; room.playback.paused = false; room.playback.updatedAt = Date.now();
    } else if (action === "pause") {
      room.playback.currentTime = time; room.playback.paused = true; room.playback.updatedAt = Date.now();
    } else if (action === "seek") {
      room.playback.currentTime = time; room.playback.paused = !!paused; room.playback.updatedAt = Date.now();
    } else return;
    touch(room);
    socket.to(room.id).emit("video:state", playbackSnapshot(room));
  });

  socket.on("video:progress", ({ currentTime } = {}) => {
    const room = getRoom(socket.data.roomId);
    if (!room || !socket.data.isHost || room.playback.paused || !room.playback.url) return;
    room.playback.currentTime = Math.max(0, Number(currentTime) || 0);
    room.playback.updatedAt = Date.now();
    touch(room);
    socket.to(room.id).emit("video:progress", { currentTime: room.playback.currentTime });
  });

  socket.on("disconnect", () => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const member = room.members.get(socket.id);
    room.members.delete(socket.id);
    if (room.hostSocketId === socket.id) {
      room.hostSocketId = room.members.keys().next().value || null;
      if (room.hostSocketId) {
        const nextHost = room.members.get(room.hostSocketId);
        nextHost.isHost = true;
        const nextSocket = io.sockets.sockets.get(room.hostSocketId);
        if (nextSocket) nextSocket.data.isHost = true;
        io.to(room.hostSocketId).emit("room:host-changed", { isHost: true });
        io.to(room.id).emit("room:notice", `${nextHost.name} est maintenant hôte.`);
      }
    }
    io.to(room.id).emit("room:participants", participants(room));
    if (member) io.to(room.id).emit("room:notice", `${member.name} a quitté le salon.`);
    touch(room);
  });
});

const cleanup = setInterval(() => {
  for (const [id, room] of rooms) {
    if (Date.now() - room.lastActivity > ROOM_TTL) rooms.delete(id);
  }
}, 60_000);
cleanup.unref();

server.listen(PORT, "0.0.0.0", () => console.log(`Ciné-Salon 2.0 lancé sur le port ${PORT}`));
