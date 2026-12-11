(() => {
  "use strict";

  // DOM References
  const canvas = document.getElementById("hatchCanvas");
  const ctx = canvas.getContext("2d");
  const canvasWrapper = document.getElementById("canvasWrapper");

  const btnResetView = document.getElementById("btnResetView");
  const btnUndo = document.getElementById("btnUndo");
  const btnClear = document.getElementById("btnClear");

  const toolButtons = document.querySelectorAll(".tool-btn");
  const gridSubdivisionsSelect = document.getElementById("gridSubdivisions");
  const snapToggle = document.getElementById("snapToggle");

  const viewButtons = document.querySelectorAll(".view-btn");
  const coordsReadout = document.getElementById("coordsReadout");
  const statusHint = document.getElementById("statusHint");
  const segmentCount = document.getElementById("segmentCount");

  const patternNameInput = document.getElementById("patternName");
  const patternDescInput = document.getElementById("patternDesc");
  const targetSoftwareSelect = document.getElementById("targetSoftware");

  const patOutput = document.getElementById("patOutput");
  const patLineCount = document.getElementById("patLineCount");
  const btnCopy = document.getElementById("btnCopy");
  const btnDownload = document.getElementById("btnDownload");
  const toastMsg = document.getElementById("toastMsg");

  // Base unit cell scale (scalable directly inside Revit or AutoCAD)
  const DEFAULT_SCALE = 10;

  // Application State (Starts in 3x3 Repeat mode)
  const state = {
    segments: [],
    history: [],
    tool: "line",
    subdivisions: 10,
    snap: true,
    tileMode: 3,
    isDrawing: false,
    startPt: null,
    currentPt: null,
    hoveredIndex: -1,
    isPanning: false,
    spacePressed: false,
    lastPanScreen: { x: 0, y: 0 },
    viewport: {
      baseCellPx: 300,
      zoom: 1,
      panX: 0,
      panY: 0,
      cellPx: 300,
      originX: 0,
      originY: 0
    }
  };

  // Initial Default Pattern: Chainmail (Rings)
  const INITIAL_PATTERN = {
    name: "CHAINMAIL_RINGS",
    desc: "Interlocking octagonal chainmail pattern",
    subdivisions: 10,
    segments: [
      // Bottom-left ring (center 0.25, 0.25)
      { x1: 0.15, y1: 0.05, x2: 0.35, y2: 0.05 },
      { x1: 0.35, y1: 0.05, x2: 0.45, y2: 0.15 },
      { x1: 0.45, y1: 0.15, x2: 0.45, y2: 0.35 },
      { x1: 0.45, y1: 0.35, x2: 0.35, y2: 0.45 },
      { x1: 0.35, y1: 0.45, x2: 0.15, y2: 0.45 },
      { x1: 0.15, y1: 0.45, x2: 0.05, y2: 0.35 },
      { x1: 0.05, y1: 0.35, x2: 0.05, y2: 0.15 },
      { x1: 0.05, y1: 0.15, x2: 0.15, y2: 0.05 },

      // Top-right ring (center 0.75, 0.75)
      { x1: 0.65, y1: 0.55, x2: 0.85, y2: 0.55 },
      { x1: 0.85, y1: 0.55, x2: 0.95, y2: 0.65 },
      { x1: 0.95, y1: 0.65, x2: 0.95, y2: 0.85 },
      { x1: 0.95, y1: 0.85, x2: 0.85, y2: 0.95 },
      { x1: 0.85, y1: 0.95, x2: 0.65, y2: 0.95 },
      { x1: 0.65, y1: 0.95, x2: 0.55, y2: 0.85 },
      { x1: 0.55, y1: 0.85, x2: 0.55, y2: 0.65 },
      { x1: 0.55, y1: 0.65, x2: 0.65, y2: 0.55 },

      // Cross-linking connectors
      { x1: 0.35, y1: 0.35, x2: 0.65, y2: 0.65 },
      { x1: 0.15, y1: 0.35, x2: 0.00, y2: 0.50 },
      { x1: 1.00, y1: 0.50, x2: 0.85, y2: 0.65 },
      { x1: 0.35, y1: 0.15, x2: 0.50, y2: 0.00 },
      { x1: 0.50, y1: 1.00, x2: 0.65, y2: 0.85 }
    ]
  };

  // =========================================================================
  // .PAT MATHEMATICAL EXPORT ENGINE
  // =========================================================================

  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    while (b !== 0) {
      const t = b;
      b = a % b;
      a = t;
    }
    return a;
  }

  function extendedGcd(a, b) {
    if (b === 0) return { g: a, x: 1, y: 0 };
    const res = extendedGcd(b, a % b);
    return {
      g: res.g,
      x: res.y,
      y: res.x - Math.floor(a / b) * res.y
    };
  }

  function formatNum(n) {
    if (Math.abs(n) < 1e-9) return "0";
    const rounded = Math.round(n * 1e7) / 1e7;
    return Number(rounded.toFixed(7)).toString();
  }

  function segmentToPatLine(seg, scale) {
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenNorm = Math.hypot(dx, dy);
    if (lenNorm < 1e-6) return null;

    const BASE = 10000;
    let ix = Math.round(dx * BASE);
    let iy = Math.round(dy * BASE);

    if (iy < 0 || (iy === 0 && ix < 0)) {
      ix = -ix;
      iy = -iy;
    }

    const g = gcd(ix, iy);
    const p = ix / g;
    const q = iy / g;

    let angleDeg = (Math.atan2(q, p) * 180) / Math.PI;
    if (angleDeg < 0) angleDeg += 180;
    if (Math.abs(angleDeg - 180) < 1e-8) angleDeg = 0;

    const cycleNorm = Math.hypot(p, q);
    const dashLen = lenNorm * scale;
    const cycleLen = cycleNorm * scale;
    const gapLen = cycleLen - dashLen;

    let deltaX = 0;
    let deltaY = 0;

    if (q === 0 || p === 0) {
      deltaX = 0;
      deltaY = scale;
    } else {
      const bez = extendedGcd(q, p);
      const u = -bez.x;
      const v = bez.y;
      const ux = p / cycleNorm;
      const uy = q / cycleNorm;
      deltaX = (u * ux + v * uy) * scale;
      deltaY = Math.abs(u * -uy + v * ux) * scale;
    }

    const origX = seg.x1 * scale;
    const origY = seg.y1 * scale;

    if (gapLen < 1e-6) {
      return `${formatNum(angleDeg)}, ${formatNum(origX)},${formatNum(origY)}, ${formatNum(deltaX)},${formatNum(deltaY)}`;
    }

    return `${formatNum(angleDeg)}, ${formatNum(origX)},${formatNum(origY)}, ${formatNum(deltaX)},${formatNum(deltaY)}, ${formatNum(dashLen)},${formatNum(-gapLen)}`;
  }

  function generatePatCode() {
    const rawName = (patternNameInput.value || "CHAINMAIL_RINGS")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "_")
      .slice(0, 31) || "CHAINMAIL_RINGS";

    const desc = (patternDescInput.value || "Custom chainmail pattern").trim();
    const target = targetSoftwareSelect.value;

    const lines = [];
    lines.push(`*${rawName}, ${desc}`);

    if (target === "MODEL") {
      lines.push(";%TYPE=MODEL");
    } else if (target === "DRAFTING") {
      lines.push(";%TYPE=DRAFTING");
    }

    for (const seg of state.segments) {
      const patLine = segmentToPatLine(seg, DEFAULT_SCALE);
      if (patLine) {
        lines.push(patLine);
      }
    }

    const output = lines.join("\n") + "\n";
    patOutput.value = output;
    patLineCount.textContent = `${lines.length} ${lines.length === 1 ? "line" : "lines"}`;
    segmentCount.textContent = `${state.segments.length} ${state.segments.length === 1 ? "segment" : "segments"}`;
  }

  // =========================================================================
  // CAMERA (ZOOM + PAN) & CANVAS RENDERING
  // =========================================================================

  function updateViewportMetrics() {
    const rect = canvasWrapper.getBoundingClientRect();
    const minDim = Math.min(rect.width, rect.height);
    const factor = state.tileMode === 1 ? 0.68 : state.tileMode === 3 ? 0.26 : 0.165;

    state.viewport.baseCellPx = Math.max(60, Math.floor(minDim * factor));
    state.viewport.cellPx = state.viewport.baseCellPx * state.viewport.zoom;
    state.viewport.originX = (rect.width - state.viewport.cellPx) / 2 + state.viewport.panX;
    state.viewport.originY = (rect.height + state.viewport.cellPx) / 2 + state.viewport.panY;
  }

  function resizeCanvas() {
    const rect = canvasWrapper.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    updateViewportMetrics();
    render();
  }

  function resetView() {
    state.viewport.zoom = 1;
    state.viewport.panX = 0;
    state.viewport.panY = 0;
    updateViewportMetrics();
    render();
    showToast("View centered (100% Zoom)");
  }

  function normToScreen(nx, ny) {
    const { cellPx, originX, originY } = state.viewport;
    return {
      x: originX + nx * cellPx,
      y: originY - ny * cellPx
    };
  }

  function screenToNorm(sx, sy, applySnap = true) {
    const { cellPx, originX, originY } = state.viewport;
    let nx = (sx - originX) / cellPx;
    let ny = (originY - sy) / cellPx;

    nx = Math.max(0, Math.min(1, nx));
    ny = Math.max(0, Math.min(1, ny));

    if (applySnap && state.snap) {
      const step = 1 / state.subdivisions;
      nx = Math.round(nx / step) * step;
      ny = Math.round(ny / step) * step;
    }

    return {
      x: Math.round(nx * 1e5) / 1e5,
      y: Math.round(ny * 1e5) / 1e5
    };
  }

  function render() {
    const rect = canvasWrapper.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const { cellPx, originX, originY, zoom } = state.viewport;

    ctx.clearRect(0, 0, w, h);

    // 1. Center Cell Grid Subdivisions
    const stepPx = cellPx / state.subdivisions;
    ctx.strokeStyle = "rgba(51, 65, 85, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < state.subdivisions; i++) {
      const x = originX + i * stepPx;
      const y = originY - i * stepPx;
      ctx.moveTo(x, originY);
      ctx.lineTo(x, originY - cellPx);
      ctx.moveTo(originX, y);
      ctx.lineTo(originX + cellPx, y);
    }
    ctx.stroke();

    // Snap Intersection Dots
    if (state.snap && stepPx >= 10) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
      for (let i = 0; i <= state.subdivisions; i++) {
        for (let j = 0; j <= state.subdivisions; j++) {
          ctx.fillRect(originX + i * stepPx - 1, originY - j * stepPx - 1, 2, 2);
        }
      }
    }

    // 2. Neighboring Tiles (3x3 or 5x5)
    const halfTiles = Math.floor(state.tileMode / 2);
    for (let tx = -halfTiles; tx <= halfTiles; tx++) {
      for (let ty = -halfTiles; ty <= halfTiles; ty++) {
        const isCenter = tx === 0 && ty === 0;
        const offsetX = tx * cellPx;
        const offsetY = -ty * cellPx;

        if (!isCenter) {
          ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
          ctx.lineWidth = 1;
          ctx.strokeRect(originX + offsetX, originY - cellPx + offsetY, cellPx, cellPx);
        }

        state.segments.forEach((seg, idx) => {
          const p1 = normToScreen(seg.x1, seg.y1);
          const p2 = normToScreen(seg.x2, seg.y2);

          ctx.beginPath();
          ctx.moveTo(p1.x + offsetX, p1.y + offsetY);
          ctx.lineTo(p2.x + offsetX, p2.y + offsetY);

          if (isCenter && state.tool === "erase" && idx === state.hoveredIndex) {
            ctx.strokeStyle = "#ef4444";
            ctx.lineWidth = 3.2;
          } else if (isCenter) {
            ctx.strokeStyle = "#f8fafc";
            ctx.lineWidth = 2.2;
          } else {
            ctx.strokeStyle = "rgba(125, 211, 252, 0.42)";
            ctx.lineWidth = 1.4;
          }
          ctx.stroke();

          if (isCenter) {
            ctx.fillStyle = "#38bdf8";
            ctx.beginPath();
            ctx.arc(p1.x, p1.y, 2.6, 0, Math.PI * 2);
            ctx.arc(p2.x, p2.y, 2.6, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      }
    }

    // 3. Main Unit Cell Frame
    ctx.strokeStyle = "#0ea5e9";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(originX, originY - cellPx, cellPx, cellPx);

    // Origin Labels & Zoom Readout
    ctx.fillStyle = "#38bdf8";
    ctx.font = "11px ui-monospace, monospace";
    ctx.fillText("(0,0)", originX - 4, originY + 15);
    ctx.fillText("(1,1)", originX + cellPx - 24, originY - cellPx - 7);

    ctx.fillStyle = "rgba(148, 163, 184, 0.85)";
    ctx.fillText(`Zoom: ${Math.round(zoom * 100)}%`, 14, h - 12);

    // 4. Live Stroke Preview
    if (state.isDrawing && state.startPt && state.currentPt) {
      const previewSegs = buildShapeSegments(state.tool, state.startPt, state.currentPt);
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);

      for (const seg of previewSegs) {
        const p1 = normToScreen(seg.x1, seg.y1);
        const p2 = normToScreen(seg.x2, seg.y2);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Magnetic Snap Cursor
    if (state.currentPt && state.tool !== "erase" && !state.isPanning) {
      const cp = normToScreen(state.currentPt.x, state.currentPt.y);
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // =========================================================================
  // GEOMETRIC SHAPE BUILDERS
  // =========================================================================

  function buildShapeSegments(tool, p1, p2) {
    if (tool === "line" || tool === "polyline") {
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 1e-5) return [];
      return [{ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }];
    }

    if (tool === "rect") {
      if (Math.abs(p2.x - p1.x) < 1e-5 || Math.abs(p2.y - p1.y) < 1e-5) return [];
      return [
        { x1: p1.x, y1: p1.y, x2: p2.x, y2: p1.y },
        { x1: p2.x, y1: p1.y, x2: p2.x, y2: p2.y },
        { x1: p2.x, y1: p2.y, x2: p1.x, y2: p2.y },
        { x1: p1.x, y1: p2.y, x2: p1.x, y2: p1.y }
      ];
    }

    if (tool === "octagon") {
      const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (r < 1e-4) return [];
      const cx = p1.x;
      const cy = p1.y;
      const k = r * 0.41421356;
      const pts = [
        { x: cx - k, y: cy - r },
        { x: cx + k, y: cy - r },
        { x: cx + r, y: cy - k },
        { x: cx + r, y: cy + k },
        { x: cx + k, y: cy + r },
        { x: cx - k, y: cy + r },
        { x: cx - r, y: cy + k },
        { x: cx - r, y: cy - k }
      ].map((pt) => ({
        x: Math.max(0, Math.min(1, Math.round(pt.x * 1e5) / 1e5)),
        y: Math.max(0, Math.min(1, Math.round(pt.y * 1e5) / 1e5))
      }));

      const segs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-5) {
          segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        }
      }
      return segs;
    }

    return [];
  }

  function pushHistory() {
    state.history.push(JSON.parse(JSON.stringify(state.segments)));
    if (state.history.length > 50) state.history.shift();
  }

  function undo() {
    if (state.isDrawing && state.tool === "polyline") {
      state.isDrawing = false;
      state.startPt = null;
      render();
      return;
    }
    if (state.history.length === 0) return;
    state.segments = state.history.pop();
    generatePatCode();
    render();
    showToast("Last action undone");
  }

  function findClosestSegment(sx, sy) {
    let minDist = 12;
    let bestIdx = -1;

    state.segments.forEach((seg, idx) => {
      const p1 = normToScreen(seg.x1, seg.y1);
      const p2 = normToScreen(seg.x2, seg.y2);
      const dist = pointToSegmentDist(sx, sy, p1.x, p1.y, p2.x, p2.y);
      if (dist < minDist) {
        minDist = dist;
        bestIdx = idx;
      }
    });

    return bestIdx;
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  // =========================================================================
  // ZOOM, PAN & DRAWING INTERACTION EVENTS
  // =========================================================================

  function getMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      sx: e.clientX - rect.left,
      sy: e.clientY - rect.top
    };
  }

  // Smooth mouse-wheel zoom anchored to cursor position
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const { sx, sy } = getMousePos(e);

    const oldZoom = state.viewport.zoom;
    const zoomFactor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const newZoom = Math.max(0.35, Math.min(12, oldZoom * zoomFactor));
    if (Math.abs(newZoom - oldZoom) < 1e-5) return;

    const { cellPx, originX, originY } = state.viewport;
    const worldX = (sx - originX) / cellPx;
    const worldY = (originY - sy) / cellPx;

    state.viewport.zoom = newZoom;
    updateViewportMetrics();

    const newCellPx = state.viewport.cellPx;
    const rect = canvasWrapper.getBoundingClientRect();
    const desiredOriginX = sx - worldX * newCellPx;
    const desiredOriginY = sy + worldY * newCellPx;

    state.viewport.panX = desiredOriginX - (rect.width - newCellPx) / 2;
    state.viewport.panY = desiredOriginY - (rect.height + newCellPx) / 2;
    updateViewportMetrics();

    render();
  }, { passive: false });

  canvas.addEventListener("mousemove", (e) => {
    const { sx, sy } = getMousePos(e);

    // Drag canvas view (Pan)
    if (state.isPanning) {
      const dx = sx - state.lastPanScreen.x;
      const dy = sy - state.lastPanScreen.y;
      state.viewport.panX += dx;
      state.viewport.panY += dy;
      state.lastPanScreen = { x: sx, y: sy };
      updateViewportMetrics();
      render();
      return;
    }

    const normPt = screenToNorm(sx, sy, true);
    state.currentPt = normPt;

    coordsReadout.textContent = `X: ${(normPt.x * DEFAULT_SCALE).toFixed(2)} | Y: ${(normPt.y * DEFAULT_SCALE).toFixed(2)}`;

    if (state.tool === "erase") {
      state.hoveredIndex = findClosestSegment(sx, sy);
    } else {
      state.hoveredIndex = -1;
    }

    render();
  });

  canvas.addEventListener("mousedown", (e) => {
    const { sx, sy } = getMousePos(e);

    // Middle-click (wheel) or Space + Left-click starts Pan
    if (e.button === 1 || (e.button === 0 && state.spacePressed)) {
      e.preventDefault();
      state.isPanning = true;
      state.lastPanScreen = { x: sx, y: sy };
      canvasWrapper.style.cursor = "grabbing";
      return;
    }

    if (e.button !== 0) return;
    const normPt = screenToNorm(sx, sy, true);

    if (state.tool === "erase") {
      const idx = findClosestSegment(sx, sy);
      if (idx !== -1) {
        pushHistory();
        state.segments.splice(idx, 1);
        state.hoveredIndex = -1;
        generatePatCode();
        render();
      }
      return;
    }

    if (!state.isDrawing) {
      state.isDrawing = true;
      state.startPt = normPt;
      state.currentPt = normPt;
      updateHint();
    } else {
      const newSegs = buildShapeSegments(state.tool, state.startPt, normPt);
      if (newSegs.length > 0) {
        pushHistory();
        state.segments.push(...newSegs);
        generatePatCode();
      }

      if (state.tool === "polyline") {
        state.startPt = normPt;
      } else {
        state.isDrawing = false;
        state.startPt = null;
      }
      updateHint();
    }

    render();
  });

  window.addEventListener("mouseup", () => {
    if (state.isPanning) {
      state.isPanning = false;
      canvasWrapper.style.cursor = state.spacePressed
        ? "grab"
        : state.tool === "erase"
          ? "pointer"
          : "crosshair";
      render();
    }
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (state.isDrawing) {
      state.isDrawing = false;
      state.startPt = null;
      updateHint();
      render();
    }
  });

  // Keyboard Shortcuts (Z = Undo)
  window.addEventListener("keydown", (e) => {
    if (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA") {
      return;
    }

    if (e.code === "Space" && !state.spacePressed) {
      e.preventDefault();
      state.spacePressed = true;
      if (!state.isPanning) canvasWrapper.style.cursor = "grab";
      return;
    }

    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
      return;
    }

    if (e.key === "Escape" || e.key === "Enter") {
      if (state.isDrawing) {
        state.isDrawing = false;
        state.startPt = null;
        updateHint();
        render();
      }
      return;
    }

    const keyMap = {
      l: "line",
      p: "polyline",
      r: "rect",
      o: "octagon",
      e: "erase"
    };
    const selectedTool = keyMap[e.key.toLowerCase()];
    if (selectedTool) {
      setTool(selectedTool);
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      state.spacePressed = false;
      if (!state.isPanning) {
        canvasWrapper.style.cursor = state.tool === "erase" ? "pointer" : "crosshair";
      }
    }
  });

  function setTool(toolName) {
    state.tool = toolName;
    state.isDrawing = false;
    state.startPt = null;
    state.hoveredIndex = -1;

    toolButtons.forEach((btn) => {
      if (!btn.dataset.tool) return;
      btn.classList.toggle("active", btn.dataset.tool === toolName);
    });

    canvasWrapper.style.cursor = toolName === "erase" ? "pointer" : "crosshair";
    updateHint();
    render();
  }

  function updateHint() {
    const hints = {
      line: state.isDrawing
        ? "Click the line endpoint (Scroll: zoom | Middle-click: pan)."
        : "Click inside the blue cell to start a line (Scroll: zoom | Middle-click: pan).",
      polyline: state.isDrawing
        ? "Click to continue the polyline (Esc or right-click to finish)."
        : "Click to start a chain of connected segments.",
      rect: state.isDrawing
        ? "Click the opposite corner of the rectangle."
        : "Click the first corner of the rectangle.",
      octagon: state.isDrawing
        ? "Move the cursor to set the octagonal ring radius and click."
        : "Click the center point where you want to place the octagonal ring.",
      erase: "Click any white line segment to delete it."
    };
    statusHint.textContent = hints[state.tool] || "";
  }

  toolButtons.forEach((btn) => {
    if (!btn.dataset.tool) return;
    btn.addEventListener("click", () => setTool(btn.dataset.tool));
  });

  viewButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tileMode = parseInt(btn.dataset.tiles, 10) || 1;
      viewButtons.forEach((b) => b.classList.toggle("active", b === btn));
      resizeCanvas();
    });
  });

  gridSubdivisionsSelect.addEventListener("change", () => {
    state.subdivisions = parseInt(gridSubdivisionsSelect.value, 10) || 10;
    render();
  });

  snapToggle.addEventListener("change", () => {
    state.snap = snapToggle.checked;
    render();
  });

  if (btnResetView) {
    btnResetView.addEventListener("click", resetView);
  }

  btnUndo.addEventListener("click", undo);

  btnClear.addEventListener("click", () => {
    if (state.segments.length === 0) return;
    pushHistory();
    state.segments = [];
    state.isDrawing = false;
    state.startPt = null;
    generatePatCode();
    render();
    showToast("Canvas cleared");
  });

  [patternNameInput, patternDescInput, targetSoftwareSelect].forEach((el) => {
    el.addEventListener("input", generatePatCode);
    el.addEventListener("change", generatePatCode);
  });

  btnCopy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(patOutput.value);
      showToast(".PAT code copied to clipboard");
    } catch {
      patOutput.select();
      document.execCommand("copy");
      showToast(".PAT code copied");
    }
  });

  btnDownload.addEventListener("click", () => {
    const fileName = (patternNameInput.value || "CHAINMAIL_RINGS")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "_")
      .slice(0, 31) || "CHAINMAIL_RINGS";

    const blob = new Blob([patOutput.value], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName}.pat`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(`File ${fileName}.pat downloaded`);
  });

  let toastTimer = null;
  function showToast(msg) {
    toastMsg.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMsg.textContent = "";
    }, 2800);
  }

  // Initialize with default Chainmail pattern
  window.addEventListener("resize", resizeCanvas);
  state.segments = JSON.parse(JSON.stringify(INITIAL_PATTERN.segments));
  generatePatCode();
  resizeCanvas();
})();