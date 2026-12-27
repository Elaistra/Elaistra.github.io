(() => {
  "use strict";

  // 统一动效常量来源（与 style.css tokens 严格一致）
  const MOTION = {
    fast: 180,
    base: 260,
    shake: 280,
    easeOut: "cubic-bezier(0.22, 1, 0.36, 1)",
    easeSpring: "cubic-bezier(0.32, 1.18, 0.45, 1)"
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
  // 主题切换（同步顶部按钮 + 主视觉昼夜彩蛋 + 克制 CRT 信号微闪）
  // ============================
  const themeToggleBtn = document.getElementById("theme-toggle");
  const themeLabelEl = document.getElementById("theme-label");
  const heroWindowEl = document.getElementById("hero-window");
  const heroModeCodeEl = document.getElementById("hero-mode-code");
  const heroPhaseBtn = document.getElementById("hero-phase-toggle");
  const heroPhaseLabelEl = document.getElementById("hero-phase-label");
  let themeTransitionTimer = null;
  let glitchTimer = null;

  function syncThemeUI(theme) {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);
    themeLabelEl.textContent = isDark ? "浅色" : "深色";
    themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    themeToggleBtn.setAttribute("aria-label", isDark ? "切换到浅色主题" : "切换到深色主题");
    if (heroModeCodeEl) {
      heroModeCodeEl.textContent = isDark ? "SIGNAL.03:00 // MIDNIGHT" : "BLISS.2001 // DAYLIGHT";
    }
    if (heroPhaseLabelEl) {
      heroPhaseLabelEl.textContent = isDark ? "03:00 / 回到晴空" : "BLISS / 切入深夜";
    }
    if (heroPhaseBtn) {
      heroPhaseBtn.setAttribute("aria-pressed", String(isDark));
    }
  }

  const initialTheme = document.documentElement.getAttribute("data-theme") || "light";
  syncThemeUI(initialTheme);

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";

    if (!prefersReducedMotion()) {
      document.documentElement.classList.add("theme-transitioning");
      clearTimeout(themeTransitionTimer);
      themeTransitionTimer = setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
      }, MOTION.base + 20);

      if (heroWindowEl) {
        heroWindowEl.classList.remove("is-glitching");
        void heroWindowEl.offsetWidth;
        heroWindowEl.classList.add("is-glitching");
        clearTimeout(glitchTimer);
        glitchTimer = setTimeout(() => {
          heroWindowEl.classList.remove("is-glitching");
        }, 250);
      }
    }

    syncThemeUI(next);
    writeStorage("elaistar-theme", next);
  }

  themeToggleBtn.addEventListener("click", toggleTheme);
  if (heroPhaseBtn) {
    heroPhaseBtn.addEventListener("click", toggleTheme);
  }

  // ============================
  // 工具操作提示与撤销
  // ============================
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
  // 本地图片压缩 / 转格式（全链路版本快照 + 原子结果提交 + PNG 禁用滑杆）
  // ============================
  const dropzone = document.getElementById("dropzone");
  const dropzoneTitle = document.getElementById("dropzone-title");
  const dropzoneHint = document.getElementById("dropzone-hint");
  const idleHint = dropzoneHint.textContent;
  const imgInput = document.getElementById("img-input");
  const imgPreview = document.getElementById("img-preview");
  const imgFormat = document.getElementById("img-format");
  const qualityField = document.getElementById("quality-field");
  const imgQuality = document.getElementById("img-quality");
  const qualityValue = document.getElementById("quality-value");
  const imgMaxWidth = document.getElementById("img-max-width");
  const customWidth = document.getElementById("img-custom-width");
  const customWidthField = document.getElementById("custom-width-field");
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

  function widthLimit() {
    if (imgMaxWidth.value !== "custom") return Number(imgMaxWidth.value);
    const value = customWidth.valueAsNumber;
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }

  function runCompressForSnapshot(assetSnap) {
    if (!assetSnap || assetSnap.version !== assetVersion) return;

    const currentEncodeVersion = ++encodeVersion;
    const format = imgFormat.value;
    const quality = Number(imgQuality.value) / 100;
    const maxWidth = widthLimit();
    if (maxWidth === null) {
      markCompressorBusy("请输入正整数宽度，例如 512。当前预览为原图。");
      dropzone.setAttribute("data-busy", "false");
      dropzone.setAttribute("data-state", "ready");
      customWidth.setAttribute("aria-invalid", "true");
      imgPreview.src = assetSnap.image.src;
      return;
    }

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

        if (!blob || blob.type !== format) {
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

  imgInput.addEventListener("change", () => {
    const file = imgInput.files[0];
    imgInput.value = ""; // 允许修正源文件后重选同一路径
    loadImageFile(file);
  });

  document.addEventListener("paste", (event) => {
    if (event.defaultPrevented || event.target.isContentEditable ||
        event.target.closest?.("textarea, input:not([type=file]):not([type=range])")) return;
    const files = event.clipboardData?.files;
    if (!files?.length || !files[0].type.startsWith("image/")) return;
    event.preventDefault();
    if (files.length > 1) {
      showToast("一次只能处理一张图片，请单独粘贴");
      return;
    }
    loadImageFile(files[0]);
    const box = dropzone.getBoundingClientRect();
    if (box.top >= window.innerHeight || box.bottom <= 0) {
      dropzone.scrollIntoView({ block: "center" });
    }
  });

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
    dropzoneHint.textContent = idleHint;
    dropzone.setAttribute("data-state", activeAsset && readyResult ? "ready" : "idle");
  });

  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzoneTitle.textContent = "点击选图，或直接拖到这里";
    dropzoneHint.textContent = idleHint;
    dropzone.setAttribute("data-state", activeAsset && readyResult ? "ready" : "idle");
    if (e.dataTransfer.files.length > 1) {
      showToast("一次只能处理一张图片，请单独拖入");
      return;
    }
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

  function syncWidthInput() {
    const custom = imgMaxWidth.value === "custom";
    customWidthField.hidden = customWidth.disabled = !custom;
    customWidth.removeAttribute("aria-invalid");
  }
  syncWidthInput();
  imgMaxWidth.addEventListener("change", () => {
    syncWidthInput();
    if (!customWidth.disabled) customWidth.focus();
    if (activeAsset) invalidateAndScheduleCompress(0);
  });
  customWidth.addEventListener("input", () => {
    customWidth.setAttribute("aria-invalid", String(widthLimit() === null));
    if (activeAsset) invalidateAndScheduleCompress(widthLimit() === null ? 0 : 120);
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
  // 自动保存草稿板（旧键迁移 + 诚实存储态 + 版本化撤销 + 诚实复制）
  // ============================
  const scratchpad = document.getElementById("scratchpad");
  const noteCount = document.getElementById("note-count");
  const noteSaveState = document.getElementById("note-save-state");
  const noteSaveLabel = document.getElementById("note-save-label");
  const copyNoteBtn = document.getElementById("copy-note-btn");
  const copyNoteLabel = document.getElementById("copy-note-label");
  const clearNoteBtn = document.getElementById("clear-note-btn");

  let draftVersion = 0;
  let lastStoredDraft;
  let hasUnsavedDraft = false;
  let composing = false;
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
    if (current.ok) lastStoredDraft = current.value;
    if (current.ok && current.value !== null) {
      scratchpad.value = current.value;
    } else if (current.ok) {
      const legacy = readStorage("mylab-scratchpad");
      if (legacy.ok && legacy.value) {
        scratchpad.value = legacy.value;
        if (writeStorage("elaistar-scratchpad", legacy.value)) {
          lastStoredDraft = legacy.value;
          hasLegacyDraftKey = !removeStorage("mylab-scratchpad");
        } else {
          hasUnsavedDraft = true;
          hasLegacyDraftKey = true;
          setSaveUI("error", "旧草稿未完成迁移");
        }
      }
    } else {
      setSaveUI("error", "本地存储不可用");
    }
    updateNoteCount();
  })();

  // 存储事件可能还在排队。写入或清空之前再核对一次，避免拿旧稿覆盖新稿。
  function canUpdateDraft() {
    const current = readStorage("elaistar-scratchpad");
    if (current.ok && current.value === lastStoredDraft) return true;
    clearTimeout(saveIndicatorTimer);
    setSaveUI("error", current.ok ? "版本冲突，未保存" : "本地存储不可用");
    showToast("请先复制当前草稿备份，再刷新页面读取本地版本", { duration: 4200 });
    return false;
  }

  window.addEventListener("storage", (e) => {
    if (e.key !== null && e.key !== "elaistar-scratchpad" && e.key !== "mylab-scratchpad") return;
    if (e.storageArea !== localStorage) return;
    hideToast("draft-undo");
    const current = readStorage("elaistar-scratchpad");
    if (!current.ok || current.value === lastStoredDraft) return;
    draftVersion++;
    clearTimeout(saveIndicatorTimer);
    if (hasUnsavedDraft || composing) {
      setSaveUI("error", "版本冲突，未保存");
      showToast("其他标签页已更新，请先复制当前草稿备份，再刷新页面", { duration: 4200 });
      return;
    }
    lastStoredDraft = current.value;
    scratchpad.value = current.value ?? "";
    updateNoteCount();
    setSaveUI("saved", "已同步其他标签页");
  });

  function saveDraft() {
    const currentVersion = ++draftVersion;
    hideToast("draft-undo");
    updateNoteCount();
    hasUnsavedDraft = true;
    if (composing) {
      clearTimeout(saveIndicatorTimer);
      setSaveUI("saving", "输入中");
      return;
    }
    if (!canUpdateDraft()) return;
    setSaveUI("saving", "保存中");

    const ok = writeStorage("elaistar-scratchpad", scratchpad.value);
    clearTimeout(saveIndicatorTimer);

    if (!ok) {
      setSaveUI("error", "未能写入本地");
      showToast("本地存储空间不足或被禁用，请先复制备份内容", { duration: 3600 });
      return;
    }

    lastStoredDraft = scratchpad.value;
    hasUnsavedDraft = false;
    if (hasLegacyDraftKey && removeStorage("mylab-scratchpad")) {
      hasLegacyDraftKey = false;
    }

    saveIndicatorTimer = setTimeout(() => {
      if (draftVersion !== currentVersion) return;
      setSaveUI("saved", "已存本地");
    }, 320);
  }

  scratchpad.addEventListener("compositionstart", () => { composing = true; });
  scratchpad.addEventListener("compositionend", () => {
    composing = false;
    saveDraft();
  });
  scratchpad.addEventListener("input", saveDraft);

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
    if (!canUpdateDraft()) return;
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
    lastStoredDraft = null;
    hasUnsavedDraft = false;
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
        if (!external.ok || external.value !== null) {
          showToast("无法确认本地草稿仍为空，已取消撤销以避免覆盖", { duration: 3200 });
          return;
        }
        clearTimeout(saveIndicatorTimer);
        draftVersion++;
        scratchpad.value = backup;
        updateNoteCount();
        if (writeStorage("elaistar-scratchpad", backup)) {
          lastStoredDraft = backup;
          setSaveUI("saved", "已存本地");
          showToast("已恢复刚才的草稿");
        } else {
          hasUnsavedDraft = true;
          setSaveUI("error", "未能写入本地");
          showToast("内容已恢复到输入框，但未能写入本地存储，请及时复制", { duration: 3600 });
        }
      }
    });
  });

  // ============================
  // 页脚回到顶部
  // ============================
  const backToTopBtn = document.getElementById("back-to-top");
  backToTopBtn.addEventListener("click", () => {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth"
    });
  });
})();
