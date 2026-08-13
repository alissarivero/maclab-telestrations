/**
 * Telephone drawing studio — pencil, marker, paint bucket, eraser sizes, colors.
 */
(function (global) {
  var COLORS = [
    { id: 'navy', hex: '#014994', label: 'Navy' },
    { id: 'orange', hex: '#ff832e', label: 'Orange' },
    { id: 'vermillion', hex: '#e85400', label: 'Vermillion' },
    { id: 'tangerine', hex: '#ee871f', label: 'Tangerine' },
    { id: 'peach', hex: '#fbcbae', label: 'Peach' },
    { id: 'tan', hex: '#e9be9d', label: 'Tan' },
    { id: 'lavender', hex: '#dbccf9', label: 'Lavender' },
    { id: 'periwinkle', hex: '#cfbcf9', label: 'Periwinkle' },
    { id: 'orchid', hex: '#eba7f9', label: 'Orchid' },
    { id: 'sage', hex: '#b1d4b9', label: 'Sage' },
    { id: 'mint', hex: '#a8c4b1', label: 'Mint' },
    { id: 'cream', hex: '#fff8f2', label: 'Cream' },
    { id: 'ink', hex: '#1f2a44', label: 'Ink' },
  ];

  var TOOL_SIZES = {
    pencil: { s: 2, m: 3.5, l: 5.5 },
    marker: { s: 8, m: 14, l: 22 },
    eraser: { s: 10, m: 22, l: 40 },
  };

  function hexToRgba(hex, alpha) {
    var h = hex.replace('#', '');
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    return { r: r, g: g, b: b, a: Math.round(alpha * 255) };
  }

  function colorsMatch(a, i, r, g, b, tol) {
    return (
      Math.abs(a[i] - r) <= tol &&
      Math.abs(a[i + 1] - g) <= tol &&
      Math.abs(a[i + 2] - b) <= tol
    );
  }

  function floodFill(ctx, canvas, cssX, cssY, cssW, cssH, fillHex) {
    var dpr = canvas.width / cssW;
    var startX = Math.floor(cssX * dpr);
    var startY = Math.floor(cssY * dpr);
    if (startX < 0 || startY < 0 || startX >= canvas.width || startY >= canvas.height) {
      return false;
    }

    var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var data = imageData.data;
    var w = canvas.width;
    var h = canvas.height;
    var startIdx = (startY * w + startX) * 4;
    var sr = data[startIdx];
    var sg = data[startIdx + 1];
    var sb = data[startIdx + 2];
    var fill = hexToRgba(fillHex, 1);

    // Don't fill if already that color
    if (colorsMatch(data, startIdx, fill.r, fill.g, fill.b, 2)) {
      return false;
    }

    var tol = 28;
    var stack = [[startX, startY]];
    var visited = new Uint8Array(w * h);
    var filled = 0;
    var maxFill = w * h;

    while (stack.length && filled < maxFill) {
      var pt = stack.pop();
      var x = pt[0];
      var y = pt[1];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      var vi = y * w + x;
      if (visited[vi]) continue;
      visited[vi] = 1;

      var i = vi * 4;
      if (!colorsMatch(data, i, sr, sg, sb, tol)) continue;

      data[i] = fill.r;
      data[i + 1] = fill.g;
      data[i + 2] = fill.b;
      data[i + 3] = 255;
      filled++;

      stack.push([x + 1, y]);
      stack.push([x - 1, y]);
      stack.push([x, y + 1]);
      stack.push([x, y - 1]);
    }

    ctx.putImageData(imageData, 0, 0);
    return filled > 0;
  }

  function init(opts) {
    var canvas = document.getElementById(opts.canvasId);
    var hidden = document.getElementById(opts.hiddenInputId);
    var studio = document.getElementById(opts.studioId || 'draw-studio');
    if (!canvas || !hidden || !studio) return;

    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var dpr = window.devicePixelRatio || 1;

    var cssW = canvas.clientWidth || canvas.width;
    var cssH = Math.round(cssW * (canvas.height / canvas.width));
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var state = {
      tool: 'pencil',
      color: COLORS[0].hex,
      sizeKey: 'm',
      drawing: false,
      last: null,
      hasInk: false,
      strokeSaved: false,
    };

    var history = [];
    var MAX_HISTORY = 40;
    var undoBtn = studio.querySelector('[data-action="undo"]');

    function snapshot() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }

    function pushHistory() {
      history.push({
        data: snapshot(),
        hasInk: state.hasInk,
      });
      if (history.length > MAX_HISTORY) history.shift();
      updateUndoButton();
    }

    function restoreSnapshot(imageData) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.putImageData(imageData, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    function updateUndoButton() {
      if (!undoBtn) return;
      undoBtn.disabled = history.length === 0;
    }

    function undo() {
      if (!history.length) return;
      var entry = history.pop();
      restoreSnapshot(entry.data);
      state.hasInk = !!entry.hasInk;
      state.drawing = false;
      state.last = null;
      state.strokeSaved = false;
      updateUndoButton();
    }

    function currentWidth() {
      var sizes = TOOL_SIZES[state.tool] || TOOL_SIZES.pencil;
      return sizes[state.sizeKey] || sizes.m;
    }

    function setTool(tool) {
      state.tool = tool;
      studio.querySelectorAll('[data-tool]').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-tool') === tool);
      });
      studio.classList.toggle('is-eraser', tool === 'eraser');
      studio.classList.toggle('is-bucket', tool === 'bucket');
      updateCursor();
      updateSizeVisibility();
    }

    function setColor(hex) {
      state.color = hex;
      studio.querySelectorAll('[data-color]').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-color') === hex);
      });
      var chip = studio.querySelector('.phone-color-current');
      if (chip) chip.style.background = hex;
    }

    function setSize(key) {
      state.sizeKey = key;
      studio.querySelectorAll('[data-size]').forEach(function (btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-size') === key);
      });
      updateCursor();
    }

    function updateSizeVisibility() {
      var sizeRow = studio.querySelector('.phone-size-row');
      if (!sizeRow) return;
      sizeRow.style.display = state.tool === 'bucket' ? 'none' : '';
      var label = studio.querySelector('.phone-size-label');
      if (label) {
        label.textContent =
          state.tool === 'eraser' ? 'Eraser size' : 'Brush size';
      }
    }

    function updateCursor() {
      if (state.tool === 'bucket') {
        canvas.style.cursor = 'cell';
      } else if (state.tool === 'eraser') {
        canvas.style.cursor = 'crosshair';
      } else {
        canvas.style.cursor = 'crosshair';
      }
    }

    studio.querySelectorAll('[data-tool]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTool(btn.getAttribute('data-tool'));
      });
    });

    studio.querySelectorAll('[data-color]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setColor(btn.getAttribute('data-color'));
        if (state.tool === 'eraser' || state.tool === 'bucket') {
          // keep tool; color applies to fill / next draw
        }
        if (state.tool === 'eraser') {
          setTool('pencil');
        }
      });
    });

    studio.querySelectorAll('[data-size]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setSize(btn.getAttribute('data-size'));
      });
    });

    var clearBtn = studio.querySelector('[data-action="clear"]');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        pushHistory();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cssW, cssH);
        state.hasInk = false;
      });
    }

    if (undoBtn) {
      undoBtn.addEventListener('click', undo);
    }

    window.addEventListener('keydown', function (evt) {
      var key = evt.key && evt.key.toLowerCase();
      if ((evt.metaKey || evt.ctrlKey) && key === 'z' && !evt.shiftKey) {
        var tag = (evt.target && evt.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        evt.preventDefault();
        undo();
      }
    });

    function pos(evt) {
      var rect = canvas.getBoundingClientRect();
      var src = evt.touches && evt.touches[0] ? evt.touches[0] : evt;
      return {
        x: ((src.clientX - rect.left) / rect.width) * cssW,
        y: ((src.clientY - rect.top) / rect.height) * cssH,
      };
    }

    function prepareStrokeStyle() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (state.tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.fillStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth = currentWidth();
      } else if (state.tool === 'marker') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = state.color;
        ctx.fillStyle = state.color;
        ctx.lineWidth = currentWidth();
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.strokeStyle = state.color;
        ctx.fillStyle = state.color;
        ctx.lineWidth = currentWidth();
      }
    }

    function strokeSegment(from, to) {
      prepareStrokeStyle();
      if (from.x === to.x && from.y === to.y) {
        ctx.beginPath();
        ctx.arc(from.x, from.y, currentWidth() / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (state.tool !== 'eraser') state.hasInk = true;
    }

    function start(evt) {
      evt.preventDefault();
      var p = pos(evt);

      if (state.tool === 'bucket') {
        pushHistory();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        var changed = floodFill(ctx, canvas, p.x, p.y, cssW, cssH, state.color);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (changed) {
          state.hasInk = true;
        } else {
          history.pop();
          updateUndoButton();
        }
        state.drawing = false;
        state.last = null;
        return;
      }

      pushHistory();
      state.strokeSaved = true;
      state.drawing = true;
      state.last = p;
      // dot on click
      strokeSegment(p, p);
    }

    function move(evt) {
      if (!state.drawing || !state.last) return;
      evt.preventDefault();
      var p = pos(evt);
      strokeSegment(state.last, p);
      state.last = p;
    }

    function end(evt) {
      if (!state.drawing) return;
      if (evt) evt.preventDefault();
      state.drawing = false;
      state.last = null;
      state.strokeSaved = false;
    }

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);

    var form = canvas.closest('form');
    if (form) {
      form.addEventListener('submit', function (evt) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        hidden.value = canvas.toDataURL('image/png');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var timedOut = !!form.querySelector('input[name="timeout_happened"]');
        if (!state.hasInk && !timedOut) {
          evt.preventDefault();
          alert('Please draw something before continuing.');
        }
      });
    }

    setTool('pencil');
    setColor(COLORS[0].hex);
    setSize('m');
    updateUndoButton();
  }

  global.TelephoneCanvas = { init: init, COLORS: COLORS };
})(window);
