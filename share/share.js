"use strict";

const SIGNALING_CONFIG = {
  // 默认走 PeerJS 公共信令；后续迁移到自建国内服务器只需填写 host / port / path / secure
};
const ICE_SERVERS = [
  { urls: "stun:stun.qq.com:3478" },
  { urls: "stun:stun.miwifi.com:3478" },
  { urls: "stun:stun.cloudflare.com:3478" }
];

const MAX_HEIGHTS = { 2560: 1440, 1920: 1080, 1280: 720 };
const DEGRADATION = { detail: "maintain-resolution", motion: "maintain-framerate", balanced: "balanced" };
const tuneQueues = new WeakMap();
const $ = id => document.getElementById(id);
const video = $("video");
const canHost = !!navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function";
const hostHint = window.isSecureContext
  ? "请使用桌面 Chrome 或 Edge 发起共享，手机浏览器可以加入观看。"
  : "发起屏幕共享需要 HTTPS（或 localhost）安全访问，待域名备案启用 HTTPS 后即可发起，观看端暂不受影响。";
const timeoutHint = "连接超时：可能是校园网防火墙限制或公共信令波动，可尝试「手动口令直连」。";
let host = true;
let session = null;
let toastTimer;
const viewerId = "watch-" + randomCode(16);

function randomCode(length) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), n => alphabet[n % alphabet.length]).join("");
}
function cleanTitle(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 40) : "";
}
function applyTitle(title) {
  const text = cleanTitle(title);
  $("page-title").textContent = text || "屏幕共享";
  document.title = (text || "屏幕共享") + " | Elaistar";
}
function status(text, state = "idle") {
  $("connection").textContent = text;
  $("connection").dataset.state = state;
}
function say(text) { $("message").textContent = text; }
function toast(text) {
  $("toast-text").textContent = text;
  $("toast").dataset.state = "open";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").dataset.state = "closed", 3000);
}
function invalid(field, text) {
  say(text);
  field.classList.remove("shake");
  void field.offsetWidth;
  field.classList.add("shake");
  field.focus();
}
function render() {
  const manual = $("mode").value === "manual";
  $("host-role").disabled = $("viewer-role").disabled = $("mode").disabled = !!session;
  $("host-role").setAttribute("aria-pressed", host);
  $("viewer-role").setAttribute("aria-pressed", !host);
  $("host-role").parentElement.classList.toggle("viewer", !host);
  $("viewer-tools").hidden = host;
  $("intro").textContent = host ? "选择一个窗口或标签页，与好友一起看。" : "使用好友分享的链接或口令，加入实时画面。";
  $("panel-title").textContent = host ? "共享设置" : "观看设置";
  $("placeholder").textContent = host ? "等待选择屏幕" : "等待对方画面";
  $("host-form").hidden = !host || !!session;
  $("host-auth").hidden = manual;
  $("host-code").disabled = manual;
  $("start").disabled = !canHost;
  $("stop").hidden = !host || !session;
  $("join-form").hidden = host || manual;
  $("join").disabled = !!session && !session.retry;
  $("room").disabled = !!session;
  $("disconnect").disabled = !session;
  $("share-box").hidden = !(host && session?.link);
  $("manual-input").hidden = !manual || (host ? !session?.offerReady || session.applied : !!session);
  $("paste-label").textContent = host ? "对方的回应口令" : "对方的发起口令";
  $("apply").textContent = host ? "完成直连" : "生成回应口令";
  $("output-label").textContent = host ? "发起口令（发给观看方）" : "回应口令（发回给共享方）";
  $("manual-output").hidden = !manual || !$("outgoing").value;
  $("count").hidden = !host || !session?.link;
}
function begin() {
  const s = { calls: new Set(), connections: new Set(), viewers: new Map(), failures: new Map() };
  session = s;
  say("");
  status("连接中", "busy");
  render();
  return s;
}
function stopSession(message = "") {
  const s = session;
  session = null;
  if (s) {
    clearTimeout(s.timeout);
    clearInterval(s.stats);
    s.cancelGather?.();
    s.local?.getTracks().forEach(track => track.stop());
    s.calls.forEach(call => call.close());
    s.connections.forEach(conn => conn.close());
    s.pc?.close();
    s.peer?.destroy();
  }
  video.srcObject?.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  video.muted = true;
  $("empty").hidden = false;
  $("sound").disabled = $("fullscreen").disabled = true;
  $("sound").classList.remove("prompt");
  $("sound").textContent = "开启声音";
  for (const id of ["resolution", "fps-stat", "bitrate-stat", "rtt"]) $(id).textContent = "—";
  for (const id of ["outgoing", "incoming", "watch-link"]) $(id).value = "";
  $("count").textContent = "当前观看 0 / 2";
  $("public-code").textContent = "";
  applyTitle(host ? $("room-title").value : "");
  status("未连接");
  say(message || (host && !canHost ? hostHint : ""));
  render();
}
function deadline(s, message = timeoutHint) {
  clearTimeout(s.timeout);
  s.timeout = setTimeout(() => { if (session === s) stopSession(message); }, 12000);
}
function switchRole(next) {
  if (host === next) return;
  host = next;
  stopSession();
}
$("host-role").onclick = () => switchRole(true);
$("viewer-role").onclick = () => switchRole(false);
$("mode").onchange = () => stopSession();
$("stop").onclick = $("disconnect").onclick = () => stopSession();
window.addEventListener("pagehide", () => stopSession());
$("random").onclick = () => $("host-code").value = randomCode(6);
$("random").click();
for (const button of document.querySelectorAll("[data-reveal]")) {
  button.onclick = () => {
    const field = $(button.dataset.reveal);
    field.type = field.type === "password" ? "text" : "password";
    button.textContent = field.type === "password" ? "显示" : "隐藏";
  };
}
for (const button of document.querySelectorAll("[data-copy]")) {
  const label = button.textContent;
  let reset;
  button.onclick = async () => {
    const target = button.dataset.copy;
    const prefix = session?.title ? "【" + session.title + "】\n" : "";
    const text = target === "invite" ? prefix + $("watch-link").value + "\n邀请码：" + $("public-code").textContent : $(target).value;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "✓ 已复制";
      clearTimeout(reset);
      reset = setTimeout(() => button.textContent = label, 1800);
    } catch {
      window.prompt("浏览器未允许自动复制，请手动复制以下内容", text);
    }
  };
}
function syncTheme() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("theme-toggle").setAttribute("aria-pressed", dark);
  $("theme-label").textContent = dark ? "浅色" : "深色";
  $("theme-toggle").setAttribute("aria-label", "切换到" + $("theme-label").textContent + "主题");
}
$("theme-toggle").onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("elaistar-theme", root.dataset.theme); } catch {}
  syncTheme();
};
syncTheme();

// 只从邀请中提取房间信息，不打开粘贴的地址，也不自动连接。
const roomPattern = /^el-[a-z0-9]{8}$/i;
let identifiedRoom = "";
function readLink(text) {
  if (!/^https?:\/\/\S+$/i.test(text) || /邀请码\s*[:：]/.test(text)) return null;
  let url;
  try { url = new URL(text); } catch { return null; }
  // 自建站点可以换域名或有部署前缀，观看页和本工具生成的字段仍须匹配。
  if (!/\/share(?:\/(?:index\.html)?)?$/.test(url.pathname) ||
      url.username || url.password || /https?:\/\//i.test(url.search)) return null;
  const rooms = url.searchParams.getAll("room");
  const titles = url.searchParams.getAll("title");
  if (rooms.length !== 1 || !roomPattern.test(rooms[0]) || titles.length > 1 ||
      titles[0]?.length > 40 || /[\r\n]/.test(titles[0] || "")) return null;
  return { room: rooms[0].toLowerCase(), title: cleanTitle(titles[0]) };
}

function setViewerCode(code) {
  $("viewer-code").type = "password";
  $("viewer-code").value = code;
  document.querySelector('[data-reveal="viewer-code"]').textContent = "显示";
}

function normalizeRoom() {
  const raw = $("room").value.trim();
  const link = readLink(raw);
  const room = link?.room || (roomPattern.test(raw) ? raw.toLowerCase() : "");
  if (identifiedRoom && room !== identifiedRoom) {
    setViewerCode("");
    applyTitle("");
    say("");
  }
  identifiedRoom = room;
  if (room) $("room").value = room;
  if (link) applyTitle(link.title);
  return Boolean(room);
}

function pasteInvitation(event) {
  const text = event.clipboardData?.getData("text/plain")?.trim();
  if (!text) return;
  const lines = text.split(/\r\n?|\n/).map(line => line.trim()).filter(Boolean);
  const joined = lines.length === 1 && /https?:\/\//i.test(text) && /邀请码\s*[:：]/.test(text);
  if (!joined && lines.length === 1 && event.target === $("viewer-code")) {
    if (text.length > $("viewer-code").maxLength) {
      event.preventDefault();
      setViewerCode("");
      invalid($("viewer-code"), "邀请码超过 32 个字符，请检查是否多复制了内容。");
    }
    return;
  }
  if (!joined && lines.length === 1 && !/^https?:/i.test(text)) return;
  // 普通 input 会消掉换行，须在默认粘贴前拆分共享方的原始消息。
  event.preventDefault();
  if (session) return say("请先断开当前房间，再粘贴新邀请。");
  if (lines.length === 3 && /^【.*】$/.test(lines[0])) lines.shift();
  const link = readLink(lines[0]);
  const code = lines[1]?.match(/^邀请码\s*[:：](.+)$/)?.[1].trim();
  if (!link || lines.length > 2 || (lines.length === 2 && (!code || code.length < 6 || code.length > 32))) {
    $("room").value = "";
    normalizeRoom();
    setViewerCode("");
    return invalid($("room"), "请单独复制观看链接，或保留换行粘贴完整邀请。");
  }
  $("room").value = lines[0];
  normalizeRoom();
  if (code) setViewerCode(code);
  say(code ? "已填入房间号和邀请码，确认后点「加入观看」。" : "已识别共享房间，请输入邀请码。");
  $(code ? "join" : "viewer-code").focus();
}
$("room-title").addEventListener("input", () => { if (host && !session) applyTitle($("room-title").value); });
$("room").addEventListener("input", normalizeRoom);
$("room").addEventListener("paste", pasteInvitation);
$("viewer-code").addEventListener("paste", pasteInvitation);
const invited = readLink(location.href);
if (invited) {
  switchRole(false);
  $("room").value = identifiedRoom = invited.room;
  applyTitle(invited.title);
  say("已识别共享房间，输入邀请码即可观看");
  $("viewer-code").focus();
} else stopSession();

async function showRemote(s, stream, pc) {
  if (s !== session) return;
  clearTimeout(s.timeout);
  s.watching = true;
  video.srcObject = stream;
  const hasAudio = stream.getAudioTracks().length > 0;
  video.muted = !hasAudio;
  $("empty").hidden = true;
  $("sound").disabled = !hasAudio;
  $("fullscreen").disabled = false;
  status("已连接", "live");
  say("");
  pollStats(s, pc);
  try {
    await video.play();
  } catch (e) {
    if (s !== session || e.name === "AbortError") return;
    video.muted = true;
    if (hasAudio) {
      $("sound").classList.add("prompt");
      toast("浏览器已静音播放，点击「开启声音」即可收听。");
    }
    try { await video.play(); } catch {
      if (session === s) say(hasAudio ? "点击「开启声音」开始播放。" : "浏览器拦截了自动播放，请点击画面继续播放。");
    }
  }
  if (session === s) $("sound").textContent = hasAudio ? (video.muted ? "开启声音" : "静音") : "对方未共享声音";
}
$("sound").onclick = async () => {
  video.muted = !video.muted;
  try { await video.play(); } catch { toast("浏览器未允许播放，请重试。"); }
  $("sound").textContent = video.muted ? "开启声音" : "静音";
  $("sound").classList.remove("prompt");
};
$("fullscreen").onclick = async () => {
  try {
    if ($("stage").requestFullscreen) await $("stage").requestFullscreen();
    else video.webkitEnterFullscreen();
  } catch { toast("当前浏览器无法进入全屏。"); }
};
function pollStats(s, pc) {
  clearInterval(s.stats);
  s.lastBytes = s.lastStatsAt = null;
  s.stats = setInterval(async () => {
    try {
      const reports = await pc.getStats();
      if (session !== s) return;
      let pair, inbound;
      reports.forEach(r => {
        if (r.type === "transport" && r.selectedCandidatePairId) pair = reports.get(r.selectedCandidatePairId);
        if (!pair && r.type === "candidate-pair" && r.nominated && r.state === "succeeded") pair = r;
        if (r.type === "inbound-rtp" && (r.kind || r.mediaType) === "video") inbound = r;
      });
      const width = inbound?.frameWidth || video.videoWidth;
      const height = inbound?.frameHeight || video.videoHeight;
      $("resolution").textContent = width && height ? width + " × " + height : "—";
      $("fps-stat").textContent = inbound?.framesPerSecond == null ? "—" : Math.round(inbound.framesPerSecond) + " fps";
      if (inbound?.bytesReceived != null && inbound?.timestamp != null) {
        if (s.lastBytes != null && inbound.bytesReceived >= s.lastBytes && inbound.timestamp > s.lastStatsAt) {
          const bps = ((inbound.bytesReceived - s.lastBytes) * 8 * 1000) / (inbound.timestamp - s.lastStatsAt);
          $("bitrate-stat").textContent = bps >= 1e6 ? (bps / 1e6).toFixed(1) + " Mbps" : Math.round(bps / 1000) + " kbps";
        }
        s.lastBytes = inbound.bytesReceived;
        s.lastStatsAt = inbound.timestamp;
      }
      $("rtt").textContent = pair?.currentRoundTripTime == null ? "—" : Math.round(1000 * pair.currentRoundTripTime) + " ms";
    } catch { /* A closed connection can still have an outstanding stats request. */ }
  }, 1000);
}
function boostAudioSdp(sdp) {
  if (typeof sdp !== "string") return sdp;
  const match = sdp.match(/^a=rtpmap:(\d+)\s+opus\/48000\/2\r?$/im);
  if (!match) return sdp;
  const pt = match[1];
  const fmtpRe = new RegExp(`^(a=fmtp:${pt}\\s+[^\\r\\n]+)`, "m");
  if (!fmtpRe.test(sdp)) return sdp;
  return sdp.replace(fmtpRe, line => {
    const extra = [];
    if (!/\bstereo=/.test(line)) extra.push("stereo=1");
    if (!/\bsprop-stereo=/.test(line)) extra.push("sprop-stereo=1");
    if (!/\bmaxaveragebitrate=/.test(line)) extra.push("maxaveragebitrate=128000");
    return extra.length ? line + ";" + extra.join(";") : line;
  });
}
function preferCodecs(pc, s) {
  if (!pc || typeof RTCRtpSender === "undefined" || typeof RTCRtpSender.getCapabilities !== "function") return;
  const caps = RTCRtpSender.getCapabilities("video");
  if (!caps?.codecs?.length) return;
  const order = s.hint === "detail" && s.bitrate < 15000000
    ? ["video/vp9", "video/h264", "video/av1"]
    : ["video/h264", "video/vp9", "video/av1"];
  const rank = mime => {
    const i = order.indexOf(mime.toLowerCase());
    return i === -1 ? order.length : i;
  };
  const sorted = [...caps.codecs].sort((a, b) => rank(a.mimeType) - rank(b.mimeType));
  for (const t of pc.getTransceivers()) {
    if (t.sender?.track?.kind === "video" && typeof t.setCodecPreferences === "function") {
      try { t.setCodecPreferences(sorted); } catch {}
    }
  }
}
function tuneVideoSender(pc, s) {
  if (!pc || !s?.bitrate) return;
  const next = (tuneQueues.get(pc) || Promise.resolve()).then(async () => {
    if (session !== s || pc.signalingState === "closed") return;
    const sender = pc.getSenders().find(item => item.track?.kind === "video");
    if (!sender || typeof sender.getParameters !== "function") return;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) params.encodings = [{}];
      params.encodings[0].maxBitrate = s.bitrate;
      if (s.fps) params.encodings[0].maxFramerate = s.fps;
      params.encodings[0].scaleResolutionDownBy = 1;
      if (DEGRADATION[s.hint]) params.degradationPreference = DEGRADATION[s.hint];
      await sender.setParameters(params);
    } catch {
      try {
        const fallback = sender.getParameters();
        if (!fallback.encodings?.length) fallback.encodings = [{}];
        fallback.encodings[0].maxBitrate = s.bitrate;
        if (s.fps) fallback.encodings[0].maxFramerate = s.fps;
        await sender.setParameters(fallback);
      } catch {}
    }
  });
  tuneQueues.set(pc, next);
}
function makePeer(s, id) {
  if (typeof window.Peer !== "function") {
    throw new Error("PeerJS bundle missing");
  }
  const peer = new Peer(id, { ...SIGNALING_CONFIG, config: { iceServers: ICE_SERVERS } });
  s.peer = peer;
  deadline(s);
  peer.on("error", e => {
    if (session !== s) return;
    if (e.type === "peer-unavailable" && host && s.link) return;
    // 已有直连画面或活跃观众时，不因海外信令偶发波动强行掐断国内 P2P 视频流
    if ((!host && s.watching) || (host && s.viewers.size > 0)) {
      say("信令通道波动，当前已建立的直连画面不受影响。");
      return;
    }
    stopSession(e.type === "peer-unavailable" ? "房间不存在或对方已停止共享" : "信令连接失败，请重试或切换到「手动口令直连」。");
  });
  peer.on("disconnected", () => {
    if (session !== s) return;
    if (!host && s.watching) return;
    if (host && s.link) {
      say("信令短暂断开，正在自动重连（已连接观众不受影响）...");
      try { peer.reconnect(); } catch {}
      return;
    }
    stopSession("信令已断开，请重新连接或使用「手动口令直连」。");
  });
  return peer;
}
function acceptViewer(s, conn) {
  if (s !== session) return conn.close();
  s.connections.add(conn);
  let call, authorized = false, closing = false;
  let handshakeTimer;
  function release() {
    clearTimeout(handshakeTimer);
    if (!s.connections.delete(conn)) return;
    if (s.viewers.get(conn.peer) === conn) s.viewers.delete(conn.peer);
    if (call) { s.calls.delete(call); call.close(); }
    conn.close();
    if (s === session) $("count").textContent = "当前观看 " + s.viewers.size + " / 2";
  }
  function reject(type) {
    closing = true;
    conn.send({ type });
    // Let PeerJS flush the final data message before closing its channel.
    conn.close({ flush: true });
    handshakeTimer = setTimeout(release, 1000);
  }
  conn.on("close", release);
  conn.on("error", release);
  conn.on("data", data => {
    if (session !== s || closing || !data) return;
    // The acknowledgment orders data-channel auth ahead of the signaling offer.
    if (authorized && data.type === "ready" && !call) {
      call = s.peer.call(conn.peer, s.local, { sdpTransform: boostAudioSdp });
      if (!call) return release();
      s.calls.add(call);
      const pc = call.peerConnection;
      if (pc) {
        preferCodecs(pc, s);
        tuneVideoSender(pc, s);
        pc.addEventListener("signalingstatechange", () => {
          if (pc.signalingState === "stable") tuneVideoSender(pc, s);
        });
        pc.addEventListener("connectionstatechange", () => {
          if (pc.connectionState === "connected") {
            clearTimeout(handshakeTimer);
            tuneVideoSender(pc, s);
          }
          if (pc.connectionState === "failed") release();
        });
        if (pc.connectionState === "connected") {
          clearTimeout(handshakeTimer);
          tuneVideoSender(pc, s);
        }
      }
      call.on("close", release);
      call.on("error", release);
      return;
    }
    if (authorized || data.type !== "auth") return;
    const attempts = s.failures.get(conn.peer) || 0;
    if (attempts >= 5) return reject("auth-locked");
    if (s.viewers.size >= 2 || s.viewers.has(conn.peer)) return reject("room-full");
    if (data.code !== s.code) {
      s.failures.set(conn.peer, attempts + 1);
      if (attempts === 4) return reject("auth-locked");
      return conn.send({ type: "auth-fail", remaining: 4 - attempts });
    }
    authorized = true;
    handshakeTimer = setTimeout(release, 12000);
    s.viewers.set(conn.peer, conn);
    $("count").textContent = "当前观看 " + s.viewers.size + " / 2";
    conn.send({ type: "auth-ok", title: s.title || "" });
  });
}
function hostRoom(s) {
  const peer = makePeer(s, "el-" + randomCode(8).toLowerCase());
  peer.on("call", call => call.close());
  peer.on("connection", conn => acceptViewer(s, conn));
  peer.on("open", id => {
    if (session !== s) return;
    clearTimeout(s.timeout);
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set("room", id);
    if (s.title) url.searchParams.set("title", s.title);
    s.link = url.href;
    $("watch-link").value = s.link;
    $("public-code").textContent = s.code;
    say("");
    status("正在共享", "live");
    render();
  });
}
function joinRoom(s) {
  const target = $("room").value;
  const peer = makePeer(s, viewerId);
  let authenticated = false;
  peer.on("connection", conn => conn.close());
  peer.on("call", call => {
    if (session !== s || !authenticated || call.peer !== target || s.calls.size) return call.close();
    s.calls.add(call);
    call.on("stream", stream => showRemote(s, stream, call.peerConnection));
    call.on("close", () => { if (session === s) stopSession("对方已停止共享。"); });
    call.on("error", () => { if (session === s) stopSession(timeoutHint); });
    call.answer(undefined, { sdpTransform: boostAudioSdp });
  });
  peer.on("open", () => {
    if (session !== s) return;
    const conn = peer.connect(target, { reliable: true });
    s.connections.add(conn);
    s.authenticate = () => {
      const code = $("viewer-code").value.trim();
      if (!code) return invalid($("viewer-code"), "请输入共享方给你的邀请码。");
      s.retry = false;
      render();
      deadline(s);
      conn.send({ type: "auth", code });
    };
    conn.on("open", s.authenticate);
    conn.on("close", () => { if (session === s) stopSession("房间已断开连接。"); });
    conn.on("error", () => { if (session === s) stopSession(timeoutHint); });
    conn.on("data", reply => {
      if (s !== session || !reply) return;
      switch (reply.type) {
        case "auth-fail":
          clearTimeout(s.timeout);
          s.retry = true;
          render();
          invalid($("viewer-code"), "邀请码有误，还可尝试 " + reply.remaining + " 次。");
          break;
        case "auth-locked": stopSession("邀请码错误已达 5 次，本观看端已锁定。"); break;
        case "room-full": stopSession("房间已满，已有两位观众。"); break;
        case "auth-ok":
          authenticated = true;
          s.title = cleanTitle(reply.title || "");
          applyTitle(s.title);
          deadline(s);
          conn.send({ type: "ready" });
          break;
      }
    });
  });
}
$("join-form").onsubmit = event => {
  event.preventDefault();
  if (!normalizeRoom()) return invalid($("room"), "请输入 el- 开头的房间号，或粘贴完整的观看链接。");
  const code = $("viewer-code").value.trim();
  if (code.length < 6) return invalid($("viewer-code"), "请检查邀请码，至少需要 6 个字符。");
  if (session?.retry) return session.authenticate();
  if (session) return;
  const s = begin();
  try { joinRoom(s); } catch { stopSession("无法建立连接，请检查房间号或尝试手动口令。"); }
};


function encodeDescription(description, title = "") {
  const { type, sdp } = description;
  const payload = { v: 1, type, sdp };
  const clean = cleanTitle(title);
  if (clean) payload.title = clean;
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return btoa(Array.from(bytes, n => String.fromCharCode(n)).join(""));
}
function decodeDescription(value, expected) {
  const bytes = Uint8Array.from(atob(value.trim()), ch => ch.charCodeAt(0));
  const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (data?.v !== 1 || data.type !== expected || typeof data.sdp !== "string" || !data.sdp.startsWith("v=0")) {
    throw new Error("Invalid session description");
  }
  return { type: expected, sdp: data.sdp, title: cleanTitle(data.title || "") };
}
async function gather(s, description) {
  const pc = s.pc;
  await pc.setLocalDescription(description);
  if (s !== session) return;
  if (pc.iceGatheringState !== "complete") {
    await new Promise(resolve => {
      function done() {
        clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", changed);
        s.cancelGather = null;
        resolve();
      }
      function changed() { if (pc.iceGatheringState === "complete") done(); }
      const timer = setTimeout(done, 3500);
      s.cancelGather = done;
      pc.addEventListener("icegatheringstatechange", changed);
      changed();
    });
  }
  if (s === session) $("outgoing").value = encodeDescription(pc.localDescription, host ? s.title : "");
}
function manualConnection(s) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  s.pc = pc;
  pc.onconnectionstatechange = () => {
    if (s !== session) return;
    switch (pc.connectionState) {
      case "connected":
        clearTimeout(s.timeout);
        if (host) tuneVideoSender(pc, s);
        status(host ? "正在共享" : "已连接", "live");
        say("");
        break;
      case "disconnected":
        status("连接中断", "busy");
        deadline(s, "直连已中断，请重新交换口令。");
        break;
      case "failed": stopSession("无法直连，请双方尝试更换网络后重新交换口令。"); break;
    }
  };
  return pc;
}
$("host-form").onsubmit = async event => {
  event.preventDefault();
  if (!canHost || session) return;
  const manual = $("mode").value === "manual";
  const hostCode = $("host-code").value.trim();
  if (!manual && hostCode.length < 6) {
    return invalid($("host-code"), "邀请码至少需要 6 个非空格字符。");
  }
  const s = begin();
  s.code = hostCode;
  s.title = cleanTitle($("room-title").value);
  applyTitle(s.title);
  status("等待选择屏幕", "busy");
  try {
    const width = Number($("size").value);
    const fps = parseInt($("fps").value, 10);
    const bitrate = Number($("bitrate").value);
    const hint = $("hint").value;
    s.fps = fps;
    s.bitrate = bitrate;
    s.hint = hint;
    const wantAudio = $("audio").value === "on";
    const audioOpts = wantAudio
      ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 }
      : false;
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: fps } }, audio: audioOpts
      });
    } catch (err) {
      if (wantAudio && ["OverconstrainedError", "TypeError"].includes(err.name)) {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: fps } }, audio: true
        });
      } else throw err;
    }
    if (s !== session) { stream.getTracks().forEach(t => t.stop()); return; }
    s.local = stream;
    const track = stream.getVideoTracks()[0];
    if ("contentHint" in track) track.contentHint = hint === "balanced" ? "" : hint;
    track.addEventListener("ended", () => { if (session === s) stopSession(); }, { once: true });
    const limits = { frameRate: { max: fps } };
    if (width && MAX_HEIGHTS[width]) {
      limits.width = { max: width };
      limits.height = { max: MAX_HEIGHTS[width] };
    }
    try {
      await track.applyConstraints(limits);
    } catch { /* 部分窗口或系统不支持上限约束时回退默认采集，不中断共享 */ }
    if (s !== session) return;
    video.muted = true;
    video.srcObject = stream;
    $("empty").hidden = true;
    if ($("mode").value === "link") {
      status("正在注册房间", "busy");
      hostRoom(s);
    } else {
      const pc = manualConnection(s);
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      preferCodecs(pc, s);
      tuneVideoSender(pc, s);
      status("生成口令中", "busy");
      const offer = await pc.createOffer();
      offer.sdp = boostAudioSdp(offer.sdp);
      await gather(s, offer);
      if (s !== session) return;
      s.offerReady = true;
      status("等待回应口令", "busy");
      render();
    }
  } catch (e) {
    if (s !== session) return;
    const canceled = !s.local && ["NotAllowedError", "AbortError"].includes(e.name);
    stopSession(canceled ? "" : "共享未能启动，请检查屏幕权限、分辨率或连接方式后重试。");
  }
};
$("apply").onclick = async () => {
  const input = $("incoming");
  const original = input.value;
  let description;
  try { description = decodeDescription(original, host ? "answer" : "offer"); }
  catch { return invalid(input, "口令无效，请完整复制对方为本次连接生成的口令。"); }
  const s = host ? session : begin();
  $("apply").disabled = true;
  try {
    if (host) {
      await s.pc.setRemoteDescription({ type: description.type, sdp: description.sdp });
      if (session !== s) return;
      s.applied = true;
      if (s.pc.connectionState !== "connected") {
        status("正在直连", "busy");
        deadline(s, "直连超时，请双方尝试更换网络后重新交换口令。");
      }
      say("");
    } else {
      if (description.title) {
        s.title = description.title;
        applyTitle(s.title);
      }
      const pc = manualConnection(s);
      pc.ontrack = event => {
        if (event.track.kind !== "video") return;
        const stream = event.streams[0];
        const play = () => showRemote(s, stream, pc);
        if (event.track.muted) event.track.addEventListener("unmute", play, { once: true });
        else play();
      };
      await pc.setRemoteDescription({ type: description.type, sdp: description.sdp });
      const answer = await pc.createAnswer();
      answer.sdp = boostAudioSdp(answer.sdp);
      await gather(s, answer);
      if (session !== s) return;
      status("等待共享方确认", "busy");
      say("请将回应口令发回给共享方。");
    }
    render();
  } catch {
    if (session !== s) return;
    if (!host) { stopSession(); input.value = original; }
    invalid(input, "无法使用这段口令，请检查是否为对方本次连接生成的口令。");
  } finally { $("apply").disabled = false; }
};
