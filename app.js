(() => {
  "use strict";

  // 统一动效常量来源（与 style.css tokens 严格一致）
  const MOTION = {
    fast: 180,
    base: 260,
    shake: 280,
    easeOut: "cubic-bezier(0.22, 1, 0.36, 1)",
    easeSpring: "cubic-bezier(0.32, 1.18, 0.45, 1)",
    easeExit: "cubic-bezier(0.4, 0, 1, 1)"
  };

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const prefersReducedMotion = () => reducedMotionQuery.matches;

  // 统一追踪活动中的 WAAPI 动画：支持随时打断，并在系统开启减动效时立即中止
  const activeWaapiByEl = new WeakMap();
  const runningWaapi = new Set();

  function playMicroMotion(el, keyframes, options) {
    if (!el || prefersReducedMotion() || typeof el.animate !== "function") return null;
    const prev = activeWaapiByEl.get(el);
    if (prev) {
      runningWaapi.delete(prev);
      prev.cancel();
    }
    const anim = el.animate(keyframes, options);
    activeWaapiByEl.set(el, anim);
    runningWaapi.add(anim);
    const cleanup = () => {
      runningWaapi.delete(anim);
      if (activeWaapiByEl.get(el) === anim) activeWaapiByEl.delete(el);
    };
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
    return anim;
  }

  function cancelAllMicroMotions() {
    runningWaapi.forEach((anim) => anim.cancel());
    runningWaapi.clear();
  }

  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", (e) => {
      if (e.matches) cancelAllMicroMotions();
    });
  }

  // 首屏轻量编排入场：仅当页面停在顶部且未开启减动效时运行，一旦发生滚动立刻中止并归位，杜绝元素冻隐
  const revealAnims = [];
  if (window.scrollY === 0 && !prefersReducedMotion()) {
    const revealEls = Array.from(document.querySelectorAll(".reveal-item"));
    revealEls.forEach((el) => {
      const stagger = Number(el.style.getPropertyValue("--stagger")) || 0;
      const anim = playMicroMotion(
        el,
        [
          { opacity: 0.01, transform: "translate3d(0, 10px, 0)" },
          { opacity: 1, transform: "translate3d(0, 0, 0)" }
        ],
        {
          duration: MOTION.base,
          delay: stagger * 34,
          easing: MOTION.easeOut,
          fill: "backwards"
        }
      );
      if (anim) revealAnims.push(anim);
    });
    if (revealAnims.length > 0) {
      window.addEventListener(
        "scroll",
        () => {
          while (revealAnims.length > 0) {
            revealAnims.pop().cancel();
          }
        },
        { once: true, passive: true }
      );
    }
  }

  // 安全本地存储读写（绝不吞异常谎报成功）
  function readStorage(key) {
    try {
      return { ok: true, value: localStorage.getItem(key) };
    } catch (_) {
      return { ok: false, value: null };
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  }

  function removeStorage(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  // ============================
  // 1. 主题切换（不覆写控件 transform 动画）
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
      }, MOTION.base + 20);
    }

    syncThemeUI(next);
    writeStorage("elaistar-theme", next);
  });

  // ============================
  // 2. 顶部导航滑动胶囊（打断即解锁 + aria-current 同步）
  // ============================
  const navEl = document.getElementById("site-nav");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));
  const trackedSections = navLinks
    .map((link) => document.getElementById(link.dataset.section))
    .filter(Boolean);

  let activeSectionId = navLinks[0] ? navLinks[0].dataset.section : "";
  let pinnedNavSection = null;
  let pinnedSettling = false;
  let pinnedStartY = 0;
  let pinnedTargetY = 0;
  let pinnedFurthestY = 0;
  let pinnedScrollY = 0;
  let settleTimer = null;
  let scrollRafPending = false;

  function setActiveNav(sectionId) {
    activeSectionId = sectionId;
    navLinks.forEach((link) => {
      const match = link.dataset.section === sectionId;
      link.classList.toggle("is-active", match);
      if (match) {
        link.setAttribute("aria-current", "location");
        if (navEl) navEl.style.setProperty("--nav-idx", link.dataset.index || "0");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function computeTargetScrollY(sectionId) {
    const targetEl = document.getElementById(sectionId);
    if (!targetEl) return 0;
    const rawMargin = parseFloat(getComputedStyle(targetEl).scrollMarginTop);
    const offset = Number.isFinite(rawMargin) && rawMargin > 0 ? rawMargin : 88;
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const desired = window.scrollY + targetEl.getBoundingClientRect().top - offset;
    return Math.max(0, Math.min(maxScroll, Math.round(desired)));
  }

  function markPinnedSettled() {
    clearTimeout(settleTimer);
    if (!pinnedNavSection) return;
    pinnedSettling = false;
    // 只有真正停靠在目标位置附近才保留固定态；中途停在别处（如手动拖拽停在另一段落）立即释放并校准
    if (Math.abs(window.scrollY - pinnedTargetY) <= 24) {
      pinnedScrollY = window.scrollY;
    } else {
      pinnedNavSection = null;
      requestAnimationFrame(() => updateActiveSectionFromScroll(true));
    }
  }

  function clearPinnedNavAndCalibrate() {
    clearTimeout(settleTimer);
    pinnedNavSection = null;
    pinnedSettling = false;
    requestAnimationFrame(() => updateActiveSectionFromScroll(true));
  }

  function pinNavForProgrammaticScroll(sectionId, targetY) {
    pinnedNavSection = sectionId;
    pinnedStartY = window.scrollY;
    pinnedTargetY = targetY;
    pinnedFurthestY = pinnedStartY;
    pinnedScrollY = pinnedStartY;
    pinnedSettling = Math.abs(pinnedTargetY - pinnedStartY) > 8;
    setActiveNav(sectionId);
    clearTimeout(settleTimer);
    if (pinnedSettling) {
      // 安全上限防无 scrollend 的旧浏览器永久卡死，正常情况下由抵达目标或 scrollend 立即结束
      settleTimer = setTimeout(markPinnedSettled, 2500);
    }
  }

  function checkProgrammaticScrollProgress() {
    if (!pinnedNavSection) return false;
    const y = window.scrollY;

    if (!pinnedSettling) {
      if (Math.abs(y - pinnedScrollY) <= 24) return true;
      pinnedNavSection = null;
      return false;
    }

    const low = Math.min(pinnedStartY, pinnedTargetY) - 24;
    const high = Math.max(pinnedStartY, pinnedTargetY) + 24;
    // 用户拖滚动条越出点击目标区间，或在中途明显反向拖动 -> 立刻解除点击固定
    if (y < low || y > high) {
      clearTimeout(settleTimer);
      pinnedNavSection = null;
      pinnedSettling = false;
      return false;
    }

    if (pinnedTargetY >= pinnedStartY) {
      if (y > pinnedFurthestY) pinnedFurthestY = y;
      if (pinnedFurthestY - y > 24) {
        clearTimeout(settleTimer);
        pinnedNavSection = null;
        pinnedSettling = false;
        return false;
      }
    } else {
      if (y < pinnedFurthestY) pinnedFurthestY = y;
      if (y - pinnedFurthestY > 24) {
        clearTimeout(settleTimer);
        pinnedNavSection = null;
        pinnedSettling = false;
        return false;
      }
    }

    if (Math.abs(y - pinnedTargetY) <= 8) {
      markPinnedSettled();
    }
    return true;
  }

  function updateActiveSectionFromScroll(force = false) {
    scrollRafPending = false;

    if (!force && checkProgrammaticScrollProgress()) {
      return;
    }

    const headerHeight = document.getElementById("site-header")?.getBoundingClientRect().height || 64;
    const anchorY = Math.max(headerHeight + 96, Math.round(window.innerHeight * 0.3));
    let current = trackedSections[0] ? trackedSections[0].id : "";

    for (const sec of trackedSections) {
      const rect = sec.getBoundingClientRect();
      if (rect.top <= anchorY) {
        current = sec.id;
      }
    }

    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 16) {
      const lastSec = trackedSections[trackedSections.length - 1];
      if (lastSec && lastSec.getBoundingClientRect().top <= window.innerHeight * 0.65) {
        current = lastSec.id;
      }
    }

    if (current && current !== activeSectionId) {
      setActiveNav(current);
    }
  }

  navLinks.forEach((link) => {
    link.addEventListener("click", (e) => {
      // 修饰键 / 非主按键（如 Ctrl/Cmd 新标签打开）交还浏览器默认行为
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const sectionId = link.dataset.section;
      const targetY = computeTargetScrollY(sectionId);
      e.preventDefault();
      pinNavForProgrammaticScroll(sectionId, targetY);
      try {
        const nextHash = `#${sectionId}`;
        if (window.location.hash !== nextHash) {
          history.pushState(null, "", nextHash);
        }
      } catch (_) {}
      window.scrollTo({
        top: targetY,
        behavior: prefersReducedMotion() ? "auto" : "smooth"
      });
    });
  });

  function syncFromHash() {
    const id = window.location.hash.replace(/^#/, "");
    if (!id) {
      clearPinnedNavAndCalibrate();
      return;
    }
    if (!trackedSections.some((sec) => sec.id === id)) return;
    const targetY = computeTargetScrollY(id);
    pinNavForProgrammaticScroll(id, targetY);
    window.scrollTo({
      top: targetY,
      behavior: prefersReducedMotion() ? "auto" : "smooth"
    });
  }
  window.addEventListener("popstate", syncFromHash);
  window.addEventListener("hashchange", syncFromHash);

  // 用户手动滚轮、触摸或按键立刻解除点击固定态并跟手校准
  window.addEventListener("wheel", clearPinnedNavAndCalibrate, { passive: true });
  window.addEventListener("touchstart", clearPinnedNavAndCalibrate, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) {
      clearPinnedNavAndCalibrate();
    }
  });
  window.addEventListener("scrollend", () => {
    if (pinnedSettling) markPinnedSettled();
  }, { passive: true });
  window.addEventListener("resize", clearPinnedNavAndCalibrate, { passive: true });

  window.addEventListener(
    "scroll",
    () => {
      if (pinnedSettling) {
        checkProgrammaticScrollProgress();
      }
      if (!scrollRafPending) {
        scrollRafPending = true;
        requestAnimationFrame(() => updateActiveSectionFromScroll(false));
      }
    },
    { passive: true }
  );

  requestAnimationFrame(() => updateActiveSectionFromScroll(true));

  // ============================
  // 3. 实时时钟 + 可打断 HUD Toast（支持模式标记防误撤）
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
  let toastTag = "";

  function hideToast(expectedTag = "") {
    if (expectedTag && toastTag !== expectedTag) return;
    clearTimeout(toastTimer);
    toastEl.setAttribute("data-state", "closed");
    toastActionHandler = null;
    toastTag = "";
    toastActionBtn.hidden = true;
  }

  function showToast(message, options = {}) {
    const { actionLabel = "", onAction = null, duration = 2200, tag = "" } = options;
    const alreadyOpen = toastEl.getAttribute("data-state") === "open";

    toastTextEl.textContent = message;
    toastActionHandler = onAction;
    toastTag = tag;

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
        { duration: MOTION.fast, easing: MOTION.easeSpring }
      );
    }

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hideToast(), duration);
  }

  toastActionBtn.addEventListener("click", () => {
    const fn = toastActionHandler;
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
      { duration: MOTION.shake, easing: MOTION.easeOut }
    );
  }

  // ============================
  // 4. 本地图片压缩 / 转格式（全链路版本快照 + 原子结果提交 + PNG 禁用滑杆）
  // ============================
  const dropzone = document.getElementById("dropzone");
  const dropzoneTitle = document.getElementById("dropzone-title");
  const dropzoneHint = document.getElementById("dropzone-hint");
  const imgInput = document.getElementById("img-input");
  const imgPreview = document.getElementById("img-preview");
  const imgFormat = document.getElementById("img-format");
  const qualityField = document.getElementById("quality-field");
  const imgQuality = document.getElementById("img-quality");
  const qualityValue = document.getElementById("quality-value");
  const imgMaxWidth = document.getElementById("img-max-width");
  const compressStats = document.getElementById("compress-stats");
  const downloadImgBtn = document.getElementById("download-img-btn");
  const downloadImgLabel = document.getElementById("download-img-label");
  const resetImgBtn = document.getElementById("reset-img-btn");

  let activeAsset = null;   // { version, image, name, size }
  let readyResult = null;   // { url, blob, name, format, width, height, sourceSize }
  let assetVersion = 0;
  let encodeVersion = 0;
  let activeReader = null;
  let compressDebounceTimer = null;
  let errorResetTimer = null;
  let downloadConfirmTimer = null;

  function syncQualityControl() {
    const isPng = imgFormat.value === "image/png";
    imgQuality.disabled = isPng;
    qualityField.classList.toggle("is-disabled", isPng);

    const min = Number(imgQuality.min);
    const max = Number(imgQuality.max);
    const val = Number(imgQuality.value);
    const pct = ((val - min) / (max - min)) * 100;
    imgQuality.style.setProperty("--slider-pct", `${pct}%`);
    qualityValue.textContent = isPng ? "无损（PNG 固定）" : `${val}%`;
  }
  syncQualityControl();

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
      { duration: MOTION.fast, easing: MOTION.easeOut }
    );
  }

  function revokeReadyResult() {
    if (readyResult && readyResult.url) {
      URL.revokeObjectURL(readyResult.url);
    }
    readyResult = null;
  }

  function markCompressorBusy(message) {
    dropzone.setAttribute("data-busy", "true");
    downloadImgBtn.disabled = true;
    downloadImgBtn.classList.remove("is-confirmed");
    downloadImgLabel.textContent = "下载处理结果";
    clearTimeout(downloadConfirmTimer);
    compressStats.textContent = message;
  }

  function showDropError(msg) {
    dropzone.setAttribute("data-busy", "false");
    dropzone.setAttribute("data-state", activeAsset && readyResult ? "ready" : "error");
    triggerShake(dropzone);
    showToast(msg);
    clearTimeout(errorResetTimer);
    if (!activeAsset) {
      errorResetTimer = setTimeout(() => {
        if (!activeAsset) dropzone.setAttribute("data-state", "idle");
      }, 900);
    }
  }

  function runCompressForSnapshot(assetSnap) {
    if (!assetSnap || assetSnap.version !== assetVersion) return;

    const currentEncodeVersion = ++encodeVersion;
    const format = imgFormat.value;
    const quality = Number(imgQuality.value) / 100;
    const maxWidth = Number(imgMaxWidth.value);

    markCompressorBusy("正在本地处理图片...");

    let targetW = assetSnap.image.naturalWidth;
    let targetH = assetSnap.image.naturalHeight;
    if (maxWidth > 0 && targetW > maxWidth) {
      targetH = Math.max(1, Math.round((targetH * maxWidth) / targetW));
      targetW = maxWidth;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      if (currentEncodeVersion === encodeVersion) {
        dropzone.setAttribute("data-busy", "false");
        compressStats.textContent = "浏览器画布初始化失败，请重试或缩小图片尺寸。";
        showDropError("当前图片尺寸过大或画布不可用");
      }
      return;
    }

    if (format === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(assetSnap.image, 0, 0, targetW, targetH);

    canvas.toBlob(
      (blob) => {
        // 严格校验资产版本与编码版本，任何过期回调直接丢弃
        if (assetSnap.version !== assetVersion || currentEncodeVersion !== encodeVersion) {
          return;
        }

        dropzone.setAttribute("data-busy", "false");

        if (!blob) {
          compressStats.textContent = "图片编码失败，请尝试切换格式或降低尺寸。";
          showDropError("当前浏览器无法输出所选格式");
          return;
        }

        const nextUrl = URL.createObjectURL(blob);
        revokeReadyResult();
        readyResult = {
          url: nextUrl,
          blob,
          name: assetSnap.name,
          format: blob.type || format,
          width: targetW,
          height: targetH,
          sourceSize: assetSnap.size
        };

        imgPreview.src = nextUrl;
        dropzone.setAttribute("data-state", "ready");

        const savedPct = assetSnap.size > 0 ? ((1 - blob.size / assetSnap.size) * 100).toFixed(1) : "0.0";
        const isSmaller = blob.size <= assetSnap.size;
        const badgeClass = isSmaller ? "is-good" : "is-warn";
        const badgeText = isSmaller ? `减小 ${savedPct}%` : `增大 ${Math.abs(savedPct)}%`;

        compressStats.innerHTML =
          `原图 <strong>${formatBytes(assetSnap.size)}</strong>，输出 <strong>${formatBytes(blob.size)}</strong>（${targetW} × ${targetH}）` +
          `<span class="stat-badge ${badgeClass}">${badgeText}</span>`;
        pulseStats();

        downloadImgBtn.disabled = false;
        resetImgBtn.disabled = false;
      },
      format,
      format === "image/png" ? undefined : quality
    );
  }

  function invalidateAndScheduleCompress(delayMs) {
    if (!activeAsset) return;
    encodeVersion++;
    clearTimeout(compressDebounceTimer);
    revokeReadyResult();
    markCompressorBusy("参数已更新，正在重新处理...");
    const snap = activeAsset;
    if (delayMs <= 0) {
      runCompressForSnapshot(snap);
    } else {
      compressDebounceTimer = setTimeout(() => runCompressForSnapshot(snap), delayMs);
    }
  }

  function loadImageFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showDropError("只支持图片文件（PNG、JPG、WebP）");
      return;
    }

    if (activeReader) {
      try {
        activeReader.abort();
      } catch (_) {}
      activeReader = null;
    }

    clearTimeout(compressDebounceTimer);
    const currentAssetVersion = ++assetVersion;
    encodeVersion++;
    activeAsset = null;
    revokeReadyResult();
    imgPreview.removeAttribute("src");
    resetImgBtn.disabled = false;
    markCompressorBusy("正在读取并解码图片...");

    const fileName = file.name || "image";
    const fileSize = file.size;

    const reader = new FileReader();
    activeReader = reader;

    reader.onload = (e) => {
      if (currentAssetVersion !== assetVersion) return;
      activeReader = null;

      const img = new Image();
      img.onload = () => {
        if (currentAssetVersion !== assetVersion) return;
        activeAsset = {
          version: currentAssetVersion,
          image: img,
          name: fileName,
          size: fileSize
        };
        runCompressForSnapshot(activeAsset);
      };
      img.onerror = () => {
        if (currentAssetVersion !== assetVersion) return;
        activeAsset = null;
        resetImgBtn.disabled = true;
        compressStats.textContent = "图片解码失败，请换一张有效的图片文件。";
        showDropError("这张图片无法解码，请换一张试试");
      };
      img.src = e.target.result;
    };

    reader.onerror = () => {
      if (currentAssetVersion !== assetVersion) return;
      activeReader = null;
      activeAsset = null;
      resetImgBtn.disabled = true;
      compressStats.textContent = "读取本地文件失败，请重试。";
      showDropError("文件读取失败，请重新选择");
    };

    reader.readAsDataURL(file);
  }

  imgInput.addEventListener("change", (e) => loadImageFile(e.target.files[0]));

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (!activeAsset) {
      dropzoneTitle.textContent = "松开鼠标即可本地压缩";
      dropzoneHint.textContent = "图片仅在当前浏览器处理";
    }
    dropzone.setAttribute("data-state", "dragover");
  });

  dropzone.addEventListener("dragleave", (e) => {
    if (dropzone.contains(e.relatedTarget)) return;
    dropzoneTitle.textContent = "点击选图，或直接拖到这里";
    dropzoneHint.textContent = "支持 PNG、JPG、WebP，全程离线转换";
    dropzone.setAttribute("data-state", activeAsset && readyResult ? "ready" : "idle");
  });

  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzoneTitle.textContent = "点击选图，或直接拖到这里";
    dropzoneHint.textContent = "支持 PNG、JPG、WebP，全程离线转换";
    dropzone.setAttribute("data-state", activeAsset && readyResult ? "ready" : "idle");
    loadImageFile(e.dataTransfer.files[0]);
  });

  imgQuality.addEventListener("input", () => {
    syncQualityControl();
    if (activeAsset && imgFormat.value !== "image/png") {
      invalidateAndScheduleCompress(70);
    }
  });

  imgFormat.addEventListener("change", () => {
    syncQualityControl();
    if (activeAsset) invalidateAndScheduleCompress(0);
  });

  imgMaxWidth.addEventListener("change", () => {
    if (activeAsset) invalidateAndScheduleCompress(0);
  });

  downloadImgBtn.addEventListener("click", () => {
    if (!readyResult) return;
    const extMap = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
    const ext = extMap[readyResult.format] || "img";
    const baseName = readyResult.name.replace(/\.[^.]+$/, "");
    const link = document.createElement("a");
    link.href = readyResult.url;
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
    assetVersion++;
    encodeVersion++;
    clearTimeout(compressDebounceTimer);
    clearTimeout(downloadConfirmTimer);
    if (activeReader) {
      try {
        activeReader.abort();
      } catch (_) {}
      activeReader = null;
    }
    activeAsset = null;
    revokeReadyResult();
    imgInput.value = "";
    imgPreview.removeAttribute("src");
    dropzone.setAttribute("data-busy", "false");
    dropzone.setAttribute("data-state", "idle");
    compressStats.textContent = "选择图片后，这里会实时显示压缩前后的体积变化。";
    downloadImgBtn.disabled = true;
    downloadImgBtn.classList.remove("is-confirmed");
    downloadImgLabel.textContent = "下载处理结果";
    resetImgBtn.disabled = true;
    showToast("已清空当前图片");
  });

  // ============================
  // 5. 专注番茄钟（时间戳截止计费 + 可复用 AudioContext）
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

  let totalMs = 25 * 60 * 1000;
  let remainingMs = totalMs;
  let endTimeMs = null;
  let pomoTimer = null;
  let pomoCompleted = false;
  let sharedAudioCtx = null;

  function setPomoState(state, label) {
    pomoStatusPill.setAttribute("data-state", state);
    pomoStatusEl.textContent = label;
  }

  function animateDigitSwap() {
    if (prefersReducedMotion() || typeof pomoTimeEl.animate !== "function") return;
    const isMidFlight = Boolean(activeWaapiByEl.get(pomoTimeEl));
    const cs = isMidFlight ? getComputedStyle(pomoTimeEl) : null;
    const startOpacity = cs ? Number(cs.opacity) || 0.85 : 0.72;
    const startTransform = cs && cs.transform !== "none" ? cs.transform : "translate3d(0, 4px, 0)";
    playMicroMotion(
      pomoTimeEl,
      [
        { opacity: startOpacity, transform: startTransform },
        { opacity: 1, transform: "translate3d(0, 0, 0)" }
      ],
      { duration: MOTION.fast, easing: MOTION.easeOut }
    );
  }

  function renderPomo() {
    const clampedMs = Math.max(0, remainingMs);
    const displaySec = Math.ceil(clampedMs / 1000);
    const m = String(Math.floor(displaySec / 60)).padStart(2, "0");
    const s = String(displaySec % 60).padStart(2, "0");
    pomoTimeEl.textContent = `${m}:${s}`;
    const ratio = totalMs > 0 ? Math.max(0, Math.min(1, clampedMs / totalMs)) : 0;
    pomoProgressEl.style.setProperty("--progress", ratio.toFixed(4));
  }

  function ensureAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
        sharedAudioCtx = new AudioCtx();
      }
      if (sharedAudioCtx.state === "suspended") {
        sharedAudioCtx.resume().catch(() => {});
      }
      return sharedAudioCtx;
    } catch (_) {
      return null;
    }
  }

  function playGentleChime() {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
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
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch (_) {}
  }

  function stopPomoLoop() {
    clearInterval(pomoTimer);
    pomoTimer = null;
    endTimeMs = null;
    pomoToggleBtn.setAttribute("data-running", "false");
    pomoToggleLabel.textContent = "开始计时";
  }

  function completePomo() {
    if (pomoCompleted) return;
    pomoCompleted = true;
    remainingMs = 0;
    stopPomoLoop();
    renderPomo();
    setPomoState("done", "本轮完成");
    playGentleChime();
    showToast("计时结束，起来活动一下肩颈", { duration: 3200 });
  }

  function tickPomo() {
    if (endTimeMs === null) return;
    remainingMs = Math.max(0, endTimeMs - performance.now());
    if (remainingMs <= 0) {
      completePomo();
      return;
    }
    renderPomo();
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && endTimeMs !== null) {
      tickPomo();
    }
  });

  pomoToggleBtn.addEventListener("click", () => {
    if (endTimeMs !== null) {
      remainingMs = Math.max(0, endTimeMs - performance.now());
      if (remainingMs <= 0) {
        completePomo();
        return;
      }
      stopPomoLoop();
      renderPomo();
      setPomoState("paused", "已暂停");
      return;
    }

    ensureAudioContext();
    if (remainingMs <= 0) {
      remainingMs = totalMs;
      animateDigitSwap();
    }
    pomoCompleted = false;
    endTimeMs = performance.now() + remainingMs;
    renderPomo();
    setPomoState("running", "专注中");
    pomoToggleBtn.setAttribute("data-running", "true");
    pomoToggleLabel.textContent = "暂停";
    pomoTimer = setInterval(tickPomo, 200);
  });

  pomoResetBtn.addEventListener("click", () => {
    stopPomoLoop();
    pomoCompleted = false;
    remainingMs = totalMs;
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
      stopPomoLoop();
      pomoCompleted = false;
      totalMs = mins * 60 * 1000;
      remainingMs = totalMs;
      setPomoState("idle", "待机中");
      renderPomo();
      animateDigitSwap();
    });
  });

  renderPomo();

  // ============================
  // 6. 自动保存草稿板（旧键迁移 + 诚实存储态 + 版本化撤销 + 诚实复制）
  // ============================
  const scratchpad = document.getElementById("scratchpad");
  const noteCount = document.getElementById("note-count");
  const noteSaveState = document.getElementById("note-save-state");
  const noteSaveLabel = document.getElementById("note-save-label");
  const copyNoteBtn = document.getElementById("copy-note-btn");
  const copyNoteLabel = document.getElementById("copy-note-label");
  const clearNoteBtn = document.getElementById("clear-note-btn");

  let draftVersion = 0;
  let hasLegacyDraftKey = false;
  let saveIndicatorTimer = null;
  let copyConfirmTimer = null;

  function setSaveUI(state, label) {
    noteSaveState.setAttribute("data-state", state);
    noteSaveLabel.textContent = label;
  }

  function updateNoteCount() {
    const len = scratchpad.value.replace(/\s/g, "").length;
    noteCount.textContent = `${len} 字`;
  }

  // 启动迁移：读取 elaistar-scratchpad，若无则无损迁移旧版 mylab-scratchpad
  (function initScratchpad() {
    const current = readStorage("elaistar-scratchpad");
    if (current.ok && current.value !== null) {
      scratchpad.value = current.value;
    } else if (current.ok) {
      const legacy = readStorage("mylab-scratchpad");
      if (legacy.ok && legacy.value) {
        scratchpad.value = legacy.value;
        if (writeStorage("elaistar-scratchpad", legacy.value)) {
          hasLegacyDraftKey = !removeStorage("mylab-scratchpad");
        } else {
          hasLegacyDraftKey = true;
          setSaveUI("error", "旧草稿未完成迁移");
        }
      }
    } else {
      setSaveUI("error", "本地存储不可用");
    }
    updateNoteCount();
  })();

  // 其他标签页修改同一草稿键时，作废旧撤销；仅在「保存中」才收尾为已更新，绝不覆盖未保存的错误态
  window.addEventListener("storage", (e) => {
    if (e.key === "elaistar-scratchpad" || e.key === "mylab-scratchpad") {
      draftVersion++;
      clearTimeout(saveIndicatorTimer);
      hideToast("draft-undo");
      if (noteSaveState.getAttribute("data-state") === "saving") {
        setSaveUI("saved", "其他标签页已更新");
      }
    }
  });

  scratchpad.addEventListener("input", () => {
    const currentVersion = ++draftVersion;
    hideToast("draft-undo");
    updateNoteCount();
    setSaveUI("saving", "保存中");

    const ok = writeStorage("elaistar-scratchpad", scratchpad.value);
    clearTimeout(saveIndicatorTimer);

    if (!ok) {
      setSaveUI("error", "未能写入本地");
      showToast("本地存储空间不足或被禁用，请先复制备份内容", { duration: 3600 });
      return;
    }

    if (hasLegacyDraftKey && removeStorage("mylab-scratchpad")) {
      hasLegacyDraftKey = false;
    }

    saveIndicatorTimer = setTimeout(() => {
      if (draftVersion !== currentVersion) return;
      setSaveUI("saved", "已存本地");
    }, 320);
  });

  copyNoteBtn.addEventListener("click", async () => {
    if (!scratchpad.value) {
      triggerShake(copyNoteBtn);
      showToast("草稿板里还没有内容");
      return;
    }

    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(scratchpad.value);
        copied = true;
      } catch (_) {}
    }

    if (!copied) {
      try {
        scratchpad.focus();
        scratchpad.select();
        copied = Boolean(document.execCommand("copy"));
      } catch (_) {
        copied = false;
      }
    }

    if (!copied) {
      triggerShake(copyNoteBtn);
      showToast("浏览器限制自动复制，已为你选中内容，请按 Ctrl+C 复制", { duration: 3400 });
      return;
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

    clearTimeout(saveIndicatorTimer);
    const backup = scratchpad.value;
    // 无条件先删旧键（键不存在时 removeItem 同样成功），避免探测读取失败绕过旧键清理
    const removedLegacy = removeStorage("mylab-scratchpad");
    const removedNew = removedLegacy ? removeStorage("elaistar-scratchpad") : false;

    if (!removedLegacy || !removedNew) {
      setSaveUI("error", "清空未落盘");
      triggerShake(clearNoteBtn);
      showToast("无法更新本地存储，清空失败，刷新后旧内容仍会保留", { duration: 3400 });
      return;
    }

    hasLegacyDraftKey = false;
    const clearVersion = ++draftVersion;
    scratchpad.value = "";
    updateNoteCount();
    setSaveUI("saved", "已存本地");

    showToast("草稿已清空", {
      tag: "draft-undo",
      actionLabel: "撤销",
      duration: 4200,
      onAction: () => {
        if (draftVersion !== clearVersion) return;
        // 跨标签页兜底校验：如果其他标签页已经写入新草稿，绝不覆盖
        const external = readStorage("elaistar-scratchpad");
        if (external.ok && external.value && external.value.length > 0) {
          showToast("其他标签页已写入新草稿，已取消撤销以避免覆盖", { duration: 3200 });
          return;
        }
        clearTimeout(saveIndicatorTimer);
        draftVersion++;
        scratchpad.value = backup;
        updateNoteCount();
        if (writeStorage("elaistar-scratchpad", backup)) {
          setSaveUI("saved", "已存本地");
          showToast("已恢复刚才的草稿");
        } else {
          setSaveUI("error", "未能写入本地");
          showToast("内容已恢复到输入框，但未能写入本地存储，请及时复制", { duration: 3600 });
        }
      }
    });
  });

  // ============================
  // 7. 下一阶段屏幕共享拆解（一次提交高度 + GPU 渐现，零逐帧重排）
  // ============================
  const webrtcCard = document.getElementById("webrtc-card");
  const blueprintToggle = document.getElementById("blueprint-toggle");
  const blueprintToggleLabel = document.getElementById("blueprint-toggle-label");
  const blueprintPanel = document.getElementById("blueprint-panel");
  const blueprintGrid = document.getElementById("blueprint-grid");
  let blueprintCloseAnim = null;

  blueprintToggle.addEventListener("click", () => {
    const expanded = webrtcCard.getAttribute("data-expanded") === "true";
    const next = !expanded;

    if (blueprintCloseAnim) {
      blueprintCloseAnim.cancel();
      blueprintCloseAnim = null;
    }

    webrtcCard.setAttribute("data-expanded", String(next));
    blueprintToggle.setAttribute("aria-expanded", String(next));
    blueprintToggleLabel.textContent = next ? "收起拆解" : "查看拆解";

    if (next) {
      blueprintPanel.hidden = false;
      playMicroMotion(
        blueprintGrid,
        [
          { opacity: 0, transform: "translate3d(0, -6px, 0)" },
          { opacity: 1, transform: "translate3d(0, 0, 0)" }
        ],
        { duration: MOTION.base, easing: MOTION.easeOut }
      );
      requestAnimationFrame(() => updateActiveSectionFromScroll(true));
    } else if (prefersReducedMotion() || typeof blueprintGrid.animate !== "function") {
      blueprintPanel.hidden = true;
      requestAnimationFrame(() => updateActiveSectionFromScroll(true));
    } else {
      const closeAnim = playMicroMotion(
        blueprintGrid,
        [
          { opacity: 1, transform: "translate3d(0, 0, 0)" },
          { opacity: 0, transform: "translate3d(0, -4px, 0)" }
        ],
        { duration: MOTION.fast, easing: MOTION.easeExit }
      );
      blueprintCloseAnim = closeAnim;
      if (closeAnim) {
        const finalizeBlueprintClose = () => {
          // 仅允许当前活动关闭动画收尾，防止快速连点时旧 cancel 截断新淡出
          if (blueprintCloseAnim !== closeAnim) return;
          blueprintCloseAnim = null;
          if (webrtcCard.getAttribute("data-expanded") === "false") {
            blueprintPanel.hidden = true;
            requestAnimationFrame(() => updateActiveSectionFromScroll(true));
          }
        };
        closeAnim.addEventListener("finish", finalizeBlueprintClose, { once: true });
        closeAnim.addEventListener("cancel", finalizeBlueprintClose, { once: true });
      } else {
        blueprintPanel.hidden = true;
      }
    }
  });

  // ============================
  // 8. 随笔档案 + 焦点约束阅读弹窗（inert 背景 + 顺序归还焦点 + transitionend 解锁）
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
        "交互上统一了一套克制的物理节奏：状态切换交代清楚来源与去向，并在系统开启「减少动态效果」时自动收敛。"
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

  const pageRegions = [
    document.getElementById("site-header"),
    document.getElementById("site-main"),
    document.getElementById("site-footer")
  ].filter(Boolean);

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

  function setBackgroundInert(isInert) {
    pageRegions.forEach((region) => {
      region.inert = isInert;
    });
  }

  function finishScrollUnlock() {
    clearTimeout(scrollUnlockTimer);
    if (modalEl.getAttribute("data-state") === "closed") {
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
    }
  }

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
    if (prefersReducedMotion()) {
      finishScrollUnlock();
      return;
    }
    scrollUnlockTimer = setTimeout(finishScrollUnlock, MOTION.fast + 40);
  }

  modalEl.addEventListener("transitionend", (e) => {
    if (e.target === modalEl && e.propertyName === "opacity" && modalEl.getAttribute("data-state") === "closed") {
      finishScrollUnlock();
    }
  });

  function openArticle(article, triggerEl) {
    lastTriggerEl = triggerEl;
    hideToast();
    modalMetaEl.textContent = `${article.date} / ${article.tag}`;
    modalTitleEl.textContent = article.title;
    modalBodyEl.innerHTML = article.paragraphs.map((p) => `<p>${p}</p>`).join("");

    lockBodyScroll();
    setBackgroundInert(true);
    modalEl.inert = false;
    modalEl.setAttribute("data-state", "open");
    modalEl.setAttribute("aria-hidden", "false");
    modalPanel.focus({ preventScroll: true });
  }

  function closeModal() {
    if (modalEl.getAttribute("data-state") !== "open") return;
    setBackgroundInert(false);
    // 先把焦点移出弹窗，再立刻 inert 自身并标记 aria-hidden，消灭关闭过渡空窗聚焦
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
      lastTriggerEl.focus({ preventScroll: true });
    } else {
      modalPanel.blur();
    }
    modalEl.inert = true;
    modalEl.setAttribute("data-state", "closed");
    modalEl.setAttribute("aria-hidden", "true");
    unlockBodyScroll();
  }

  function trapModalFocus(e) {
    if (modalEl.getAttribute("data-state") !== "open") return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key !== "Tab") return;

    const focusables = Array.from(
      modalPanel.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );
    if (focusables.length === 0) {
      e.preventDefault();
      modalPanel.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || document.activeElement === modalPanel) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last) {
      e.preventDefault();
      first.focus();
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
  document.addEventListener("keydown", trapModalFocus);

  // ============================
  // 9. 页脚回到顶部
  // ============================
  const backToTopBtn = document.getElementById("back-to-top");
  backToTopBtn.addEventListener("click", () => {
    pinNavForProgrammaticScroll("tools", 0);
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth"
    });
  });
})();
