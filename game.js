(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startButton = document.getElementById("start-button");
  const retryButton = document.getElementById("retry-button");
  const nextButton = document.getElementById("next-button");
  const CANVAS_WIDTH = 960;
  const CANVAS_HEIGHT = 540;
  const levelConfigs = {
    1: {
      label: "Colony tutorial",
      population: 12,
      startingFood: 16,
      startingWall: 20,
      waveInterval: 20,
      hazards: []
    },
    2: {
      label: "Competing hazards",
      population: 12,
      startingFood: 48,
      startingWall: 30,
      waveInterval: 12,
      constraints: {
        maxTaskAssignmentsPerWorkerPerRound: 3
      },
      hazards: [
        { name: "Berry skimmers", pressure: 16, foodPressure: 15, damageScale: 1, color: "#d54f43", route: [[34, 294], [98, 280], [178, 261]] },
        { name: "Tunnel gnawers", pressure: 22, foodPressure: 0, damageScale: .95, color: "#d58b39", route: [[927, 465], [775, 408], [615, 355]] },
        { name: "Lookout swarm", pressure: 28, foodPressure: 0, damageScale: .9, color: "#9b5b83", route: [[927, 211], [867, 236], [810, 260]] }
      ]
    }
  };
  const population = levelConfigs[1].population;
  const workers = Array.from({ length: population }, (_, id) => ({ id, task: null, tasksTakenThisRound: 0 }));
  const keyBindings = { "1": "food", "2": "build", "3": "defend" };
  const taskLabels = { food: "forage", build: "construction", defend: "defense" };
  const heldInputs = new Set();
  const pendingTaskActions = [];
  const state = {
    level: 1,
    started: false,
    ended: false,
    levelElapsed: 0,
    levelComplete: false,
    wavesSurvived: 0,
    endReason: "",
    elapsed: 0,
    day: 1,
    food: levelConfigs[1].startingFood,
    wall: levelConfigs[1].startingWall,
    guard: 0,
    lastFrame: 0,
    toastUntil: 0,
    toastMessage: "",
    raiderPulse: 0,
    random: 8128
  };

  function getLevelConfig() {
    return levelConfigs[state.level];
  }

  const soilSpecks = [];
  for (let i = 0; i < 150; i++) {
    state.random = (state.random * 1664525 + 1013904223) >>> 0;
    const x = state.random % CANVAS_WIDTH;
    state.random = (state.random * 1664525 + 1013904223) >>> 0;
    const y = 275 + (state.random % 250);
    state.random = (state.random * 1664525 + 1013904223) >>> 0;
    soilSpecks.push({ x, y, radius: 1 + (state.random % 3), shade: state.random % 3 });
  }

  const workObjects = [
    {
      id: "berry-patch",
      task: "food",
      position: { x: 178, y: 261 },
      spriteBounds: { x: 139, y: 239, width: 78, height: 44 },
      shape: { type: "ellipse", radiusX: 39, radiusY: 22 },
      state: "idle",
      resetValue: "idle"
    },
    {
      id: "nest-mouth",
      task: "build",
      position: { x: 480, y: 251 },
      spriteBounds: { x: 442, y: 231, width: 76, height: 40 },
      shape: { type: "ellipse", radiusX: 38, radiusY: 20 },
      state: "idle",
      resetValue: "idle"
    },
    {
      id: "lookout-stone",
      task: "defend",
      position: { x: 810, y: 260 },
      spriteBounds: { x: 786, y: 236, width: 48, height: 48 },
      shape: { type: "circle", radius: 24 },
      state: "idle",
      resetValue: "idle"
    }
  ];
  let hoveredWorkObjectId = null;
  let selectedWorkerId = null;

  function getAssignmentCounts() {
    const counts = { food: 0, build: 0, defend: 0 };
    workers.forEach((worker) => {
      if (worker.task) counts[worker.task]++;
    });
    return counts;
  }

  function getWorkerPositions() {
    const positions = new Map();
    const formations = [
      { task: "food", x: 224, y: 285, columns: 6, spacingX: 19, spacingY: 15 },
      { task: "build", x: 415, y: 358, columns: 6, spacingX: 19, spacingY: 15 },
      { task: "defend", x: 627, y: 287, columns: 6, spacingX: 19, spacingY: 15 },
      { task: null, x: 432, y: 455, columns: 8, spacingX: 15, spacingY: 13 }
    ];
    formations.forEach((formation) => {
      workers
        .filter((worker) => worker.task === formation.task)
        .forEach((worker, index) => {
          positions.set(worker.id, {
            x: formation.x + (index % formation.columns) * formation.spacingX,
            y: formation.y + Math.floor(index / formation.columns) * formation.spacingY
          });
        });
    });
    return positions;
  }

  function getWorkerAt(point) {
    let closestWorker = null;
    let closestDistance = 11 * 11;
    getWorkerPositions().forEach((position, workerId) => {
      const dx = point.x - position.x;
      const dy = point.y - position.y;
      const distance = dx * dx + dy * dy;
      if (distance <= closestDistance) {
        closestDistance = distance;
        closestWorker = workers[workerId];
      }
    });
    return closestWorker;
  }

  function getWorkerAssignmentLimit() {
    const constraints = getLevelConfig().constraints;
    return constraints ? constraints.maxTaskAssignmentsPerWorkerPerRound : Infinity;
  }

  function assignWorkerToTask(task, targetWorkerId) {
    if (task !== "food" && task !== "build" && task !== "defend") {
      return { assigned: false, message: "Choose a valid task." };
    }
    const counts = getAssignmentCounts();
    const selectedWorker = targetWorkerId === null
      ? null
      : workers.find((candidate) => candidate.id === targetWorkerId);
    if (targetWorkerId !== null && !selectedWorker) {
      return { assigned: false, message: "Select a worker before assigning a task." };
    }
    const worker = selectedWorker || workers.find((candidate) => candidate.task === null)
      || workers
        .filter((candidate) => candidate.task !== task)
        .sort((a, b) => counts[b.task] - counts[a.task] || a.id - b.id)[0];
    if (!worker) return { assigned: false, message: "Everyone already works this task." };
    if (worker.task === task) {
      return { assigned: false, message: `Ant ${worker.id + 1} already works this task.` };
    }
    const assignmentLimit = getWorkerAssignmentLimit();
    if (state.level === 2 && worker.tasksTakenThisRound >= assignmentLimit) {
      return {
        assigned: false,
        message: `Ant ${worker.id + 1} has reached the ${assignmentLimit}-task limit this round. Choose another available ant, or wait for the next round.`
      };
    }
    worker.task = task;
    if (state.level === 2) worker.tasksTakenThisRound++;
    updateHud();
    return { assigned: true, workerId: worker.id };
  }

  function unassignWorkerFromTask(task, targetWorkerId) {
    if (task !== "food" && task !== "build" && task !== "defend") return false;
    const worker = targetWorkerId === null
      ? workers.slice().reverse().find((candidate) => candidate.task === task)
      : workers.find((candidate) => candidate.id === targetWorkerId && candidate.task === task);
    if (!worker) return false;
    worker.task = null;
    updateHud();
    return true;
  }

  function queueTaskAction(task, change) {
    const validTask = task === "food" || task === "build" || task === "defend";
    const validChange = change === 1 || change === -1;
    if (state.ended === false && validTask && validChange) {
      pendingTaskActions.push({ task, change, workerId: state.level === 2 ? selectedWorkerId : null });
    }
  }

  function showToast(message, duration) {
    state.toastMessage = message;
    state.toastUntil = performance.now() + duration;
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("visible");
  }

  function updateWorkerSelectionStatus() {
    const status = document.getElementById("worker-selection");
    status.hidden = state.level !== 2;
    if (state.level !== 2) return;
    const worker = workers.find((candidate) => candidate.id === selectedWorkerId);
    const limit = getWorkerAssignmentLimit();
    status.textContent = worker
      ? `Ant ${worker.id + 1} selected — ${worker.tasksTakenThisRound}/${limit} task assignments this round.`
      : "No ant selected. Auto-assignment is active; click an ant to target it.";
  }

  function syncWorkObjectStates(counts) {
    workObjects.forEach((workObject) => {
      if (counts[workObject.task] > 0) {
        workObject.state = "completed";
      } else if (workObject.id === hoveredWorkObjectId) {
        workObject.state = "selected";
      } else {
        workObject.state = workObject.resetValue;
      }
      const card = document.querySelector(`[data-task-object="${workObject.task}"]`);
      card.dataset.state = workObject.state;
    });
  }

  function updateHud() {
    const counts = getAssignmentCounts();
    const assigned = counts.food + counts.build + counts.defend;
    const config = getLevelConfig();
    const unit = state.level === 2 ? "wave" : "cycle";
    const rateScale = state.level === 2 ? config.waveInterval / 20 : 1;
    document.getElementById("assigned-count").textContent = String(assigned);
    document.getElementById("food-count").textContent = String(counts.food);
    document.getElementById("build-count").textContent = String(counts.build);
    document.getElementById("defend-count").textContent = String(counts.defend);
    document.getElementById("food-rate").textContent = `+${Math.round(counts.food * 4 * rateScale)} food / ${unit}`;
    document.getElementById("build-rate").textContent = `+${Math.round(counts.build * 3 * rateScale)} nest / ${unit}`;
    document.getElementById("defend-rate").textContent = `+${counts.defend * 2} guard / ${unit}`;
    document.getElementById("cycle-label").textContent = state.level === 2 ? "WAVE" : "CYCLE";
    const displayedCycle = state.level === 2
      ? Math.min(state.wavesSurvived + 1, config.hazards.length)
      : state.day;
    document.getElementById("day-count").textContent = String(displayedCycle);
    syncWorkObjectStates(counts);
    updateTutorial(counts);
    updateWorkerSelectionStatus();
  }

  function updateTutorial(counts) {
    const roleSteps = [
      { task: "food", element: "tutorial-food" },
      { task: "build", element: "tutorial-build" },
      { task: "defend", element: "tutorial-defend" }
    ];
    const rolesReady = roleSteps.every(({ task }) => counts[task] > 0);
    const tutorialTitle = document.getElementById("tutorial-title");
    const levelLabel = document.getElementById("level-label");
    const levelHud = document.getElementById("level-hud");
    const levelRule = document.getElementById("level-rule");
    const firstHint = document.getElementById("first-hint");
    const tutorialMessage = document.getElementById("tutorial-message");
    const phaseHint = document.getElementById("phase-hint");
    const config = getLevelConfig();

    if (state.level === 1) {
      if (rolesReady) state.levelComplete = true;
      tutorialTitle.textContent = "Build a balanced colony.";
      levelLabel.textContent = "LEVEL 1";
      levelHud.setAttribute("aria-label", "Level 1 progress and elapsed time");
      levelRule.innerHTML = 'Untimed challenge: staff all three crews. Retry or press <kbd>R</kbd> to start over.';
      phaseHint.textContent = "Later hazards remain asleep until the tutorial is complete.";
      firstHint.hidden = state.levelComplete || counts.food > 0;
      const next = roleSteps.find(({ task }) => counts[task] === 0);
      roleSteps.forEach(({ task, element }) => {
        const step = document.getElementById(element);
        const done = state.levelComplete || counts[task] > 0;
        step.children[1].textContent = task === "food" ? "Forage for food" : task === "build" ? "Build the nest" : "Guard the entrance";
        step.classList.toggle("complete", done);
        step.classList.toggle("current", !state.levelComplete && !done && next && next.task === task);
      });
      tutorialMessage.textContent = state.levelComplete
        ? "Level 1 complete: food, construction, and defense each have a worker."
        : next.task === "food"
          ? "Step 1: Send your first ant to gather berries."
          : next.task === "build"
            ? "Step 2: Assign a builder to shape the underground nest."
            : "Step 3: Post a guard at the entrance.";
      nextButton.hidden = !state.levelComplete;
      if (!state.started && !state.ended) {
        startButton.disabled = !rolesReady;
        startButton.innerHTML = rolesReady
          ? 'Start the colony <span aria-hidden="true">→</span>'
          : 'Complete tutorial <span aria-hidden="true">→</span>';
      }
    } else {
      tutorialTitle.textContent = "Hold the Rootbound tunnels.";
      levelLabel.textContent = "LEVEL 2";
      levelHud.setAttribute("aria-label", "Level 2 hazard waves and elapsed time");
      levelRule.textContent = `Survive three hazard waves. Each wave is a round: each worker can take ${getWorkerAssignmentLimit()} task assignments, then the limit resets.`;
      phaseHint.textContent = "Click an ant to select it, then use 1 / 2 / 3 or a work object to assign it. At the limit, choose another ant.";
      firstHint.hidden = true;
      const currentWave = config.hazards[state.wavesSurvived];
      roleSteps.forEach(({ element }, index) => {
        const hazard = config.hazards[index];
        const step = document.getElementById(element);
        step.children[1].textContent = hazard.name;
        step.classList.toggle("complete", state.wavesSurvived > index);
        step.classList.toggle("current", state.wavesSurvived === index && !state.ended);
      });
      tutorialMessage.textContent = state.endReason
        || (state.levelComplete
          ? "Level 2 clear: the colony repelled every hazard wave."
          : !state.started
            ? state.elapsed === 0
              ? "Balance the crews, then start. Each wave attacks a different route."
              : "Paused. Reassign workers if needed, then resume."
            : `Wave ${state.wavesSurvived + 1} incoming: ${currentWave.name}.`);
      nextButton.hidden = true;
      if (!state.ended) {
        startButton.disabled = !state.started && !rolesReady;
        startButton.innerHTML = state.started
          ? 'Pause Level 2 <span aria-hidden="true">Ⅱ</span>'
          : state.elapsed > 0
            ? 'Resume Level 2 <span aria-hidden="true">→</span>'
            : 'Start Level 2 <span aria-hidden="true">→</span>';
      }
    }
    updateLevelHud(counts);
  }

  function updateLevelHud(counts) {
    const assignedRoles = ["food", "build", "defend"].filter((task) => counts[task] > 0).length;
    const resourceHud = document.getElementById("resource-hud");
    resourceHud.hidden = state.level !== 2;
    document.getElementById("food-stock").textContent = String(Math.max(0, Math.floor(state.food)));
    document.getElementById("nest-stock").textContent = String(Math.max(0, Math.floor(state.wall)));
    const progress = state.level === 1
      ? `${state.levelComplete ? 3 : assignedRoles} / 3 roles`
      : `${state.wavesSurvived} / ${getLevelConfig().hazards.length} waves`;
    document.getElementById("tutorial-progress").textContent = progress;
    document.getElementById("level-time-label").textContent = "TIME";
    const seconds = Math.floor(state.levelElapsed);
    const minutes = Math.floor(seconds / 60);
    document.getElementById("level-time").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }

  document.querySelectorAll(".stepper button").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.ended) return;
      const task = button.dataset.task;
      const change = Number(button.dataset.change);
      queueTaskAction(task, change);
    });
  });

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "r") {
      event.preventDefault();
      if (event.repeat || heldInputs.has(key)) return;
      heldInputs.add(key);
      resetGame();
      return;
    }
    const task = keyBindings[key];
    if (!task) return;
    event.preventDefault();
    if (event.repeat || heldInputs.has(key)) return;
    heldInputs.add(key);
    queueTaskAction(task, 1);
  });

  window.addEventListener("keyup", (event) => {
    heldInputs.delete(event.key.toLowerCase());
  });

  window.addEventListener("blur", () => {
    heldInputs.clear();
  });

  startButton.addEventListener("click", () => {
    if (state.ended) return;
    state.started = !state.started;
    if (state.level === 1) {
      startButton.innerHTML = state.started
        ? 'Pause colony <span aria-hidden="true">Ⅱ</span>'
        : 'Resume colony <span aria-hidden="true">→</span>';
    } else {
      updateHud();
    }
    document.getElementById("season-label").textContent = state.level === 2
      ? state.started ? "Hazard pattern active" : "Colony cycle paused"
      : state.started ? "Colony cycle active" : "Colony cycle paused";
    showToast(state.started ? "The colony is working together." : "The colony pauses to regroup.", 2100);
  });

  function resetLevel(level) {
    state.level = level;
    const config = getLevelConfig();
    state.started = false;
    state.ended = false;
    state.levelElapsed = 0;
    state.levelComplete = false;
    state.wavesSurvived = 0;
    state.endReason = "";
    state.elapsed = 0;
    state.lastFrame = 0;
    state.day = 1;
    state.food = config.startingFood;
    state.wall = config.startingWall;
    state.guard = 0;
    state.raiderPulse = 0;
    state.toastUntil = 0;
    state.toastMessage = "";
    pendingTaskActions.length = 0;
    hoveredWorkObjectId = null;
    selectedWorkerId = null;
    workObjects.forEach((workObject) => {
      workObject.state = workObject.resetValue;
    });
    workers.forEach((worker) => {
      worker.task = null;
      worker.tasksTakenThisRound = 0;
    });
    heldInputs.clear();
    canvas.style.cursor = "default";
    startButton.disabled = true;
    document.getElementById("season-label").textContent = config.label;
    updateHud();
    showToast(level === 1 ? "A new colony is ready to organize." : "Three hazards are converging on the nest.", 2200);
  }

  function resetGame() {
    resetLevel(state.level);
  }

  nextButton.addEventListener("click", () => {
    if (state.level === 1 && state.levelComplete) resetLevel(2);
  });

  function drawAnt(x, y, role, phase, selected) {
    const bob = Math.sin(phase) * 1.4;
    const colors = { food: "#c94e3d", build: "#d69a36", defend: "#51804d" };
    ctx.save();
    ctx.translate(x, y + bob);
    if (selected) {
      ctx.strokeStyle = "#ffe28c";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = "rgba(46, 35, 25, .17)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#39291e";
    ctx.lineWidth = 1.7;
    ctx.lineCap = "round";
    for (let side = -1; side <= 1; side += 2) {
      for (let leg = -1; leg <= 1; leg++) {
        ctx.beginPath();
        ctx.moveTo(leg * 2, 1);
        ctx.lineTo(leg * 6 + side * 7, 5 + Math.abs(leg));
        ctx.stroke();
      }
    }

    ctx.fillStyle = "#b9683c";
    ctx.beginPath(); ctx.ellipse(-6, 0, 7, 5, -.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#cc7b49";
    ctx.beginPath(); ctx.ellipse(1, 0, 4, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#df945d";
    ctx.beginPath(); ctx.arc(8, -1, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#4b3021";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(-6, 0, 7, 5, -.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(1, 0, 4, 4, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(8, -1, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fff0c8";
    ctx.beginPath(); ctx.arc(10, -2, 1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#39291e";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(8, -5); ctx.quadraticCurveTo(10, -10, 14, -9);
    ctx.moveTo(5, -5); ctx.quadraticCurveTo(5, -10, 8, -12);
    ctx.stroke();

    if (role === "food") {
      ctx.fillStyle = colors.food;
      ctx.beginPath(); ctx.arc(15, -7, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#78934a";
      ctx.beginPath(); ctx.ellipse(15, -10, 2, 1, -.4, 0, Math.PI * 2); ctx.fill();
    } else if (role === "build") {
      ctx.fillStyle = colors.build;
      ctx.fillRect(-13, -9, 5, 5);
      ctx.strokeStyle = "#fff0c7";
      ctx.lineWidth = .8;
      ctx.strokeRect(-13, -9, 5, 5);
    } else if (role === "defend") {
      ctx.fillStyle = colors.defend;
      ctx.beginPath();
      ctx.moveTo(15, -7); ctx.lineTo(19, -5); ctx.lineTo(18, 0); ctx.lineTo(15, 2); ctx.lineTo(12, 0); ctx.lineTo(11, -5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawStation(centerX, label, color, kind) {
    const x = centerX - 81;
    const y = 76;
    ctx.save();
    ctx.shadowColor = "rgba(48, 59, 41, .15)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#fffdf6";
    roundRect(ctx, x, y, 162, 62, 11);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    roundRect(ctx, x, y, 162, 62, 11);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x + 23, y + 31, 13, 0, Math.PI * 2); ctx.fill();
    if (kind === "food") {
      ctx.fillStyle = "#fff4df";
      ctx.beginPath(); ctx.arc(x + 20, y + 31, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 27, y + 31, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#71914e";
      ctx.fillRect(x + 21, y + 21, 7, 3);
    } else if (kind === "build") {
      ctx.fillStyle = "#fff4df";
      ctx.fillRect(x + 15, y + 25, 7, 6);
      ctx.fillRect(x + 24, y + 25, 7, 6);
      ctx.fillRect(x + 19, y + 33, 7, 6);
    } else {
      ctx.fillStyle = "#fff4df";
      ctx.beginPath();
      ctx.moveTo(x + 23, y + 21); ctx.lineTo(x + 31, y + 25); ctx.lineTo(x + 29, y + 35);
      ctx.lineTo(x + 23, y + 41); ctx.lineTo(x + 17, y + 35); ctx.lineTo(x + 15, y + 25);
      ctx.closePath(); ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = "#354534";
    ctx.font = "700 10px Arial, sans-serif";
    ctx.fillText(label, x + 44, y + 29);
    ctx.fillStyle = "#818a78";
    ctx.font = "9px Arial, sans-serif";
    ctx.fillText("WORK OBJECT", x + 44, y + 43);
    ctx.restore();
  }

  function drawWorkObjectState(workObject) {
    const shape = workObject.shape;
    const position = workObject.position;
    const radiusX = shape.type === "circle" ? shape.radius : shape.radiusX;
    const radiusY = shape.type === "circle" ? shape.radius : shape.radiusY;
    const style = {
      idle: { color: "rgba(255, 242, 177, .9)", width: 1.5, dash: [5, 4], fill: "rgba(255, 242, 177, .05)" },
      selected: { color: "#ffcb5b", width: 3.5, dash: [], fill: "rgba(255, 203, 91, .15)" },
      completed: { color: "#68d391", width: 3, dash: [], fill: "rgba(104, 211, 145, .13)" }
    }[workObject.state];

    ctx.save();
    ctx.strokeStyle = style.color;
    ctx.fillStyle = style.fill;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash);
    if (workObject.state === "selected") {
      ctx.shadowColor = "rgba(255, 203, 91, .8)";
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.ellipse(position.x, position.y, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    if (workObject.state === "completed") {
      const badgeX = position.x + radiusX * .68;
      const badgeY = position.y - radiusY * .68;
      ctx.fillStyle = "#68d391";
      ctx.beginPath(); ctx.arc(badgeX, badgeY, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#23462e";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(badgeX - 3, badgeY); ctx.lineTo(badgeX - 1, badgeY + 2.5); ctx.lineTo(badgeX + 3.5, badgeY - 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function containsPoint(workObject, point) {
    const bounds = workObject.spriteBounds;
    const insideBounds = point.x >= bounds.x
      && point.x < bounds.x + bounds.width
      && point.y >= bounds.y
      && point.y < bounds.y + bounds.height;
    if (!insideBounds) return false;
    const dx = point.x - workObject.position.x;
    const dy = point.y - workObject.position.y;
    if (workObject.shape.type === "circle") {
      return dx * dx + dy * dy <= workObject.shape.radius * workObject.shape.radius;
    }
    return (dx * dx) / (workObject.shape.radiusX * workObject.shape.radiusX)
      + (dy * dy) / (workObject.shape.radiusY * workObject.shape.radiusY) <= 1;
  }

  function drawHazardPattern(timestamp) {
    if (state.level !== 2) return;
    const config = getLevelConfig();
    const time = timestamp / 1000;
    config.hazards.forEach((hazard, index) => {
      const active = state.started && index === state.wavesSurvived;
      const points = hazard.route;
      ctx.save();
      ctx.globalAlpha = active ? .98 : .78;
      ctx.strokeStyle = hazard.color;
      ctx.fillStyle = hazard.color;
      ctx.lineWidth = active ? 5 : 3;
      ctx.setLineDash(active ? [9, 5] : [5, 7]);
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      points.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.stroke();
      ctx.setLineDash([]);

      const [startX, startY] = points[0];
      const [lastX, lastY] = points[points.length - 1];
      const [beforeX, beforeY] = points[points.length - 2];
      const angle = Math.atan2(lastY - beforeY, lastX - beforeX);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(lastX - 11 * Math.cos(angle - .45), lastY - 11 * Math.sin(angle - .45));
      ctx.lineTo(lastX - 11 * Math.cos(angle + .45), lastY - 11 * Math.sin(angle + .45));
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(startX, startY, active ? 11 : 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff4db";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fff8ed";
      ctx.font = "700 10px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(index + 1), startX, startY);

      const label = hazard.name.toUpperCase();
      ctx.font = "700 9px Arial, sans-serif";
      const labelWidth = ctx.measureText(label).width + 12;
      const labelX = startX > 700 ? startX - labelWidth - 11 : startX + 11;
      const labelY = startY - 25;
      ctx.fillStyle = "rgba(49, 42, 34, .82)";
      roundRect(ctx, labelX, labelY - 10, labelWidth, 16, 5);
      ctx.fill();
      ctx.fillStyle = "#fff8ed";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(label, labelX + 6, labelY + 1);

      if (active) {
        const progress = (state.elapsed % config.waveInterval) / config.waveInterval;
        const markerX = points[0][0] + (lastX - points[0][0]) * progress;
        const markerY = points[0][1] + (lastY - points[0][1]) * progress + Math.sin(time * 8) * 3;
        ctx.beginPath();
        ctx.arc(markerX, markerY, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#fff6dc";
        ctx.fill();
        ctx.strokeStyle = hazard.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawScene(timestamp) {
    const w = CANVAS_WIDTH;
    const h = CANVAS_HEIGHT;
    const time = timestamp / 1000;
    const counts = getAssignmentCounts();
    ctx.clearRect(0, 0, w, h);

    const sky = ctx.createLinearGradient(0, 0, 0, 285);
    sky.addColorStop(0, "#dce9c9");
    sky.addColorStop(1, "#b8d09d");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "rgba(251, 225, 148, .72)";
    ctx.beginPath(); ctx.arc(873, 48, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255, 244, 191, .3)";
    ctx.beginPath(); ctx.arc(873, 48, 43, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = "#a8c18d";
    ctx.beginPath();
    ctx.moveTo(0, 223); ctx.quadraticCurveTo(135, 178, 260, 222);
    ctx.quadraticCurveTo(420, 180, 565, 223); ctx.quadraticCurveTo(760, 174, 960, 222);
    ctx.lineTo(960, 276); ctx.lineTo(0, 276); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c6d9aa";
    ctx.beginPath();
    ctx.moveTo(0, 237); ctx.quadraticCurveTo(210, 200, 393, 240);
    ctx.quadraticCurveTo(625, 203, 960, 242); ctx.lineTo(960, 272); ctx.lineTo(0, 272); ctx.closePath(); ctx.fill();

    for (let i = 0; i < 7; i++) {
      const x = 42 + i * 141;
      ctx.strokeStyle = "rgba(79, 116, 71, .58)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 240);
      ctx.quadraticCurveTo(x - 9, 205 - (i % 3) * 8, x + 4, 180 - (i % 2) * 12);
      ctx.stroke();
      ctx.fillStyle = "rgba(95, 137, 77, .7)";
      ctx.beginPath(); ctx.ellipse(x - 9, 203, 12, 5, -.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 8, 190, 11, 5, .5, 0, Math.PI * 2); ctx.fill();
    }

    const soil = ctx.createLinearGradient(0, 250, 0, h);
    soil.addColorStop(0, "#b77e52");
    soil.addColorStop(.38, "#98613e");
    soil.addColorStop(1, "#71452f");
    ctx.fillStyle = soil;
    ctx.beginPath();
    ctx.moveTo(0, 246); ctx.quadraticCurveTo(230, 252, 390, 246);
    ctx.quadraticCurveTo(560, 241, 712, 249); ctx.quadraticCurveTo(838, 255, 960, 244);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();

    soilSpecks.forEach((speck) => {
      const shades = ["rgba(228, 185, 133, .4)", "rgba(70, 43, 28, .18)", "rgba(238, 198, 145, .23)"];
      ctx.fillStyle = shades[speck.shade];
      ctx.beginPath(); ctx.arc(speck.x, speck.y, speck.radius, 0, Math.PI * 2); ctx.fill();
    });

    ctx.strokeStyle = "#66804b";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let x = 12; x < w; x += 19) {
      const blade = 5 + (x * 7 % 11);
      ctx.beginPath(); ctx.moveTo(x, 250); ctx.lineTo(x - 3, 250 - blade); ctx.stroke();
    }

    ctx.fillStyle = "rgba(63, 45, 31, .18)";
    ctx.beginPath(); ctx.ellipse(480, 268, 188, 31, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#9b6239";
    ctx.beginPath(); ctx.ellipse(480, 246, 170, 45, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#bb8050";
    ctx.beginPath(); ctx.ellipse(468, 239, 124, 28, -.04, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#573725";
    ctx.beginPath(); ctx.ellipse(480, 251, 28, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#d3a070";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(480, 251, 28, 12, 0, Math.PI, Math.PI * 2); ctx.stroke();

    ctx.strokeStyle = "#513321";
    ctx.lineWidth = 29;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(480, 258); ctx.lineTo(480, 321); ctx.lineTo(350, 355);
    ctx.moveTo(480, 321); ctx.lineTo(615, 355);
    ctx.moveTo(480, 321); ctx.lineTo(480, 422);
    ctx.stroke();
    ctx.strokeStyle = "#c18a5d";
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(480, 258); ctx.lineTo(480, 321); ctx.lineTo(350, 355);
    ctx.moveTo(480, 321); ctx.lineTo(615, 355);
    ctx.moveTo(480, 321); ctx.lineTo(480, 422);
    ctx.stroke();

    [[350, 355, 62, 36], [615, 355, 66, 38], [480, 442, 96, 59]].forEach(([x, y, rx, ry]) => {
      ctx.fillStyle = "#5b3826";
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(231, 179, 126, .68)";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(x, y, rx - 3, ry - 3, 0, 0, Math.PI * 2); ctx.stroke();
    });

    for (let i = 0; i < 9; i++) {
      const x = 448 + (i % 5) * 14;
      const y = 440 + Math.floor(i / 5) * 12;
      ctx.fillStyle = "#f4dfb0";
      ctx.beginPath(); ctx.ellipse(x, y, 5, 3, -.35, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255, 249, 221, .65)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(x, y, 5, 3, -.35, 0, Math.PI * 2); ctx.stroke();
    }

    ctx.fillStyle = "#507348";
    for (let i = 0; i < 3; i++) {
      const x = 175 + i * 18;
      ctx.beginPath(); ctx.ellipse(x, 265 - (i % 2) * 5, 12, 5, -.25, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#bb3e39";
    [[165, 258], [180, 253], [193, 261], [178, 268]].forEach(([x, y]) => {
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f8c5a1";
      ctx.beginPath(); ctx.arc(x - 1, y - 1, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#bb3e39";
    });

    ctx.fillStyle = "#d7b16e";
    ctx.beginPath(); ctx.ellipse(760, 261, 27, 8, -.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c29558";
    for (let i = 0; i < 4; i++) ctx.fillRect(747 + i * 9, 251 + (i % 2) * 2, 7, 7);
    ctx.strokeStyle = "#527a4c";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(810, 260, 14, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#e5efd7";
    ctx.beginPath(); ctx.moveTo(810, 249); ctx.lineTo(818, 253); ctx.lineTo(817, 263); ctx.lineTo(810, 269); ctx.lineTo(803, 263); ctx.lineTo(802, 253); ctx.closePath(); ctx.fill();

    drawHazardPattern(timestamp);
    workObjects.forEach(drawWorkObjectState);
    drawStation(160, "FORAGE", "#c64d3e", "food");
    drawStation(480, "BUILD", "#b98135", "build");
    drawStation(800, "DEFEND", "#4d784c", "defend");

    const workerPositions = getWorkerPositions();
    ["food", "build", "defend", null].forEach((task) => {
      workers
        .filter((worker) => worker.task === task)
        .forEach((worker, index) => {
          const position = workerPositions.get(worker.id);
          drawAnt(position.x, position.y, worker.task || "idle", time * 3 + index * .9, worker.id === selectedWorkerId);
        });
    });

    if (state.level === 1 && state.started && state.raiderPulse > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.raiderPulse / 2);
      for (let i = 0; i < 3; i++) {
        const x = 914 + i * 13;
        const y = 309 + Math.sin(time * 2 + i) * 4;
        ctx.fillStyle = "#465045";
        ctx.beginPath(); ctx.ellipse(x, y, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#9c6a48";
        ctx.beginPath(); ctx.arc(x + 7, y, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    if (state.ended) {
      ctx.fillStyle = "rgba(33, 40, 30, .58)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255, 251, 237, .97)";
      roundRect(ctx, 285, 188, 390, 145, 13);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#3e563b";
      ctx.font = "600 25px Georgia, serif";
      ctx.fillText(state.level === 2
        ? state.levelComplete ? "Level 2 cleared!" : "The nest needs care."
        : state.day > 3 ? "The colony thrives!" : "The nest needs care.", 480, 244);
      ctx.fillStyle = "#737d6c";
      ctx.font = "13px Arial, sans-serif";
      ctx.fillText(state.level === 2
        ? state.endReason
        : state.day > 3 ? "Your crews kept Rootbound safe." : "Balance the crews and try another cycle.", 480, 274);
      ctx.fillText(state.level === 2 ? "Choose Retry to restart this challenge." : "Choose Retry to start a fresh tutorial.", 480, 301);
    }
  }

  function roundRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  }

  function simulate(delta) {
    if (!state.levelComplete && !state.ended) state.levelElapsed += delta;
    while (pendingTaskActions.length > 0) {
      const action = pendingTaskActions.shift();
      if (action.change === 1) {
        const result = assignWorkerToTask(action.task, action.workerId);
        if (result.assigned) {
          const worker = workers[result.workerId];
          showToast(state.level === 2
            ? `Ant ${worker.id + 1} assigned to ${taskLabels[action.task]} (${worker.tasksTakenThisRound}/${getWorkerAssignmentLimit()} this round).`
            : `One ant assigned to ${taskLabels[action.task]}.`, 1800);
        } else {
          showToast(result.message, 2400);
        }
      } else if (action.change === -1) {
        if (unassignWorkerFromTask(action.task, action.workerId)) showToast(`One ant released from ${taskLabels[action.task]}.`, 1500);
      }
    }
    if (!state.started || state.ended) return;
    const counts = getAssignmentCounts();
    state.elapsed += delta;
    if (state.level === 2) {
      simulateLevelTwo(delta, counts);
      return;
    }
    state.food += (counts.food * 4 - population * 1.35) * delta / 20;
    state.wall = Math.min(100, state.wall + counts.build * 3 * delta / 20);
    state.guard = counts.defend * 2;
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
      document.getElementById("season-label").textContent = `Cycle ${state.day} defended`;
      showToast(damage < 2 ? "Your defenders hold the entrance." : `An intruder weakened the nest by ${Math.ceil(damage)}.`, 2600);
      updateHud();
      if (state.day >= 4) {
        state.ended = true;
        state.started = false;
        startButton.textContent = "Cycle complete";
        startButton.disabled = true;
        document.getElementById("season-label").textContent = "Rootbound is thriving";
      }
    }

    if (state.food <= 0 && !state.ended) {
      state.ended = true;
      state.started = false;
      startButton.textContent = "Cycle complete";
      startButton.disabled = true;
      document.getElementById("season-label").textContent = "The colony ran out of food";
      showToast("The food chamber is empty.", 3000);
    }
  }

  function finishLevelTwo(reason, success) {
    state.ended = true;
    state.started = false;
    state.levelComplete = success;
    state.endReason = reason;
    startButton.textContent = success ? "Level 2 complete" : "Level 2 failed";
    startButton.disabled = true;
    document.getElementById("season-label").textContent = success ? "Rootbound is secure" : "The colony needs to regroup";
    showToast(reason, 3000);
    updateHud();
  }

  function simulateLevelTwo(delta, counts) {
    const config = getLevelConfig();
    state.food += counts.food * 4 * delta / 20 - population * .6 * delta / config.waveInterval;
    state.wall = Math.min(100, state.wall + counts.build * 3 * delta / 20);
    state.guard = counts.defend * 2;
    state.raiderPulse = Math.max(0, state.raiderPulse - delta);

    const reachedWave = Math.floor(state.elapsed / config.waveInterval);
    while (state.wavesSurvived < reachedWave && state.wavesSurvived < config.hazards.length && !state.ended) {
      const hazard = config.hazards[state.wavesSurvived];
      const foodRaid = Math.max(0, hazard.foodPressure - counts.defend * 1.1 - counts.food * 1.5);
      state.food -= foodRaid;
      const defense = state.guard + state.wall * .12;
      const damage = Math.max(0, hazard.pressure - defense) * hazard.damageScale;
      state.wall = Math.max(0, state.wall - damage);
      state.raiderPulse = 2.5;

      if (state.food <= 0) {
        finishLevelTwo(`The ${hazard.name.toLowerCase()} emptied the food stores.`, false);
      } else if (state.wall <= 0) {
        finishLevelTwo(`The nest collapsed under the ${hazard.name.toLowerCase()}.`, false);
      } else {
        state.wavesSurvived++;
        if (state.wavesSurvived === config.hazards.length) {
          finishLevelTwo("Level 2 complete: all three hazard waves were repelled.", true);
        } else {
          workers.forEach((worker) => {
            worker.tasksTakenThisRound = 0;
          });
          document.getElementById("season-label").textContent = `${hazard.name} repelled`;
          showToast(`${hazard.name} repelled. ${state.wavesSurvived} / ${config.hazards.length} waves held.`, 2600);
          updateHud();
        }
      }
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
    if (state.ended !== false) return;
    const point = pointerToCanvas(event);
    const worker = state.level === 2 ? getWorkerAt(point) : null;
    if (worker) {
      selectedWorkerId = selectedWorkerId === worker.id ? null : worker.id;
      updateWorkerSelectionStatus();
      showToast(selectedWorkerId === null
        ? "Worker selection cleared; automatic assignment is active."
        : `Ant ${worker.id + 1} selected (${worker.tasksTakenThisRound}/${getWorkerAssignmentLimit()} tasks this round).`, 1900);
      return;
    }
    const workObject = workObjects.find((candidate) => containsPoint(candidate, point));
    if (!workObject) return;
    hoveredWorkObjectId = workObject.id;
    syncWorkObjectStates(getAssignmentCounts());
    queueTaskAction(workObject.task, 1);
  });

  canvas.addEventListener("pointermove", (event) => {
    const point = pointerToCanvas(event);
    const workObject = workObjects.find((candidate) => containsPoint(candidate, point));
    const worker = state.level === 2 ? getWorkerAt(point) : null;
    const nextHoveredId = workObject ? workObject.id : null;
    canvas.style.cursor = workObject || worker ? "pointer" : "default";
    if (nextHoveredId === hoveredWorkObjectId) return;
    hoveredWorkObjectId = nextHoveredId;
    syncWorkObjectStates(getAssignmentCounts());
  });

  canvas.addEventListener("pointerleave", () => {
    hoveredWorkObjectId = null;
    canvas.style.cursor = "default";
    syncWorkObjectStates(getAssignmentCounts());
  });

  function frame(timestamp) {
    const delta = state.lastFrame ? Math.min((timestamp - state.lastFrame) / 1000, .1) : 0;
    state.lastFrame = timestamp;
    simulate(delta);
    updateLevelHud(getAssignmentCounts());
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
