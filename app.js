(() => {
  "use strict";

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const prefersReducedMotion = () => reducedMotionQuery.matches;

  // ============================
  // 1. 主题切换（平滑表面过渡 + 太阳/月亮图标形变）
  // ============================
  const themeToggleBtn = document.getElementById("theme-toggle");
  const themeLabelEl = document.getElementById("theme-label");
  let themeTransitionTimer = null;

  function syncThemeUI(theme) {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);
    themeLabelEl.textContent = isDark ? "浅色" : "深色";
    themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    themeToggleBtn.setAttribute("aria-label", isDark ? "切换到浅色主题" : "切换到深色主题");
  }

  const initialTheme = document.documentElement.getAttribute("data-theme") || "light";
  syncThemeUI(initialTheme);

  themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";

    if (!prefersReducedMotion()) {
      document.documentElement.classList.add("theme-transitioning");
      clearTimeout(themeTransitionTimer);
      themeTransitionTimer = setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
      }, 280);
    }

    syncThemeUI(next);
    try {
      localStorage.setItem("elaistar-theme", next);
    } catch (_) {}
  });

  // ============================
  // 2. 顶部导航滑动胶囊指示器（等宽纯 GPU translate3d + 零重排测量）
  // ============================
  const navEl = document.getElementById("site-nav");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const trackedSections = navLinks
    .map((link) => document.getElementById(link.dataset.section))
    .filter(Boolean);

  let activeSectionId = navLinks[0] ? navLinks[0].dataset.section : "";
  let scrollLockUntil = 0;

  function setActiveNav(sectionId) {
    activeSectionId = sectionId;
    navLinks.forEach((link) => {
      const match = link.dataset.section === sectionId;
      link.classList.toggle("is-active", match);
      if (match && navEl) {
        navEl.style.setProperty("--nav-idx", link.dataset.index || "0");
      }
    });
  }

  navLinks.forEach((link) => {
    link.addEventListener("click", () => {
      scrollLockUntil = performance.now() + 650;
      setActiveNav(link.dataset.section);
    });
  });

  // 滚动联动：根据视口顶部基准线同步当前导航段落
  let scrollRafPending = false;
  function updateActiveSectionFromScroll() {
    scrollRafPending = false;
    if (performance.now() < scrollLockUntil) return;

    const anchorY = 140;
    let current = trackedSections[0] ? trackedSections[0].id : "";
    for (const sec of trackedSections) {
      const rect = sec.getBoundingClientRect();
      if (rect.top <= anchorY) {
        current = sec.id;
      }
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
      current = trackedSections[trackedSections.length - 1]?.id || current;
    }
    if (current && current !== activeSectionId) {
      setActiveNav(current);
    }
  }

  window.addEventListener(
    "scroll",
    () => {
      if (!scrollRafPending) {
        scrollRafPending = true;
        requestAnimationFrame(updateActiveSectionFromScroll);
      }
    },
    { passive: true }
  );

  setActiveNav(activeSectionId);

  // ============================
  // 通用零重排微动效触发器（Web Animations API，天然可打断）
  // ============================
  const activeWaapi = new WeakMap();
  function playMicroMotion(el, keyframes, options) {
    if (!el || prefersReducedMotion() || typeof el.animate !== "function") return;
    const prev = activeWaapi.get(el);
    if (prev) prev.cancel();
    const anim = el.animate(keyframes, options);
    activeWaapi.set(el, anim);
    anim.onfinish = () => {
      if (activeWaapi.get(el) === anim) activeWaapi.delete(el);
    };
  }

  // ============================
  // 3. 实时时钟 + 可打断 HUD Toast（支持撤销按钮）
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
  const toastTextEl = document.getElementById("toast-text");
  const toastActionBtn = document.getElementById("toast-action");
  let toastTimer = null;
  let toastActionHandler = null;

  function hideToast() {
    toastEl.setAttribute("data-state", "closed");
    toastActionHandler = null;
  }

  function showToast(message, options = {}) {
    const { actionLabel = "", onAction = null, duration = 2200 } = options;
    const alreadyOpen = toastEl.getAttribute("data-state") === "open";

    toastTextEl.textContent = message;
    toastActionHandler = onAction;

    if (actionLabel && onAction) {
      toastActionBtn.textContent = actionLabel;
      toastActionBtn.hidden = false;
    } else {
      toastActionBtn.hidden = true;
    }

    toastEl.setAttribute("data-state", "open");

    if (alreadyOpen) {
      playMicroMotion(
        toastEl,
        [
          { transform: "translate3d(-50%, 0, 0) scale(1)" },
          { transform: "translate3d(-50%, -2px, 0) scale(1.03)" },
          { transform: "translate3d(-50%, 0, 0) scale(1)" }
        ],
        { duration: 180, easing: "cubic-bezier(0.32, 1.18, 0.45, 1)" }
      );
    }

    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, duration);
  }

  toastActionBtn.addEventListener("click", () => {
    const fn = toastActionHandler;
    clearTimeout(toastTimer);
    hideToast();
    if (typeof fn === "function") fn();
  });

  function triggerShake(el) {
    playMicroMotion(
      el,
      [
        { transform: "translate3d(0, 0, 0)" },
        { transform: "translate3d(-5px, 0, 0)", offset: 0.2 },
        { transform: "translate3d(5px, 0, 0)", offset: 0.45 },
        { transform: "translate3d(-3px, 0, 0)", offset: 0.7 },
        { transform: "translate3d(2px, 0, 0)", offset: 0.88 },
        { transform: "translate3d(0, 0, 0)" }
      ],
      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }

  // ============================
  // 4. 本地图片压缩 / 转格式（跟手滑块 + 防竞态版本令牌）
  // ============================
  const dropzone = document.getElementById("dropzone");
  const dropzoneTitle = document.getElementById("dropzone-title");
  const dropzoneHint = document.getElementById("dropzone-hint");
  const imgInput = document.getElementById("img-input");
  const imgPreview = document.getElementById("img-preview");
  const imgFormat = document.getElementById("img-format");
  const imgQuality = document.getElementById("img-quality");
  const qualityValue = document.getElementById("quality-value");
  const imgMaxWidth = document.getElementById("img-max-width");
  const compressStats = document.getElementById("compress-stats");
  const downloadImgBtn = document.getElementById("download-img-btn");
  const downloadImgLabel = document.getElementById("download-img-label");
  const resetImgBtn = document.getElementById("reset-img-btn");

  let sourceFile = null;
  let sourceImage = null;
  let compressedBlob = null;
  let previewUrl = null;
  let compressJobId = 0;
  let compressDebounceTimer = null;
  let errorResetTimer = null;
  let downloadConfirmTimer = null;

  function syncSliderFill() {
    const min = Number(imgQuality.min);
    const max = Number(imgQuality.max);
    const val = Number(imgQuality.value);
    const pct = ((val - min) / (max - min)) * 100;
    imgQuality.style.setProperty("--slider-pct", `${pct}%`);
    qualityValue.textContent = `${val}%`;
  }
  syncSliderFill();

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function pulseStats() {
    playMicroMotion(
      compressStats,
      [
        { transform: "scale(0.994)" },
        { transform: "scale(1.005)", offset: 0.5 },
        { transform: "scale(1)" }
      ],
      { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }

  function runCompress() {
    if (!sourceImage || !sourceFile) return;

    const jobId = ++compressJobId;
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

    if (format === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(sourceImage, 0, 0, targetW, targetH);

    canvas.toBlob(
      (blob) => {
        // 如果拖动期间已有更新任务，丢弃过期结果防闪烁
        if (jobId !== compressJobId || !blob) return;

        compressedBlob = blob;
        const nextUrl = URL.createObjectURL(blob);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = nextUrl;

        imgPreview.src = nextUrl;
        dropzone.setAttribute("data-state", "ready");

        const savedPct = ((1 - blob.size / sourceFile.size) * 100).toFixed(1);
        const isSmaller = blob.size <= sourceFile.size;
        const badgeClass = isSmaller ? "is-good" : "is-warn";
        const badgeText = isSmaller
          ? `减小 ${savedPct}%`
          : `增大 ${Math.abs(savedPct)}%`;

        compressStats.innerHTML =
          `原图 <strong>${formatBytes(sourceFile.size)}</strong>，输出 <strong>${formatBytes(blob.size)}</strong>（${targetW} × ${targetH}）` +
          `<span class="stat-badge ${badgeClass}">${badgeText}</span>`;
        pulseStats();

        downloadImgBtn.disabled = false;
        resetImgBtn.disabled = false;
      },
      format,
      quality
    );
  }

  function scheduleCompress() {
    clearTimeout(compressDebounceTimer);
    compressDebounceTimer = setTimeout(runCompress, 70);
  }

  function showDropError(msg) {
    dropzone.setAttribute("data-state", sourceImage ? "ready" : "error");
    triggerShake(dropzone);
    showToast(msg);
    clearTimeout(errorResetTimer);
    if (!sourceImage) {
      errorResetTimer = setTimeout(() => {
        if (!sourceImage) dropzone.setAttribute("data-state", "idle");
      }, 900);
    }
  }

  function loadImageFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showDropError("只支持图片文件（PNG、JPG、WebP）");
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
      img.onerror = () => {
        sourceFile = null;
        showDropError("这张图片无法解码，请换一张试试");
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  imgInput.addEventListener("change", (e) => loadImageFile(e.target.files[0]));

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (!sourceImage) {
      dropzoneTitle.textContent = "松开鼠标即可本地压缩";
      dropzoneHint.textContent = "图片仅在当前浏览器处理";
    }
    dropzone.setAttribute("data-state", "dragover");
  });

  dropzone.addEventListener("dragleave", (e) => {
    if (dropzone.contains(e.relatedTarget)) return;
    dropzoneTitle.textContent = "点击选图，或直接拖到这里";
    dropzoneHint.textContent = "支持 PNG、JPG、WebP，全程离线转换";
    dropzone.setAttribute("data-state", sourceImage ? "ready" : "idle");
  });

  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzoneTitle.textContent = "点击选图，或直接拖到这里";
    dropzoneHint.textContent = "支持 PNG、JPG、WebP，全程离线转换";
    dropzone.setAttribute("data-state", sourceImage ? "ready" : "idle");
    loadImageFile(e.dataTransfer.files[0]);
  });

  // 滑块数字与填充零延迟跟手，实际 Canvas 压缩轻量节流防掉帧
  imgQuality.addEventListener("input", () => {
    syncSliderFill();
    if (sourceImage) scheduleCompress();
  });
  imgFormat.addEventListener("change", runCompress);
  imgMaxWidth.addEventListener("change", runCompress);

  downloadImgBtn.addEventListener("click", () => {
    if (!compressedBlob || !sourceFile || !previewUrl) return;
    const extMap = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
    const ext = extMap[imgFormat.value] || "img";
    const baseName = sourceFile.name.replace(/\.[^.]+$/, "");
    const link = document.createElement("a");
    link.href = previewUrl;
    link.download = `${baseName}_elaistar.${ext}`;
    link.click();

    downloadImgBtn.classList.add("is-confirmed");
    downloadImgLabel.textContent = "已开始下载";
    clearTimeout(downloadConfirmTimer);
    downloadConfirmTimer = setTimeout(() => {
      downloadImgBtn.classList.remove("is-confirmed");
      downloadImgLabel.textContent = "下载处理结果";
    }, 1400);
  });

  resetImgBtn.addEventListener("click", () => {
    compressJobId++;
    clearTimeout(compressDebounceTimer);
    sourceFile = null;
    sourceImage = null;
    compressedBlob = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    imgInput.value = "";
    imgPreview.removeAttribute("src");
    dropzone.setAttribute("data-state", "idle");
    compressStats.textContent = "选择图片后，这里会实时显示压缩前后的体积变化。";
    downloadImgBtn.disabled = true;
    resetImgBtn.disabled = true;
    showToast("已清空当前图片");
  });

  // ============================
  // 5. 专注番茄钟（Apple 分段滑动 + GPU scaleX 进度）
  // ============================
  const pomoTimeEl = document.getElementById("pomo-time");
  const pomoProgressEl = document.getElementById("pomo-progress");
  const pomoStatusPill = document.getElementById("pomo-status-pill");
  const pomoStatusEl = document.getElementById("pomo-status");
  const pomoToggleBtn = document.getElementById("pomo-toggle");
  const pomoToggleLabel = document.getElementById("pomo-toggle-label");
  const pomoResetBtn = document.getElementById("pomo-reset");
  const pomoSegmented = document.getElementById("pomo-segmented");
  const segButtons = Array.from(document.querySelectorAll(".seg-btn"));

  let totalSeconds = 25 * 60;
  let remainingSeconds = totalSeconds;
  let pomoTimer = null;

  function setPomoState(state, label) {
    pomoStatusPill.setAttribute("data-state", state);
    pomoStatusEl.textContent = label;
  }

  function animateDigitSwap() {
    playMicroMotion(
      pomoTimeEl,
      [
        { opacity: 0.45, transform: "translate3d(0, 5px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" }
      ],
      { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }

  function renderPomo() {
    const m = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
    const s = String(remainingSeconds % 60).padStart(2, "0");
    pomoTimeEl.textContent = `${m}:${s}`;
    const ratio = totalSeconds > 0 ? Math.max(0, Math.min(1, remainingSeconds / totalSeconds)) : 0;
    pomoProgressEl.style.setProperty("--progress", ratio.toFixed(4));
  }

  function playGentleChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch (_) {}
  }

  function stopPomo() {
    clearInterval(pomoTimer);
    pomoTimer = null;
    pomoToggleBtn.setAttribute("data-running", "false");
    pomoToggleLabel.textContent = "开始计时";
  }

  pomoToggleBtn.addEventListener("click", () => {
    if (pomoTimer) {
      stopPomo();
      setPomoState("paused", "已暂停");
      return;
    }
    if (remainingSeconds <= 0) remainingSeconds = totalSeconds;
    setPomoState("running", "专注中");
    pomoToggleBtn.setAttribute("data-running", "true");
    pomoToggleLabel.textContent = "暂停";
    pomoTimer = setInterval(() => {
      remainingSeconds -= 1;
      renderPomo();
      if (remainingSeconds <= 0) {
        stopPomo();
        setPomoState("done", "本轮完成");
        playGentleChime();
        showToast("计时结束，起来活动一下肩颈", { duration: 3200 });
      }
    }, 1000);
  });

  pomoResetBtn.addEventListener("click", () => {
    stopPomo();
    remainingSeconds = totalSeconds;
    setPomoState("idle", "待机中");
    renderPomo();
    animateDigitSwap();
  });

  segButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.index);
      const mins = Number(btn.dataset.minutes);
      pomoSegmented.style.setProperty("--seg-idx", String(idx));
      segButtons.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      stopPomo();
      totalSeconds = mins * 60;
      remainingSeconds = totalSeconds;
      setPomoState("idle", "待机中");
      renderPomo();
      animateDigitSwap();
    });
  });

  renderPomo();

  // ============================
  // 6. 自动保存草稿板（保存态呼吸 + 复制对勾 + 误清撤销）
  // ============================
  const scratchpad = document.getElementById("scratchpad");
  const noteCount = document.getElementById("note-count");
  const noteSaveState = document.getElementById("note-save-state");
  const noteSaveLabel = document.getElementById("note-save-label");
  const copyNoteBtn = document.getElementById("copy-note-btn");
  const copyNoteLabel = document.getElementById("copy-note-label");
  const clearNoteBtn = document.getElementById("clear-note-btn");

  let saveIndicatorTimer = null;
  let copyConfirmTimer = null;

  function updateNoteCount() {
    const len = scratchpad.value.replace(/\s/g, "").length;
    noteCount.textContent = `${len} 字`;
  }

  try {
    scratchpad.value = localStorage.getItem("elaistar-scratchpad") || "";
  } catch (_) {}
  updateNoteCount();

  scratchpad.addEventListener("input", () => {
    updateNoteCount();
    noteSaveState.setAttribute("data-state", "saving");
    noteSaveLabel.textContent = "保存中";
    try {
      localStorage.setItem("elaistar-scratchpad", scratchpad.value);
    } catch (_) {}

    clearTimeout(saveIndicatorTimer);
    saveIndicatorTimer = setTimeout(() => {
      noteSaveState.setAttribute("data-state", "saved");
      noteSaveLabel.textContent = "已存本地";
    }, 320);
  });

  copyNoteBtn.addEventListener("click", async () => {
    if (!scratchpad.value) {
      triggerShake(copyNoteBtn);
      showToast("草稿板里还没有内容");
      return;
    }

    try {
      await navigator.clipboard.writeText(scratchpad.value);
    } catch (_) {
      scratchpad.select();
      document.execCommand("copy");
    }

    copyNoteBtn.classList.add("is-confirmed");
    copyNoteLabel.textContent = "已复制";
    clearTimeout(copyConfirmTimer);
    copyConfirmTimer = setTimeout(() => {
      copyNoteBtn.classList.remove("is-confirmed");
      copyNoteLabel.textContent = "复制内容";
    }, 1400);
  });

  clearNoteBtn.addEventListener("click", () => {
    if (!scratchpad.value) {
      triggerShake(clearNoteBtn);
      showToast("草稿板已经是空的");
      return;
    }

    const backup = scratchpad.value;
    scratchpad.value = "";
    try {
      localStorage.removeItem("elaistar-scratchpad");
    } catch (_) {}
    updateNoteCount();

    showToast("草稿已清空", {
      actionLabel: "撤销",
      duration: 4200,
      onAction: () => {
        scratchpad.value = backup;
        try {
          localStorage.setItem("elaistar-scratchpad", backup);
        } catch (_) {}
        updateNoteCount();
        showToast("已恢复刚才的草稿");
      }
    });
  });

  // ============================
  // 7. 下一阶段屏幕共享拆解手风琴（Grid 0fr <-> 1fr）
  // ============================
  const webrtcCard = document.getElementById("webrtc-card");
  const blueprintToggle = document.getElementById("blueprint-toggle");
  const blueprintToggleLabel = document.getElementById("blueprint-toggle-label");
  const blueprintPanel = document.getElementById("blueprint-panel");

  blueprintToggle.addEventListener("click", () => {
    const expanded = webrtcCard.getAttribute("data-expanded") === "true";
    const next = !expanded;
    webrtcCard.setAttribute("data-expanded", String(next));
    blueprintToggle.setAttribute("aria-expanded", String(next));
    blueprintPanel.setAttribute("aria-hidden", String(!next));
    blueprintToggleLabel.textContent = next ? "收起拆解" : "查看拆解";
  });

  // ============================
  // 8. 随笔档案 + 可打断阅读弹窗（滚动条补偿防页面抖动）
  // ============================
  const ARTICLES = [
    {
      title: "Elaistar 个人空间从零落地记录",
      date: "2026-12-13",
      tag: "建站日志",
      summary: "先不买吃灰服务器，用纯静态页面把自用工具与交互细节打磨到位。",
      paragraphs: [
        "这是 Elaistar 个人空间的第一版。比起一上来就买云服务器和折腾复杂框架，先把真正用得上的东西跑起来更重要。",
        "目前页面内置了本地图片压缩、专注番茄钟和自动存本地的草稿板，全部在浏览器里就地完成，不依赖外部账号，也没有多余广告。",
        "交互上统一了一套克制的物理节奏：状态切换交代清楚来源与去向，所有高频控件都支持随时打断，并在系统开启「减少动态效果」时自动收敛。"
      ]
    },
    {
      title: "为什么把网页屏幕共享放进第二阶段",
      date: "2026-12-13",
      tag: "路线思考",
      summary: "分清 1 对 1 点对点直连和多人服务器直播的真实成本，按需演进不走弯路。",
      paragraphs: [
        "浏览器原生就带了录屏和 WebRTC 通信能力，但真要支撑多人同看，难点不在页面，而在持续消耗带宽的服务器转发和跨网穿透。",
        "所以这里选择拆步来做：第二阶段先上线只用邀请码的 1 对 1 青春版屏幕共享，验证清楚握手与延迟监控；等以后确实有高频多人场景，再考虑学生服务器与备案。"
      ]
    }
  ];

  const articleListEl = document.getElementById("article-list");
  const modalEl = document.getElementById("article-modal");
  const modalPanel = document.getElementById("modal-panel");
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalCloseBtn = document.getElementById("modal-close");
  const modalMetaEl = document.getElementById("modal-meta");
  const modalTitleEl = document.getElementById("modal-title");
  const modalBodyEl = document.getElementById("modal-body");

  let lastTriggerEl = null;
  let scrollUnlockTimer = null;

  function lockBodyScroll() {
    clearTimeout(scrollUnlockTimer);
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }

  function unlockBodyScroll() {
    clearTimeout(scrollUnlockTimer);
    const delay = prefersReducedMotion() ? 0 : 190;
    scrollUnlockTimer = setTimeout(() => {
      if (modalEl.getAttribute("data-state") === "closed") {
        document.body.style.overflow = "";
        document.body.style.paddingRight = "";
      }
    }, delay);
  }

  function openArticle(article, triggerEl) {
    lastTriggerEl = triggerEl;
    modalMetaEl.textContent = `${article.date} / ${article.tag}`;
    modalTitleEl.textContent = article.title;
    modalBodyEl.innerHTML = article.paragraphs.map((p) => `<p>${p}</p>`).join("");

    lockBodyScroll();
    modalEl.setAttribute("data-state", "open");
    modalEl.setAttribute("aria-hidden", "false");
    modalPanel.focus({ preventScroll: true });
  }

  function closeModal() {
    if (modalEl.getAttribute("data-state") !== "open") return;
    modalEl.setAttribute("data-state", "closed");
    modalEl.setAttribute("aria-hidden", "true");
    unlockBodyScroll();
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      lastTriggerEl.focus({ preventScroll: true });
    }
  }

  const chevronSvg = `<svg class="article-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>`;

  ARTICLES.forEach((article) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "article-item";
    btn.innerHTML = `
      <div>
        <div class="article-title">${article.title}</div>
        <p class="article-summary">${article.summary}</p>
      </div>
      <div class="article-right">
        <span class="article-date mono">${article.date}</span>
        ${chevronSvg}
      </div>
    `;
    btn.addEventListener("click", () => openArticle(article, btn));
    articleListEl.appendChild(btn);
  });

  modalBackdrop.addEventListener("click", closeModal);
  modalCloseBtn.addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  // ============================
  // 9. 页脚回到顶部
  // ============================
  const backToTopBtn = document.getElementById("back-to-top");
  backToTopBtn.addEventListener("click", () => {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth"
    });
  });
})();
