// ============================
// 1. 深浅色主题切换（记住上次选择）
// ============================
const themeToggleBtn = document.getElementById("theme-toggle");

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("mylab-theme", theme);
  themeToggleBtn.textContent = theme === "dark" ? "切换浅色" : "切换深色";
}

const savedTheme = localStorage.getItem("mylab-theme") || "light";
applyTheme(savedTheme);

themeToggleBtn.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  applyTheme(next);
});

// ============================
// 2. 顶部实时时钟 & Toast 小提示
// ============================
const clockEl = document.getElementById("live-clock");
function updateClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  clockEl.textContent = `${hh}:${mm}:${ss}`;
}
updateClock();
setInterval(updateClock, 1000);

const toastEl = document.getElementById("toast");
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2000);
}

// ============================
// 3. 本地图片压缩 / 转格式工具
// ============================
const dropzone = document.getElementById("dropzone");
const dropzoneEmpty = document.getElementById("dropzone-empty");
const imgInput = document.getElementById("img-input");
const imgPreview = document.getElementById("img-preview");
const imgFormat = document.getElementById("img-format");
const imgQuality = document.getElementById("img-quality");
const qualityValue = document.getElementById("quality-value");
const imgMaxWidth = document.getElementById("img-max-width");
const compressStats = document.getElementById("compress-stats");
const downloadImgBtn = document.getElementById("download-img-btn");
const resetImgBtn = document.getElementById("reset-img-btn");

let sourceFile = null;
let sourceImage = null;
let compressedBlob = null;
let previewUrl = null;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function runCompress() {
  if (!sourceImage || !sourceFile) return;

  const format = imgFormat.value;
  const quality = Number(imgQuality.value) / 100;
  const maxWidth = Number(imgMaxWidth.value);

  let targetW = sourceImage.naturalWidth;
  let targetH = sourceImage.naturalHeight;
  if (maxWidth > 0 && targetW > maxWidth) {
    targetH = Math.round((targetH * maxWidth) / targetW);
    targetW = maxWidth;
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");

  // JPEG 不支持透明通道，先铺白底防发黑
  if (format === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.drawImage(sourceImage, 0, 0, targetW, targetH);

  canvas.toBlob(
    (blob) => {
      if (!blob) return;
      compressedBlob = blob;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(blob);

      imgPreview.src = previewUrl;
      imgPreview.classList.remove("hidden");
      dropzoneEmpty.classList.add("hidden");

      const ratio = ((1 - blob.size / sourceFile.size) * 100).toFixed(1);
      const diffText =
        blob.size <= sourceFile.size ? `省了 ${ratio}%` : `变大了 ${Math.abs(ratio)}%（可换 WebP 或降画质）`;

      compressStats.innerHTML = `原图 <strong>${formatBytes(sourceFile.size)}</strong> → 处理后 <strong>${formatBytes(blob.size)}</strong>（${targetW}×${targetH}，${diffText}）`;
      downloadImgBtn.disabled = false;
      resetImgBtn.disabled = false;
    },
    format,
    quality
  );
}

function loadImageFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("请拖入或选择图片文件");
    return;
  }
  sourceFile = file;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      runCompress();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

imgInput.addEventListener("change", (e) => loadImageFile(e.target.files[0]));

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("is-dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("is-dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("is-dragover");
  loadImageFile(e.dataTransfer.files[0]);
});

imgQuality.addEventListener("input", () => {
  qualityValue.textContent = `${imgQuality.value}%`;
  runCompress();
});
imgFormat.addEventListener("change", runCompress);
imgMaxWidth.addEventListener("change", runCompress);

downloadImgBtn.addEventListener("click", () => {
  if (!compressedBlob || !sourceFile) return;
  const extMap = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
  const ext = extMap[imgFormat.value] || "img";
  const baseName = sourceFile.name.replace(/\.[^.]+$/, "");
  const link = document.createElement("a");
  link.href = previewUrl;
  link.download = `${baseName}_compressed.${ext}`;
  link.click();
  showToast("图片已开始下载");
});

resetImgBtn.addEventListener("click", () => {
  sourceFile = null;
  sourceImage = null;
  compressedBlob = null;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  imgInput.value = "";
  imgPreview.classList.add("hidden");
  dropzoneEmpty.classList.remove("hidden");
  compressStats.textContent = "还没选图片。选好后会自动算压缩前后大小。";
  downloadImgBtn.disabled = true;
  resetImgBtn.disabled = true;
});

// ============================
// 4. 专注番茄钟
// ============================
const pomoTimeEl = document.getElementById("pomo-time");
const pomoProgressEl = document.getElementById("pomo-progress");
const pomoStatusEl = document.getElementById("pomo-status");
const pomoToggleBtn = document.getElementById("pomo-toggle");
const pomoResetBtn = document.getElementById("pomo-reset");
const presetChips = document.querySelectorAll(".chip");

let totalSeconds = 25 * 60;
let remainingSeconds = totalSeconds;
let pomoTimer = null;

function renderPomo() {
  const m = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
  const s = String(remainingSeconds % 60).padStart(2, "0");
  pomoTimeEl.textContent = `${m}:${s}`;
  pomoProgressEl.style.width = `${(remainingSeconds / totalSeconds) * 100}%`;
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 660;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (_) {}
}

function stopPomo() {
  clearInterval(pomoTimer);
  pomoTimer = null;
  pomoToggleBtn.textContent = "开始计时";
}

pomoToggleBtn.addEventListener("click", () => {
  if (pomoTimer) {
    stopPomo();
    pomoStatusEl.textContent = "已暂停";
    return;
  }
  if (remainingSeconds <= 0) remainingSeconds = totalSeconds;
  pomoStatusEl.textContent = "专注中...";
  pomoToggleBtn.textContent = "暂停";
  pomoTimer = setInterval(() => {
    remainingSeconds -= 1;
    renderPomo();
    if (remainingSeconds <= 0) {
      stopPomo();
      pomoStatusEl.textContent = "本轮完成！";
      playBeep();
      showToast("计时结束，起来活动一下脖子");
    }
  }, 1000);
});

pomoResetBtn.addEventListener("click", () => {
  stopPomo();
  remainingSeconds = totalSeconds;
  pomoStatusEl.textContent = "待机中";
  renderPomo();
});

presetChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    presetChips.forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    stopPomo();
    totalSeconds = Number(chip.dataset.minutes) * 60;
    remainingSeconds = totalSeconds;
    pomoStatusEl.textContent = "待机中";
    renderPomo();
  });
});

renderPomo();

// ============================
// 5. 自动保存草稿板
// ============================
const scratchpad = document.getElementById("scratchpad");
const noteCount = document.getElementById("note-count");
const copyNoteBtn = document.getElementById("copy-note-btn");
const clearNoteBtn = document.getElementById("clear-note-btn");

function updateNoteCount() {
  const len = scratchpad.value.replace(/\s/g, "").length;
  noteCount.textContent = `${len} 字`;
}

scratchpad.value = localStorage.getItem("mylab-scratchpad") || "";
updateNoteCount();

scratchpad.addEventListener("input", () => {
  localStorage.setItem("mylab-scratchpad", scratchpad.value);
  updateNoteCount();
});

copyNoteBtn.addEventListener("click", async () => {
  if (!scratchpad.value) {
    showToast("草稿板还是空的");
    return;
  }
  try {
    await navigator.clipboard.writeText(scratchpad.value);
    showToast("已复制到剪贴板");
  } catch (_) {
    scratchpad.select();
    document.execCommand("copy");
    showToast("已复制到剪贴板");
  }
});

clearNoteBtn.addEventListener("click", () => {
  scratchpad.value = "";
  localStorage.removeItem("mylab-scratchpad");
  updateNoteCount();
  showToast("草稿已清空");
});

// ============================
// 6. 随笔档案（在这里增改文章即可）
// ============================
const ARTICLES = [
  {
    title: "01 · 我的第一个个人网站地基搭起来了",
    date: "2026-12-13",
    tag: "建站日志",
    summary: "没花一分钱买服务器，先用纯网页把主页和三个自用小工具跑通。",
    paragraphs: [
      "今天正式开始搭建自己的个人空间。没有一上来就去买吃灰的云服务器，也没硬啃晦涩框架，先把最干净的纯静态网页跑起来再说。",
      "目前第一版已经装好了本地图片压缩器、专注番茄钟和自动保存草稿板，全在浏览器本地运行，不上传隐私文件，也没有烦人的弹窗广告。",
      "接下来打算先把这份代码推上 GitHub Pages，领一个免费的公网地址发给朋友试玩。"
    ]
  },
  {
    title: "02 · 下一步计划：把青春版网页屏幕共享塞进来",
    date: "2026-12-13",
    tag: "路线笔记",
    summary: "先做 1 对 1 P2P 直连练手，等真正用顺手再考虑独立域名和服务器备案。",
    paragraphs: [
      "看到群友在自己域名下挂了 WebRTC 屏幕共享工具，觉得很酷，但也弄明白了背后的真实成本：多人服务器直播特别吃带宽，而且需要备案和常驻后端。",
      "所以打算分阶段推进：第二阶段先只做 1 对 1 的网页选屏与邀请码直连，不花带宽钱就能跑通核心流程。",
      "等真把个人网站养成习惯、确定不会三分钟热度吃灰，再挑个好记的专属域名并趁学生优惠上轻量云服务器。"
    ]
  }
];

const articleListEl = document.getElementById("article-list");
const modalEl = document.getElementById("article-modal");
const modalBackdrop = document.getElementById("modal-backdrop");
const modalCloseBtn = document.getElementById("modal-close");
const modalMetaEl = document.getElementById("modal-meta");
const modalTitleEl = document.getElementById("modal-title");
const modalBodyEl = document.getElementById("modal-body");

function openArticle(article) {
  modalMetaEl.textContent = `${article.date} · ${article.tag}`;
  modalTitleEl.textContent = article.title;
  modalBodyEl.innerHTML = article.paragraphs.map((p) => `<p>${p}</p>`).join("");
  modalEl.classList.remove("hidden");
}

function closeModal() {
  modalEl.classList.add("hidden");
}

ARTICLES.forEach((article) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "article-item";
  btn.innerHTML = `
    <div>
      <div class="article-title">${article.title}</div>
      <p class="article-summary">${article.summary}</p>
    </div>
    <span class="article-date mono">${article.date}</span>
  `;
  btn.addEventListener("click", () => openArticle(article));
  articleListEl.appendChild(btn);
});

modalBackdrop.addEventListener("click", closeModal);
modalCloseBtn.addEventListener("click", closeModal);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});
