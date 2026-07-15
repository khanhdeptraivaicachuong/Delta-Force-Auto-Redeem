/* popup.js — logic giao diện popup + giao tiếp với content_bridge trên tab đang mở.
 *
 * Flow:
 *  1. Kiểm tra tab active có phải trang redeem không (qua content_bridge ping).
 *  2. Người dùng dán code → bấm "Bắt đầu" → gửi 'redeem-batch' sang bridge.
 *  3. Lắng nghe 'progress'/'result'/'batch-done' để cập nhật UI realtime.
 *  4. Hỗ trợ dừng, xuất CSV, xóa kết quả.
 */

const $ = (id) => document.getElementById(id);
const els = {
  status: $("status"),
  codes: $("codes"),
  delay: $("delay"),
  start: $("start"),
  stop: $("stop"),
  tbody: $("tbody"),
  empty: $("empty"),
  cOk: $("c-ok"),
  cErr: $("c-err"),
  cAll: $("c-all"),
  export: $("export"),
  clear: $("clear"),
  progress: $("progress"),
  barFill: $("bar-fill"),
  progressText: $("progress-text"),
};

const REDEEM_HOST = "redeem.df.garena.sg";
let results = []; // {code, result}
let running = false;
let connected = false;

/* ---- Khôi phục code & delay đã lưu ---- */
chrome.storage.local.get(["codes", "delay"], (d) => {
  if (d.codes) els.codes.value = d.codes;
  if (d.delay) els.delay.value = d.delay;
});

/* ---- Trạng thái kết nối ---- */
function setStatus(text, cls) {
  els.status.textContent = text;
  els.status.className = "status " + cls;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function checkConnection() {
  const tab = await getActiveTab();
  if (!tab || !tab.url || tab.url.indexOf(REDEEM_HOST) === -1) {
    setStatus("Chưa mở trang redeem", "bad");
    connected = false;
    return false;
  }
  // Ping bridge
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      setStatus("Trang chưa load bridge", "bad");
      connected = false;
      resolve(false);
    }, 1500);
    chrome.tabs.sendMessage(tab.id, { type: "ping" }, (resp) => {
      clearTimeout(timeout);
      if (chrome.runtime.lastError || !resp || !resp.ok) {
        setStatus("Cần reload trang", "bad");
        connected = false;
        resolve(false);
      } else {
        setStatus("Đã kết nối", "ok");
        connected = true;
        resolve(true);
      }
    });
  });
}

/* ---- Parse danh sách code ---- */
function parseCodes(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

/* ---- Phân loại kết quả ---- */
function classify(r) {
  if (!r) return { st: "err", label: "Lỗi", detail: "Không có phản hồi" };
  if (r.code === 0) return { st: "ok", label: "Thành công", detail: r.msg || "Đã nhận, kiểm tra mail trong game." };
  // Các mã lỗi thường gặp
  const detail =
    r.msg ||
    (r.code === 51104 ? "CDKey đã hết lượt đổi." : "Mã lỗi " + r.code);
  return { st: "err", label: "Lỗi (" + r.code + ")", detail };
}

/* ---- Render 1 dòng kết quả ---- */
function appendRow(code, cls, label, detail, idx) {
  const tr = document.createElement("tr");
  tr.dataset.code = code;
  tr.innerHTML =
    '<td class="idx">' + idx + "</td>" +
    '<td class="code">' + escapeHtml(code) + "</td>" +
    '<td class="st ' + cls + '">' + escapeHtml(label) + "</td>" +
    "<td>" + escapeHtml(detail) + "</td>";
  els.tbody.appendChild(tr);
  return tr;
}

function updateRow(tr, cls, label, detail) {
  const cells = tr.children;
  cells[2].className = "st " + cls;
  cells[2].textContent = label;
  cells[3].textContent = detail;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function updateCounts() {
  const ok = results.filter((r) => r.result && r.result.code === 0).length;
  els.cOk.textContent = ok;
  els.cErr.textContent = results.length - ok;
  els.cAll.textContent = results.length;
}

/* ---- Xử lý tiến trình ---- */
function setProgress(done, total, current) {
  els.progress.classList.remove("hidden");
  const pct = total ? Math.round((done / total) * 100) : 0;
  els.barFill.style.width = pct + "%";
  els.progressText.textContent = done + " / " + total + (current ? "  ·  đang đổi: " + current : "");
}

/* ---- Lắng nghe message từ bridge ---- */
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "progress") {
    setProgress(msg.done, msg.total, msg.current);
  } else if (msg.type === "result") {
    const c = classify(msg.result);
    const tr = els.tbody.querySelector('tr[data-code="' + cssEscape(msg.code) + '"]');
    if (tr) {
      updateRow(tr, c.st, c.label, c.detail);
    } else {
      appendRow(msg.code, c.st, c.label, c.detail, els.tbody.children.length + 1);
    }
    results.push({ code: msg.code, result: msg.result });
    updateCounts();
    if (results.length) els.empty.classList.add("hidden");
  } else if (msg.type === "batch-start") {
    setProgress(0, msg.total, "");
  } else if (msg.type === "batch-done") {
    finishRun();
  }
});

function cssEscape(s) {
  return String(s).replace(/(["\\])/g, "\\$1");
}

/* ---- Bắt đầu / dừng ---- */
async function startRun() {
  const ok = await checkConnection();
  if (!ok) {
    alert(
      "Hãy mở trang https://redeem.df.garena.sg/vi/cdkgarena.html, đăng nhập, rồi bấm lại.\nNếu đã mở, hãy reload trang (F5) để extension nạp."
    );
    return;
  }
  const codes = parseCodes(els.codes.value);
  if (!codes.length) {
    alert("Vui lòng dán ít nhất 1 gift code.");
    return;
  }
  const delay = Math.max(300, parseInt(els.delay.value, 10) || 1200);

  // Lưu lại
  chrome.storage.local.set({ codes: els.codes.value, delay: delay });

  // Reset kết quả cũ
  results = [];
  els.tbody.innerHTML = "";
  updateCounts();
  els.empty.classList.add("hidden");

  // Tạo before các dòng trạng thái "Đang đổi..."
  codes.forEach((code, i) => appendRow(code, "wait", "Đang đổi...", "", i + 1));

  running = true;
  els.start.disabled = true;
  els.stop.disabled = false;
  els.codes.disabled = true;
  setStatus("Đang redeem...", "busy");
  setProgress(0, codes.length, codes[0]);

  const tab = await getActiveTab();
  chrome.tabs.sendMessage(tab.id, { type: "redeem-batch", codes, delayMs: delay }, (resp) => {
    if (chrome.runtime.lastError || !resp || !resp.ok) {
      setStatus("Lỗi khởi động", "bad");
      finishRun();
    }
  });
}

function stopRun() {
  getActiveTab().then((tab) => {
    if (tab) chrome.tabs.sendMessage(tab.id, { type: "stop" });
  });
}

function finishRun() {
  running = false;
  els.start.disabled = false;
  els.stop.disabled = true;
  els.codes.disabled = false;
  els.export.disabled = results.length === 0;
  els.clear.disabled = results.length === 0;
  checkConnection();
  // Đánh dấu các dòng vẫn "Đang đổi..." thành đã dừng
  Array.from(els.tbody.querySelectorAll("tr")).forEach((tr) => {
    const st = tr.children[2];
    if (st.classList.contains("wait")) {
      st.className = "st err";
      st.textContent = "Bỏ qua";
    }
  });
}

/* ---- Xuất CSV ---- */
function exportCSV() {
  if (!results.length) return;
  const rows = [["Code", "Trạng thái", "Mã code", "Chi tiết"]];
  results.forEach((r) => {
    const c = classify(r.result);
    const code = r.result ? r.result.code : "";
    rows.push([r.code, c.label, code, c.detail]);
  });
  const csv = rows
    .map((row) => row.map((f) => '"' + String(f).replace(/"/g, '""') + '"').join(","))
    .join("\r\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "df-redeem-results-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".csv";
  a.click();
  URL.revokeObjectURL(url);
}

function clearResults() {
  results = [];
  els.tbody.innerHTML = "";
  updateCounts();
  els.empty.classList.remove("hidden");
  els.progress.classList.add("hidden");
  els.export.disabled = true;
  els.clear.disabled = true;
}

/* ---- Sự kiện ---- */
els.start.addEventListener("click", startRun);
els.stop.addEventListener("click", stopRun);
els.export.addEventListener("click", exportCSV);
els.clear.addEventListener("click", clearResults);

/* Kiểm tra kết nối khi mở popup */
checkConnection();
