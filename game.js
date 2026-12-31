(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startButton = document.getElementById("start-button");
  const retryButton = document.getElementById("retry-button");
  const CANVAS_WIDTH = 960;
  const CANVAS_HEIGHT = 540;
  const assignments = { food: 4, build: 4, defend: 4 };
  const population = 12;
  const state = {
    started: false,
    ended: false,
    elapsed: 0,
    day: 1,
    food: 16,
    wall: 20,
    guard: 0,
    lastFrame: 0,
    toastUntil: 0,
    toastMessage: "",
    raiderPulse: 0,
    random: 8128
  };

  const trees = [];
  for (let i = 0; i < 44; i++) {
    state.random = (state.random * 1664525 + 1013904223) >>> 0;
    const x = 25 + (state.random % 1150);
    state.random = (state.random * 1664525 + 1013904223) >>> 0;
    const y = 55 + (state.random % 570);
    state.random = (state.random * 1664525 + 1013904223) >>> 0;
    trees.push({ x, y, size: 19 + (state.random % 24), shade: state.random % 3 });
  }

  function showToast(message, duration) {
    state.toastMessage = message;
    state.toastUntil = performance.now() + duration;
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("visible");
  }

  function updateHud() {
    const assigned = assignments.food + assignments.build + assignments.defend;
    document.getElementById("assigned-count").textContent = String(assigned);
    document.getElementById("food-count").textContent = String(assignments.food);
    document.getElementById("build-count").textContent = String(assignments.build);
    document.getElementById("defend-count").textContent = String(assignments.defend);
    document.getElementById("food-rate").textContent = `+${assignments.food * 4} food / day`;
    document.getElementById("build-rate").textContent = `+${assignments.build * 3} wall / day`;
    document.getElementById("defend-rate").textContent = `+${assignments.defend * 2} guard / day`;
    document.getElementById("day-count").textContent = String(state.day);
  }

  document.querySelectorAll(".stepper button").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.ended) return;
      const task = button.dataset.task;
      const change = Number(button.dataset.change);
      const assigned = assignments.food + assignments.build + assignments.defend;
      if (change > 0 && assigned >= population) {
        showToast("Everyone already has a task.", 1800);
        return;
      }
      if (change < 0 && assignments[task] === 0) return;
      assignments[task] += change;
      updateHud();
    });
  });

  startButton.addEventListener("click", () => {
    if (state.ended) return;
    state.started = !state.started;
    startButton.innerHTML = state.started
      ? 'Pause the watch <span aria-hidden="true">Ⅱ</span>'
      : 'Resume the watch <span aria-hidden="true">→</span>';
    document.getElementById("season-label").textContent = state.started ? "The watch is underway" : "The camp is taking a breather";
    showToast(state.started ? "Your watch begins. Stay sharp." : "The camp pauses to catch its breath.", 2100);
  });

  function resetGame() {
    state.started = false;
    state.ended = false;
    state.elapsed = 0;
    state.day = 1;
    state.food = 16;
    state.wall = 20;
    state.guard = 0;
    state.raiderPulse = 0;
    startButton.disabled = false;
    assignments.food = 4;
    assignments.build = 4;
    assignments.defend = 4;
    startButton.innerHTML = 'Start the watch <span aria-hidden="true">→</span>';
    document.getElementById("season-label").textContent = "A quiet morning";
    updateHud();
    showToast("A new morning in Hearthwood.", 2000);
  }

  function drawTree(tree) {
    const greens = ["#516f4a", "#607d50", "#466b4d"];
    ctx.fillStyle = "rgba(40, 56, 37, .16)";
    ctx.beginPath();
    ctx.ellipse(tree.x + 5, tree.y + 13, tree.size * .72, tree.size * .32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#705c43";
    ctx.fillRect(tree.x - 3, tree.y - 1, 6, tree.size * .82);
    ctx.fillStyle = greens[tree.shade];
    ctx.beginPath();
    ctx.arc(tree.x, tree.y - 7, tree.size * .66, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(194, 203, 140, .22)";
    ctx.beginPath();
    ctx.arc(tree.x - tree.size * .19, tree.y - tree.size * .23, tree.size * .26, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWorker(x, y, color, stride) {
    const bob = Math.sin(stride) * 2;
    ctx.fillStyle = "rgba(44, 53, 38, .2)";
    ctx.beginPath();
    ctx.ellipse(x, y + 9, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y - 4 + bob, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d8c49c";
    ctx.fillRect(x - 3, y, 6, 8);
    ctx.strokeStyle = "#534e3b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x + Math.sin(stride) * 2, y + 9);
    ctx.stroke();
  }

  function drawScene(timestamp) {
    const w = 1200;
    const h = 700;
    const time = timestamp / 1000;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#bed1a0");
    sky.addColorStop(.58, "#a9c18a");
    sky.addColorStop(1, "#879f70");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "rgba(246, 224, 159, .68)";
    ctx.beginPath();
    ctx.arc(962, 120, 45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 242, 195, .36)";
    ctx.beginPath();
    ctx.arc(962, 120, 62, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#78936b";
    ctx.beginPath();
    ctx.moveTo(0, 250); ctx.quadraticCurveTo(180, 95, 360, 250);
    ctx.quadraticCurveTo(520, 120, 685, 258); ctx.quadraticCurveTo(870, 90, 1200, 245);
    ctx.lineTo(1200, 390); ctx.lineTo(0, 390); ctx.fill();
    ctx.fillStyle = "#8ea778";
    ctx.beginPath();
    ctx.moveTo(0, 310); ctx.quadraticCurveTo(280, 180, 500, 324);
    ctx.quadraticCurveTo(790, 180, 1200, 315); ctx.lineTo(1200, 430); ctx.lineTo(0, 430); ctx.fill();

    ctx.fillStyle = "#9cb77c";
    ctx.fillRect(0, 360, w, h - 360);
    ctx.fillStyle = "rgba(226, 209, 147, .48)";
    ctx.beginPath();
    ctx.moveTo(0, 700); ctx.lineTo(350, 700); ctx.quadraticCurveTo(545, 505, 785, 430);
    ctx.quadraticCurveTo(963, 365, 1200, 391); ctx.lineTo(1200, 450);
    ctx.quadraticCurveTo(944, 437, 806, 491); ctx.quadraticCurveTo(570, 566, 436, 700); ctx.fill();

    trees.filter((tree) => tree.y < 395).forEach(drawTree);

    ctx.fillStyle = "rgba(50, 59, 39, .18)";
    ctx.beginPath();
    ctx.ellipse(612, 421, 256, 91, 0, 0, Math.PI * 2);
    ctx.fill();

    // The clearing's timber wall is drawn in two angled runs around the camp.
    ctx.strokeStyle = "#785c3c";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(365, 369); ctx.lineTo(462, 310); ctx.lineTo(758, 310); ctx.lineTo(858, 373);
    ctx.moveTo(365, 486); ctx.lineTo(453, 535); ctx.lineTo(766, 535); ctx.lineTo(858, 482);
    ctx.stroke();
    ctx.strokeStyle = "#aa8757";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(362, 363); ctx.lineTo(459, 304); ctx.lineTo(761, 304); ctx.lineTo(861, 367);
    ctx.moveTo(362, 480); ctx.lineTo(451, 529); ctx.lineTo(768, 529); ctx.lineTo(861, 476);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let x = 385; x <= 840; x += 22) {
      const y = x < 462 ? 369 - (x - 365) * .61 : x > 758 ? 310 + (x - 758) * .63 : 310;
      if (y < 365) {
        ctx.strokeStyle = "#725637";
        ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x, y + 8); ctx.stroke();
      }
    }

    trees.filter((tree) => tree.y >= 395).forEach(drawTree);

    function hut(x, y, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.fillStyle = "rgba(48, 52, 37, .18)";
      ctx.beginPath(); ctx.ellipse(0, 38, 58, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c9ab7a";
      ctx.fillRect(-42, -4, 84, 40);
      ctx.fillStyle = "#916d48";
      ctx.beginPath(); ctx.moveTo(-52, 0); ctx.lineTo(0, -43); ctx.lineTo(52, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#aa8252";
      ctx.beginPath(); ctx.moveTo(-47, -1); ctx.lineTo(0, -39); ctx.lineTo(0, -28); ctx.lineTo(-38, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#5b4938";
      ctx.fillRect(-9, 12, 19, 24);
      ctx.fillStyle = "#e5cb91";
      ctx.fillRect(23, 7, 9, 10);
      ctx.restore();
    }
    hut(500, 401, .82);
    hut(690, 402, .82);
    hut(594, 476, .62);

    // Keep a gap in the foreground palisade as the camp gate.
    ctx.fillStyle = "#825f3d";
    ctx.fillRect(572, 525, 79, 10);
    ctx.strokeStyle = "#a8875c";
    ctx.lineWidth = 2;
    for (let x = 580; x < 650; x += 12) {
      ctx.beginPath(); ctx.moveTo(x, 521); ctx.lineTo(x, 537); ctx.stroke();
    }

    for (let i = 0; i < population; i++) {
      const angle = (i / population) * Math.PI * 2 + time * .16;
      const x = 612 + Math.cos(angle) * (118 + (i % 3) * 14);
      const y = 425 + Math.sin(angle) * (46 + (i % 2) * 11);
      const task = i < assignments.food ? "food" : i < assignments.food + assignments.build ? "build" : "defend";
      const colors = { food: "#b78a4e", build: "#987455", defend: "#5c7955" };
      drawWorker(x, y, colors[task], time * 3 + i);
    }

    if (state.raiderPulse > 0) {
      const alpha = Math.min(1, state.raiderPulse / 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      for (let i = 0; i < 5; i++) {
        const x = 1034 + i * 22;
        const y = 355 + Math.sin(i * 2 + time * 2) * 9;
        ctx.fillStyle = "#514a41";
        ctx.beginPath(); ctx.arc(x, y - 5, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#69513e";
        ctx.fillRect(x - 5, y, 10, 19);
        ctx.strokeStyle = "#443f35";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x + 5, y + 4); ctx.lineTo(x + 13, y - 2); ctx.stroke();
      }
      ctx.restore();
    }

    if (!state.started && !state.ended) {
      ctx.fillStyle = "rgba(30, 46, 34, .18)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(251, 249, 236, .94)";
      roundRect(ctx, 421, 112, 358, 111, 12);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#425742";
      ctx.font = "600 21px Georgia, serif";
      ctx.fillText("A home worth holding.", 600, 158);
      ctx.fillStyle = "#737d6c";
      ctx.font = "12px Arial, sans-serif";
      ctx.fillText("Assign your settlers, then start the watch.", 600, 185);
    } else if (state.ended) {
      ctx.fillStyle = "rgba(27, 38, 30, .56)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(251, 249, 236, .96)";
      roundRect(ctx, 385, 238, 430, 136, 13);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#425742";
      ctx.font = "600 26px Georgia, serif";
      ctx.fillText(state.day > 3 ? "Hearthwood stands!" : "The clearing has fallen.", 600, 289);
      ctx.fillStyle = "#737d6c";
      ctx.font = "13px Arial, sans-serif";
      ctx.fillText(state.day > 3 ? "Three raids turned back. Your people are safe." : "The settlers need more food and a stronger wall.", 600, 319);
      ctx.fillText("Choose Start again to try another strategy.", 600, 344);
    }
    ctx.restore();
  }

  function roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }

  function simulate(delta) {
    if (!state.started || state.ended) return;
    state.elapsed += delta;
    state.food += (assignments.food * 4 - population * 1.35) * delta / 20;
    state.wall = Math.min(100, state.wall + assignments.build * 3 * delta / 20);
    state.guard = assignments.defend * 2;
    state.raiderPulse = Math.max(0, state.raiderPulse - delta);

    const nextDay = Math.floor(state.elapsed / 20) + 1;
    if (nextDay > state.day) {
      state.day = nextDay;
      state.food -= population * .6;
      const threat = 7 + state.day * 2;
      const defence = state.guard + state.wall * .15;
      const damage = Math.max(0, threat - defence) * 1.6;
      state.wall = Math.max(0, state.wall - damage);
      state.raiderPulse = 2.5;
      document.getElementById("season-label").textContent = `Raid ${Math.min(state.day - 1, 3)} repelled`;
      showToast(damage < 2 ? "Your watch holds the raiders at bay!" : `Raiders struck the wall: −${Math.ceil(damage)} strength.`, 2600);
      updateHud();
      if (state.day >= 4) {
        state.ended = true;
        state.started = false;
        startButton.textContent = "Watch finished";
        startButton.disabled = true;
        document.getElementById("season-label").textContent = "Hearthwood is safe";
      }
    }

    if (state.food <= 0 && !state.ended) {
      state.ended = true;
      state.started = false;
      startButton.textContent = "Watch finished";
      startButton.disabled = true;
      document.getElementById("season-label").textContent = "The stores ran empty";
      showToast("The camp ran out of food.", 3000);
    }
  }

  function pointerToCanvas(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * CANVAS_WIDTH / bounds.width,
      y: (event.clientY - bounds.top) * CANVAS_HEIGHT / bounds.height
    };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (state.ended) return;
    const point = pointerToCanvas(event);
    const task = point.x < CANVAS_WIDTH / 3
      ? "food"
      : point.x < CANVAS_WIDTH * 2 / 3
        ? "build"
        : "defend";
    const donor = Object.keys(assignments)
      .filter((name) => name !== task && assignments[name] > 0)
      .sort((a, b) => assignments[b] - assignments[a])[0];
    if (!donor) return;
    assignments[donor]--;
    assignments[task]++;
    updateHud();
    const labels = { food: "forage", build: "build", defend: "stand guard" };
    showToast(`One settler reassigned to ${labels[task]}.`, 1500);
  });

  function frame(timestamp) {
    const delta = state.lastFrame ? Math.min((timestamp - state.lastFrame) / 1000, .1) : 0;
    state.lastFrame = timestamp;
    simulate(delta);
    drawScene(timestamp);
    if (performance.now() > state.toastUntil) {
      document.getElementById("toast").classList.remove("visible");
    }
    requestAnimationFrame(frame);
  }

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  retryButton.addEventListener("click", resetGame);

  updateHud();
  requestAnimationFrame(frame);
})();
