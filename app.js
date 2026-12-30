const $ = id => document.getElementById(id);
const socket = io();
let currentRoom = null, username = "", isHost = false, pendingRoom = null;
let applyingRemote = false, lastProgressSent = 0, currentVideoUrl = null;
const homeView = $("homeView"), roomView = $("roomView"), nameModal = $("nameModal");
const video = $("sharedVideo");

function showNotice(message) {
  const el = $("notice"); el.textContent = message; el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 2600);
}
function showRoom() {
  homeView.classList.add("hidden");
  document.querySelector(".topbar").classList.add("hidden");
  document.querySelector("main").classList.add("hidden");
  roomView.classList.remove("hidden");
}
function renderParticipants(list) {
  $("participantCount").textContent = list.length;
  $("participants").innerHTML = "";
  list.forEach(p => {
    const el = document.createElement("div"); el.className = "participant";
    const avatar = document.createElement("i"); avatar.textContent = (p.name || "?")[0].toUpperCase();
    const label = document.createElement("span"); label.textContent = p.name;
    el.append(avatar, label);
    if (p.isHost) { const tag = document.createElement("small"); tag.className = "host-tag"; tag.textContent = "HÔTE"; el.append(tag); }
    $("participants").append(el);
  });
}
function addMessage(msg) {
  const list = $("chatMessages");
  const empty = list.querySelector(".chat-empty"); if (empty) empty.remove();
  const item = document.createElement("div"); item.className = "message";
  const head = document.createElement("div"); head.className = "message-head";
  const who = document.createElement("b"); who.textContent = msg.name;
  const time = document.createElement("time"); time.textContent = new Date(msg.at).toLocaleTimeString("fr-FR", {hour:"2-digit",minute:"2-digit"});
  const body = document.createElement("p"); body.textContent = msg.text;
  head.append(who,time); item.append(head,body); list.append(item); list.scrollTop = list.scrollHeight;
}
function setHostUI() {
  $("videoUrl").disabled = !isHost;
  $("loadVideoBtn").disabled = !isHost;
  $("videoUrl").placeholder = isHost ? "https://exemple.com/film.mp4" : "Seul l'hôte peut choisir la vidéo";
  $("videoSyncStatus").textContent = isHost ? "Tu es l'hôte" : "Synchronisé avec l'hôte";
}
function renderVideoState(state) {
  if (!state) return;
  $("browserStatus").textContent = state.url ? "Vidéo prête" : "En attente d'une vidéo";
  $("videoSyncStatus").textContent = state.url ? (state.paused ? "En pause" : "Lecture en cours") : "En attente";
  if (!state.url) {
    currentVideoUrl = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.classList.add("hidden");
    $("browserMount").querySelector(".browser-placeholder").classList.remove("hidden");
    return;
  }
  if (state.url !== currentVideoUrl) {
    currentVideoUrl = state.url;
    $("videoUrl").value = state.url;
    applyingRemote = true;
    video.src = state.url;
    video.classList.remove("hidden");
    $("browserMount").querySelector(".browser-placeholder").classList.add("hidden");
    video.load();
    video.addEventListener("loadedmetadata", function onMeta() {
      video.removeEventListener("loadedmetadata", onMeta);
      if (Number.isFinite(state.currentTime)) video.currentTime = Math.max(0, state.currentTime);
      if (!state.paused) video.play().catch(() => showNotice("Appuie sur Lecture pour autoriser la lecture sur cet appareil."));
      setTimeout(() => { applyingRemote = false; }, 500);
    });
    return;
  }
  if (Number.isFinite(state.currentTime) && Math.abs(video.currentTime - state.currentTime) > 2) {
    applyingRemote = true;
    video.currentTime = Math.max(0, state.currentTime);
    setTimeout(() => { applyingRemote = false; }, 250);
  }
  if (state.paused && !video.paused) {
    applyingRemote = true; video.pause(); setTimeout(() => { applyingRemote = false; }, 250);
  } else if (!state.paused && video.paused) {
    applyingRemote = true;
    video.play().catch(() => showNotice("Appuie sur Lecture pour autoriser la lecture sur cet appareil."));
    setTimeout(() => { applyingRemote = false; }, 500);
  }
}
function joinRoom(roomId) {
  pendingRoom = roomId.toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(pendingRoom)) return showNotice("Entre un code de salon valide de 6 caractères.");
  nameModal.classList.remove("hidden"); $("nameInput").focus();
}
$("nameContinue").addEventListener("click", () => {
  username = $("nameInput").value.trim() || "Invité";
  socket.emit("room:join", { roomId: pendingRoom, name: username }, result => {
    if (!result || !result.ok) { nameModal.classList.add("hidden"); return showNotice(result?.error || "Impossible de rejoindre ce salon."); }
    currentRoom = pendingRoom; isHost = result.isHost;
    $("roomCodeLabel").textContent = currentRoom;
    $("chatMessages").innerHTML = "";
    (result.messages || []).forEach(addMessage);
    setHostUI();
    renderVideoState(result.playback);
    nameModal.classList.add("hidden"); showRoom();
  });
});
$("nameInput").addEventListener("keydown", e => { if (e.key === "Enter") $("nameContinue").click(); });

$("createBtn").addEventListener("click", async () => {
  const button = $("createBtn"); button.disabled = true; button.textContent = "Création…";
  try {
    const response = await fetch("/api/rooms", {method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Création impossible.");
    $("roomCode").value = data.room.id; joinRoom(data.room.id);
  } catch (err) { showNotice(err.message); }
  finally { button.disabled = false; button.innerHTML = "<span>＋</span> Créer un salon"; }
});
$("joinToggle").addEventListener("click", () => $("joinPanel").classList.toggle("hidden"));
$("joinBtn").addEventListener("click", () => joinRoom($("roomCode").value));
$("roomCode").addEventListener("keydown", e => { if(e.key==="Enter") $("joinBtn").click(); });

$("videoForm").addEventListener("submit", e => {
  e.preventDefault();
  const url = $("videoUrl").value.trim();
  if (!url) return showNotice("Ajoute d'abord un lien vidéo.");
  socket.emit("video:set", { url }, result => {
    if (!result?.ok) return showNotice(result?.error || "Impossible de charger cette vidéo.");
    toast("Vidéo ajoutée au salon.");
  });
});
video.addEventListener("play", () => {
  if (!applyingRemote && currentRoom) socket.emit("video:command", { action:"play", currentTime: video.currentTime });
  $("videoSyncStatus").textContent = "Lecture en cours";
});
video.addEventListener("pause", () => {
  if (!applyingRemote && currentRoom && currentVideoUrl) socket.emit("video:command", { action:"pause", currentTime: video.currentTime });
  if (currentVideoUrl) $("videoSyncStatus").textContent = "En pause";
});
video.addEventListener("seeked", () => {
  if (!applyingRemote && currentRoom && currentVideoUrl) socket.emit("video:command", { action:"seek", currentTime: video.currentTime, paused: video.paused });
});
video.addEventListener("timeupdate", () => {
  const now = Date.now();
  if (isHost && !video.paused && now - lastProgressSent > 5000) {
    lastProgressSent = now;
    socket.emit("video:progress", { currentTime: video.currentTime });
  }
});
$("chatForm").addEventListener("submit", e => {
  e.preventDefault(); const text = $("chatInput").value.trim(); if(!text) return;
  socket.emit("chat:send",{text}); $("chatInput").value="";
});
$("copyInvite").addEventListener("click", async () => {
  const url = `${location.origin}/?room=${currentRoom}`;
  try { await navigator.clipboard.writeText(url); toast("Lien d'invitation copié !"); }
  catch { showNotice(url); }
});
$("leaveBtn").addEventListener("click", () => { socket.disconnect(); location.href = "/"; });
$("backBtn").addEventListener("click", () => { socket.disconnect(); location.href = "/"; });

socket.on("chat:message", addMessage);
socket.on("room:participants", renderParticipants);
socket.on("room:notice", showNotice);
socket.on("video:state", state => renderVideoState(state));
socket.on("video:progress", state => {
  if (!isHost && currentVideoUrl && Number.isFinite(state.currentTime) && Math.abs(video.currentTime - state.currentTime) > 2) {
    applyingRemote = true; video.currentTime = state.currentTime;
    setTimeout(() => { applyingRemote = false; }, 250);
  }
});
socket.on("room:host-changed", ({ isHost: newHost }) => { isHost = !!newHost; setHostUI(); });
socket.on("connect_error", () => showNotice("Connexion au serveur interrompue."));
const initialRoom = new URLSearchParams(location.search).get("room");
if (initialRoom) joinRoom(initialRoom);
