/* ==========================================================================
   "여기앉아" Core Business Logic & Simulation Engine
   ========================================================================== */

// 1. Application State
const STATE = {
  user: {
    loggedIn: false,
    name: "홍길동",
    email: "gildong@kakao.com",
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
    points: 1250,
    stamps: [true, true, false],
    favorites: [
      { id: 1, line: "2", from: "강남역", to: "신촌역" },
      { id: 2, line: "1", from: "시청역", to: "신도림역" }
    ]
  },
  gps: {
    lat: 37.4979,
    lng: 127.0276,
    station: "강남역",
    line: "2"
  },
  activeTab: "home",
  selectedLine: "2", // Active line choice in boarding form
  boarding: {
    active: false,
    line: "2",
    from: "",
    to: "",
    carriage: "",
    currentStationIndex: 0,
    route: []
  },
  seats: [],
  selectedSeatId: null,
  simulationTimer: null,
  simSpeedMs: 4000 // Time per station in simulation (4 seconds)
};

// Subway Route Presets for Simulation
const SUBWAY_ROUTES = {
  "2": ["강남역", "역삼역", "선릉역", "삼성역", "종합운동장역", "잠실새내역", "잠실역", "잠실나루역", "강변역", "구의역", "건대입구역", "성수역"],
  "1": ["시청역", "서울역", "남영역", "용산역", "노량진역", "대방역", "신길역", "영등포역", "신도림역"],
  "3": ["교대역", "남부터미널역", "양재역", "매봉역", "도곡역", "대치역", "학여울역", "대청역", "일원역", "수서역"],
  "4": ["서울역", "숙대입구역", "삼각지역", "신용산역", "이촌역", "동작역", "총신대입구역", "사당역", "남태령역"]
};

// 2. Initialize Application
document.addEventListener("DOMContentLoaded", () => {
  // Update Live Clock
  updateClock();
  setInterval(updateClock, 1000 * 60);

  // Initialize Icons
  lucide.createIcons();

  // Attach Preset Buttons Event Listeners
  document.querySelectorAll(".btn-preset").forEach(btn => {
    btn.addEventListener("click", (e) => {
      document.querySelectorAll(".btn-preset").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      
      const lat = parseFloat(btn.dataset.lat);
      const lng = parseFloat(btn.dataset.lng);
      const station = btn.dataset.station;
      const line = btn.dataset.line;

      updateGPS(lat, lng, station, line);
    });
  });

  // Attach Simulation controls
  document.getElementById("btn-toggle-sim").addEventListener("click", toggleSimulation);
  document.getElementById("btn-next-station").addEventListener("click", moveNextStation);
  document.getElementById("btn-generate-passengers").addEventListener("click", () => {
    if (!STATE.boarding.active) {
      showToast("열차 정보를 등록하여 탑승한 후에 데이터를 재생성할 수 있습니다!");
      return;
    }
    generateSeatsData();
    renderSeats();
    showToast("가상 빈자리 예측 크라우드 데이터를 업데이트했습니다.");
  });

  // Render initial favorites
  renderFavorites();
  
  // Start with Login Screen
  switchTab("login");
  
  // Check Firebase Setup
  setTimeout(checkFirebaseSetup, 500);
});

// ==========================================
// Firebase Realtime Multiplayer Logic
// ==========================================
let firebaseDB = null;
let seatSyncRef = null;

function checkFirebaseSetup() {
  const savedConfig = localStorage.getItem("here_sit_firebase_config");
  if (savedConfig) {
    try {
      const configObj = JSON.parse(savedConfig);
      initializeFirebase(configObj);
    } catch (e) {
      console.error("Firebase config parse error", e);
      document.getElementById("firebase-setup-modal").style.display = "flex";
    }
  } else {
    document.getElementById("firebase-setup-modal").style.display = "flex";
  }
}

function initFirebaseFromUI() {
  const input = document.getElementById("firebase-config-input").value;
  try {
    const configObj = JSON.parse(input);
    localStorage.setItem("here_sit_firebase_config", JSON.stringify(configObj));
    initializeFirebase(configObj);
    document.getElementById("firebase-setup-modal").style.display = "none";
    showToast("Firebase 연동이 완료되었습니다. 실시간 동기화 모드로 시작합니다.");
  } catch (e) {
    alert("올바른 JSON 형식이 아닙니다. 다시 확인해주세요.");
  }
}

function skipFirebaseSetup() {
  document.getElementById("firebase-setup-modal").style.display = "none";
  showToast("로컬 단독 시뮬레이터 모드로 계속 진행합니다.");
}

function initializeFirebase(config) {
  if (!firebase.apps.length) {
    firebase.initializeApp(config);
  }
  firebaseDB = firebase.database();
  showToast("서버리스 실시간 데이터베이스 연동 활성화 완료");
}

function syncSeatsToFirebase() {
  if (!firebaseDB || !STATE.boarding.active) return;
  const dbPath = `trains/${STATE.boarding.line}/carriage_${STATE.boarding.carriage}`;
  firebaseDB.ref(dbPath).set(STATE.seats).catch(err => console.error("Firebase Sync Error", err));
}

function listenToFirebaseSeats() {
  if (!firebaseDB || !STATE.boarding.active) return;
  const dbPath = `trains/${STATE.boarding.line}/carriage_${STATE.boarding.carriage}`;
  
  if (seatSyncRef) {
    seatSyncRef.off();
  }
  
  seatSyncRef = firebaseDB.ref(dbPath);
  seatSyncRef.on('value', (snapshot) => {
    const data = snapshot.val();
    if (data) {
      STATE.seats = data;
      if (STATE.activeTab === "seats") {
        renderSeats();
      }
    }
  });
}

// Clock Utility
function updateClock() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const clockEl = document.getElementById("live-clock");
  if (clockEl) clockEl.textContent = `${hours}:${minutes}`;
}

// Toast Utility
function showToast(message) {
  const toast = document.getElementById("app-toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

// 3. Login / Logout Logic
function mockLogin(provider) {
  STATE.user.loggedIn = true;
  STATE.user.provider = provider;
  
  // Custom profile adjustments based on provider
  if (provider === 'kakao') {
    STATE.user.name = "이지은 님";
    STATE.user.email = "jieun@kakao.com";
    STATE.user.avatar = "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100&auto=format&fit=crop&q=80";
  } else if (provider === 'naver') {
    STATE.user.name = "네이버 유저";
    STATE.user.email = "naver_user@naver.com";
    STATE.user.avatar = "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80";
  } else {
    STATE.user.name = "Google User";
    STATE.user.email = "google_user@gmail.com";
    STATE.user.avatar = "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop&q=80";
  }

  // Update UI Elements
  document.getElementById("user-display-name").textContent = STATE.user.name;
  document.getElementById("user-avatar").src = STATE.user.avatar;
  document.getElementById("mypage-avatar").src = STATE.user.avatar;
  document.getElementById("mypage-name").textContent = STATE.user.name;
  document.getElementById("mypage-email").textContent = STATE.user.email;
  
  // Show navigation bar
  document.getElementById("app-nav-bar").style.display = "grid";

  showToast(`${STATE.user.name}으로 로그인이 완료되었습니다.`);
  switchTab("home");
}

function handleLogout() {
  STATE.user.loggedIn = false;
  STATE.user.provider = "";
  // Reset points/stamps if needed, or leave mock values
  document.getElementById("app-nav-bar").style.display = "none";
  showToast("로그아웃되었습니다.");
  switchTab("login");
}

// 4. Tab Navigation
function switchTab(tabId) {
  // Prevent navigating past login if not logged in
  if (!STATE.user.loggedIn && tabId !== "login") {
    showToast("로그인이 필요합니다!");
    return;
  }

  // Toggle active class on screens
  document.querySelectorAll(".app-screen").forEach(screen => {
    screen.classList.remove("active");
  });
  const activeScreen = document.getElementById(`screen-${tabId}`);
  if (activeScreen) {
    activeScreen.classList.add("active");
  }

  // Toggle active class on tabs
  document.querySelectorAll(".nav-tab").forEach(tab => {
    tab.classList.remove("active");
  });
  const activeTabBtn = document.getElementById(`tab-${tabId}`);
  if (activeTabBtn) {
    activeTabBtn.classList.add("active");
  }

  STATE.activeTab = tabId;

  // Tab specific lifecycle hooks
  if (tabId === "seats") {
    if (!STATE.boarding.active) {
      showToast("열차 탑승 정보가 등록되어 있지 않습니다. 탑승 등록으로 안내합니다.");
      switchTab("input");
    } else {
      renderSeats();
    }
  } else if (tabId === "rewards") {
    document.getElementById("reward-points-display").textContent = `${STATE.user.points.toLocaleString()} P`;
  }
}

// 5. GPS Simulation Logic
function updateGPS(lat, lng, station, line) {
  STATE.gps.lat = lat;
  STATE.gps.lng = lng;
  STATE.gps.station = station;
  STATE.gps.line = line;

  // Update simulator UI
  document.getElementById("sim-lat").textContent = lat.toFixed(4);
  document.getElementById("sim-lng").textContent = lng.toFixed(4);

  // Update App UI Recommendation if GPS is toggled active
  const gpsSwitch = document.getElementById("gps-toggle-app");
  if (gpsSwitch && gpsSwitch.checked) {
    document.getElementById("recommend-station-name").textContent = station;
    document.getElementById("recommend-station-distance").textContent = `현재 위치에서 가장 가깝습니다 (${line}호선)`;
  }
}

function refreshGPS() {
  const currentPreset = document.querySelector(".btn-preset.active");
  if (currentPreset) {
    showToast(`${STATE.gps.station} GPS 위치 정보를 동기화했습니다.`);
  }
}

function startBoardingWithGPS() {
  // Prefill the boarding form
  selectLine(STATE.gps.line);
  document.getElementById("input-from-station").value = STATE.gps.station;
  
  // Find a smart recommendation for destination
  const route = SUBWAY_ROUTES[STATE.gps.line];
  const currentIndex = route.indexOf(STATE.gps.station);
  if (currentIndex !== -1 && currentIndex < route.length - 1) {
    // Recommend a destination 3-4 stations ahead
    const destIndex = Math.min(currentIndex + 4, route.length - 1);
    document.getElementById("input-to-station").value = route[destIndex];
  } else {
    document.getElementById("input-to-station").value = "";
  }

  document.getElementById("input-carriage").value = "3-4"; // Default
  switchTab("input");
}

function toggleGPSSwitch(el) {
  if (el.checked) {
    document.getElementById("recommend-station-name").textContent = STATE.gps.station;
    document.getElementById("recommend-station-distance").textContent = `현재 위치에서 가장 가깝습니다 (${STATE.gps.line}호선)`;
    showToast("위치 서비스가 활성화되었습니다.");
  } else {
    document.getElementById("recommend-station-name").textContent = "GPS 신호 없음";
    document.getElementById("recommend-station-distance").textContent = "마이페이지에서 위치 허용 상태를 확인하세요.";
    showToast("위치 서비스가 비활성화되었습니다.");
  }
}

// 6. Boarding Registration & QR Scan Simulator
function selectLine(lineNum) {
  STATE.selectedLine = lineNum;
  document.querySelectorAll(".btn-line-select").forEach(btn => {
    btn.classList.remove("active");
  });
  const activeBtn = document.querySelector(`.btn-line-select.line-${lineNum}`);
  if (activeBtn) activeBtn.classList.add("active");
}

function simulateQRScan() {
  const overlay = document.getElementById("qr-overlay");
  overlay.style.display = "flex";
  
  // Auto-scan after 1.5 seconds
  setTimeout(() => {
    if (overlay.style.display === "flex") {
      document.getElementById("input-carriage").value = "2-3"; // Mocked Scan output
      closeQRScan();
      showToast("탑승구 QR 코드가 정상 스캔되었습니다: 2-3 플랫폼");
    }
  }, 1500);
}

function closeQRScan() {
  document.getElementById("qr-overlay").style.display = "none";
}

async function handleBoardingSubmit(e) {
  e.preventDefault();
  
  const fromStation = document.getElementById("input-from-station").value.trim();
  let toStation = document.getElementById("input-to-station").value.trim();
  const carriage = document.getElementById("input-carriage").value.trim();

  // Make sure they have "역" at the end for consistent mapping
  const formatStation = (name) => name.endsWith("역") ? name : name + "역";
  const formattedFrom = formatStation(fromStation);
  const formattedTo = formatStation(toStation);

  const routeList = SUBWAY_ROUTES[STATE.selectedLine];
  const fromIndex = routeList.indexOf(formattedFrom);
  const toIndex = routeList.indexOf(formattedTo);

  if (fromIndex === -1) {
    showToast(`오류: [${formattedFrom}]은(는) ${STATE.selectedLine}호선 노선 목록에 없습니다.`);
    return;
  }
  if (toIndex === -1) {
    showToast(`오류: [${formattedTo}]은(는) ${STATE.selectedLine}호선 노선 목록에 없습니다.`);
    return;
  }
  if (fromIndex >= toIndex) {
    showToast("하차역은 승차역보다 노선도상 순방향(뒤쪽 역)이어야 시뮬레이션이 가능합니다.");
    return;
  }

  // Create the Boarding Journey
  STATE.boarding = {
    active: true,
    line: STATE.selectedLine,
    from: formattedFrom,
    to: formattedTo,
    carriage: carriage,
    currentStationIndex: fromIndex,
    route: routeList.slice(fromIndex, toIndex + 1)
  };

  // Generate or Load mock seats
  if (firebaseDB) {
    const dbPath = `trains/${STATE.boarding.line}/carriage_${STATE.boarding.carriage}`;
    const snapshot = await firebaseDB.ref(dbPath).once('value');
    if (snapshot.exists()) {
      STATE.seats = snapshot.val();
      showToast("기존에 탑승 중인 승객 데이터를 불러왔습니다.");
    } else {
      generateSeatsData();
    }
    listenToFirebaseSeats();
  } else {
    generateSeatsData();
  }
  // Update simulator view on the left
  const simTrainLine = document.getElementById("sim-train-line");
  simTrainLine.className = `train-line-badge line-${STATE.boarding.line}`;
  simTrainLine.textContent = `${STATE.boarding.line}호선`;
  
  updateSimulatorUI();

  showToast(`${STATE.boarding.from}에서 ${STATE.boarding.to}행 열차 탑승 정보가 등록되었습니다.`);
  
  // Auto start simulation
  if (!STATE.simulationActive) {
    toggleSimulation();
  }
  
  // Switch to Seat Map
  switchTab("seats");
}

// 7. Seating Grid Simulation Generator
function generateSeatsData() {
  const seats = [];
  const route = STATE.boarding.route;
  const totalStops = route.length - 1; // Number of stations to destination

  // Generate 7 top standard seats, 7 bottom standard seats, 3 left special, 3 right special
  const generateRow = (prefix, count, type = 'standard') => {
    for (let i = 1; i <= count; i++) {
      const id = `${prefix}${i}`;
      
      // Random occupant state
      // 0: empty, 1: occupied gets off soon (1-2 stops), 2: occupied gets off later (3-5 stops), 3: long ride (gets off beyond or unshared)
      const rand = Math.random();
      let occupied = true;
      let stopsLeft = null;
      let destStation = null;

      if (rand < 0.15) {
        occupied = false; // Empty seat
      } else if (rand < 0.50) {
        // Soon vacancy (1-2 stops)
        stopsLeft = Math.floor(Math.random() * 2) + 1; 
      } else if (rand < 0.75) {
        // Medium vacancy (3-5 stops)
        stopsLeft = Math.floor(Math.random() * 3) + 3;
      } else {
        // Long ride / Unshared
        stopsLeft = 99; // Long journey
      }

      // Calculate destination name based on stopsLeft
      if (occupied && stopsLeft && stopsLeft !== 99) {
        const targetIndex = STATE.boarding.currentStationIndex + stopsLeft;
        const fullRoute = SUBWAY_ROUTES[STATE.boarding.line];
        if (targetIndex < fullRoute.length) {
          destStation = fullRoute[targetIndex];
        } else {
          destStation = fullRoute[fullRoute.length - 1];
          stopsLeft = Math.max(1, fullRoute.length - 1 - STATE.boarding.currentStationIndex);
        }
      } else if (occupied) {
        destStation = "미확인 (장거리)";
      }

      seats.push({
        id: id,
        number: id,
        type: type,
        occupied: occupied,
        stopsLeft: stopsLeft,
        destination: destStation,
        matchStatus: "none" // "none", "dibs", "match"
      });
    }
  };

  generateRow("A", 7); // Top bench
  generateRow("B", 7); // Bottom bench
  generateRow("L", 3, 'special'); // Left side
  generateRow("R", 3, 'special'); // Right side

  STATE.seats = seats;
  syncSeatsToFirebase();
}

function renderSeats() {
  const topSeatsEl = document.querySelector(".top-seats");
  const bottomSeatsEl = document.querySelector(".bottom-seats");
  const leftSeatsEl = document.querySelector(".special-seats-left");
  const rightSeatsEl = document.querySelector(".special-seats-right");

  // Clear existing
  topSeatsEl.innerHTML = "";
  bottomSeatsEl.innerHTML = "";
  leftSeatsEl.innerHTML = "";
  rightSeatsEl.innerHTML = "";

  // Render header
  document.getElementById("seat-train-line").className = `train-badge badge-small line-${STATE.boarding.line}`;
  document.getElementById("seat-train-line").textContent = `${STATE.boarding.line}호선`;
  document.getElementById("seat-train-carriage").textContent = `${STATE.boarding.carriage} 칸 탑승중`;

  STATE.seats.forEach(seat => {
    const seatBtn = document.createElement("button");
    seatBtn.className = "seat";
    seatBtn.id = `btn-seat-${seat.id}`;
    
    // Status visual
    if (!seat.occupied) {
      seatBtn.classList.add("empty");
    } else if (seat.matchStatus === "dibs") {
      seatBtn.classList.add("reserved-me");
    } else if (seat.stopsLeft <= 2) {
      seatBtn.classList.add("soon-1"); // Green glow
    } else if (seat.stopsLeft <= 5) {
      seatBtn.classList.add("soon-2"); // Yellow glow
    }

    const numberSpan = document.createElement("span");
    numberSpan.className = "seat-num";
    numberSpan.textContent = seat.number;
    seatBtn.appendChild(numberSpan);

    // Click handler
    seatBtn.addEventListener("click", () => openSeatModal(seat.id));

    // Append to appropriate container
    if (seat.type === 'special') {
      if (seat.id.startsWith("L")) {
        leftSeatsEl.appendChild(seatBtn);
      } else {
        rightSeatsEl.appendChild(seatBtn);
      }
    } else {
      if (seat.id.startsWith("A")) {
        topSeatsEl.appendChild(seatBtn);
      } else {
        bottomSeatsEl.appendChild(seatBtn);
      }
    }
  });
}

// 8. Seat Matching Modal Logic
function openSeatModal(seatId) {
  const seat = STATE.seats.find(s => s.id === seatId);
  if (!seat) return;

  STATE.selectedSeatId = seatId;
  document.getElementById("modal-seat-num").textContent = seat.number;

  const titleEl = document.getElementById("modal-seat-status-title");
  const destEl = document.getElementById("modal-seat-dest-station");
  const matchStatusBox = document.getElementById("modal-matching-status");
  const dibsBtnText = document.getElementById("btn-dibs-text");
  const matchBtnText = document.getElementById("btn-match-text");

  // Determine display based on occupancy
  if (!seat.occupied) {
    titleEl.textContent = "빈 좌석 (즉시 앉기)";
    destEl.textContent = "현재 비어 있는 자리입니다. 즉시 앉으실 수 있습니다.";
    matchStatusBox.innerHTML = `<p class="status-msg" style="color: var(--color-success);"><i data-lucide="check"></i> 즉시 이용 가능</p>`;
  } else {
    if (seat.stopsLeft === 99) {
      titleEl.textContent = "탑승 중 (하차역 미확인)";
      destEl.textContent = "해당 승객은 하차 목적지 정보를 입력하지 않았습니다.";
    } else {
      const fullRoute = SUBWAY_ROUTES[STATE.boarding.line];
      const currentStation = fullRoute[STATE.boarding.currentStationIndex] || "알 수 없음";
      titleEl.textContent = `${seat.stopsLeft}정거장 후 하차 예정`;
      destEl.textContent = `목적지: ${seat.destination} (현재: ${currentStation})`;
    }

    // Dibs/Match Status representation
    if (seat.matchStatus === "dibs") {
      matchStatusBox.innerHTML = `<p class="status-msg" style="color: var(--color-primary);"><i data-lucide="bookmark"></i> 내가 찜한 자리입니다. 하차 시 자리가 인도됩니다.</p>`;
      dibsBtnText.textContent = "찜 취소하기";
    } else if (seat.matchStatus === "match") {
      matchStatusBox.innerHTML = `<p class="status-msg" style="color: var(--color-warning);"><i data-lucide="message-square-share"></i> 하차 신호 알림을 요청했습니다. 수락 시 승객이 일어날 때 진동이 옵니다.</p>`;
      dibsBtnText.textContent = "내 앞자리 찜하기";
    } else {
      matchStatusBox.innerHTML = `<p class="status-msg"><i data-lucide="info"></i> 이 좌석을 찜하거나 하차 시 신호를 받을 수 있습니다.</p>`;
      dibsBtnText.textContent = "내 앞자리 찜하기";
    }
  }

  lucide.createIcons();

  // Show Modal
  document.getElementById("seat-modal").style.display = "flex";
}

function closeSeatModal() {
  document.getElementById("seat-modal").style.display = "none";
  STATE.selectedSeatId = null;
}

function handleSeatDibs() {
  const seat = STATE.seats.find(s => s.id === STATE.selectedSeatId);
  if (!seat) return;

  if (!seat.occupied) {
    showToast("이미 비어있는 자리입니다. 찜할 필요가 없습니다!");
    closeSeatModal();
    return;
  }

  if (seat.matchStatus === "dibs") {
    seat.matchStatus = "none";
    showToast(`좌석 ${seat.number} 찜하기를 해제했습니다.`);
  } else {
    // Clear other dibs if you want to allow only one seat dibs'd at a time
    STATE.seats.forEach(s => {
      if (s.matchStatus === "dibs") s.matchStatus = "none";
    });

    seat.matchStatus = "dibs";
    showToast(`좌석 ${seat.number} 찜 성공! 이 좌석 앞에 서 계시면 내릴 때 알려드립니다.`);
  }

  renderSeats();
  syncSeatsToFirebase();
  closeSeatModal();
}

function handleSeatMatch() {
  const seat = STATE.seats.find(s => s.id === STATE.selectedSeatId);
  if (!seat) return;

  if (!seat.occupied) {
    showToast("비어 있는 자리입니다.");
    return;
  }

  if (seat.stopsLeft === 99) {
    showToast("상대방이 하차 목적지를 등록하지 않아 알림을 요청할 수 없습니다.");
    return;
  }

  showToast(`좌석 ${seat.number} 승객에게 하차 신호 요청을 보냈습니다...`);
  
  // Mock response delay
  setTimeout(() => {
    seat.matchStatus = "match";
    showToast(`상대방이 하차 신호 요청을 수락했습니다! 일어날 때 푸시 알림이 발송됩니다.`);
    if (STATE.selectedSeatId === seat.id) {
      openSeatModal(seat.id); // Refresh modal if still open
    }
    renderSeats();
    syncSeatsToFirebase();
  }, 1200);

  closeSeatModal();
}

// 9. Simulation Timer Engine
function toggleSimulation() {
  if (STATE.simulationActive) {
    // Pause
    clearInterval(STATE.simulationTimer);
    STATE.simulationActive = false;
    document.getElementById("btn-toggle-sim").innerHTML = `<i data-lucide="play"></i> 시뮬레이션 시작`;
    document.getElementById("sim-train-status").textContent = "운행 일시정지";
    if (STATE.boarding.active) {
      document.getElementById("seat-run-status").textContent = "운행 일시정지";
    }
    showToast("열차 운행 시뮬레이션을 일시정지했습니다.");
  } else {
    // Start
    if (!STATE.boarding.active) {
      showToast("열차 탑승 정보를 먼저 등록해주세요!");
      return;
    }
    STATE.simulationActive = true;
    document.getElementById("btn-toggle-sim").innerHTML = `<i data-lucide="pause"></i> 시뮬레이션 중지`;
    document.getElementById("sim-train-status").textContent = "정주행 중";
    document.getElementById("seat-run-status").textContent = "실시간 이동 중...";
    
    // Start tick
    STATE.simulationTimer = setInterval(moveNextStation, STATE.simSpeedMs);
    showToast("열차 운행 시뮬레이션을 시작합니다 (정거장당 4초).");
  }
  lucide.createIcons();
}

function moveNextStation() {
  if (!STATE.boarding.active) return;

  const currentIdx = STATE.boarding.currentStationIndex;
  const fullRoute = SUBWAY_ROUTES[STATE.boarding.line];
  
  if (currentIdx < fullRoute.length - 1) {
    STATE.boarding.currentStationIndex++;
    
    // Tick seat stopsLeft down
    updateSeatsStopsLeft();

    // Check if reached destination
    const currentStation = fullRoute[STATE.boarding.currentStationIndex];
    if (currentStation === STATE.boarding.to) {
      // Reached destination!
      handleJourneyComplete();
    } else {
      updateSimulatorUI();
      // Render seats if in active tab
      if (STATE.activeTab === "seats") {
        renderSeats();
      }
    }
  } else {
    // End of route
    handleJourneyComplete();
  }
}

function updateSeatsStopsLeft() {
  STATE.seats.forEach(seat => {
    if (seat.occupied && seat.stopsLeft !== 99) {
      seat.stopsLeft--;
      if (seat.stopsLeft <= 0) {
        // Passenger gets off!
        seat.occupied = false;
        seat.stopsLeft = null;
        seat.destination = null;
        
        // If it was reserved by user, trigger success dialog
        if (seat.matchStatus === "dibs") {
          setTimeout(() => {
            alert(`🚨 알림: 당신이 찜한 좌석 [${seat.number}] 승객이 하차했습니다. 자리에 앉으세요!`);
            seat.matchStatus = "none";
            renderSeats();
            syncSeatsToFirebase();
          }, 300);
        } else if (seat.matchStatus === "match") {
          setTimeout(() => {
            showToast(`🔔 [하차 알림]: ${seat.number}번 좌석 승객이 지금 일어났습니다!`);
            seat.matchStatus = "none";
            renderSeats();
            syncSeatsToFirebase();
          }, 300);
        }
      }
    }
  });
}

function updateSimulatorUI() {
  const fullRoute = SUBWAY_ROUTES[STATE.boarding.line];
  const curIdx = STATE.boarding.currentStationIndex;
  
  document.getElementById("sim-current-station").textContent = fullRoute[curIdx];
  if (curIdx < fullRoute.length - 1) {
    document.getElementById("sim-next-station").textContent = fullRoute[curIdx + 1];
  } else {
    document.getElementById("sim-next-station").textContent = "종착역";
  }

  // Update App View header label
  if (STATE.boarding.active) {
    document.getElementById("seat-run-status").textContent = `현재역: ${fullRoute[curIdx]}`;
  }
}

function handleJourneyComplete() {
  // Pause simulator
  clearInterval(STATE.simulationTimer);
  STATE.simulationActive = false;
  STATE.boarding.active = false;

  document.getElementById("btn-toggle-sim").innerHTML = `<i data-lucide="play"></i> 시뮬레이션 시작`;
  document.getElementById("sim-train-status").textContent = "하차 및 운행 종료";
  document.getElementById("seat-run-status").textContent = "목적지 도착 (운행 완료)";
  
  // Award reward points + stamps
  STATE.user.points += 200;
  STATE.user.stamps[2] = true; // Complete third stamp
  
  // Update dashboard values
  document.getElementById("user-points").textContent = STATE.user.points.toLocaleString();
  document.getElementById("reward-points-display").textContent = `${STATE.user.points.toLocaleString()} P`;
  
  const stamp3 = document.getElementById("stamp-today-3");
  if (stamp3) {
    stamp3.className = "stamp active";
    stamp3.innerHTML = `<i data-lucide="check"></i>`;
  }

  alert(`🎉 하차 완료 및 목적지 인증 성공!\n포인트 200P가 적립되었습니다. (스탬프 적립 완료)`);
  
  // Clean form input
  document.getElementById("input-from-station").value = "";
  document.getElementById("input-to-station").value = "";

  lucide.createIcons();
  switchTab("home");
}

// 10. Reward Redemption Coupon Shop
function purchaseCoupon(name, price) {
  if (STATE.user.points < price) {
    showToast(`포인트가 부족합니다! (필요: ${price.toLocaleString()}P / 보유: ${STATE.user.points.toLocaleString()}P)`);
    return;
  }

  STATE.user.points -= price;
  document.getElementById("user-points").textContent = STATE.user.points.toLocaleString();
  document.getElementById("reward-points-display").textContent = `${STATE.user.points.toLocaleString()} P`;

  alert(`🎁 기프티콘 교환 성공!\n[${name}] 쿠폰이 마이페이지 보관함으로 전송되었습니다.`);
  showToast(`${price.toLocaleString()} 포인트가 차감되었습니다.`);
}

// 11. Favorites Management
function renderFavorites() {
  const container = document.getElementById("favorites-container");
  if (!container) return;
  container.innerHTML = "";

  if (STATE.user.favorites.length === 0) {
    container.innerHTML = `<p class="section-desc" style="text-align: center; padding: 12px;">즐겨찾는 노선이 없습니다.</p>`;
    return;
  }

  STATE.user.favorites.forEach(fav => {
    const favItem = document.createElement("div");
    favItem.className = "fav-item";
    favItem.onclick = () => selectFavoriteRoute(fav.line, fav.from, fav.to);

    favItem.innerHTML = `
      <div class="fav-line line-${fav.line}">${fav.line}</div>
      <div class="fav-route">
        <span class="station">${fav.from.replace("역", "")}</span>
        <i data-lucide="arrow-right" class="fav-arrow"></i>
        <span class="station">${fav.to.replace("역", "")}</span>
      </div>
      <button class="btn-text-only" style="color: var(--color-danger); font-size: 10px;" onclick="deleteFavorite(event, ${fav.id})">삭제</button>
    `;

    container.appendChild(favItem);
  });
  lucide.createIcons();
}

function selectFavoriteRoute(line, from, to) {
  selectLine(line);
  document.getElementById("input-from-station").value = from;
  document.getElementById("input-to-station").value = to;
  document.getElementById("input-carriage").value = "3-4"; // Default
  switchTab("input");
  showToast(`즐겨찾기 노선이 등록 폼에 적용되었습니다.`);
}

function openAddFavoriteModal() {
  document.getElementById("fav-add-modal").style.display = "flex";
}

function closeAddFavoriteModal() {
  document.getElementById("fav-add-modal").style.display = "none";
}

function handleAddFavoriteSubmit() {
  const line = document.getElementById("fav-input-line").value;
  const from = document.getElementById("fav-input-from").value.trim();
  const to = document.getElementById("fav-input-to").value.trim();

  if (!from || !to) {
    showToast("역 이름을 올바르게 입력해주세요.");
    return;
  }

  const newId = STATE.user.favorites.length > 0 ? Math.max(...STATE.user.favorites.map(f => f.id)) + 1 : 1;
  const formatStation = (name) => name.endsWith("역") ? name : name + "역";

  STATE.user.favorites.push({
    id: newId,
    line: line,
    from: formatStation(from),
    to: formatStation(to)
  });

  renderFavorites();
  closeAddFavoriteModal();
  showToast("새 즐겨찾기가 추가되었습니다.");

  // Clear inputs
  document.getElementById("fav-input-from").value = "";
  document.getElementById("fav-input-to").value = "";
}

function deleteFavorite(event, id) {
  event.stopPropagation(); // Prevent trigger selectFavoriteRoute
  STATE.user.favorites = STATE.user.favorites.filter(fav => fav.id !== id);
  renderFavorites();
  showToast("즐겨찾기가 삭제되었습니다.");
}
