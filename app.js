(() => {
  "use strict";

  // DOM References
  const canvas = document.getElementById("hatchCanvas");
  const ctx = canvas.getContext("2d");
  const canvasWrapper = document.getElementById("canvasWrapper");
  const btnResetView = document.getElementById("btnResetView");
  const btnUndo = document.getElementById("btnUndo");
  const btnClear = document.getElementById("btnClear");
  const btnCopySel = document.getElementById("btnCopySel");
  const btnPasteSel = document.getElementById("btnPasteSel");
  const btnScaleUp = document.getElementById("btnScaleUp");
  const btnScaleDown = document.getElementById("btnScaleDown");
  const offsetDistanceInput = document.getElementById("offsetDistance");
  const toolButtons = document.querySelectorAll(".tool-btn[data-tool]");
  const gridSubdivisionsSelect = document.getElementById("gridSubdivisions");
  const snapToggle = document.getElementById("snapToggle");
  const viewButtons = document.querySelectorAll(".view-btn");
  const coordsReadout = document.getElementById("coordsReadout");
  const statusHint = document.getElementById("statusHint");
  const segmentCount = document.getElementById("segmentCount");
  const patternNameInput = document.getElementById("patternName");
  const patternDescInput = document.getElementById("patternDesc");
  const targetSoftwareSelect = document.getElementById("targetSoftware");
  const patternScaleInput = document.getElementById("patternScale");
  const patOutput = document.getElementById("patOutput");
  const patLineCount = document.getElementById("patLineCount");
  const btnCopy = document.getElementById("btnCopy");
  const btnDownload = document.getElementById("btnDownload");
  const toastMsg = document.getElementById("toastMsg");

  // All required grid subdivisions
  const GRID_VALUES = [2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 16, 18, 20, 24, 25, 30, 32, 36, 40];

  function populateGridOptions() {
    if (!gridSubdivisionsSelect) return;
    const currentVal = parseInt(gridSubdivisionsSelect.value, 10) || 10;
    gridSubdivisionsSelect.innerHTML = "";
    GRID_VALUES.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = String(v);
      opt.textContent = `${v} × ${v}`;
      if (v === currentVal) opt.selected = true;
      gridSubdivisionsSelect.appendChild(opt);
    });
  }

  // Base unit cell scale fallback
  const DEFAULT_SCALE = 10;
  // Screen-pixel snap radius for existing vertices
  const VERTEX_SNAP_PX = 14;

  // Application State (Starts in 3x3 Repeat mode)
  const state = {
    segments: [],
    history: [],
    tool: "line",
    subdivisions: 10,
    snap: true,
    snappedToVertex: false,
    snappedToGrid: false,
    tileMode: 3,
    isDrawing: false,
    startPt: null,
    currentPt: null,
    // 3-Point Arc state
    arcStep: 0,
    arcEndPt: null,
    arcSegments: 6,
    // Polygon / Circle state
    circleSides: 8,
    hoveredIndex: -1,
    // Offset state
    offsetDistance: 0.05,
    offsetChainMode: false,
    offsetChainIndices: new Set(),
    offsetPreviewSegs: [],
    offsetSide: 1,
    lastRawNormPt: { x: 0, y: 0 },
    // Erase drag state
    isErasing: false,
    eraseHistoryPushed: false,
    // Selection & Move / Scale / Copy-Paste
    selectedIndices: new Set(),
    clipboard: [],
    isDraggingSelection: false,
    dragStartNorm: null,
    dragOriginSegments: [],
    isScalingSelection: false,
    scaleCenterNorm: null,
    scaleStartDist: 1,
    scaleOriginSegments: [],
    isBoxSelecting: false,
    boxStartScreen: null,
    boxEndScreen: null,
    // Camera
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

  // Initial Default Pattern: Chainmail (Rings) - Complete 21 segments
  const INITIAL_PATTERN = {
    name: "CHAINMAIL_RINGS",
    desc: "Interlocking octagonal chainmail pattern",
    segments: [
      // First octagonal ring (bottom-left)
      { x1: 0.15, y1: 0.05, x2: 0.35, y2: 0.05 },
      { x1: 0.35, y1: 0.05, x2: 0.45, y2: 0.15 },
      { x1: 0.45, y1: 0.15, x2: 0.45, y2: 0.35 },
      { x1: 0.45, y1: 0.35, x2: 0.35, y2: 0.45 },
      { x1: 0.35, y1: 0.45, x2: 0.15, y2: 0.45 },
      { x1: 0.15, y1: 0.45, x2: 0.05, y2: 0.35 },
      { x1: 0.05, y1: 0.35, x2: 0.05, y2: 0.15 },
      { x1: 0.05, y1: 0.15, x2: 0.15, y2: 0.05 },

      // Second octagonal ring (top-right)
      { x1: 0.65, y1: 0.55, x2: 0.85, y2: 0.55 },
      { x1: 0.85, y1: 0.55, x2: 0.95, y2: 0.65 },
      { x1: 0.95, y1: 0.65, x2: 0.95, y2: 0.85 },
      { x1: 0.95, y1: 0.85, x2: 0.85, y2: 0.95 },
      { x1: 0.85, y1: 0.95, x2: 0.65, y2: 0.95 },
      { x1: 0.65, y1: 0.95, x2: 0.55, y2: 0.85 },
      { x1: 0.55, y1: 0.85, x2: 0.55, y2: 0.65 },
      { x1: 0.55, y1: 0.65, x2: 0.65, y2: 0.55 },

      // Interlocking diagonal links
      { x1: 0.35, y1: 0.35, x2: 0.65, y2: 0.65 },
      { x1: 0.15, y1: 0.35, x2: 0.00, y2: 0.50 },
      { x1: 1.00, y1: 0.50, x2: 0.85, y2: 0.65 },
      { x1: 0.35, y1: 0.15, x2: 0.50, y2: 0.00 },
      { x1: 0.50, y1: 1.00, x2: 0.65, y2: 0.85 }
    ]
  };

  // =========================================================================
  // UTILITIES & HISTORY
  // =========================================================================
  let toastTimer = null;
  function showToast(msg) {
    if (!toastMsg) return;
    toastMsg.textContent = msg;
    toastMsg.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMsg.classList.remove("show");
    }, 2000);
  }

  function pushHistory() {
    state.history.push(JSON.parse(JSON.stringify(state.segments)));
    if (state.history.length > 50) state.history.shift();
  }

  function undo() {
    if (state.history.length === 0) {
      showToast("Nothing to undo");
      return;
    }
    state.segments = state.history.pop();
    state.selectedIndices.clear();
    state.offsetChainIndices.clear();
    state.offsetPreviewSegs = [];
    state.hoveredIndex = -1;
    generatePatCode();
    updateHint();
    render();
    showToast("Undone");
  }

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
    return { g: res.g, x: res.y, y: res.x - Math.floor(a / b) * res.y };
  }

  function formatNum(n) {
    if (Math.abs(n) < 1e-9) return "0";
    const rounded = Math.round(n * 1e7) / 1e7;
    return Number(rounded.toFixed(7)).toString();
  }

  function getActiveScale() {
    const val = parseFloat(patternScaleInput ? patternScaleInput.value : "");
    return !isNaN(val) && val > 0 ? val : DEFAULT_SCALE;
  }

  function getOffsetDistance() {
    const val = parseFloat(offsetDistanceInput ? offsetDistanceInput.value : "");
    return !isNaN(val) && val > 0 ? val : 0.05;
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
    const rawName = patternNameInput ? patternNameInput.value : "CHAINMAIL_RINGS";
    const name =
      (rawName || "CHAINMAIL_RINGS")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "_")
        .slice(0, 31) || "CHAINMAIL_RINGS";
    const desc = (patternDescInput ? patternDescInput.value : "").trim();
    const target = targetSoftwareSelect ? targetSoftwareSelect.value : "MODEL";
    const scale = getActiveScale();

    const lines = [];
    lines.push(`*${name}${desc ? ", " + desc : ""}`);
    if (target === "MODEL") lines.push(";%TYPE=MODEL");
    else if (target === "DRAFTING") lines.push(";%TYPE=DRAFTING");

    const dataLines = [];
    state.segments.forEach((seg) => {
      const patLine = segmentToPatLine(seg, scale);
      if (patLine) dataLines.push(patLine);
    });

    const fullText = lines.concat(dataLines).join("\n");
    if (patOutput) patOutput.value = fullText;
    if (patLineCount) patLineCount.textContent = `${dataLines.length} lines`;
    if (segmentCount) segmentCount.textContent = `${state.segments.length} segments`;
  }

  // =========================================================================
  // 3-POINT ARC GEOMETRY ENGINE
  // =========================================================================
  function buildThreePointArc(p1, p2, p3, numSegments) {
    const count = Math.max(2, Math.min(12, Math.round(numSegments)));
    const ax = p1.x, ay = p1.y;
    const bx = p2.x, by = p2.y;
    const cx = p3.x, cy = p3.y;

    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-7) {
      const segs = [];
      for (let i = 0; i < count; i++) {
        const t1 = i / count;
        const t2 = (i + 1) / count;
        segs.push({
          x1: Math.round((ax + (bx - ax) * t1) * 1e5) / 1e5,
          y1: Math.round((ay + (by - ay) * t1) * 1e5) / 1e5,
          x2: Math.round((ax + (bx - ax) * t2) * 1e5) / 1e5,
          y2: Math.round((ay + (by - ay) * t2) * 1e5) / 1e5
        });
      }
      return segs;
    }

    const aSq = ax * ax + ay * ay;
    const bSq = bx * bx + by * by;
    const cSq = cx * cx + cy * cy;

    const ux = (aSq * (by - cy) + bSq * (cy - ay) + cSq * (ay - by)) / d;
    const uy = (aSq * (cx - bx) + bSq * (ax - cx) + cSq * (bx - ax)) / d;
    const r = Math.hypot(ax - ux, ay - uy);

    const ang1 = Math.atan2(ay - uy, ax - ux);
    const ang2 = Math.atan2(by - uy, bx - ux);
    const ang3 = Math.atan2(cy - uy, cx - ux);

    const normAngle = (a) => {
      let res = (a - ang1) % (2 * Math.PI);
      if (res < 0) res += 2 * Math.PI;
      return res;
    };

    const a2 = normAngle(ang2);
    const a3 = normAngle(ang3);

    let sweep = a2;
    if (a3 > a2) {
      sweep = a2 - 2 * Math.PI;
    }

    const pts = [];
    for (let i = 0; i <= count; i++) {
      const ang = ang1 + (sweep * i) / count;
      const x = Math.max(0, Math.min(1, Math.round((ux + r * Math.cos(ang)) * 1e5) / 1e5));
      const y = Math.max(0, Math.min(1, Math.round((uy + r * Math.sin(ang)) * 1e5) / 1e5));
      pts.push({ x, y });
    }

    const segs = [];
    for (let i = 0; i < count; i++) {
      if (Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) > 1e-5) {
        segs.push({
          x1: pts[i].x,
          y1: pts[i].y,
          x2: pts[i + 1].x,
          y2: pts[i + 1].y
        });
      }
    }
    return segs;
  }

  // =========================================================================
  // OFFSET, CONNECTED CHAIN (TAB) & MITERED TRIM / EXTEND ENGINE
  // =========================================================================
  function pointsClose(x1, y1, x2, y2, eps = 1e-3) {
    return Math.hypot(x2 - x1, y2 - y1) <= eps;
  }

  function segmentsShareVertex(a, b, eps = 1e-3) {
    return (
      pointsClose(a.x1, a.y1, b.x1, b.y1, eps) ||
      pointsClose(a.x1, a.y1, b.x2, b.y2, eps) ||
      pointsClose(a.x2, a.y2, b.x1, b.y1, eps) ||
      pointsClose(a.x2, a.y2, b.x2, b.y2, eps)
    );
  }

  function findConnectedChain(startIdx) {
    const visited = new Set();
    if (startIdx < 0 || startIdx >= state.segments.length) return visited;

    const queue = [startIdx];
    visited.add(startIdx);

    while (queue.length > 0) {
      const currIdx = queue.shift();
      const currSeg = state.segments[currIdx];
      for (let i = 0; i < state.segments.length; i++) {
        if (visited.has(i)) continue;
        if (segmentsShareVertex(currSeg, state.segments[i])) {
          visited.add(i);
          queue.push(i);
        }
      }
    }
    return visited;
  }

  function lineLineIntersection(a, b) {
    const x1 = a.x1, y1 = a.y1, x2 = a.x2, y2 = a.y2;
    const x3 = b.x1, y3 = b.y1, x4 = b.x2, y4 = b.y2;
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-8) return null;
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
    return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
  }

  function computeRawOffset(seg, dist, side) {
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    const nx = (-dy / len) * dist * side;
    const ny = (dx / len) * dist * side;
    return {
      x1: seg.x1 + nx,
      y1: seg.y1 + ny,
      x2: seg.x2 + nx,
      y2: seg.y2 + ny
    };
  }

  function computeSideForPoint(seg, pt) {
    const cross = (seg.x2 - seg.x1) * (pt.y - seg.y1) - (seg.y2 - seg.y1) * (pt.x - seg.x1);
    return cross >= 0 ? 1 : -1;
  }

  function computeMultipleOffsetWithTrim(sourceSegs, refSeg, dist, rawNormPt) {
    if (!sourceSegs.length || !refSeg) return [];
    const side = computeSideForPoint(refSeg, rawNormPt);
    const offsets = sourceSegs
      .map((s) => computeRawOffset(s, dist, side))
      .filter(Boolean);

    // Miter trim/extend adjacent segments
    for (let i = 0; i < sourceSegs.length; i++) {
      for (let j = i + 1; j < sourceSegs.length; j++) {
        const a = sourceSegs[i];
        const b = sourceSegs[j];
        const oa = offsets[i];
        const ob = offsets[j];
        if (!oa || !ob) continue;

        const inter = lineLineIntersection(oa, ob);
        if (!inter) continue;

        if (pointsClose(a.x2, a.y2, b.x1, b.y1)) {
          oa.x2 = inter.x; oa.y2 = inter.y;
          ob.x1 = inter.x; ob.y1 = inter.y;
        } else if (pointsClose(a.x2, a.y2, b.x2, b.y2)) {
          oa.x2 = inter.x; oa.y2 = inter.y;
          ob.x2 = inter.x; ob.y2 = inter.y;
        } else if (pointsClose(a.x1, a.y1, b.x1, b.y1)) {
          oa.x1 = inter.x; oa.y1 = inter.y;
          ob.x1 = inter.x; ob.y1 = inter.y;
        } else if (pointsClose(a.x1, a.y1, b.x2, b.y2)) {
          oa.x1 = inter.x; oa.y1 = inter.y;
          ob.x2 = inter.x; ob.y2 = inter.y;
        }
      }
    }

    return offsets.map((s) => ({
      x1: Math.max(0, Math.min(1, Math.round(s.x1 * 1e5) / 1e5)),
      y1: Math.max(0, Math.min(1, Math.round(s.y1 * 1e5) / 1e5)),
      x2: Math.max(0, Math.min(1, Math.round(s.x2 * 1e5) / 1e5)),
      y2: Math.max(0, Math.min(1, Math.round(s.y2 * 1e5) / 1e5))
    }));
  }

  function updateOffsetPreview(rawNormPt) {
    const dist = getOffsetDistance();
    state.offsetChainIndices.clear();

    if (state.selectedIndices.size > 1) {
      const sourceSegs = Array.from(state.selectedIndices)
        .filter((idx) => state.segments[idx])
        .map((idx) => state.segments[idx]);
      const refSeg =
        state.hoveredIndex !== -1 && state.selectedIndices.has(state.hoveredIndex)
          ? state.segments[state.hoveredIndex]
          : sourceSegs[0];
      state.offsetPreviewSegs = computeMultipleOffsetWithTrim(sourceSegs, refSeg, dist, rawNormPt);
      return;
    }

    if (state.hoveredIndex !== -1 && state.segments[state.hoveredIndex]) {
      if (state.offsetChainMode) {
        const chain = findConnectedChain(state.hoveredIndex);
        state.offsetChainIndices = chain;
        const sourceSegs = Array.from(chain)
          .filter((idx) => state.segments[idx])
          .map((idx) => state.segments[idx]);
        const refSeg = state.segments[state.hoveredIndex];
        state.offsetPreviewSegs = computeMultipleOffsetWithTrim(sourceSegs, refSeg, dist, rawNormPt);
      } else {
        const seg = state.segments[state.hoveredIndex];
        state.offsetPreviewSegs = computeMultipleOffsetWithTrim([seg], seg, dist, rawNormPt);
      }
    } else {
      state.offsetPreviewSegs = [];
    }
  }

  // =========================================================================
  // CANCEL CURRENT ACTION (RIGHT-CLICK / ESC)
  // =========================================================================
  function cancelCurrentAction() {
    let canceled = false;

    if (state.isDrawing || state.arcStep > 0) {
      state.isDrawing = false;
      state.startPt = null;
      state.arcStep = 0;
      state.arcEndPt = null;
      canceled = true;
    }

    if (state.isErasing) {
      state.isErasing = false;
      state.eraseHistoryPushed = false;
      canceled = true;
    }

    if (state.isBoxSelecting) {
      state.isBoxSelecting = false;
      state.boxStartScreen = null;
      state.boxEndScreen = null;
      canceled = true;
    }

    if (state.isDraggingSelection) {
      state.segments = JSON.parse(JSON.stringify(state.dragOriginSegments));
      state.isDraggingSelection = false;
      state.dragStartNorm = null;
      generatePatCode();
      canceled = true;
    }

    if (state.isScalingSelection) {
      state.segments = JSON.parse(JSON.stringify(state.scaleOriginSegments));
      state.isScalingSelection = false;
      state.scaleCenterNorm = null;
      generatePatCode();
      canceled = true;
    }

    if (state.tool === "offset") {
      if (state.offsetChainMode || state.offsetPreviewSegs.length > 0 || state.selectedIndices.size > 0) {
        state.offsetChainMode = false;
        state.offsetChainIndices.clear();
        state.offsetPreviewSegs = [];
        state.selectedIndices.clear();
        state.hoveredIndex = -1;
        canceled = true;
      }
    } else if (state.selectedIndices.size > 0) {
      state.selectedIndices.clear();
      canceled = true;
    }

    canvasWrapper.style.cursor =
      state.tool === "erase"
        ? "pointer"
        : state.tool === "select"
        ? "default"
        : "crosshair";

    updateHint();
    render();
    if (canceled) {
      showToast("Action canceled");
    }
  }

  // =========================================================================
  // CAMERA (ZOOM + PAN), UNIFIED SNAPS & CANVAS RENDERING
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
    return { x: originX + nx * cellPx, y: originY - ny * cellPx };
  }

  function screenToNorm(sx, sy, applySnap = true, allowVertexSnap = true) {
    const { cellPx, originX, originY } = state.viewport;
    let nx = (sx - originX) / cellPx;
    let ny = (originY - sy) / cellPx;

    state.snappedToVertex = false;
    state.snappedToGrid = false;

    if (applySnap && state.snap) {
      if (allowVertexSnap) {
        const vtx = findClosestVertexScreen(sx, sy, VERTEX_SNAP_PX);
        if (vtx) {
          state.snappedToVertex = true;
          return { x: vtx.x, y: vtx.y };
        }
      }
      const step = 1 / state.subdivisions;
      nx = Math.round(nx / step) * step;
      ny = Math.round(ny / step) * step;
      state.snappedToGrid = true;
    }

    nx = Math.max(0, Math.min(1, Math.round(nx * 1e5) / 1e5));
    ny = Math.max(0, Math.min(1, Math.round(ny * 1e5) / 1e5));
    return { x: nx, y: ny };
  }

  function findClosestVertexScreen(sx, sy, maxDistPx = VERTEX_SNAP_PX) {
    let bestDist = maxDistPx;
    let bestPt = null;

    for (let i = 0; i < state.segments.length; i++) {
      const seg = state.segments[i];
      const p1 = normToScreen(seg.x1, seg.y1);
      const d1 = Math.hypot(sx - p1.x, sy - p1.y);
      if (d1 < bestDist) {
        bestDist = d1;
        bestPt = { x: seg.x1, y: seg.y1 };
      }

      const p2 = normToScreen(seg.x2, seg.y2);
      const d2 = Math.hypot(sx - p2.x, sy - p2.y);
      if (d2 < bestDist) {
        bestDist = d2;
        bestPt = { x: seg.x2, y: seg.y2 };
      }
    }

    return bestPt;
  }

  function distPointToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-9) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function findClosestSegment(sx, sy, thresholdPx = 10) {
    let bestIdx = -1;
    let bestDist = thresholdPx;
    for (let i = 0; i < state.segments.length; i++) {
      const seg = state.segments[i];
      const p1 = normToScreen(seg.x1, seg.y1);
      const p2 = normToScreen(seg.x2, seg.y2);
      const d = distPointToSegment(sx, sy, p1.x, p1.y, p2.x, p2.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function eraseAtScreenPos(sx, sy) {
    const idx = findClosestSegment(sx, sy, 10);
    if (idx !== -1) {
      if (!state.eraseHistoryPushed) {
        pushHistory();
        state.eraseHistoryPushed = true;
      }
      state.segments.splice(idx, 1);
      state.selectedIndices.delete(idx);
      state.hoveredIndex = -1;
      generatePatCode();
      render();
    }
  }

  function getSelectionBounds() {
    if (state.selectedIndices.size === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    state.selectedIndices.forEach((idx) => {
      const s = state.segments[idx];
      if (!s) return;
      minX = Math.min(minX, s.x1, s.x2);
      minY = Math.min(minY, s.y1, s.y2);
      maxX = Math.max(maxX, s.x1, s.x2);
      maxY = Math.max(maxY, s.y1, s.y2);
    });
    if (!isFinite(minX)) return null;
    return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }

  function getScaleHandlesScreen(bounds) {
    const pTL = normToScreen(bounds.minX, bounds.maxY);
    const pBR = normToScreen(bounds.maxX, bounds.minY);
    return [
      { x: pTL.x - 6, y: pTL.y - 6 },
      { x: pBR.x + 6, y: pTL.y - 6 },
      { x: pBR.x + 6, y: pBR.y + 6 },
      { x: pTL.x - 6, y: pBR.y + 6 }
    ];
  }

  function hitTestScaleHandle(sx, sy) {
    const bounds = getSelectionBounds();
    if (!bounds) return false;
    const handles = getScaleHandlesScreen(bounds);
    return handles.some((h) => Math.abs(sx - h.x) <= 7 && Math.abs(sy - h.y) <= 7);
  }

  function scaleSelectionByFactor(factor) {
    if (state.selectedIndices.size === 0) {
      showToast("Select one or more vectors first");
      return;
    }
    const bounds = getSelectionBounds();
    if (!bounds) return;
    pushHistory();
    state.selectedIndices.forEach((idx) => {
      const s = state.segments[idx];
      if (!s) return;
      state.segments[idx] = {
        x1: Math.max(0, Math.min(1, Math.round((bounds.cx + (s.x1 - bounds.cx) * factor) * 1e5) / 1e5)),
        y1: Math.max(0, Math.min(1, Math.round((bounds.cy + (s.y1 - bounds.cy) * factor) * 1e5) / 1e5)),
        x2: Math.max(0, Math.min(1, Math.round((bounds.cx + (s.x2 - bounds.cx) * factor) * 1e5) / 1e5)),
        y2: Math.max(0, Math.min(1, Math.round((bounds.cy + (s.y2 - bounds.cy) * factor) * 1e5) / 1e5))
      };
    });
    generatePatCode();
    render();
    showToast(`Scaled ${Math.round(factor * 100)}%`);
  }

  function render() {
    const rect = canvasWrapper.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const { cellPx, originX, originY, zoom } = state.viewport;

    ctx.clearRect(0, 0, w, h);

    // 1. Center Cell Grid Subdivisions
    const stepPx = cellPx / state.subdivisions;
    ctx.strokeStyle = "rgba(100, 116, 139, 0.35)";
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
    if (state.snap && stepPx >= 8) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.45)";
      for (let i = 0; i <= state.subdivisions; i++) {
        for (let j = 0; j <= state.subdivisions; j++) {
          ctx.fillRect(originX + i * stepPx - 1.2, originY - j * stepPx - 1.2, 2.4, 2.4);
        }
      }
    }

    // 2. Neighboring Tiles (3x3 or 5x5) and Center Cell Segments
    const halfTiles = Math.floor(state.tileMode / 2);
    for (let tx = -halfTiles; tx <= halfTiles; tx++) {
      for (let ty = -halfTiles; ty <= halfTiles; ty++) {
        const isCenter = tx === 0 && ty === 0;
        const offsetX = tx * cellPx;
        const offsetY = -ty * cellPx;

        if (!isCenter) {
          ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
          ctx.lineWidth = 1;
          ctx.strokeRect(originX + offsetX, originY - cellPx + offsetY, cellPx, cellPx);
        }

        state.segments.forEach((seg, idx) => {
          const p1 = normToScreen(seg.x1, seg.y1);
          const p2 = normToScreen(seg.x2, seg.y2);
          const isSelected = state.selectedIndices.has(idx);
          const isInChain = state.offsetChainIndices.has(idx);

          ctx.beginPath();
          ctx.moveTo(p1.x + offsetX, p1.y + offsetY);
          ctx.lineTo(p2.x + offsetX, p2.y + offsetY);

          if (isCenter && state.tool === "erase" && idx === state.hoveredIndex) {
            ctx.strokeStyle = "#ef4444";
            ctx.lineWidth = 3.2;
          } else if (
            isCenter &&
            state.tool === "offset" &&
            (idx === state.hoveredIndex || isSelected || isInChain)
          ) {
            ctx.strokeStyle = "#10b981";
            ctx.lineWidth = 3.2;
          } else if (isCenter && isSelected) {
            ctx.strokeStyle = "#f59e0b";
            ctx.lineWidth = 3;
          } else if (isCenter && state.tool === "select" && idx === state.hoveredIndex) {
            ctx.strokeStyle = "#fbbf24";
            ctx.lineWidth = 2.6;
          } else if (isCenter) {
            ctx.strokeStyle = "#f8fafc";
            ctx.lineWidth = 2.2;
          } else {
            ctx.strokeStyle = isSelected ? "rgba(245, 158, 11, 0.35)" : "rgba(125, 211, 252, 0.42)";
            ctx.lineWidth = 1.4;
          }
          ctx.stroke();

          if (isCenter) {
            ctx.fillStyle = isSelected ? "#f59e0b" : "#38bdf8";
            ctx.beginPath();
            ctx.arc(p1.x, p1.y, isSelected ? 3.2 : 2.6, 0, Math.PI * 2);
            ctx.arc(p2.x, p2.y, isSelected ? 3.2 : 2.6, 0, Math.PI * 2);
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

    // 4. Selection Bounding Box & Scale Handles
    if (state.tool === "select" && state.selectedIndices.size > 0 && !state.isBoxSelecting) {
      const bounds = getSelectionBounds();
      if (bounds) {
        const pTL = normToScreen(bounds.minX, bounds.maxY);
        const pBR = normToScreen(bounds.maxX, bounds.minY);
        const bw = pBR.x - pTL.x;
        const bh = pBR.y - pTL.y;

        ctx.save();
        ctx.strokeStyle = "rgba(245, 158, 11, 0.7)";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(pTL.x - 6, pTL.y - 6, bw + 12, bh + 12);
        ctx.setLineDash([]);

        const handles = getScaleHandlesScreen(bounds);
        for (const hd of handles) {
          ctx.fillStyle = "#f59e0b";
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 1.5;
          ctx.fillRect(hd.x - 4, hd.y - 4, 8, 8);
          ctx.strokeRect(hd.x - 4, hd.y - 4, 8, 8);
        }
        ctx.restore();
      }
    }

    // 5. Selection Box (Marquee)
    if (state.isBoxSelecting && state.boxStartScreen && state.boxEndScreen) {
      const bx = Math.min(state.boxStartScreen.x, state.boxEndScreen.x);
      const by = Math.min(state.boxStartScreen.y, state.boxEndScreen.y);
      const bw = Math.abs(state.boxEndScreen.x - state.boxStartScreen.x);
      const bh = Math.abs(state.boxEndScreen.y - state.boxStartScreen.y);

      ctx.save();
      ctx.fillStyle = "rgba(245, 158, 11, 0.12)";
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
    }

    // 6. Offset Live Preview
    if (state.tool === "offset" && state.offsetPreviewSegs.length > 0) {
      ctx.save();
      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      for (const os of state.offsetPreviewSegs) {
        const p1 = normToScreen(os.x1, os.y1);
        const p2 = normToScreen(os.x2, os.y2);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Live Stroke Preview
    if (state.tool === "arc" && state.arcStep > 0 && state.startPt && state.currentPt) {
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);

      if (state.arcStep === 1) {
        const p1 = normToScreen(state.startPt.x, state.startPt.y);
        const p2 = normToScreen(state.currentPt.x, state.currentPt.y);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      } else if (state.arcStep === 2 && state.arcEndPt) {
        const arcSegs = buildThreePointArc(
          state.startPt,
          state.arcEndPt,
          state.currentPt,
          state.arcSegments
        );
        for (const seg of arcSegs) {
          const p1 = normToScreen(seg.x1, seg.y1);
          const p2 = normToScreen(seg.x2, seg.y2);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (state.isDrawing && state.startPt && state.currentPt) {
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

    // 8. Clear CAD Snap Symbols
    if (
      state.currentPt &&
      state.tool !== "erase" &&
      state.tool !== "select" &&
      state.tool !== "offset" &&
      !state.isPanning
    ) {
      const cp = normToScreen(state.currentPt.x, state.currentPt.y);

      if (state.snappedToVertex) {
        ctx.save();
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 2.2;
        ctx.fillStyle = "rgba(245, 158, 11, 0.25)";
        ctx.fillRect(cp.x - 6, cp.y - 6, 12, 12);
        ctx.strokeRect(cp.x - 6, cp.y - 6, 12, 12);
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (state.snappedToGrid) {
        ctx.save();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.8;
        ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
        ctx.beginPath();
        ctx.moveTo(cp.x, cp.y - 6);
        ctx.lineTo(cp.x + 6, cp.y);
        ctx.lineTo(cp.x, cp.y + 6);
        ctx.lineTo(cp.x - 6, cp.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // =========================================================================
  // GEOMETRIC SHAPE BUILDERS & SELECTION HELPERS
  // =========================================================================
  function buildRegularPolygon(p1, p2, sides) {
    const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (r < 1e-4) return [];

    const cx = p1.x;
    const cy = p1.y;
    const rotationOffset = Math.atan2(p2.y - p1.y, p2.x - p1.x);

    const pts = [];
    for (let i = 0; i < sides; i++) {
      const angle = rotationOffset + (i * 2 * Math.PI) / sides;
      const x = Math.max(0, Math.min(1, Math.round((cx + r * Math.cos(angle)) * 1e5) / 1e5));
      const y = Math.max(0, Math.min(1, Math.round((cy + r * Math.sin(angle)) * 1e5) / 1e5));
      pts.push({ x, y });
    }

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

    if (tool === "circle") return buildRegularPolygon(p1, p2, state.circleSides);

    return [];
  }

  function copySelectedSegments() {
    if (state.selectedIndices.size === 0) {
      showToast("Select one or more vectors first");
      return;
    }
    state.clipboard = Array.from(state.selectedIndices)
      .filter((idx) => state.segments[idx])
      .map((idx) => ({ ...state.segments[idx] }));
    showToast(`Copied ${state.clipboard.length} vector(s)`);
  }

  function pasteSegments() {
    if (state.clipboard.length === 0) {
      showToast("Clipboard is empty");
      return;
    }
    pushHistory();
    const step = 1 / state.subdivisions;
    const newSelection = new Set();
    const pasted = state.clipboard.map((seg) => {
      const x1 = Math.max(0, Math.min(1, Math.round((seg.x1 + step) * 1e5) / 1e5));
      const y1 = Math.max(0, Math.min(1, Math.round((seg.y1 + step) * 1e5) / 1e5));
      const x2 = Math.max(0, Math.min(1, Math.round((seg.x2 + step) * 1e5) / 1e5));
      const y2 = Math.max(0, Math.min(1, Math.round((seg.y2 + step) * 1e5) / 1e5));
      return { x1, y1, x2, y2 };
    });

    const startIdx = state.segments.length;
    state.segments.push(...pasted);
    pasted.forEach((_, i) => newSelection.add(startIdx + i));
    state.selectedIndices = newSelection;

    if (state.tool !== "select") {
      setTool("select");
    }
    generatePatCode();
    render();
    showToast(`Pasted ${pasted.length} vector(s)`);
  }

  function deleteSelectedSegments() {
    if (state.selectedIndices.size === 0) return;
    pushHistory();
    state.segments = state.segments.filter((_, idx) => !state.selectedIndices.has(idx));
    state.selectedIndices.clear();
    state.hoveredIndex = -1;
    generatePatCode();
    render();
    showToast("Selected vectors deleted");
  }

  // =========================================================================
  // ZOOM, PAN, SCROLL SEGMENTS & INTERACTION EVENTS
  // =========================================================================
  function getMousePos(e) {
    const rect = canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  }

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    cancelCurrentAction();
  });

  canvas.addEventListener("mousedown", (e) => {
    const { sx, sy } = getMousePos(e);

    // Panning (middle button or Space + left button)
    if (e.button === 1 || (e.button === 0 && state.spacePressed)) {
      e.preventDefault();
      state.isPanning = true;
      state.lastPanScreen = { x: sx, y: sy };
      canvasWrapper.style.cursor = "grabbing";
      return;
    }

    if (e.button !== 0) return;

    const allowVertexSnap =
      state.tool !== "erase" && state.tool !== "select" && state.tool !== "offset";
    const normPt = screenToNorm(sx, sy, true, allowVertexSnap);
    const rawNormPt = screenToNorm(sx, sy, false, false);

    // ERASE
    if (state.tool === "erase") {
      state.isErasing = true;
      state.eraseHistoryPushed = false;
      eraseAtScreenPos(sx, sy);
      return;
    }

    // OFFSET
    if (state.tool === "offset") {
      updateOffsetPreview(rawNormPt);
      if (state.offsetPreviewSegs.length > 0) {
        pushHistory();
        state.segments.push(...state.offsetPreviewSegs);
        generatePatCode();
        render();
        showToast(`Created ${state.offsetPreviewSegs.length} offset segment(s)`);
      }
      return;
    }

    // SELECT
    if (state.tool === "select") {
      if (state.selectedIndices.size > 0 && hitTestScaleHandle(sx, sy)) {
        const bounds = getSelectionBounds();
        if (bounds) {
          pushHistory();
          state.isScalingSelection = true;
          state.scaleCenterNorm = { x: bounds.cx, y: bounds.cy };
          const centerScreen = normToScreen(bounds.cx, bounds.cy);
          state.scaleStartDist = Math.max(4, Math.hypot(sx - centerScreen.x, sy - centerScreen.y));
          state.scaleOriginSegments = JSON.parse(JSON.stringify(state.segments));
          return;
        }
      }

      const hitIdx = findClosestSegment(sx, sy);
      if (hitIdx !== -1) {
        if (e.shiftKey) {
          if (state.selectedIndices.has(hitIdx)) state.selectedIndices.delete(hitIdx);
          else state.selectedIndices.add(hitIdx);
        } else if (!state.selectedIndices.has(hitIdx)) {
          state.selectedIndices.clear();
          state.selectedIndices.add(hitIdx);
        }
        pushHistory();
        state.isDraggingSelection = true;
        state.dragStartNorm = normPt;
        state.dragOriginSegments = JSON.parse(JSON.stringify(state.segments));
        updateHint();
        render();
      } else {
        if (!e.shiftKey) state.selectedIndices.clear();
        state.isBoxSelecting = true;
        state.boxStartScreen = { x: sx, y: sy };
        state.boxEndScreen = { x: sx, y: sy };
        updateHint();
        render();
      }
      return;
    }

    // 3-POINT ARC
    if (state.tool === "arc") {
      if (state.arcStep === 0) {
        state.startPt = normPt;
        state.arcStep = 1;
      } else if (state.arcStep === 1) {
        if (Math.hypot(normPt.x - state.startPt.x, normPt.y - state.startPt.y) > 1e-4) {
          state.arcEndPt = normPt;
          state.arcStep = 2;
        }
      } else if (state.arcStep === 2) {
        const arcSegs = buildThreePointArc(
          state.startPt,
          state.arcEndPt,
          normPt,
          state.arcSegments
        );
        if (arcSegs.length > 0) {
          pushHistory();
          state.segments.push(...arcSegs);
          generatePatCode();
        }
        state.arcStep = 0;
        state.startPt = null;
        state.arcEndPt = null;
      }
      updateHint();
      render();
      return;
    }

    // LINE / POLYLINE / RECT / CIRCLE
    if (!state.isDrawing) {
      state.isDrawing = true;
      state.startPt = normPt;
    } else {
      const segs = buildShapeSegments(state.tool, state.startPt, normPt);
      if (segs.length > 0) {
        pushHistory();
        state.segments.push(...segs);
        generatePatCode();
      }
      if (state.tool === "polyline") {
        state.startPt = normPt;
      } else {
        state.isDrawing = false;
        state.startPt = null;
      }
    }
    updateHint();
    render();
  });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();

    if (state.tool === "arc" && state.arcStep === 2) {
      const delta = e.deltaY < 0 ? 1 : -1;
      state.arcSegments = Math.max(2, Math.min(12, state.arcSegments + delta));
      updateHint();
      render();
      showToast(`Arc segments: ${state.arcSegments}`);
      return;
    }

    if (state.tool === "circle" && state.isDrawing) {
      const delta = e.deltaY < 0 ? 1 : -1;
      state.circleSides = Math.max(3, Math.min(16, state.circleSides + delta));
      updateHint();
      render();
      showToast(`Sides: ${state.circleSides}`);
      return;
    }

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

    if (state.isPanning) {
      state.viewport.panX += sx - state.lastPanScreen.x;
      state.viewport.panY += sy - state.lastPanScreen.y;
      state.lastPanScreen = { x: sx, y: sy };
      updateViewportMetrics();
      render();
      return;
    }

    const allowVertexSnap =
      state.tool !== "erase" && state.tool !== "select" && state.tool !== "offset";
    const normPt = screenToNorm(sx, sy, true, allowVertexSnap);
    const rawNormPt = screenToNorm(sx, sy, false, false);
    state.currentPt = normPt;
    state.lastRawNormPt = rawNormPt;

    const scale = getActiveScale();
    let snapTag = "";
    if (allowVertexSnap && state.snap) {
      if (state.snappedToVertex) snapTag = " • ENDPOINT";
      else if (state.snappedToGrid) snapTag = " • GRID";
    }
    if (coordsReadout) {
      coordsReadout.textContent = `X: ${(normPt.x * scale).toFixed(2)} | Y: ${(normPt.y * scale).toFixed(2)}${snapTag}`;
    }

    if (state.tool === "offset") {
      state.hoveredIndex = findClosestSegment(sx, sy);
      updateOffsetPreview(rawNormPt);
      canvasWrapper.style.cursor =
        state.hoveredIndex !== -1 || state.selectedIndices.size > 1 ? "copy" : "crosshair";
      render();
      return;
    }

    if (state.tool === "select") {
      if (state.isScalingSelection && state.scaleCenterNorm) {
        const centerScreen = normToScreen(state.scaleCenterNorm.x, state.scaleCenterNorm.y);
        const curDist = Math.max(4, Math.hypot(sx - centerScreen.x, sy - centerScreen.y));
        const factor = Math.max(0.1, Math.min(5, curDist / state.scaleStartDist));
        const { x: cx, y: cy } = state.scaleCenterNorm;

        state.selectedIndices.forEach((idx) => {
          const orig = state.scaleOriginSegments[idx];
          if (!orig) return;
          state.segments[idx] = {
            x1: Math.max(0, Math.min(1, Math.round((cx + (orig.x1 - cx) * factor) * 1e5) / 1e5)),
            y1: Math.max(0, Math.min(1, Math.round((cy + (orig.y1 - cy) * factor) * 1e5) / 1e5)),
            x2: Math.max(0, Math.min(1, Math.round((cx + (orig.x2 - cx) * factor) * 1e5) / 1e5)),
            y2: Math.max(0, Math.min(1, Math.round((cy + (orig.y2 - cy) * factor) * 1e5) / 1e5))
          };
        });
        generatePatCode();
        render();
        return;
      }

      if (state.isDraggingSelection && state.dragStartNorm) {
        const dx = normPt.x - state.dragStartNorm.x;
        const dy = normPt.y - state.dragStartNorm.y;
        state.selectedIndices.forEach((idx) => {
          const orig = state.dragOriginSegments[idx];
          if (!orig) return;
          state.segments[idx] = {
            x1: Math.max(0, Math.min(1, Math.round((orig.x1 + dx) * 1e5) / 1e5)),
            y1: Math.max(0, Math.min(1, Math.round((orig.y1 + dy) * 1e5) / 1e5)),
            x2: Math.max(0, Math.min(1, Math.round((orig.x2 + dx) * 1e5) / 1e5)),
            y2: Math.max(0, Math.min(1, Math.round((orig.y2 + dy) * 1e5) / 1e5))
          };
        });
        generatePatCode();
        render();
        return;
      }

      if (state.isBoxSelecting) {
        state.boxEndScreen = { x: sx, y: sy };
        render();
        return;
      }

      const hitHandle = hitTestScaleHandle(sx, sy);
      if (hitHandle) {
        canvasWrapper.style.cursor = "nwse-resize";
        state.hoveredIndex = -1;
      } else {
        state.hoveredIndex = findClosestSegment(sx, sy);
        canvasWrapper.style.cursor = state.hoveredIndex !== -1 ? "move" : "default";
      }
      render();
      return;
    }

    if (state.tool === "erase") {
      if (state.isErasing) {
        eraseAtScreenPos(sx, sy);
        return;
      }
      state.hoveredIndex = findClosestSegment(sx, sy);
    } else {
      state.hoveredIndex = -1;
    }

    render();
  });

  window.addEventListener("mouseup", () => {
    if (state.isErasing) {
      state.isErasing = false;
      state.eraseHistoryPushed = false;
    }

    if (state.isPanning) {
      state.isPanning = false;
      canvasWrapper.style.cursor = state.spacePressed
        ? "grab"
        : state.tool === "erase"
        ? "pointer"
        : state.tool === "select"
        ? "default"
        : "crosshair";
      render();
    }

    if (state.isScalingSelection) {
      state.isScalingSelection = false;
      state.scaleCenterNorm = null;
      canvasWrapper.style.cursor = "default";
      render();
    }

    if (state.isDraggingSelection) {
      state.isDraggingSelection = false;
      state.dragStartNorm = null;
      canvasWrapper.style.cursor = "move";
      render();
    }

    if (state.isBoxSelecting && state.boxStartScreen && state.boxEndScreen) {
      const minX = Math.min(state.boxStartScreen.x, state.boxEndScreen.x);
      const maxX = Math.max(state.boxStartScreen.x, state.boxEndScreen.x);
      const minY = Math.min(state.boxStartScreen.y, state.boxEndScreen.y);
      const maxY = Math.max(state.boxStartScreen.y, state.boxEndScreen.y);

      state.segments.forEach((seg, idx) => {
        const p1 = normToScreen(seg.x1, seg.y1);
        const p2 = normToScreen(seg.x2, seg.y2);
        const p1In = p1.x >= minX && p1.x <= maxX && p1.y >= minY && p1.y <= maxY;
        const p2In = p2.x >= minX && p2.x <= maxX && p2.y >= minY && p2.y <= maxY;
        if (p1In || p2In) {
          state.selectedIndices.add(idx);
        }
      });

      state.isBoxSelecting = false;
      state.boxStartScreen = null;
      state.boxEndScreen = null;
      updateHint();
      render();
    }
  });

  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") return;

    if (e.code === "Space") {
      e.preventDefault();
      state.spacePressed = true;
      if (!state.isPanning) canvasWrapper.style.cursor = "grab";
      return;
    }

    if (e.key === "Escape") {
      cancelCurrentAction();
      return;
    }

    if (e.key === "Tab" && state.tool === "offset") {
      e.preventDefault();
      state.offsetChainMode = !state.offsetChainMode;
      updateOffsetPreview(state.lastRawNormPt);
      updateHint();
      render();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
      copySelectedSegments();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
      pasteSegments();
      return;
    }

    if (e.key === "Delete" || e.key === "Backspace") {
      deleteSelectedSegments();
      return;
    }

    if (e.key === "+" || e.key === "=") {
      scaleSelectionByFactor(1.1);
      return;
    }

    if (e.key === "-") {
      scaleSelectionByFactor(0.9);
      return;
    }

    const k = e.key.toLowerCase();
    if (k === "l") setTool("line");
    else if (k === "p") setTool("polyline");
    else if (k === "a") setTool("arc");
    else if (k === "c") setTool("circle");
    else if (k === "r") setTool("rect");
    else if (k === "s") setTool("select");
    else if (k === "o") setTool("offset");
    else if (k === "e") setTool("erase");
    else if (k === "z") undo();
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      state.spacePressed = false;
      if (!state.isPanning) {
        canvasWrapper.style.cursor =
          state.tool === "erase"
            ? "pointer"
            : state.tool === "select"
            ? "default"
            : "crosshair";
      }
    }
  });

  window.addEventListener("resize", resizeCanvas);

  function setTool(toolName) {
    state.tool = toolName;
    state.isDrawing = false;
    state.arcStep = 0;
    state.arcEndPt = null;
    state.isErasing = false;
    state.eraseHistoryPushed = false;
    state.offsetChainMode = false;
    state.offsetChainIndices.clear();
    state.offsetPreviewSegs = [];
    state.snappedToVertex = false;
    state.snappedToGrid = false;
    state.startPt = null;
    state.hoveredIndex = -1;
    if (toolName !== "select" && toolName !== "offset") {
      state.selectedIndices.clear();
    }

    toolButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === toolName);
    });

    canvasWrapper.style.cursor =
      toolName === "erase"
        ? "pointer"
        : toolName === "select"
        ? "default"
        : "crosshair";
    updateHint();
    render();
  }

  function updateHint() {
    const hints = {
      select:
        state.selectedIndices.size > 0
          ? `${state.selectedIndices.size} selected — Drag to move | Corner handles or +/- to scale | Press O for trimmed Offset.`
          : "Click a vector or drag a box to select (Shift+Click for multi-select).",
      offset:
        state.selectedIndices.size > 1
          ? `Multi-offset (${state.selectedIndices.size} selected) — Move cursor inside/outside and click (Right-click to cancel).`
          : state.offsetChainMode
          ? `Chain mode ON — Hover a vector to offset all connected segments at ${getOffsetDistance()} (Tab: single | Right-click: cancel).`
          : `Hover any vector to offset at ${getOffsetDistance()} (Tab: preview connected chain | Right-click: cancel).`,
      line: state.isDrawing
        ? "Click the line endpoint (Snaps toggle grid & endpoints | Right-click/Esc to cancel)."
        : "Click inside the blue cell to start a line.",
      polyline: state.isDrawing
        ? "Click to continue the polyline (Right-click or Esc to finish)."
        : "Click to start a chain of connected segments.",
      arc:
        state.arcStep === 0
          ? "3-Point Arc: Click the start point."
          : state.arcStep === 1
          ? "3-Point Arc: Click the end point."
          : `3-Point Arc: Move cursor to curve & click | Scroll: segments (${state.arcSegments}/12)`,
      circle: state.isDrawing
        ? `Polygon / Circle (${state.circleSides} sides) — Move to set radius & angle | Scroll: sides (3–16)`
        : `Click center to draw a Polygon / Circle (${state.circleSides} sides | Scroll while drawing to change).`,
      rect: state.isDrawing
        ? "Click the opposite corner of the rectangle (Right-click to cancel)."
        : "Click the first corner of the rectangle.",
      erase: "Click or hold and drag over white line segments to delete them."
    };
    if (statusHint) statusHint.textContent = hints[state.tool] || "";
  }

  // Event Listeners
  toolButtons.forEach((btn) => {
    btn.addEventListener("click", () => setTool(btn.dataset.tool));
  });

  if (btnCopySel) btnCopySel.addEventListener("click", copySelectedSegments);
  if (btnPasteSel) btnPasteSel.addEventListener("click", pasteSegments);
  if (btnScaleUp) btnScaleUp.addEventListener("click", () => scaleSelectionByFactor(1.1));
  if (btnScaleDown) btnScaleDown.addEventListener("click", () => scaleSelectionByFactor(0.9));

  if (offsetDistanceInput) {
    offsetDistanceInput.addEventListener("input", () => {
      state.offsetDistance = getOffsetDistance();
      if (state.tool === "offset") {
        updateOffsetPreview(state.lastRawNormPt);
        updateHint();
      }
      render();
    });
  }

  viewButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tileMode = parseInt(btn.dataset.tiles, 10) || 1;
      viewButtons.forEach((b) => b.classList.toggle("active", b === btn));
      resizeCanvas();
    });
  });

  if (gridSubdivisionsSelect) {
    gridSubdivisionsSelect.addEventListener("change", () => {
      state.subdivisions = parseInt(gridSubdivisionsSelect.value, 10) || 10;
      render();
    });
  }

  if (snapToggle) {
    snapToggle.addEventListener("change", () => {
      state.snap = snapToggle.checked;
      state.snappedToVertex = false;
      state.snappedToGrid = false;
      showToast(state.snap ? "Snaps ON (Grid & Endpoints)" : "Snaps OFF");
      render();
    });
  }

  if (btnResetView) {
    btnResetView.addEventListener("click", resetView);
  }

  if (btnUndo) {
    btnUndo.addEventListener("click", undo);
  }

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      if (state.segments.length === 0) return;
      pushHistory();
      state.segments = [];
      state.selectedIndices.clear();
      state.offsetChainIndices.clear();
      state.offsetPreviewSegs = [];
      state.isDrawing = false;
      state.arcStep = 0;
      state.arcEndPt = null;
      state.startPt = null;
      generatePatCode();
      render();
      showToast("Canvas cleared");
    });
  }

  [patternNameInput, patternDescInput, targetSoftwareSelect, patternScaleInput].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", generatePatCode);
    el.addEventListener("change", generatePatCode);
  });

  if (btnCopy) {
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
  }

  if (btnDownload) {
    btnDownload.addEventListener("click", () => {
      const fileName =
        (patternNameInput.value || "CHAINMAIL_RINGS")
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
  }

  // Initialization
  populateGridOptions();
  state.segments = JSON.parse(JSON.stringify(INITIAL_PATTERN.segments));
  generatePatCode();
  updateHint();
  resizeCanvas();
})();